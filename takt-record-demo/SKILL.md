---
name: takt-record-demo
description: Makes a scripted product demo video in Takt from screen recordings of the running web or Electron app and generated animated scenes (title, points, flow diagram, big number, still, custom HTML), narrated in the user's saved Takt voice, with camera zooms and optional music. Use when the user asks for a demo, product demo, feature tour, launch or promo video, investor demo, client video, "record for client", or a takt-record video "in my voice". It shows the product as it is, with no before and after. For a video that proves a PR works, with before and after and checks, use takt-record.
---

# Takt record, scripted demo

A demo is one script played in order: generated scenes that explain, and screen scenes that show the real app. You
write `demo.json`. The script speaks it, records the app with takt-record's recorder, lays everything out in a Takt
project of its own and renders it. Read `~/.claude/skills/takt-record/SKILL.md` for targets, actions and checks, and
for "Not a website" when the app is Electron.

```bash
D=~/.claude/skills/takt-record-demo/scripts/demo.mjs
node $D plan demo.json         # the running order, every line, an estimated length
node $D rehearse demo.json     # play the screen scenes fast, no recording
node $D voice demo.json        # speak the lines that changed; lists words that were not heard
node $D run demo.json          # voice, record, lay out in Takt, render, check the video
node $D lay demo.json          # lay the last recording out again and render it, without recording
```

Run it from the product's repo, which decides the folder the video goes in.

## Steps, in order

1. **Agree on the message.** Who watches it, the one thing they should remember, and what they should do next. Take
   these from the request when it says them; ask when it doesn't. Read the product's code, docs and brand colours. A
   number or a claim goes in only when you can point to where it comes from.
2. **Explore the app off camera** and pick the path that shows the message with the fewest clicks. Set up data worth
   looking at: real-looking names and full lists, no "test test", no private data. A terminal's
   prompt shows a user and computer name: change the prompt first. `redact` blurs what must not show.
3. **Write `demo.json`** in a folder that will last (the repo's `demos/`, or where the user keeps videos), not in a
   temporary one: `lay` and the next edit need it. Start from `references/example-demo.json`.
4. **Show the user `plan`** before you record, unless they asked for the finished video in one go. Changing a line
   here costs nothing.
5. **Write a reset script** that undoes what the demo does in the app (`references/example-reset.sh`). Run it before
   every rehearsal and before the run: a rehearsal leaves its data behind.
6. **Rehearse** until every check passes for the right reason, then reset.
7. **`voice`**, then read what was not heard. A homophone or a name is fine. A missing word is not: Takt's voice
   sometimes drops the last word of a clause. Reword the line or give that beat a `"seed": 2`, and run `voice` again.
8. **`run`**. If a step or a check fails on camera, it stops before Takt. A demo never shows a failure.
   If Takt could not be reached after the recording, `lay` picks that recording up; there is no need to record again.
9. **Look before you report.** Read the "Every scene" picture: text cut off, a graphic over the thing it names, a zoom
   that hides what matters, a half-loaded page. Read the last frame. Fix `demo.json`, then use `lay` when only
   graphics, zooms, colours or music changed, `run` when a line, its order or the app's steps did.
10. **Report** the video's path, its length, and the Takt project's name.

## Writing the script

- **Order:** say what the viewer can now do, show it, explain only what the screen can't show, end on the next step.
  A demo that opens on the product working can start with a screen scene.
- **Screen scenes carry it.** About two thirds of the time is the real app. A generated scene earns its place by
  showing something the app can't: how parts connect, a measured number, a list of what else it does. Two in a row is
  a slide deck.
- **Length:** 45 to 120 seconds. One idea a scene, one line a beat, under 25 words a line.
- **Lines** are in the present tense and the viewer's own words: "Choose Note. It opens where you dropped the line."
  No branch, PR, ticket or field names.
- **On-screen words** are fewer than the spoken ones and never a transcript of them. Run them past `deslop-copy`.
- **Tie pictures to words** with `at`, a phrase of the line: an item comes in, or a click lands, as it is said.
- **End** on a scene that tells the viewer where to find it or what to do.

## demo.json

| Field | What it is |
|---|---|
| `title` | what the demo is about; names the Takt project unless `project` does |
| `voice` | a voice saved in Takt (`"me"` when left out), or `{ "say": "Samantha" }` for a macOS voice |
| `theme` | `background`, `text`, `muted`, `accent`: the product's colours |
| `app` | takt-record's `url` (or `cdp` and `page`), `setup`, `hide`, `redact`, `viewport`, `insecure` |
| `music` | a file the user has the rights to, or `{ "file": "...", "gainDb": -20 }`; it repeats to fill the video |
| `frame` | `"dusk"`, `"mist"`, `"ink"` or `"sand"`: the recording sits on that background with rounded corners |
| `camera` | `"follow"`: Takt zooms after the clicks and typing by itself; else only the beats with `zoom` move |
| `captions` | `true` burns captions in |
| `formats` | Takt's export shapes, such as `["youtube", "vertical"]`; one file each |
| `scenes` | the scenes, in the order they play |

**A screen scene:** `{ "screen": "its name", "beats": [...] }`. A beat has takt-record's `say`, `do`, `check` and
`holdMs`, and also:

- `zoom`: the camera goes to each thing the beat touches, in order: every click, hover and field as the cursor gets
  there, then what the checks found. A number (1.25 to 2.2) sets how close. It pans between shots close in time and
  goes wide before the page scrolls or changes. Leave the beat that opens a page wide, so the viewer sees where they
  are, and zoom on the next one.
- `{ "look": "text=Staff", "at": "on Staff" }` in `do` points the camera at something without moving the cursor, as that
  phrase is said (`"scale"` sets how close). Use it when the thing to read is not what was clicked. With a `look`, the
  checks no longer aim the camera, so they can be about anything.
- After `run`, read the camera list it prints (time, how close, at what) against the lines, and look at each zoom in the
  "Every scene" picture: what the line names is in the frame and readable. "Too wide to zoom on" means the target is as
  wide as the page: `look` at something smaller.
- `show`: Takt graphics over the recording: `[{ "kind": "callout", "title": "Shipping charged once", "at": "shipping once" }]`.
  Kinds: `callout`, `keyword`, `name-tag`, `stat`, `badge`, `code`, `terminal`, `bars`, `versus`, `receipt`, `split`,
  `trend`, with the fields of Takt's `storyboard_graphic_add`.
- `check` proves the app did it. Checks draw nothing in a demo. Give every beat that changes something one.

**A generated scene:** `{ "graphic": kind, "say": "...", ... }`. Without `say`, `holdMs` is how long it stays.

| `graphic` | Fields | For |
|---|---|---|
| `title` | `title`, `subtitle`, `logo` | opening |
| `points` | `heading`, `items` (up to 6) | what else it does |
| `flow` | `items` (up to 5, each `text` and `detail`), `heading` | how parts connect, with arrows drawn between |
| `stat` | `value`, `label`, `prefix`, `suffix`, `from` | one sourced number, counted up |
| `image` | `image`, `caption` | a still: a printed label, a phone screen |
| `end` | `title`, `subtitle`, `logo` | the next step |
| `html` | `file` | anything else (below) |

An item is a string, or `{ "text": "Box 1", "detail": "Ships today", "at": "leaves today" }`. File paths are relative to
`demo.json`.

`do` on a generated scene plays in the app **behind** it, unseen: go to the next page, wait for a slow import, fill a
form nobody needs to watch. The next screen scene opens with it done. Keep it shorter than the line, or the scene
waits for it.

**Your own scene (`html`):** put `index.html` and its files in a folder of their own; the whole folder is copied into
the project. It follows Takt's scene contract (`docs/SCENE_CONTRACT.md` in the Takt repo): load `/__vs/runtime.js`
first and GSAP from `/__vs/lib/gsap/gsap.min.js`, build a paused timeline, register it with `VS.gsap(tl)`, never read
the clock or load from the internet. `VS.props` holds the scene's fields, `theme`, and `cues` (when each item is said, in ms). Paint
your own background, because the recording shows through wherever the page is clear. `scenes/graphic/index.html` is a
working example. Never use Remotion.

## In Takt

Generated scenes are real Takt scenes: the user can edit them, drag their keyframes and leave notes. `run` and `lay`
replace the scenes, recording, graphics and music this demo put there, and save a checkpoint first. So after the user has edited the
project in Takt, make further changes there instead. If the project holds scenes the demo didn't make, it stops and
asks for another `project` name.

The recording goes to `~/Movies/Takt QA/<repo>/demo-<name>/<time>/` and the video to
`~/Movies/Takt/<repo>/<project-name>/<project-name>-<time>.mp4`, with no spaces. Beside `demo.json` it keeps `<name>-voice/` (the spoken lines) and
`<name>-takt.json` (what it made in Takt).

## Targets that have tripped a take

- `label=` doesn't match icon buttons: use `button[aria-label="More actions"]`.
- Targets are `querySelectorAll` selectors, so `>>` and `:has-text()` don't work. Use `text=` to pick by words.
- A custom dropdown (a button with `aria-haspopup="listbox"`) is not a `select`: click it, then click the option's
  `text=`. In a searchable one, type, `waitFor` the option, then click it.
- `text=` compares all the words of the element, hidden ones too: a name beside an avatar may read "JJ Jimmy Johnson". Use a
  pattern, `text=/Jimmy Johnson$/`.
- When the feature queues a job, run the project's queue worker during the run and stop it by its process id after.

## Needs

Everything takt-record needs, Takt open (`--takt-home <dir>` for another one) with a saved voice, and `whisper-cli`
with a model (`brew install whisper-cpp`; `WHISPER_MODEL` names the file) to check the words.
