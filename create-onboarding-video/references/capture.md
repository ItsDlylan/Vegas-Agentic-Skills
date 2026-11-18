# Capturing stills

Every beat is built from real screenshots of the app, never from a description. For each screen, capture 2 to 4 states: resting, mid-interaction (button pressed, sheet halfway open), result, and an optional variant such as empty versus filled.

Capture at 2x device scale or higher, because each piece is shown at 1.6 to 2 times its real size. Never upscale a still. Save stills as `assets/stills/<screen>/<NN>-<state>.png` in the video project, and note the viewport and scale each one was captured at in `SPEC.md`.

Let the user supply stills when they have them, and ask for them by screen and state for each beat. Otherwise capture them yourself as follows.

## Web

Use `agent-browser` with its own named session. Inside AgentCanvas, use `/agent-canvas-agent-browser` and its tile discovery instead. Never run `agent-browser close --all`.

```bash
S="--session onboard-$$"
agent-browser $S set viewport 1440 900 2          # 2x device scale
agent-browser $S set media dark                   # only when the video is in dark mode
agent-browser $S open http://localhost:3000/cards
agent-browser $S screenshot assets/stills/search/01-resting.png
agent-browser $S snapshot                         # read the real labels before acting
agent-browser $S fill @e7 "Charizard"
agent-browser $S screenshot assets/stills/search/02-typed.png
agent-browser $S wait --text "First Edition Charizard"
agent-browser $S screenshot assets/stills/search/03-result.png
```

In zsh, a flag held in a variable does not split into words. Write the flags out on each command, or use `${=S}`.

Sign in with the project's demo or seed account. Use data that reads well on camera, with real names and plausible values, and never a customer's real data.

For a public marketing page, `hf capture <url> --json --skip-vision` builds a HyperFrames project from the live page. Treat `ok: false` or a `BLOCKED.md` file as a hard stop.

## Electron

Pick the first option that works:

1. **The user supplies screenshots.** This is the default.
2. **Chrome DevTools Protocol.** Electron apps accept Chromium's `--remote-debugging-port` switch when the app does not block it. Start the app with it (`/Applications/<App>.app/Contents/MacOS/<App> --remote-debugging-port=9333`, or the dev script with the switch passed through), then drive the renderer like a web page with `agent-browser --cdp 9333 ...`. Confirm the target with `curl -s http://127.0.0.1:9333/json/list` before acting.
3. **macOS screenshot.** Run `screencapture -i -o <file>.png` and let the user drag the region, or press Space to pick a window. On a Retina display, the file is already 2x.

Electron tutorials are usually watched on macOS, so keep the native window chrome only when the beat needs it to place the feature.

## iOS

Take every iOS still from the Simulator, never from a real device, because a device shows a changing status bar and Dynamic Island artefacts.

```bash
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl ui booted appearance dark            # only when the video is in dark mode
xcrun simctl io booted screenshot --type=png assets/stills/checkout/01-resting.png
xcrun simctl status_bar booted clear              # when you are done
```

Simulator screenshots come out at the device's native resolution (3x on current iPhones). Move the app between states yourself, through the user's UI tests, or by asking the user to tap through while you capture.
