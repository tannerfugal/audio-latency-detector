# Latency Check

A local, Chrome-first web app that estimates speaker-to-microphone acoustic round-trip latency on macOS. Audio is generated, captured, and analyzed entirely in browser memory; nothing is uploaded or saved.

[Try Latency Check online](https://tannerfugal.github.io/audio-latency-detector/)

[![Deploy to GitHub Pages](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml/badge.svg)](https://github.com/tannerfugal/audio-latency-detector/actions/workflows/deploy.yml)

## Run locally

```bash
npm ci
npm run dev
```

Open the displayed `/audio-latency-detector/` localhost URL in current Chrome for macOS. Localhost is treated as a secure context; the hosted version uses HTTPS for microphone and output-device access.

## Get a useful result

1. Use the Mac speakers and microphone, or select the intended devices in the app.
2. Set the speaker volume to a comfortable, clearly audible level.
3. Keep the room quiet and leave the Mac in its normal position.
4. Click **Run latency test** and allow microphone access.
5. Stay quiet while three short chirps play.

The result includes browser buffering, speaker output, travel through the air, microphone input, and audio processing. It is not an isolated Core Audio or audio-interface driver measurement. A strong result means all three detected chirps correlated clearly and agreed within 3 ms; fair results agreed within 8 ms. Low-signal, noisy, clipped, or inconsistent tests ask for another run.

Chrome can offer an output picker on supported versions. If it is unavailable, the app uses the output selected in macOS Control Center or System Settings.

## Privacy

Latency Check has no server component, analytics, accounts, or storage. Microphone samples remain in the current browser tab and are discarded after each measurement.

## Browser support

Current Chrome on macOS is the primary supported environment. Other browsers may not expose the microphone, audio worklet, output routing, or latency APIs needed for a complete measurement.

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
