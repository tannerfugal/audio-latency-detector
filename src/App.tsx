import { useCallback, useEffect, useRef, useState } from 'react'
import {
  listAudioDevices, revealAudioDevices, supportsOutputSelection, type AudioDevices,
} from './audio/devices'
import { mapBrowserError, measureLatency } from './audio/latencyEngine'
import { browserAudioSupportError } from './audio/support'
import { DeviceControls } from './components/DeviceControls'
import { BrandMark, LockIcon, PlayIcon, StopIcon } from './components/Icons'
import { Help } from './components/Help'
import { MeasurementDisplay, type TestState } from './components/MeasurementDisplay'
import { ResultDetails } from './components/ResultDetails'
import { Waveform } from './components/Waveform'

const supportError = browserAudioSupportError()
const canRoute = supportsOutputSelection()

function initialState(): TestState {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'result') {
    return {
      status: 'result',
      result: {
        confidence: 'strong', latencyMs: 42, spreadMs: 0.5, minimumCorrelation: 0.76,
        acceptedRuns: [0, 1, 2], consistentRuns: 3, correlations: [0.81, 0.76, 0.8],
        latenciesMs: [41.7, 42.2, 42], sampleRate: 48000, inputLabel: 'Built-in microphone',
        outputLatencyMs: null, processing: [],
      },
    }
  }
  return supportError
    ? { status: 'error', message: supportError, code: 'unsupported' }
    : { status: 'ready' }
}

export function App() {
  const [state, setState] = useState<TestState>(initialState)
  const [devices, setDevices] = useState<AudioDevices>({ inputs: [], outputs: [] })
  const [input, setInput] = useState<MediaDeviceInfo | null>(null)
  const [output, setOutput] = useState<MediaDeviceInfo | null>(null)
  const operation = useRef<AbortController | null>(null)
  const activeRefresh = useRef<symbol | null>(null)
  const isBusy = state.status === 'permission' || state.status === 'measuring'

  const refreshDevices = useCallback(async () => {
    const id = Symbol()
    activeRefresh.current = id
    try {
      const next = await listAudioDevices()
      if (id === activeRefresh.current) setDevices(next)
    } catch {
      // Enumeration is optional. The user can still test the default route.
    }
  }, [])

  const cancel = useCallback(() => {
    if (!operation.current) return
    operation.current.abort()
    operation.current = null
    setState({ status: 'ready', note: 'Canceled. No audio was saved.' })
  }, [])

  useEffect(() => {
    const initialRefresh = window.setTimeout(refreshDevices, 0)
    const media = navigator.mediaDevices
    media?.addEventListener?.('devicechange', refreshDevices)
    window.addEventListener('pagehide', cancel)
    return () => {
      window.clearTimeout(initialRefresh)
      media?.removeEventListener?.('devicechange', refreshDevices)
      window.removeEventListener('pagehide', cancel)
      activeRefresh.current = null
      operation.current?.abort()
    }
  }, [refreshDevices, cancel])

  function selectDevice(kind: 'input' | 'output', device: MediaDeviceInfo | null) {
    if (kind === 'input') setInput(device)
    else setOutput(device)
    // The previous reading only describes the previous route.
    setState({ status: 'ready' })
  }

  async function start(action: 'test' | 'reveal' | 'pick') {
    if (operation.current || supportError) return
    const controller = new AbortController()
    const { signal } = controller
    operation.current = controller
    const update = (next: TestState) => { if (!signal.aborted) setState(next) }
    update({ status: 'permission', action })

    try {
      if (action === 'pick') {
        const device = await navigator.mediaDevices.selectAudioOutput!()
        if (!signal.aborted) selectDevice('output', device.deviceId === 'default' ? null : device)
      } else if (action === 'reveal') {
        const next = await revealAudioDevices(signal)
        if (signal.aborted) return
        activeRefresh.current = null
        setDevices(next)
        const hasChoices = next.inputs.length > 0 || (canRoute && next.outputs.length > 0)
        update({
          status: 'ready',
          note: hasChoices
            ? 'Choose a device above, then run the test.'
            : 'Your browser only offers the default devices. Change them in system settings.',
        })
      } else {
        const result = await measureLatency({
          signal,
          inputDeviceId: input?.deviceId,
          outputDeviceId: output?.deviceId,
          onCaptureReady: () => update({ status: 'measuring', run: 0 }),
          onRun: (run) => update({ status: 'measuring', run }),
        })
        update({ status: 'result', result })
      }
    } catch (error) {
      if (action === 'pick') {
        const dismissed = error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name)
        update(dismissed ? state : {
          status: 'error',
          code: 'output-unavailable',
          message: 'Could not switch outputs. Choose a listed device or use the system default.',
        })
      } else {
        const { code, message } = mapBrowserError(error)
        update({ status: 'error', code, message })
      }
    } finally {
      if (!signal.aborted) {
        operation.current = null
        if (action === 'test') void refreshDevices()
      }
    }
  }

  const success = state.status === 'result' && state.result.latencyMs !== null
  const buttonLabel = supportError ? 'Audio test unavailable'
    : isBusy ? (state.status === 'permission' && state.action !== 'test' ? 'Cancel' : 'Cancel test')
    : success ? 'Run test again'
    : state.status === 'error' || state.status === 'result' ? 'Try again'
    : 'Run latency test'

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label="Latency Check home">
          <BrandMark />
          <span>Latency Check</span>
        </a>
        <Help />
      </header>

      <main className="main-content">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Measure your audio latency</h1>
          <p>Use speakers at a comfortable volume and keep the room quiet.</p>
        </section>

        <DeviceControls
          devices={devices}
          input={input}
          output={output}
          canRoute={canRoute}
          disabled={isBusy || Boolean(supportError)}
          onInputChange={(device) => selectDevice('input', device)}
          onOutputChange={(device) => selectDevice('output', device)}
          onReveal={() => void start('reveal')}
          onPickOutput={navigator.mediaDevices?.selectAudioOutput ? () => void start('pick') : undefined}
        />

        <div className="measurement-stage">
          <Waveform />
          <MeasurementDisplay state={state} />
        </div>

        <button
          className={`primary-button${isBusy ? ' is-busy' : ''}`}
          type="button"
          onClick={isBusy ? cancel : () => void start('test')}
          disabled={Boolean(supportError)}
        >
          {isBusy ? <StopIcon /> : !supportError && <PlayIcon />}
          <span>{buttonLabel}</span>
        </button>

        {state.status === 'result' && success ? (
          <ResultDetails result={state.result} outputLabel={output?.label || 'System default'} />
        ) : (
          <p className={`measurement-note${state.status === 'error' ? ' error' : ''}`} role="status">
            {state.status === 'error' ? state.message
              : state.status === 'result' ? 'Move the microphone closer to the speaker and try again in a quiet room.'
              : state.status === 'ready' && state.note ? state.note
              : 'Measures the delay from playback to microphone capture.'}
          </p>
        )}
      </main>

      <footer className="app-footer">
        <LockIcon />
        <span>Microphone audio stays in this browser.</span>
      </footer>
    </div>
  )
}
