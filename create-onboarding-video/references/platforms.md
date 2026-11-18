# Platform presets and delivery

Every preset renders at 30 fps. Ask the user when you can't tell which preset fits.

| Preset | Canvas | Pointer | Font when the app has no web font | Length |
|---|---|---|---|---|
| Web, in the app or on a landing page | 1920×1080 | Cursor | The app's own font from its CSS or Tailwind config | 10 to 30 s |
| Web, social | 1080×1920 | Cursor | Same as above | 15 s or less |
| Electron tutorial | 1280×720 | Cursor | `-apple-system`, with Inter as the bundled fallback | up to 45 s |
| iOS, in the app or social | 1080×1920 | Touch dot | SF Pro, if the user supplies the font files, otherwise Inter | 15 to 30 s |
| iOS, App Store App Preview | Apple's resolution for the target device class | Touch dot | Same as above | Apple's current limit |

For an App Store App Preview, read Apple's current App Preview specifications for the device class before you set the canvas, and give the URL you checked in the reply. Do not rely on remembered numbers.

## Rendering

- Iterate with `hf render --quality draft`.
- The delivery file is `hf render --quality delivery --output renders/<slug>.mp4`. It is H.264 at 4:2:0 and plays everywhere.
- For a master that will be edited further, or for colour-heavy UI text that looks fringed, also render one with `--chroma-subsampling 444`. Many players, Firefox among them, cannot decode 4:4:4, so never ship it as the playback file.
- When the same output has to come out of more than one machine, add `--docker`.

## Where the file goes

- **Generic web app:** keep it at `videos/<slug>/renders/<slug>.mp4` and tell the user the path. Copy it into the app's public assets only when the user asks.
- **AgentCanvas (Electron):**
  1. Copy the render to `src/renderer/public/tutorials/<id>.mp4`.
  2. Make a poster at `src/renderer/public/tutorials/<id>.jpg` from the hero beat's result frame, with `hf snapshot --at <seconds>` and then ffmpeg to JPEG.
  3. Register it in `src/renderer/data/tutorials.ts` with `media: { type: 'video', src: '/tutorials/<id>.mp4?v=<N>', posterSrc: '/tutorials/<id>.jpg?v=<N>', durationSec: <N> }`. Read the file's current types first, because they may have changed.
  4. Bump `?v=<N>` on every re-render, because Electron caches video URLs.
  5. The project's other tutorials are 1280×720 at 30 fps.
- **iOS:** keep the file in the video project, and hand App Store files to the user to upload.
