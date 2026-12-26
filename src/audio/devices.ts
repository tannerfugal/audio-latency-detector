export interface AudioDevices {
  inputs: MediaDeviceInfo[]
  outputs: MediaDeviceInfo[]
}

export const microphoneConstraints = (deviceId?: string): MediaTrackConstraints => ({
  deviceId: deviceId ? { exact: deviceId } : undefined,
  channelCount: { ideal: 1 },
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
})

export function partitionAudioDevices(devices: MediaDeviceInfo[]): AudioDevices {
  // Before permission, several devices can share the same empty ID. Neither
  // these placeholders nor the browser's default alias is an extra choice.
  const unique = (kind: MediaDeviceKind) => {
    const byId = new Map<string, MediaDeviceInfo>()
    for (const device of devices) {
      if (device.kind === kind && device.deviceId && device.deviceId !== 'default') {
        byId.set(device.deviceId, device)
      }
    }
    return [...byId.values()]
  }
  return { inputs: unique('audioinput'), outputs: unique('audiooutput') }
}

export async function listAudioDevices(): Promise<AudioDevices> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return partitionAudioDevices(devices)
}

// A user can inspect the available routes before playing any tones. Some
// browsers expose names only while a microphone track is open.
export async function revealAudioDevices(signal: AbortSignal): Promise<AudioDevices> {
  signal.throwIfAborted()
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const stop = () => stream.getTracks().forEach((track) => track.stop())
  if (signal.aborted) {
    stop()
    throw signal.reason
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    return await listAudioDevices()
  } finally {
    signal.removeEventListener('abort', stop)
    if (!signal.aborted) stop()
  }
}

export function supportsOutputSelection(): boolean {
  return typeof window.AudioContext?.prototype.setSinkId === 'function'
}
