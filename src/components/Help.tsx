import { useRef } from 'react'
import { CloseIcon, HelpIcon } from './Icons'

export function Help() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button className="help-button" type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <HelpIcon /> How it works
      </button>
      <dialog ref={dialog} aria-labelledby="help-heading">
        <div className="dialog-header">
          <h2 id="help-heading">How it works</h2>
          <button type="button" aria-label="Close help" onClick={() => dialog.current?.close()}>
            <CloseIcon />
          </button>
        </div>
        <div className="help-body">
          <p>
            Your speakers play three short tones. The browser checks when each one reaches
            your microphone. It can measure delays from 5 to 500 milliseconds.
          </p>
          <h3>Before you start</h3>
          <p>
            Disconnect headphones. Place the microphone where you want to measure and
            allow access when prompted. If you can’t select an output here, choose your
            speakers in system settings.
          </p>
          <h3>Reading the result</h3>
          <p>
            The round trip includes your browser, operating system, speakers, sound travel
            and microphone. Reflections and audio processing can affect the reading.
          </p>
          <p>
            <strong>Strong</strong> means three clear readings agree within 3 ms.
            <strong> Fair</strong> means at least two usable readings agree within 8 ms.
            The result is their median. Measurement details show any excluded tone.
          </p>
        </div>
      </dialog>
    </>
  )
}
