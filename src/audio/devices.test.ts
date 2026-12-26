import { afterEach, describe, expect, it, vi } from 'vitest'
import { microphoneConstraints, partitionAudioDevices, revealAudioDevices, supportsOutputSelection } from './devices'

const device = (kind: MediaDeviceKind, deviceId: string) =>
  ({ kind, deviceId, groupId: 'group', label: deviceId, toJSON: () => ({}) }) as MediaDeviceInfo

describe('device helpers', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('omits redacted IDs, duplicate devices and the system default alias', () => {
    const mic = device('audioinput', 'mic')
    expect(partitionAudioDevices([
      device('audioinput', ''), device('audioinput', ''), device('audiooutput', 'default'),
      mic, mic,
    ])).toEqual({ inputs: [mic], outputs: [] })
  })

  it('offers enumerated outputs when the routing API exists without a browser picker', () => {
    vi.stubGlobal('window', { AudioContext: { prototype: { setSinkId: vi.fn() } } })
    expect(supportsOutputSelection()).toBe(true)
    vi.stubGlobal('window', { AudioContext: { prototype: {} } })
    expect(supportsOutputSelection()).toBe(false)
  })

  it('releases a preview microphone even if enumeration fails', async () => {
    const stop = vi.fn()
    const getUserMedia = async () => ({ getTracks: () => [{ stop }] })
    const enumerateDevices = vi.fn().mockRejectedValue(new Error('Enumeration failed'))
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices } })
    await expect(revealAudioDevices(new AbortController().signal)).rejects.toThrow('Enumeration failed')
    expect(stop).toHaveBeenCalledOnce()
  })

  it('stops a late device discovery grant without enumerating', async () => {
    const stop = vi.fn()
    const getUserMedia = async () => ({ getTracks: () => [{ stop }] })
    const enumerateDevices = vi.fn()
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices } })
    const controller = new AbortController()
    const discovery = revealAudioDevices(controller.signal)
    controller.abort()
    await expect(discovery).rejects.toMatchObject({ name: 'AbortError' })
    expect(stop).toHaveBeenCalledOnce()
    expect(enumerateDevices).not.toHaveBeenCalled()
  })

  it('partitions inputs and outputs without including video', () => {
    const result = partitionAudioDevices([
      device('audioinput', 'mic'),
      device('audiooutput', 'speaker'),
      device('videoinput', 'camera'),
    ])
    expect(result.inputs.map((item) => item.deviceId)).toEqual(['mic'])
    expect(result.outputs.map((item) => item.deviceId)).toEqual(['speaker'])
  })

  it('requests raw mono capture and an exact selected input', () => {
    expect(microphoneConstraints('mic')).toMatchObject({
      deviceId: { exact: 'mic' },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })
})
