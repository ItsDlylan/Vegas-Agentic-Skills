---
name: create-onboarding-video
description: Make a short onboarding or feature video for a web, Electron or iOS app from real screenshots of that app, rendered with HyperFrames (HTML and GSAP scenes seeked frame by frame in headless Chrome, encoded with ffmpeg). Each beat crops one piece of the real UI and shows it change state, led by a cursor or touch dot, under a caption at the top. Use when the user asks for an onboarding video, feature demo clip, in-app tutorial video, App Store preview, walkthrough or feature reel of an app, for any platform. Never uses Remotion.
---

# Create onboarding video

One video shows one feature working: 2 to 5 beats, usually 10 to 30 seconds, captions and no voice unless the user asks for one. Each beat crops a piece of the real UI out of a screenshot and shows it change state: a toggle flips, a value types in, a row appears, a panel opens. If the user lists several unrelated features, propose one video each.

This skill sits on top of the HyperFrames plugin. HyperFrames owns the project format, the render, the motion rules and the review. This skill owns the app screenshots, the cursor and touch dot, the captions, the platform presets and where the finished file goes.

Never use Remotion. The user removed it from this machine on 2026-11-18.

## Setup

1. Find the plugin: `ls -d ~/.claude/plugins/cache/hyperframes/hyperframes/*/` and take the newest version folder as `<PLUGIN_ROOT>`. If there is none, stop and ask the user to run `claude plugin marketplace add heygen-com/hyperframes` and `claude plugin install hyperframes@hyperframes`.
2. Run every HyperFrames command from the video project folder as `node <PLUGIN_ROOT>/skills/hyperframes/scripts/plugin-cli.mjs <command>`, never as bare `npx hyperframes` (`<PLUGIN_ROOT>/skills/hyperframes/references/plugin-installation.md` explains why). Below, `hf <command>` means that.
3. Read `<PLUGIN_ROOT>/skills/hyperframes/SKILL.md` (the render contract), then from its `references/`: `types/launch.md`, `motion.md`, `look.md`, `spec.md`, `storyboard.md`, `review.md` and `captions.md`. Then this skill's [onboarding rules](references/onboarding-rules.md), [capturing stills](references/capture.md) and [platform presets and delivery](references/platforms.md).
4. Where this skill and HyperFrames disagree, HyperFrames wins except on the points `onboarding-rules.md` marks as overrides.

## The run

1. **Intake.** Ask with `AskUserQuestion` for whatever the request and the code don't already answer:
   - the feature, and the one result on screen that proves it works;
   - where the video plays, which picks the preset in `platforms.md`;
   - the design input: the app's design tokens or `DESIGN.md`, a brand book, or a video the user likes. Get at least one. Without outside input, both Opus 5.5 and Fable 5.2 fall back on a house style, and a written design reference removed it in every test;
   - light or dark mode, and which account or data the screens should show.
2. **Stills.** Capture 2 to 4 states per screen at 2x scale or more, following `capture.md`. Never draw UI from a description.
3. **Project.** `hf init <dir> --skip-skills --skill=hyperframes`, with `<dir>` at `<app repo>/videos/<feature-slug>/` unless the repo already keeps videos elsewhere. Set the canvas from the preset. Put stills in `assets/stills/<screen>/`. Write `SPEC.md` as HyperFrames `spec.md` describes, and seed its BANNED line from `onboarding-rules.md`.
4. **Storyboard.** Pose each beat's key moment with the real crops, captions and fonts, snapshot them and write the board as HyperFrames `storyboard.md` describes. Start the preview, give the user its URL, and stop for their go. Skip the stop only when the user asked for no stops.
5. **Scenes.** One sub-composition per beat, written to the HyperFrames contract and `onboarding-rules.md`. Search the registry (`/hyperframes:hyperframes-registry`) before hand-building a transition or caption style.
6. **Check and review.**
   - Run `hf check --json` and fix every error.
   - Run `hf snapshot --review`.
   - Start a fresh reviewer subagent, which is never the author. Give it only `STORYBOARD.md`, the three sheets and the reviewer checklist in `onboarding-rules.md`, and ask for ranked P0 and P1 lines.
   - Fix them, and snapshot only what changed.
   - Stop after three review rounds unless a P0 is still open. Write `REVIEW.md`.
7. **Render and deliver.** When the user approves the preview, or asked for the file or for no stops, render and deliver as `platforms.md` says for the preset.

## Models

These choices come from the 2026-11-18 research in `~/Downloads/motion-graphics-model-research.md`.

- Opus 5.5 writes the scenes. It is the only Claude model measured on HTML and GSAP video, and it ranked first on Artificial Analysis's Code2Video-AA as of 2026-10-26. Use high or xhigh effort, never max. At max effort, both Opus 5.5 and Fable 5.2 spent their whole output budget on thinking and returned nothing.
- The reviewer is a separate subagent, because agents grading their own design work praise it. Use Opus 5.5 (`model: 'opus'`) by default. Fable 5.2 reads frames better when it has no tools, but it costs twice as much, so use it only when the user asks.
- Neither model takes video as input, so review works from snapshot sheets and single frames. Keep every tile on a sheet at least 200 px, and keep a sheet within 2,576 px on its long edge, or the API downscales it.

## Done when

- `hf check --json` reports no errors, and `REVIEW.md` explains each warning you kept.
- Every beat frame shows a real piece of the app changing state, and the reviewer's last pass has no P0.
- The MP4 is where `platforms.md` puts it for the preset. The reply gives its path, its length, the preview URL and the short form of `REVIEW.md`.
