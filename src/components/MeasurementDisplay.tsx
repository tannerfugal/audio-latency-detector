import type { Confidence } from '../audio/dsp'
import { AlertIcon, CheckIcon } from './Icons'

export type DisplayStatus = 'ready' | 'permission' | 'measuring' | 'result' | 'error'

interface MeasurementDisplayProps {
  status: DisplayStatus
  run: number
  latencyMs: number | null
  confidence: Confidence | null
  consistentRuns: number
  errorMessage: string
}

function displayContent(
  status: DisplayStatus,
  run: number,
  latencyMs: number | null,
  confidence: Confidence | null,
  consistentRuns: number,
  errorMessage: string,
) {
  if (status === 'permission') {
    return { value: 'Allow', unit: '', label: 'Microphone access', detail: 'Your browser will ask for permission' }
  }
  if (status === 'measuring') {
    return { value: `${run}`, unit: 'of 3', label: 'Listening for the test tone', detail: 'Keep the room quiet' }
  }
  if (status === 'error') {
    return { value: '!', unit: '', label: 'Test needs attention', detail: errorMessage }
  }
  if (status === 'result' && confidence === 'retry') {
    return { value: '—', unit: '', label: 'Result needs another pass', detail: 'The three runs did not agree' }
  }
  if (status === 'result' && latencyMs !== null) {
    return {
      value: `${Math.round(latencyMs)}`,
      unit: 'ms',
      label: 'Round-trip latency',
      detail:
        confidence === 'strong'
          ? 'Strong signal · 3 runs agree'
          : `Fair signal · ${consistentRuns} of 3 runs agree`,
    }
  }
  return { value: 'Ready', unit: '', label: 'Round-trip latency', detail: 'Three quick tones · About 3 seconds' }
}

export function MeasurementDisplay({
  status,
  run,
  latencyMs,
  confidence,
  consistentRuns,
  errorMessage,
}: MeasurementDisplayProps) {
  const content = displayContent(status, run, latencyMs, confidence, consistentRuns, errorMessage)
  const isActive = status === 'permission' || status === 'measuring'
  const isError = status === 'error' || confidence === 'retry'
  const isSuccess = status === 'result' && confidence !== 'retry'

  return (
    <div className={`measurement-orbit ${isActive ? 'is-active' : ''} ${isError ? 'is-error' : ''}`}>
      <div className="measurement-core">
        <div className={`measurement-value ${content.value === 'Ready' ? 'is-word' : ''}`}>
          {content.value}
          {content.unit ? <span>{content.unit}</span> : null}
        </div>
        <div className="measurement-label">{content.label}</div>
        <div className="measurement-detail">
          {isSuccess ? <CheckIcon /> : null}
          {isError ? <AlertIcon /> : null}
          <span>{content.detail}</span>
        </div>
      </div>
    </div>
  )
}
