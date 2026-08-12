import { describe, expect, it } from 'vitest'
import { audioSupportError, type AudioSupportFeatures } from './support'

const supported: AudioSupportFeatures = {
  secureContext: true,
  audioContext: true,
  audioWorklet: true,
  microphone: true,
}

describe('browser audio support', () => {
  it('accepts a secure browser with the required standard APIs', () => {
    expect(audioSupportError(supported)).toBeNull()
  })

  it('explains when HTTPS is required', () => {
    expect(audioSupportError({ ...supported, secureContext: false })).toContain('HTTPS')
  })

  it('explains missing microphone support without naming an operating system', () => {
    const error = audioSupportError({ ...supported, microphone: false })
    expect(error).toContain('microphone')
    expect(error).not.toMatch(/macOS|Windows|Android|iOS/)
  })

  it('explains missing Web Audio support', () => {
    expect(audioSupportError({ ...supported, audioWorklet: false })).toContain('Web Audio')
  })
})
