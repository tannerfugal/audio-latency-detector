# Latency Check

A browser-based tool for estimating speaker-to-microphone round-trip latency on desktop and mobile devices. The browser generates, captures and analyzes the audio in memory. No recordings are uploaded or saved.

[Try Latency Check online](https://tannerfugal.github.io/audio-latency-detector/)

[![Deploy to GitHub Pages](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml/badge.svg)](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml)

## Run locally

Use a current Node.js LTS release (22.18 or newer) with npm.

```bash
npm ci
npm run dev
```

Open the displayed `/audio-latency-detector/` localhost URL in a current browser. Localhost is treated as a secure context; the hosted version uses HTTPS for microphone and output-device access.

## Get a useful result

1. Disconnect headphones and set the speaker volume to a comfortable, clearly audible level.
2. Position the microphone where you want to measure. Keep this position fixed when comparing devices.
3. Choose the input and output if needed. **Allow mic to show devices** briefly opens the microphone to list devices without playing a tone. If output selection is unavailable, choose the speakers in system settings.
4. Click **Run latency test** and allow microphone access. Keep the tab visible and the room quiet while three short tones play.
5. Open **Measurement details** for the individual readings, timing spread, sample rate and any processing the browser reports as enabled.

**Cancel test** stops the measurement. If a browser permission prompt stays open, dismiss it. A stream granted after cancellation is immediately stopped.

## Interpreting results

The **5–500 ms** measurement includes browser buffering, operating-system audio, speaker output, sound travel, microphone input and audio processing. It cannot isolate a driver or interface. A strong reflection can dominate the direct sound, so repeatability alone does not establish absolute accuracy.

The main reading is the median of the accepted tones, rounded to whole milliseconds. The details show each accepted reading to a tenth of a millisecond. Spread is the difference between the fastest and slowest accepted readings.

| Rating | Meaning |
| --- | --- |
| Strong | All three tones match clearly and agree within 3 ms. |
| Fair | Two or three usable tones agree within 8 ms. With two readings, their midpoint is shown and the unused tone is marked **Excluded**. |
| Retry | No reliable estimate. Check the selected devices, volume and room noise. |

The app schedules three 80 ms sweeps with unequal spacing so a late arrival is less likely to match the next tone. An AudioWorklet captures a bounded sample window on the playback clock. FFT-based normalized cross-correlation checks both signal polarities and looks slightly beyond the measurement limits to reject out-of-range peaks. Each match must stand out above the surrounding correlation levels.

## Privacy

Latency Check has no server component, analytics, accounts, or storage. Microphone samples remain in the current browser tab and are discarded after each measurement.

## Browser support

The core test checks for microphone capture, Web Audio and AudioWorklet support. Browsers with `AudioContext.setSinkId` can route to visible output devices. A browser-provided picker is also offered where available.

| Platform | Expected support | Notes |
| --- | --- | --- |
| Windows, macOS, Linux | Current Chrome or Edge recommended; current Firefox and Safari should run the core test | Output-device selection is browser-dependent; the system default is always supported. |
| Android | Current Chrome or another current Chromium browser, best effort | Uses the system audio route. Built-in processing may affect the tone or result. |
| iPhone and iPad | Current Safari, best effort | Turn off silent mode and use the system audio route. Other iOS browsers may share the same platform audio limitations. |

The page must be loaded over HTTPS or localhost and must be allowed to use the microphone. Embedded or in-app browsers can omit required Web Audio or permission features. Mobile operating systems may keep echo cancellation, noise suppression, automatic gain control, or speaker routing under system control even when the app requests raw capture. When that prevents a reliable match, the app asks for another run rather than presenting a misleading latency.

## Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

Tests exercise synthetic signals and the production worklet using simulated audio blocks. For a physical check, repeat a measurement with fixed speaker and microphone positions, confirm that canceling releases the microphone, then try a quiet or disconnected speaker and check that the app requests a retry.

## Deployment

Pushes to `main` run the same automated checks, build the production app, and deploy `dist/` to GitHub Pages through the workflow in `.github/workflows/deploy.yml`.

## License

[MIT](LICENSE)
