import type { AudioDevices } from '../audio/devices'
import { ChevronIcon, MicrophoneIcon, SpeakerIcon } from './Icons'

interface DeviceControlsProps {
  devices: AudioDevices
  input: MediaDeviceInfo | null
  output: MediaDeviceInfo | null
  disabled: boolean
  canRoute: boolean
  onInputChange: (device: MediaDeviceInfo | null) => void
  onOutputChange: (device: MediaDeviceInfo | null) => void
  onReveal: () => void
  onPickOutput?: () => void
}

interface DeviceRowProps {
  kind: 'Input' | 'Output'
  devices: MediaDeviceInfo[]
  selected: MediaDeviceInfo | null
  disabled: boolean
  fixed?: boolean
  onChange: (device: MediaDeviceInfo | null) => void
  onReveal: () => void
  onPick?: () => void
}

function DeviceRow({
  kind, devices, selected, disabled, fixed, onChange, onReveal, onPick,
}: DeviceRowProps) {
  const Icon = kind === 'Input' ? MicrophoneIcon : SpeakerIcon
  // A successful system picker can grant a sink that enumerateDevices still hides.
  const choices = selected && !devices.some((device) => device.deviceId === selected.deviceId)
    ? [...devices, selected]
    : devices
  const current = choices.findIndex((device) => device.deviceId === selected?.deviceId)
  const deviceName = (device: MediaDeviceInfo, index: number) =>
    device.label || `${kind === 'Input' ? 'Microphone' : 'Speaker'} ${index + 1}`
  const label = current < 0 ? 'System default' : deviceName(choices[current], current)

  return (
    <div
      className={`device-row${disabled ? ' is-disabled' : ''}`}
      title={fixed ? 'Change the output in your system audio settings' : label}
    >
      <Icon className="device-icon" />
      <span className="device-kind">{kind}</span>
      <span className="device-name">{label}</span>
      {!fixed && (
        <>
          <select
            value={selected?.deviceId ?? ''}
            onChange={(event) => {
              const id = event.target.value
              if (id === 'reveal-devices') return onReveal()
              if (id === 'pick-output') return onPick?.()
              onChange(choices.find((device) => device.deviceId === id) ?? null)
            }}
            disabled={disabled}
            aria-label={`${kind} device`}
          >
            <option value="">System default</option>
            {choices.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {deviceName(device, index)}
              </option>
            ))}
            {onPick ? (
              <option value="pick-output">Choose another output…</option>
            ) : !choices.some((device) => device.label) ? (
              <option value="reveal-devices">Allow mic to show devices…</option>
            ) : null}
          </select>
          <ChevronIcon className="chevron" />
        </>
      )}
    </div>
  )
}

export function DeviceControls({
  devices, input, output, disabled, canRoute, onInputChange, onOutputChange, onReveal, onPickOutput,
}: DeviceControlsProps) {
  return (
    <div className="device-controls" role="group" aria-label="Audio devices">
      <DeviceRow
        kind="Output"
        devices={devices.outputs}
        selected={output}
        disabled={disabled}
        fixed={!canRoute}
        onChange={onOutputChange}
        onReveal={onReveal}
        onPick={onPickOutput}
      />
      <DeviceRow
        kind="Input"
        devices={devices.inputs}
        selected={input}
        disabled={disabled}
        onChange={onInputChange}
        onReveal={onReveal}
      />
    </div>
  )
}
