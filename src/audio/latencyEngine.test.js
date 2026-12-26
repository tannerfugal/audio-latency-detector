import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { measureLatency } from './latencyEngine'

// Execute the production worklet against simulated audio render blocks. No
// hardware, permissions, real timers, or independently generated tones needed.
let Processor
beforeAll(async () => {
  vi.stubGlobal('AudioWorkletProcessor', class {})
  vi.stubGlobal('registerProcessor', (_, implementation) => { Processor = implementation })
  await import('./audio-capture-processor.js')
  vi.unstubAllGlobals()
})

let track, stream, request, addModule, close, processor, messages, tones
const sampleRate = 48_000
const node = () => ({ connect: (target) => target })

class Context extends EventTarget {
  state = 'running'
  currentTime = 1
  sampleRate = sampleRate
  outputLatency = 0.012
  close = close
  get audioWorklet() { return { addModule } }
  async resume() {}
  createGain() { return { ...node(), gain: {} } }
  createMediaStreamSource = node
  createBuffer(_, length) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
  createBufferSource() {
    return {
      ...node(),
      start(time) {
        tones.push({ frame: Math.round(time * sampleRate), samples: this.buffer.getChannelData(0) })
      },
    }
  }
}

class WorkletNode extends EventTarget {
  constructor(_context, _name, options) {
    super()
    processor = new Processor(options)
    this.port = {
      postMessage(data, transfer) {
        messages.push(data.type)
        this.onmessage?.({ data: structuredClone(data, { transfer }) })
      },
      close: vi.fn(),
    }
    processor.port = this.port
  }
  connect = node().connect
}

beforeEach(() => {
  vi.useFakeTimers()
  track = Object.assign(new EventTarget(), {
    label: 'Test mic',
    stop: vi.fn(),
    getSettings: () => ({ echoCancellation: true, noiseSuppression: false }),
  })
  stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  request = vi.fn().mockResolvedValue(stream)
  addModule = vi.fn().mockResolvedValue()
  close = vi.fn().mockResolvedValue()
  tones = []
  messages = []
  processor = null
  vi.stubGlobal('AudioContext', Context)
  vi.stubGlobal('AudioWorkletNode', WorkletNode)
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    AudioContext, AudioWorkletNode, isSecureContext: true, setTimeout, clearTimeout,
  }))
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: request } })
  vi.stubGlobal('currentFrame', sampleRate)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Render from a partially overlapped first block through the final partial block.
function render(amplitudes, latencyMs) {
  const blockSize = 128
  const recording = new Float32Array(4 * sampleRate)
  tones.forEach(({ samples, frame }, run) => {
    const frameOffset = frame + (latencyMs * sampleRate / 1000)
    recording.set(samples.map((sample) => sample * amplitudes[run]), frameOffset)
  })
  const output = [[new Float32Array(blockSize)]]
  for (; currentFrame < recording.length; globalThis.currentFrame += blockSize) {
    const input = recording.subarray(currentFrame, currentFrame + blockSize)
    if (!processor.process([[input]], output)) return
  }
  throw new Error('Capture did not stop')
}

describe('audio capture', () => {
  it('includes the final allowed sample, using one transfer and three real progress events', async () => {
    const onRun = vi.fn()
    const pending = measureLatency({ onRun })
    await vi.advanceTimersByTimeAsync(0)
    expect(onRun).not.toHaveBeenCalled()
    render([0.4, 0.4, 0.4], 500)
    expect(await pending).toMatchObject({
      latencyMs: 500,
      confidence: 'strong',
      sampleRate,
      inputLabel: 'Test mic',
      outputLatencyMs: 12,
      processing: ['Echo cancellation'],
    })
    expect(onRun.mock.calls).toEqual([[1], [2], [3]])
    expect(messages).toEqual(['run', 'run', 'run', 'done'])
    expect(track.stop).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('excludes a quiet chirp while retaining two clear measurements', async () => {
    const pending = measureLatency({})
    await vi.advanceTimersByTimeAsync(0)
    render([0.4, 0.001, 0.4], 40)
    expect(await pending).toMatchObject({ latencyMs: 40, confidence: 'fair', acceptedRuns: [0, 2] })
  })

  it.each([4.75, 500.25, 800])('rejects out-of-window echoes at %s ms', async (delay) => {
    const pending = measureLatency({})
    await vi.advanceTimersByTimeAsync(0)
    render([0.4, 0.4, 0.4], delay)
    expect(await pending).toMatchObject({ latencyMs: null, confidence: 'retry' })
  })

  it.each([
    ['weak-signal', [0, 0.001, 0.5]],
    ['clipping', [1, 1, 1]],
  ])('rejects %s recordings', async (code, amplitudes) => {
    const pending = measureLatency({})
    await vi.advanceTimersByTimeAsync(0)
    render(amplitudes, 40)
    await expect(pending).rejects.toMatchObject({ code })
    expect(track.stop).toHaveBeenCalledOnce()
  })

  it('does not open a microphone prompt on immediate cancellation', async () => {
    const controller = new AbortController()
    const pending = measureLatency({ signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
    expect(request).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce()
  })

  it('cancels a pending permission prompt and stops a late stream', async () => {
    let grant
    request.mockReturnValueOnce(new Promise((resolve) => { grant = resolve }))
    const controller = new AbortController()
    const pending = measureLatency({ signal: controller.signal })
    await vi.advanceTimersByTimeAsync(30_000)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
    expect(close).toHaveBeenCalledOnce()
    grant(stream)
    await vi.advanceTimersByTimeAsync(0)
    expect(track.stop).toHaveBeenCalledOnce()
    expect(tones).toHaveLength(0)
  })

  it.each(['cancel', 'hidden', 'ended', 'gap', 'stalled'])('cleans up on %s', async (reason) => {
    const controller = new AbortController()
    const onRun = vi.fn()
    const pending = measureLatency({ signal: controller.signal, onRun })
    const assertion = expect(pending).rejects.toMatchObject({
      code: reason === 'cancel' ? 'cancelled' : 'device-lost',
    })
    await vi.advanceTimersByTimeAsync(0)
    if (reason === 'cancel') controller.abort()
    if (reason === 'hidden') {
      document.hidden = true
      document.dispatchEvent(new Event('visibilitychange'))
    }
    if (reason === 'ended') track.dispatchEvent(new Event('ended'))
    if (reason === 'gap') {
      globalThis.currentFrame = tones[0].frame
      processor.process([[new Float32Array(128)]], [[new Float32Array(128)]])
    }
    if (reason === 'stalled') await vi.advanceTimersByTimeAsync(12_000)
    await assertion
    expect(track.stop).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    expect(processor.port.close).toHaveBeenCalledOnce()
    processor.port.postMessage({ type: 'run', run: 3 })
    expect(onRun).not.toHaveBeenCalled()
  })

  it('never silently plays through a different output', async () => {
    await expect(measureLatency({ outputDeviceId: 'missing' }))
      .rejects.toMatchObject({ code: 'output-unavailable' })
    expect(tones).toHaveLength(0)
    expect(track.stop).toHaveBeenCalledOnce()
  })

  it('explains how to recover when the worklet cannot load', async () => {
    addModule.mockRejectedValueOnce(new DOMException('Load failed', 'AbortError'))
    await expect(measureLatency({})).rejects.toThrow(/reload/i)
    expect(track.stop).toHaveBeenCalledOnce()
    expect(tones).toHaveLength(0)
  })
})
