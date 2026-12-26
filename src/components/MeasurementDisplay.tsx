import type { MeasurementErrorCode, MeasurementResult } from '../audio/latencyEngine'
import { AlertIcon, CheckIcon } from './Icons'

export type TestState =
  | { status: 'ready'; note?: string }
  | { status: 'permission'; action: 'pick' | 'test' | 'reveal' }
  | { status: 'measuring'; run: number }
  | { status: 'error'; code: MeasurementErrorCode; message: string }
  | { status: 'result'; result: MeasurementResult }

const errors: Partial<Record<MeasurementErrorCode, [string, string]>> = {
  'permission-denied': ['Microphone blocked', 'Allow mic access'],
  'no-input': ['No microphone', 'Select another input'],
  'device-lost': ['Audio interrupted', 'Check your devices'],
  'output-unavailable': ['Output unavailable', 'Select another output'],
  'too-noisy': ['Too much noise', 'Try a quieter room'],
  'clipping': ['Audio clipping', 'Lower the volume'],
  'weak-signal': ['Signal too quiet', 'Check speaker volume'],
  'no-match': ['No tone detected', 'Check your speakers'],
  'unsupported': ['Test unavailable', 'Check browser support'],
}

function displayContent(state: TestState) {
  switch (state.status) {
    case 'permission':
      return state.action === 'pick'
        ? { value: 'Output', label: 'Choose a speaker', detail: 'Check your browser prompt' }
        : { value: 'Starting', label: 'Microphone access', detail: 'Allow access if prompted' }
    case 'measuring':
      return state.run === 0
        ? { value: 'Listening', label: 'Checking room noise', detail: 'Keep the room quiet' }
        : { value: state.run, unit: 'of 3', label: 'Measuring latency', detail: 'Keep the room quiet' }
    case 'error': {
      const [label, detail] = errors[state.code] ?? ['Test interrupted', 'Try again']
      return { value: null, label, detail }
    }
    case 'result': {
      const { confidence, latencyMs, consistentRuns } = state.result
      if (latencyMs === null) {
        return { value: null, label: 'No reliable match', detail: 'Check volume and retry' }
      }
      return {
        value: Math.round(latencyMs),
        unit: 'ms',
        label: 'Round-trip latency',
        detail: `${confidence === 'strong' ? 'Strong' : 'Fair'} · ${consistentRuns} of 3 agree`,
      }
    }
    case 'ready':
      return { value: 'Ready', label: 'Round-trip latency', detail: '3 tones · About 3 seconds' }
  }
}

export function MeasurementDisplay({ state }: { state: TestState }) {
  const content = displayContent(state)
  const error = content.value === null
  const active = state.status === 'permission' || state.status === 'measuring'
  const run = state.status === 'measuring' ? state.run : 0

  return (
    <div
      className={`measurement-orbit${active ? ' is-active' : ''}${error ? ' is-error' : ''}`}
      data-run={run}
      role="status"
      aria-atomic="true"
    >
      <div className="measurement-core">
        <div className={`measurement-value${typeof content.value === 'string' ? ' is-word' : ''}`}>
          {error ? <AlertIcon /> : content.value}
          {content.unit && <span> {content.unit}</span>}
        </div>
        <div className="measurement-label">{content.label}</div>
        <div className="measurement-detail">
          {state.status === 'result' && !error && <CheckIcon />}
          <span>{content.detail}</span>
        </div>
      </div>
    </div>
  )
}
