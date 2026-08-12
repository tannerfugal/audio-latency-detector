import { ChevronIcon, MicrophoneIcon, SpeakerIcon } from './Icons'

interface DeviceControlsProps {
  inputs: MediaDeviceInfo[]
  selectedInputId: string
  outputLabel: string
  outputSelectionAvailable: boolean
  disabled: boolean
  onInputChange: (deviceId: string) => void
  onSelectOutput: () => void
}

export function DeviceControls({
  inputs,
  selectedInputId,
  outputLabel,
  outputSelectionAvailable,
  disabled,
  onInputChange,
  onSelectOutput,
}: DeviceControlsProps) {
  return (
    <div className="device-controls" aria-label="Audio devices">
      <button
        className="device-row output-row"
        type="button"
        onClick={onSelectOutput}
        disabled={disabled || !outputSelectionAvailable}
        title={outputSelectionAvailable ? 'Choose an output device' : 'Uses the system default output'}
      >
        <SpeakerIcon className="device-icon" />
        <span className="device-kind">Output</span>
        <span className="device-name">{outputLabel}</span>
        {outputSelectionAvailable ? <ChevronIcon className="chevron" /> : <span className="default-label">Default</span>}
      </button>

      <label className={`device-row ${disabled ? 'is-disabled' : ''}`}>
        <MicrophoneIcon className="device-icon" />
        <span className="device-kind">Input</span>
        <select
          value={selectedInputId}
          onChange={(event) => onInputChange(event.target.value)}
          disabled={disabled}
          aria-label="Input device"
        >
          <option value="">System default microphone</option>
          {inputs.map((device, index) => (
            <option key={device.deviceId} value={device.deviceId}>
              {device.label || `Microphone ${index + 1}`}
            </option>
          ))}
        </select>
        <ChevronIcon className="chevron" />
      </label>
    </div>
  )
}
