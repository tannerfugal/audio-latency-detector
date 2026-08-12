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
  return {
    inputs: devices.filter((device) => device.kind === 'audioinput'),
    outputs: devices.filter((device) => device.kind === 'audiooutput'),
  }
}

export async function listAudioDevices(): Promise<AudioDevices> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return partitionAudioDevices(devices)
}

export function deviceLabel(device: MediaDeviceInfo | undefined, fallback: string): string {
  return device?.label || fallback
}

export function supportsOutputSelection(): boolean {
  return (
    typeof navigator.mediaDevices?.selectAudioOutput === 'function' &&
    typeof window.AudioContext !== 'undefined' &&
    typeof AudioContext.prototype.setSinkId === 'function'
  )
}
