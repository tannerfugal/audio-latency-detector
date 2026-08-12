import { describe, expect, it } from 'vitest'
import { microphoneConstraints, partitionAudioDevices } from './devices'

const device = (kind: MediaDeviceKind, deviceId: string) =>
  ({ kind, deviceId, groupId: 'group', label: deviceId, toJSON: () => ({}) }) as MediaDeviceInfo

describe('device helpers', () => {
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
