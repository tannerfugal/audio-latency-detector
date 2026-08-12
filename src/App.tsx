import { useCallback, useEffect, useState } from 'react'
import type { Confidence } from './audio/dsp'
import { deviceLabel, listAudioDevices, supportsOutputSelection } from './audio/devices'
import { measureLatency, MeasurementError } from './audio/latencyEngine'
import { browserAudioSupportError } from './audio/support'
import { DeviceControls } from './components/DeviceControls'
import { BrandMark, LockIcon, PlayIcon } from './components/Icons'
import { MeasurementDisplay, type DisplayStatus } from './components/MeasurementDisplay'
import { Waveform } from './components/Waveform'

const previewResult =
  import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'result'
const appBaseUrl = import.meta.env.BASE_URL
const initialSupportError = previewResult ? null : browserAudioSupportError()

export function App() {
  const [status, setStatus] = useState<DisplayStatus>(
    previewResult ? 'result' : initialSupportError ? 'error' : 'ready',
  )
  const [run, setRun] = useState(previewResult ? 3 : 0)
  const [latencyMs, setLatencyMs] = useState<number | null>(previewResult ? 42 : null)
  const [confidence, setConfidence] = useState<Confidence | null>(previewResult ? 'strong' : null)
  const [consistentRuns, setConsistentRuns] = useState(previewResult ? 3 : 0)
  const [errorMessage, setErrorMessage] = useState(initialSupportError ?? '')
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([])
  const [selectedInputId, setSelectedInputId] = useState('')
  const [selectedOutput, setSelectedOutput] = useState<MediaDeviceInfo | null>(null)
  const outputSelectionAvailable = supportsOutputSelection()
  const isBusy = status === 'permission' || status === 'measuring'

  const refreshDevices = useCallback(async () => {
    try {
      const devices = await listAudioDevices()
      setInputs(devices.inputs)
      setSelectedInputId((current) =>
        current && !devices.inputs.some((device) => device.deviceId === current) ? '' : current,
      )
      setSelectedOutput((current) =>
        current && !devices.outputs.some((device) => device.deviceId === current.deviceId)
          ? null
          : current,
      )
    } catch {
      // Device labels may remain private until microphone permission is granted.
    }
  }, [])

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refreshDevices(), 0)
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices)
    return () => {
      window.clearTimeout(initialRefresh)
      navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices)
    }
  }, [refreshDevices])

  const selectOutput = useCallback(async () => {
    if (!navigator.mediaDevices.selectAudioOutput) return
    try {
      const output = await navigator.mediaDevices.selectAudioOutput(
        selectedOutput ? { deviceId: selectedOutput.deviceId } : undefined,
      )
      setSelectedOutput(output)
      await refreshDevices()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') return
      setErrorMessage('The output device could not be selected. Your system default will be used.')
      setStatus('error')
    }
  }, [refreshDevices, selectedOutput])

  const runTest = useCallback(async () => {
    setStatus('permission')
    setRun(0)
    setLatencyMs(null)
    setConfidence(null)
    setConsistentRuns(0)
    setErrorMessage('')

    try {
      const result = await measureLatency({
        inputDeviceId: selectedInputId || undefined,
        outputDeviceId: selectedOutput?.deviceId,
        onCaptureReady: () => setStatus('measuring'),
        onRun: setRun,
      })
      setLatencyMs(result.latencyMs)
      setConfidence(result.confidence)
      setConsistentRuns(result.consistentRuns)
      setStatus('result')
    } catch (error) {
      setErrorMessage(
        error instanceof MeasurementError
          ? error.message
          : 'The test could not finish. Check your audio devices and try again.',
      )
      setStatus('error')
    } finally {
      await refreshDevices()
    }
  }, [refreshDevices, selectedInputId, selectedOutput])

  const buttonLabel = initialSupportError
    ? 'Audio test unavailable'
    : status === 'result'
      ? 'Run test again'
      : status === 'error'
        ? 'Try again'
        : 'Run latency test'

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href={appBaseUrl} aria-label="Latency Check home">
          <BrandMark />
          <span>Latency Check</span>
        </a>
      </header>

      <main className="main-content">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Measure your audio latency</h1>
          <p>Turn up your speakers, keep the room quiet, and leave your device in its normal position.</p>
        </section>

        <DeviceControls
          inputs={inputs}
          selectedInputId={selectedInputId}
          outputLabel={deviceLabel(selectedOutput ?? undefined, 'System default output')}
          outputSelectionAvailable={outputSelectionAvailable}
          disabled={isBusy}
          onInputChange={setSelectedInputId}
          onSelectOutput={selectOutput}
        />

        <div className="measurement-stage">
          <Waveform />
          <MeasurementDisplay
            status={status}
            run={run}
            latencyMs={latencyMs}
            confidence={confidence}
            consistentRuns={consistentRuns}
            errorMessage={errorMessage}
          />
        </div>

        <button
          className={`primary-button ${isBusy ? 'is-busy' : ''}`}
          type="button"
          onClick={runTest}
          disabled={isBusy || Boolean(initialSupportError)}
        >
          {isBusy ? <span className="button-loader" aria-hidden="true" /> : <PlayIcon />}
          <span>{isBusy ? (status === 'permission' ? 'Waiting for permission' : `Measuring · ${run} of 3`) : buttonLabel}</span>
        </button>

        <p className="measurement-note">
          Includes speaker, air path, microphone, and browser audio buffering.
        </p>
        <div className="sr-status" role="status" aria-live="polite">
          {status === 'measuring' ? `Measurement run ${run} of 3` : null}
          {status === 'result' && latencyMs !== null ? `Measured latency ${Math.round(latencyMs)} milliseconds` : null}
          {status === 'error' ? errorMessage : null}
        </div>
      </main>

      <footer className="app-footer">
        <LockIcon />
        <span>Microphone audio stays in this browser.</span>
      </footer>
    </div>
  )
}
