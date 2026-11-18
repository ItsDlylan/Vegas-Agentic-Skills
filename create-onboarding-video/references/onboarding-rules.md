# Onboarding rules on top of HyperFrames

These rules add to HyperFrames' `types/launch.md`, `motion.md` and `look.md`. Two of them are marked **Override**. Everywhere else, HyperFrames wins where the two disagree.

## What a beat shows

- Each beat shows one piece of real UI doing one thing: a toggle flips, text types in, a row appears, a panel opens, a chart fills. A pan or zoom over a screenshot that does not change is not a beat (`launch.md`).
- Crop the piece out of the still. Use a sized wrapper with `overflow: hidden` around an `<img>` positioned with `object-position`, or use `clip-path: inset(... round <radius>)`. Show the piece at 1.6 to 2 times its real size, and keep text at least 26 px at 1080p after scaling. That is why stills are captured at 2x or more.
- To show the change between two states, crossfade or wipe from the resting still to the result still inside the crop. When the motion needs more, rebuild only the small moving part (a toggle knob, a typed value, a new row) in HTML over the still. Match the app's colours, corner radius and font exactly.
- Keep the real labels, values and state. Never invent a control, a number or a screen. A screen you could not capture gets a labelled placeholder ("Screenshot: Settings, Notifications"), and the reply says so.
- Each beat runs in three steps (`launch.md`). First establish enough of the window to place the feature, then push into the piece, then carry the result back into place or pull out.
- One beat is the hero beat, the one that delivers the feature's promise. Hold 0.3 to 0.75 s before its payoff and at least 1 s on the result.

## Cursor (web and Electron)

**Override of `launch.md`'s "enters from off-screen".** The user's rule:

- The cursor fades in at the focal point of the current piece. It never enters from off-frame.
- Each hop is one straight, decelerating move (`power3.out` or `expo.out`), taking 0.4 to 0.7 s depending on the distance. Never curve a hop or give it a midpoint.
- Across several clicks on the same UI, the cursor stays visible and moves from target to target. When the beat moves to a different UI, it fades out and fades in again at the new focal point.
- The cursor is 4 to 7% of the frame height. The click causes the UI change on the same frame. On a press, the cursor scales to 0.92 and back over about 0.25 s.
- No click ring or ripple by default, because HyperFrames lists click rings as a sign of generated motion. Add a small one only if the user says the clicks are hard to follow.
- A beat that only shows a result (data landing, a value updating) has no cursor.

The cursor is a child inside a clip, so GSAP never tweens the `.clip` itself (contract rule 5), and it carries no CSS `transform` (rule 6):

```html
<div id="b2-cursor-clip" class="clip" data-start="0" data-duration="6" data-layout-ignore>
  <svg id="b2-cursor" width="54" height="63" viewBox="0 0 36 42" style="position:absolute;left:0;top:0;opacity:0">
    <path d="M2 2 L2 32 L10 24 L15 36 L20 33 L15 22 L26 22 Z"
          fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"
          style="filter: drop-shadow(0 3px 6px rgba(0,0,0,.35))"/>
  </svg>
</div>
<script>
  // positions are the arrow tip in canvas pixels; the set() at 0 is the baseline every seek returns to
  tl.set("#b2-cursor", { x: 960, y: 540, opacity: 0, scale: 1, transformOrigin: "0 0" }, 0)
    .to("#b2-cursor", { opacity: 1, duration: 0.25, ease: "power2.out" }, 0.4)
    .to("#b2-cursor", { x: 1210, y: 610, duration: 0.55, ease: "power3.out" }, 0.7)
    .to("#b2-cursor", { scale: 0.92, duration: 0.1, ease: "power2.in", yoyo: true, repeat: 1 }, 1.25);
</script>
```

Give one element several tweens through a `set()` baseline followed by `to()` calls, as above. Several `fromTo()` calls on the same element fail `check` with `gsap_repeated_fromto_without_baseline`.

## Touch dot (iOS)

- A disc of about 88 px on a 1080-wide canvas, white at roughly 55% opacity, with a soft shadow and a faint inner outline. Treat the size as a value to test, because no source measured it.
- It follows the same motion rules as the cursor: it fades in at the focal point and makes straight hops. A tap compresses it from 1 to 0.78 and back, and the UI changes on the same frame.
- A swipe drags the disc along the swipe while the content moves with it. Skip the expanding ring by default.

## Captions

- **Override.** One caption band at the top, in the same position for the whole video and inside the 80% title-safe box. Captions never sit below the UI piece.
- Each caption is one line of at most 42 characters that says what the viewer gains, in the app's own voice. Hold a caption at least 0.5 s plus 0.3 s per word, and hold the last one at least 2 s. Never exceed 20 characters per second.
- A caption enters with its beat: it rises about 24 px and fades in over 0.5 to 0.7 s with `expo.out`. When two beats share exactly the same caption text, it stays still across the cut. When the text changes, the old caption exits with `power3.in` 40 to 50% faster than it entered, and the new one enters.
- Use the app's own font through `@font-face` from `assets/fonts/`, or the closest bundled font (Inter) when the file is not available. Use 48 to 64 px at 1080p and never less than HyperFrames' floor. Mark emphasis with one heavier word, never italics.

## Transitions between beats

- Each transition has a cause on screen. A click's rebound match-cuts to the next screen, the panel that opens becomes the next beat's frame, or the camera pushes into the control the next beat uses.
- Use 3 to 5 kinds of transition in a video, never the same crossfade everywhere. Never fade to black between beats, because that reads as a new chapter.

## Easing and timing

These values come from HyperFrames `motion.md`. Each reason is stated so you know when it applies.

- Arrivals use long-tailed ease-outs (`expo.out`, `power4.out`) so things land softly. Camera moves use `power2.inOut`. Exits accelerate with `power3.in`.
- Exits run 40 to 50% shorter than entrances, so the next beat arrives sooner. The next element starts when the previous one is 30 to 50% done.
- Words stagger 60 to 120 ms apart and list rows 40 to 80 ms, so the eye can follow the order. A fast move takes 0.3 to 0.6 s.
- Never use one `power2.out` at 0.5 s on everything. It is GSAP's own skill default, and HyperFrames names it the generated-looking default.
- Author every motion in GSAP. CSS `transition` and `animation` do not follow the seeked timeline, so they render wrong.

## Ground and look

- Take the look from the outside input: the design spec, the brand, or the reference video. From a reference, take its grammar (shot lengths, title entrances, transitions, palette roles, type scale), never its content.
- Before you animate, write the look plan in `SPEC.md`: palette roles, type scale and shot lengths. Compare it with what you would produce for any app with no input, and change the parts that match. This is the method of Anthropic's frontend-design skill.
- The ground behind the piece uses the app's own surface colours. Use no gradient blobs, glows or drifting lights unless the brand itself uses them.

## Banned by default

Seed `SPEC.md`'s BANNED line with these items, and add every default the review finds:

- cream or off-white backgrounds;
- italic accent words in headlines;
- numbered "01, 02, 03" labels;
- monospace labels;
- pill buttons the app does not have;
- glowing headlines;
- soft gradient blobs;
- every element fading and sliding up on the same curve;
- breathing, floating or pulsing loops on UI or titles;
- titles that keep moving after they land;
- a slow creeping scale;
- bounce on UI;
- click rings;
- fade to black between beats;
- UI tilted in 3D;
- a small window on an empty canvas;
- a title over a dimmed full screenshot;
- a feature list shown as three cards;
- typing into a prompt box as the opening shot.

## Reviewer checklist

Give the reviewer subagent `STORYBOARD.md`, the three sheets from `hf snapshot --review` and this list. Ask for one line per problem in the form `t=4.2s · where · problem → exact change · what stays`, ranked P0 (breaks the read) and P1 (weakens it).

- Does each beat show the real UI changing state? A pan over an unchanged still is a P0.
- Is any label, value or control on screen that is not in the stills? That is a P0.
- Is each caption one line of at most 42 characters, readable on the 360 px phone sheet, and held long enough to read?
- Is the text in every crop at least 26 px at 1080p?
- Does the cursor or touch dot fade in at the focal point, move in straight hops, and press on the same frame the UI changes?
- Do any texts collide at the middle frames of a move, and not only where it lands?
- Which banned defaults are on screen?
- Does the hero beat land, with its result held long enough to read?
