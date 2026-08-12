import {
  findChirp,
  generateChirp,
  isClipping,
  rootMeanSquare,
  summarizeMeasurements,
  type MeasurementSummary,
} from './dsp'
import { microphoneConstraints } from './devices'
import { browserAudioSupportError } from './support'

const RUN_COUNT = 3
const RUN_GAP_SECONDS = 0.7
const LEAD_IN_SECONDS = 0.35
const TAIL_SECONDS = 0.65

interface CaptureChunk {
  startFrame: number
  samples: Float32Array
}

export type MeasurementErrorCode =
  | 'unsupported'
  | 'permission-denied'
  | 'no-input'
  | 'device-lost'
  | 'output-unavailable'
  | 'too-noisy'
  | 'clipping'
  | 'weak-signal'
  | 'no-match'
  | 'unknown'

export class MeasurementError extends Error {
  constructor(
    public readonly code: MeasurementErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MeasurementError'
  }
}

export interface MeasurementResult extends MeasurementSummary {
  correlations: number[]
  latenciesMs: number[]
  inputLabel: string
  outputLatencyMs: number | null
}

export interface MeasurementOptions {
  inputDeviceId?: string
  outputDeviceId?: string
  onCaptureReady?: () => void
  onRun?: (run: number) => void
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

function mapBrowserError(error: unknown): MeasurementError {
  if (error instanceof MeasurementError) return error
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return new MeasurementError(
        'permission-denied',
        'Microphone access is blocked. Allow it in your browser or device settings, then try again.',
      )
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return new MeasurementError(
        'no-input',
        'The selected microphone is unavailable. Choose another input and try again.',
      )
    }
    if (error.name === 'NotReadableError' || error.name === 'AbortError') {
      return new MeasurementError(
        'device-lost',
        'The browser lost access to the audio device. Reconnect it and try again.',
      )
    }
  }
  return new MeasurementError('unknown', 'The test could not finish. Check your audio devices and try again.')
}

function assembleRecording(chunks: CaptureChunk[]): {
  samples: Float32Array
  firstFrame: number
} {
  if (chunks.length === 0) {
    throw new MeasurementError('no-match', 'No microphone audio was captured. Check the selected input.')
  }

  const firstFrame = chunks[0].startFrame
  const finalChunk = chunks[chunks.length - 1]
  const length = finalChunk.startFrame + finalChunk.samples.length - firstFrame
  const samples = new Float32Array(length)
  for (const chunk of chunks) {
    samples.set(chunk.samples, chunk.startFrame - firstFrame)
  }
  return { samples, firstFrame }
}

function createAudioBuffer(context: AudioContext, samples: Float32Array): AudioBuffer {
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.getChannelData(0).set(samples)
  return buffer
}

export async function measureLatency(options: MeasurementOptions): Promise<MeasurementResult> {
  const supportError = browserAudioSupportError()
  if (supportError) throw new MeasurementError('unsupported', supportError)

  let context: AudioContext | null = null
  let stream: MediaStream | null = null

  try {
    // Start Web Audio synchronously from the button gesture. Mobile browsers in
    // particular may block an AudioContext that is first resumed after an
    // asynchronous microphone permission prompt.
    context = new AudioContext({ latencyHint: 'interactive' })
    await context.resume()

    stream = await navigator.mediaDevices.getUserMedia({
      audio: microphoneConstraints(options.inputDeviceId),
    })
    const track = stream.getAudioTracks()[0]
    if (!track) throw new MeasurementError('no-input', 'No microphone input was found.')

    if (options.outputDeviceId && context.setSinkId) {
      try {
        await context.setSinkId(options.outputDeviceId)
      } catch {
        throw new MeasurementError(
          'output-unavailable',
          'The selected output is unavailable. Switch to your system default output and try again.',
        )
      }
    }
    await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio-capture-processor.js`)

    const source = context.createMediaStreamSource(stream)
    const processor = new AudioWorkletNode(context, 'audio-capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    })
    const silentGain = context.createGain()
    silentGain.gain.value = 0
    source.connect(processor).connect(silentGain).connect(context.destination)

    const chunks: CaptureChunk[] = []
    processor.port.onmessage = (
      event: MessageEvent<{ startFrame: number; samples: Float32Array }>,
    ) => {
      chunks.push(event.data)
    }
    processor.port.postMessage('start')
    options.onCaptureReady?.()

    const chirp = generateChirp(context.sampleRate)
    const chirpBuffer = createAudioBuffer(context, chirp)
    const firstStartTime = context.currentTime + LEAD_IN_SECONDS
    const scheduledFrames: number[] = []

    for (let run = 0; run < RUN_COUNT; run += 1) {
      const startTime = firstStartTime + run * RUN_GAP_SECONDS
      const chirpSource = context.createBufferSource()
      const outputGain = context.createGain()
      outputGain.gain.value = 0.32
      chirpSource.buffer = chirpBuffer
      chirpSource.connect(outputGain).connect(context.destination)
      chirpSource.start(startTime)
      scheduledFrames.push(Math.round(startTime * context.sampleRate))
      window.setTimeout(
        () => options.onRun?.(run + 1),
        Math.max(0, (startTime - context.currentTime) * 1000),
      )
    }

    const finishTime =
      firstStartTime + (RUN_COUNT - 1) * RUN_GAP_SECONDS + chirp.length / context.sampleRate + TAIL_SECONDS
    await wait(Math.max(0, (finishTime - context.currentTime) * 1000))
    processor.port.postMessage('stop')

    const { samples, firstFrame } = assembleRecording(chunks)
    if (isClipping(samples)) {
      throw new MeasurementError(
        'clipping',
        'The microphone clipped. Lower the speaker volume slightly and run the test again.',
      )
    }

    const firstScheduledRelative = scheduledFrames[0] - firstFrame
    const noiseRms = rootMeanSquare(
      samples,
      Math.max(0, firstScheduledRelative - Math.round(context.sampleRate * 0.2)),
      Math.max(0, firstScheduledRelative - Math.round(context.sampleRate * 0.03)),
    )
    if (noiseRms > 0.08) {
      throw new MeasurementError(
        'too-noisy',
        'The room is too noisy for a reliable result. Quiet the room and try again.',
      )
    }

    const matches = scheduledFrames.map((scheduledFrame) =>
      findChirp(samples, chirp, scheduledFrame - firstFrame, context!.sampleRate),
    )
    if (matches.some((match) => match === null)) {
      throw new MeasurementError(
        'no-match',
        'The test tone was not detected. Turn up the volume, use speakers instead of headphones, and keep the microphone unobstructed.',
      )
    }

    const confirmedMatches = matches.filter((match) => match !== null)
    if (confirmedMatches.some((match) => match.peakAmplitude < Math.max(0.015, noiseRms * 3))) {
      throw new MeasurementError(
        'weak-signal',
        'The test tone was too quiet. Turn up the volume, use speakers instead of headphones, and try again.',
      )
    }

    const summary = summarizeMeasurements(confirmedMatches, context.sampleRate)
    const captureSettings = track.getSettings()
    const result = {
      ...summary,
      correlations: confirmedMatches.map((match) => match.correlation),
      latenciesMs: confirmedMatches.map((match) => (match.latencyFrames / context!.sampleRate) * 1000),
      inputLabel: track.label || 'Selected microphone',
      outputLatencyMs:
        typeof context.outputLatency === 'number' ? context.outputLatency * 1000 : null,
    }
    console.info('[Latency Check] measurement', {
      confidence: result.confidence,
      consistentRuns: result.consistentRuns,
      correlations: result.correlations.map((value) => Number(value.toFixed(3))),
      latenciesMs: result.latenciesMs.map((value) => Number(value.toFixed(2))),
      spreadMs: Number(result.spreadMs.toFixed(2)),
      captureProcessing: {
        echoCancellation: captureSettings.echoCancellation,
        noiseSuppression: captureSettings.noiseSuppression,
        autoGainControl: captureSettings.autoGainControl,
      },
    })
    return result
  } catch (error) {
    throw mapBrowserError(error)
  } finally {
    stream?.getTracks().forEach((track) => track.stop())
    if (context && context.state !== 'closed') await context.close()
  }
}
