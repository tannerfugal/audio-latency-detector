export interface AudioSupportFeatures {
  secureContext: boolean
  audioContext: boolean
  audioWorklet: boolean
  microphone: boolean
}

export function audioSupportError(features: AudioSupportFeatures): string | null {
  if (!features.secureContext) {
    return 'Microphone testing requires HTTPS or localhost. Open the secure version of this page and try again.'
  }
  if (!features.microphone) {
    return 'This browser cannot access a microphone from this page. Try a current version of Chrome, Edge, Firefox, or Safari.'
  }
  if (!features.audioContext || !features.audioWorklet) {
    return 'This browser is missing required Web Audio features. Update it or try current Chrome, Edge, Firefox, or Safari.'
  }
  return null
}

export function browserAudioSupportError(): string | null {
  const AudioContextClass = window.AudioContext
  return audioSupportError({
    secureContext: window.isSecureContext,
    audioContext: typeof AudioContextClass === 'function',
    audioWorklet:
      typeof AudioContextClass === 'function' &&
      typeof window.AudioWorkletNode === 'function' &&
      'audioWorklet' in AudioContextClass.prototype,
    microphone: typeof navigator.mediaDevices?.getUserMedia === 'function',
  })
}
