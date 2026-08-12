# Latency Check

A local, Chrome-first web app that estimates speaker-to-microphone acoustic round-trip latency on macOS. Audio is generated, captured, and analyzed entirely in browser memory; nothing is uploaded or saved.

## Run locally

```bash
npm install
npm run dev
```

Open the localhost URL in current Chrome for macOS. Localhost is treated as a secure context; any hosted deployment must use HTTPS for microphone and output-device access.

## Get a useful result

1. Use the Mac speakers and microphone, or select the intended devices in the app.
2. Set the speaker volume to a comfortable, clearly audible level.
3. Keep the room quiet and leave the Mac in its normal position.
4. Click **Run latency test** and allow microphone access.
5. Stay quiet while three short chirps play.

The result includes browser buffering, speaker output, travel through the air, microphone input, and audio processing. It is not an isolated Core Audio or audio-interface driver measurement. A strong result means all three detected chirps correlated clearly and agreed within 3 ms; fair results agreed within 8 ms. Low-signal, noisy, clipped, or inconsistent tests ask for another run.

Chrome can offer an output picker on supported versions. If it is unavailable, the app uses the output selected in macOS Control Center or System Settings.

## Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
