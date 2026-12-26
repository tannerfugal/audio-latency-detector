import {
  findChirp,
  generateChirp,
  isClipping,
  MAX_LATENCY_SECONDS,
  rootMeanSquare,
  SEARCH_GUARD_SECONDS,
  summarizeMeasurements,
  type MeasurementSummary,
} from './dsp'
import { microphoneConstraints } from './devices'
import { browserAudioSupportError } from './support'
import processorUrl from './audio-capture-processor.js?url&no-inline'

// Unequal gaps keep very late chirps from looking like two matching short
// delays in the following windows (e.g. 800 ms aliasing to 100 ms).
const RUN_OFFSETS_SECONDS = [0, 0.65, 1.4]
const LEAD_IN_SECONDS = 0.35
const NOISE_WINDOW_SECONDS = 0.2
const AUDIO_TIMEOUT_MS = 10_000

type CaptureMessage =
  | { type: 'run'; run: number }
  | { type: 'done'; samples: Float32Array }
  | { type: 'gap' }

export type MeasurementErrorCode =
  | 'unsupported'
  | 'cancelled'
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
  sampleRate: number
  processing: string[]
  inputLabel: string
  outputLatencyMs: number | null
}

export interface MeasurementOptions {
  signal?: AbortSignal
  inputDeviceId?: string
  outputDeviceId?: string
  onCaptureReady?: () => void
  onRun?: (run: number) => void
}

export function mapBrowserError(error: unknown): MeasurementError {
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

function enabledProcessing(track: MediaStreamTrack): string[] {
  const settings = track.getSettings?.() ?? {}
  const processing: string[] = []
  if (settings.echoCancellation) processing.push('Echo cancellation')
  if (settings.noiseSuppression) processing.push('Noise suppression')
  if (settings.autoGainControl) processing.push('Automatic gain control')
  return processing
}

async function selectOutput(context: AudioContext, deviceId: string): Promise<void> {
  const unavailable = new MeasurementError(
    'output-unavailable',
    'The selected output is unavailable. Switch to your system default output and try again.',
  )
  if (!context.setSinkId) throw unavailable
  try {
    await context.setSinkId(deviceId)
  } catch {
    throw unavailable
  }
}

async function capture(options: MeasurementOptions) {
  const cancelled = new MeasurementError('cancelled', 'Test cancelled.')
  if (options.signal?.aborted) throw cancelled

  // Keep resume() within the original user gesture, before the permission prompt.
  const context = new AudioContext({ latencyHint: 'interactive' })
  const cleanup = new AbortController()
  const { signal } = cleanup
  let interrupt!: (error: MeasurementError) => void
  const interrupted = new Promise<never>((_, reject) => { interrupt = reject })
  const lost = () => interrupt(new MeasurementError(
    'device-lost',
    'Audio was interrupted. Check your devices and keep this tab open during the test.',
  ))
  let watchdog = window.setTimeout(lost, AUDIO_TIMEOUT_MS)
  try {
    options.signal?.addEventListener('abort', () => interrupt(cancelled), { signal })
    window.addEventListener('pagehide', lost, { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) lost() }, { signal })
    await Promise.race([context.resume(), interrupted])
    if (options.signal?.aborted) throw cancelled

    // Permission prompts have no deadline and cannot be cancelled by the page.
    // Always release a stream granted after the user has already cancelled.
    window.clearTimeout(watchdog)
    const request = navigator.mediaDevices.getUserMedia({
      audio: microphoneConstraints(options.inputDeviceId),
    }).then((stream) => {
      const stop = () => stream.getTracks().forEach((track) => track.stop())
      if (signal.aborted) stop()
      else signal.addEventListener('abort', stop)
      return stream
    })
    const stream = await Promise.race([request, interrupted])
    watchdog = window.setTimeout(lost, AUDIO_TIMEOUT_MS)
    const track = stream.getAudioTracks()[0]
    if (!track) throw new MeasurementError('no-input', 'No microphone input was found.')
    track.addEventListener('ended', lost, { signal })
    if (track.readyState === 'ended') lost()

    await Promise.race([
      interrupted,
      Promise.all([
        context.audioWorklet.addModule(processorUrl).catch(() => {
          throw new MeasurementError(
            'unsupported',
            'Could not load the audio test. Check your connection and reload this page.',
          )
        }),
        options.outputDeviceId ? selectOutput(context, options.outputDeviceId) : undefined,
      ]),
    ])
    if (context.state !== 'running') await Promise.race([context.resume(), interrupted])
    context.addEventListener('statechange', () => { if (context.state !== 'running') lost() }, { signal })
    track.addEventListener('mute', lost, { signal })

    const { sampleRate } = context
    const chirp = generateChirp(sampleRate)
    const buffer = context.createBuffer(1, chirp.length, sampleRate)
    buffer.getChannelData(0).set(chirp)
    const output = context.createGain()
    output.gain.value = 0.32
    output.connect(context.destination)
    const source = context.createMediaStreamSource(stream)
    const firstTime = context.currentTime + LEAD_IN_SECONDS
    const runFrames = RUN_OFFSETS_SECONDS.map((offset) =>
      Math.round((firstTime + offset) * sampleRate),
    )
    const startFrame = runFrames[0] - Math.round(NOISE_WINDOW_SECONDS * sampleRate)
    const endFrame = runFrames[runFrames.length - 1] + chirp.length
      + Math.round(MAX_LATENCY_SECONDS * sampleRate) + Math.round(SEARCH_GUARD_SECONDS * sampleRate)
    const processor = new AudioWorkletNode(context, 'audio-capture-processor', {
      outputChannelCount: [1],
      processorOptions: { startFrame, endFrame, runFrames },
    })
    const recording = new Promise<Float32Array>((resolve) => {
      processor.addEventListener('processorerror', lost, { signal })
      processor.port.onmessage = ({ data }: MessageEvent<CaptureMessage>) => {
        if (data.type === 'run') options.onRun?.(data.run)
        else if (data.type === 'done' && data.samples.length === endFrame - startFrame) resolve(data.samples)
        else lost()
      }
      signal.addEventListener('abort', () => {
        processor.port.onmessage = null
        processor.port.close()
      })
    })
    source.connect(processor).connect(context.destination)
    for (const frame of runFrames) {
      const tone = context.createBufferSource()
      tone.buffer = buffer
      tone.connect(output)
      tone.start(frame / sampleRate)
    }
    options.onCaptureReady?.()
    const samples = await Promise.race([recording, interrupted])
    return {
      samples, chirp, sampleRate,
      offsets: runFrames.map((frame) => frame - startFrame),
      inputLabel: track.label || 'Selected microphone',
      processing: enabledProcessing(track),
      outputLatencyMs: Number.isFinite(context.outputLatency) ? context.outputLatency * 1000 : null,
    }
  } finally {
    window.clearTimeout(watchdog)
    cleanup.abort()
    // The microphone and all listeners are released before analysis starts.
    if (context.state !== 'closed') void context.close().catch(() => {})
  }
}

export async function measureLatency(options: MeasurementOptions): Promise<MeasurementResult> {
  const supportError = browserAudioSupportError()
  if (supportError) throw new MeasurementError('unsupported', supportError)

  try {
    const { samples, chirp, offsets, sampleRate, ...details } = await capture(options)
    if (isClipping(samples)) {
      throw new MeasurementError(
        'clipping',
        'The microphone clipped. Lower the speaker volume slightly and run the test again.',
      )
    }

    const noiseRms = rootMeanSquare(samples, 0, offsets[0] - Math.round(sampleRate * 0.03))
    if (noiseRms > 0.08) {
      throw new MeasurementError(
        'too-noisy',
        'The room is too noisy for a reliable result. Quiet the room and try again.',
      )
    }

    const matches = offsets.map((offset) => {
      const match = findChirp(samples, chirp, offset, sampleRate)
      if (!match) {
        throw new MeasurementError(
          'no-match',
          'The test tone was not detected. Check the microphone and use speakers instead of headphones.',
        )
      }
      return match
    })
    const minimumPeak = Math.max(0.015, noiseRms * 3)
    const audible = matches.map((match) => match.peakAmplitude >= minimumPeak)
    if (audible.filter(Boolean).length < 2) {
      throw new MeasurementError(
        'weak-signal',
        'The test tone was too quiet. Turn up the volume, use speakers instead of headphones, and try again.',
      )
    }

    // A quiet chirp must not influence the estimate, even if its shape matched.
    const candidates = matches.map((match, i) => audible[i] ? match : { ...match, correlation: 0 })
    return {
      ...summarizeMeasurements(candidates, sampleRate),
      ...details,
      sampleRate,
      correlations: matches.map((match) => match.correlation),
      latenciesMs: matches.map((match) => (match.latencyFrames / sampleRate) * 1000),
    }
  } catch (error) {
    throw mapBrowserError(error)
  }
}
