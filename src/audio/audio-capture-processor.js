// Capture a single, bounded region on the same clock as the scheduled chirps.
// The output is left silent. Only progress and one transferred buffer cross
// the audio thread boundary, with no allocations during ordinary render blocks.
class AudioCaptureProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    const { startFrame, endFrame, runFrames } = processorOptions
    this.startFrame = this.nextFrame = startFrame
    this.endFrame = endFrame
    this.runFrames = runFrames
    this.run = 0
    this.samples = new Float32Array(endFrame - startFrame)
  }

  process(inputs, outputs) {
    // A live upstream node may keep pulling until the context closes.
    if (this.nextFrame === this.endFrame) return false
    const blockEnd = currentFrame + outputs[0][0].length
    if (blockEnd <= this.startFrame) return true

    const input = inputs[0]?.[0]
    const start = Math.max(this.startFrame, currentFrame)
    const end = Math.min(this.endFrame, blockEnd)
    if (start !== this.nextFrame || !input || input.length < end - currentFrame) {
      this.nextFrame = this.endFrame
      this.port.postMessage({ type: 'gap' })
      return false
    }

    const block = start === currentFrame && end === blockEnd
      ? input
      : input.subarray(start - currentFrame, end - currentFrame)
    this.samples.set(block, start - this.startFrame)
    this.nextFrame = end
    while (this.run < this.runFrames.length && this.runFrames[this.run] < end) {
      this.port.postMessage({ type: 'run', run: ++this.run })
    }

    if (end < this.endFrame) return true
    this.port.postMessage({ type: 'done', samples: this.samples }, [this.samples.buffer])
    return false
  }
}

registerProcessor('audio-capture-processor', AudioCaptureProcessor)
