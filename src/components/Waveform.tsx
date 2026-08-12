export function Waveform() {
  return (
    <svg className="waveform" viewBox="0 0 1200 74" preserveAspectRatio="none" aria-hidden="true">
      <path className="waveform-line" d="M0 37H1200" />
      <path
        className="waveform-pulse waveform-pulse-left"
        d="M270 37h25l7-3 5 7 5-15 6 25 6-39 6 51 7-42 6 31 6-21 6 13 7-7h40"
      />
      <path
        className="waveform-pulse waveform-pulse-right"
        d="M790 37h35l7-4 6 9 6-17 6 29 6-41 7 50 6-38 6 27 7-18 6 10 7-7h30"
      />
    </svg>
  )
}
