import type { MeasurementResult } from '../audio/latencyEngine'
import { ChevronIcon } from './Icons'

interface ResultDetailsProps {
  result: MeasurementResult
  outputLabel: string
}

export function ResultDetails({ result, outputLabel }: ResultDetailsProps) {
  return (
    <details
      className="result-details"
      onToggle={({ currentTarget }) => {
        if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>Measurement details <ChevronIcon className="chevron" /></summary>
      <div className="details-body">
        <dl className="readings">
          {result.latenciesMs.map((ms, index) => (
            <div key={index}>
              <dt>Tone {index + 1}</dt>
              {result.acceptedRuns.includes(index) ? (
                <dd>{ms.toFixed(1)} ms</dd>
              ) : (
                <dd className="excluded">Excluded</dd>
              )}
            </div>
          ))}
        </dl>
        <dl className="stats">
          <dt>Spread</dt><dd>{result.spreadMs.toFixed(1)} ms</dd>
          <dt>Sample rate</dt><dd>{result.sampleRate / 1000} kHz</dd>
          <dt>Output</dt><dd>{outputLabel}</dd>
          <dt>Input</dt><dd>{result.inputLabel}</dd>
          {result.processing.length > 0 && (
            <><dt>Processing</dt><dd>{result.processing.join(', ')}</dd></>
          )}
        </dl>
      </div>
    </details>
  )
}
