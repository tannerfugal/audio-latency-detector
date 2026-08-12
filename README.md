# Latency Check

A browser-based web app that estimates speaker-to-microphone acoustic round-trip latency on desktop and mobile devices. Audio is generated, captured, and analyzed entirely in browser memory; nothing is uploaded or saved.

[Try Latency Check online](https://tannerfugal.github.io/audio-latency-detector/)

[![Deploy to GitHub Pages](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml/badge.svg)](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml)

## Run locally

```bash
npm ci
npm run dev
```

Open the displayed `/audio-latency-detector/` localhost URL in a current browser. Localhost is treated as a secure context; the hosted version uses HTTPS for microphone and output-device access.

## Get a useful result

1. Use the device's built-in speakers and microphone, or select the intended devices in the app when supported.
2. Set the speaker volume to a comfortable, clearly audible level.
3. Disconnect headphones, keep the room quiet, and leave the device in its normal position.
4. Click **Run latency test** and allow microphone access.
5. Stay quiet while three short chirps play.

The result includes browser buffering, operating-system audio, speaker output, travel through the air, microphone input, and audio processing. It is not an isolated audio driver or interface measurement. A strong result means all three detected chirps correlated clearly and agreed within 3 ms; fair results agreed within 8 ms. Low-signal, noisy, clipped, or inconsistent tests ask for another run.

Some Chromium-based browsers can offer an output picker. If it is unavailable, the app uses the output selected in the operating system or browser.

## Privacy

Latency Check has no server component, analytics, accounts, or storage. Microphone samples remain in the current browser tab and are discarded after each measurement.

## Browser support

The core test uses standard, feature-detected browser APIs rather than operating-system detection:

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

## Deployment

Pushes to `main` run the same automated checks, build the production app, and deploy `dist/` to GitHub Pages through the workflow in `.github/workflows/deploy.yml`.

## License

[MIT](LICENSE)
