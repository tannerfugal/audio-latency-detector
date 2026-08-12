class AudioCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.capturing = false
    this.port.onmessage = (event) => {
      if (event.data === 'start') this.capturing = true
      if (event.data === 'stop') this.capturing = false
    }
  }

  process(inputs) {
    const input = inputs[0]?.[0]
    if (this.capturing && input) {
      const copy = new Float32Array(input)
      this.port.postMessage({ startFrame: currentFrame, samples: copy }, [copy.buffer])
    }
    return true
  }
}

registerProcessor('audio-capture-processor', AudioCaptureProcessor)
