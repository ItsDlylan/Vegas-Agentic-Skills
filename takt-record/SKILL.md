---
name: takt-record
description: Records a narrated, checked video of a web or Electron app working (first as it was before the change, then with it), then hands it to Takt (the user's video editor) to title, tighten and render, so the user can verify the work by watching it. Use when the user asks for a video, recording, walkthrough, demo or "show me it working" of a change, PR or feature in a browser, says "record your browser", "verify in Takt" or "QA video", or when they review your notes on such a video in Takt. For a scripted product demo with generated scenes, or a video for a client, use takt-record-demo.
---

# Takt record

A take is a short script: what to say, what to do in the browser, and what must be true after. The recorder plays
it in a real Chromium with a drawn cursor that moves like a hand, says each line with macOS `say`, checks each claim
on screen (outlined green or red), and writes a 1080p video. `send` puts it in the PR's own Takt project with a title
card, a callout for every check and an end card ("6 of 7 checks passed"), cuts the long waits, and renders it.

Every take has two parts: **before**, the app as the base branch has it, showing what was missing or broken; then
**with this PR**, the same ground with the change. The viewer sees the limitation first, so they can judge how much
the PR adds. A badge in the top left says which code is on screen throughout, and a card marks the cut.

```bash
R=~/.claude/skills/takt-record/scripts/takt-record.mjs
node $R rehearse take.json     # fast, no recording: fix targets and checks until it passes
node $R run take.json          # record + send to Takt + render; prints the bundle and the video
node $R notes <bundle>         # the user's notes on the video, placed back on the page
node $R note-done <bundle> <noteId> "what you changed"
```

Run it from the repo of the change: the bundle and the Takt project are named after its repo, branch and open PR
(`gh pr view`). One Takt project per PR; a new take of the same PR replaces the last one there.

## The loop

1. **Know what to prove.** Read the PR, the diff, the acceptance criteria. Each behaviour the user would check by hand
   becomes one beat. Then ask what the user saw before it: the bug, the missing button, the dead end, the extra steps.
   That is the before section.
2. **Find a site on the base branch.** The before section must run the old code: the branch the PR merges into (or
   the branch a stacked PR sits on). Use a worktree of it, staging, or the main checkout when it is on that branch and
   clean. Never the PR's own site; the recorder refuses one on the same origin as `url` (see `sameSite`).
3. **Explore first, off camera,** on both sites. Use `agent-browser` (your own `--session`; never `close --all`) to
   walk the flow and read `snapshot` for the words on buttons and fields. Takes use those words, not `@e` refs.
4. **Write the take** in your scratchpad (format below).
5. **Rehearse** until every target is found and every check passes for the right reason. A check that fails in
   rehearsal is either a bug you shipped (fix the code), a wrong check (fix the take), or, in the before section, a
   limitation the base branch doesn't have (say so: maybe the PR isn't needed). Never weaken a check to make it pass.
6. **Run.** Exit 1 means a check failed on camera. The video still renders and shows the ✗: report it, do not hide it.
7. **Tell the user** the video path, the Takt project name, and the checks line (it splits before and with this PR).
   Takt shows a notice that opens the project. An older Takt shows none: they open it from Home.
8. **Notes.** When the user says they left notes, run `notes`: each comes with the beat, the page URL, the last thing
   done and what each drawn mark was on. Fix them, `note-done` each with one sentence, then take again.

## Take format

```json
{
  "title": "Card search keeps the term when you filter",
  "url": "https://shop.test/cards",
  "setup": [{ "type": "label=Email", "text": "qa@example.com" }, { "type": "label=Password", "text": "password" }, { "press": "Enter" }, { "waitForUrl": "/dashboard" }, { "goto": "/cards" }],
  "hide": [".cookie-banner"],
  "redact": ["[data-email]"],
  "before": {
    "url": "https://shop-main.test/cards",
    "ref": "main",
    "beats": [
      {
        "say": "Before this change, search for Pikachu, then filter to rare cards. The search is thrown away.",
        "do": [{ "type": "label=Search cards", "text": "Pikachu", "at": "Pikachu" }, { "click": "text=Rare", "at": "rare cards" }],
        "check": [{ "value": "label=Search cards", "is": "", "label": "Search box emptied" }, { "count": ".card", "atLeast": 20, "label": "Every rare card, not just Pikachu" }]
      }
    ]
  },
  "beats": [
    {
      "say": "Search for Pikachu, and the grid narrows to the matching cards.",
      "do": [{ "type": "label=Search cards", "text": "Pikachu", "at": "Pikachu" }],
      "check": [{ "count": ".card", "is": 2, "label": "Two Pikachu cards" }]
    },
    {
      "say": "Filter to rare cards. The search term stays, in the box and in the address.",
      "do": [{ "click": "text=Rare", "at": "rare cards" }],
      "check": [{ "value": "label=Search cards", "is": "Pikachu", "label": "Search still says Pikachu" }, { "url": "q=Pikachu", "label": "Term is in the URL" }]
    }
  ]
}
```

- `title` becomes the title card. `url` is opened first; `goto` paths are relative to it.
- `setup` runs before recording starts, off camera: logins, seeding through the UI, closing a banner.
- `before` (required) plays first. `url` is a site on the base branch; its `goto` paths are relative to it. `setup`
  defaults to the take's own (same login steps, other site) and runs off camera too. `ref` is the base branch for the
  badge (default: the PR's base from `gh`, else none). `beats` are ordinary beats. Between the two parts the
  recording pauses while the PR's `setup` runs, so the cut is clean.
  - `"sameSite": true` lets `before.url` be the PR's own site, only when `before.setup` truly turns the old behaviour
    back on (a feature flag off). Otherwise the "before" would show the change.
  - `{ "skip": "why" }` instead, only when nothing on screen existed or changed before (a new background job with no
    screen). The reason goes on a card after the title. A brand-new page still has a before: where the user went
    without it.
- `hide` (`visibility: hidden`) and `redact` (blurred) take CSS selectors. Laravel Debugbar and Symfony's toolbar are
  hidden already; error overlays are not, since they are findings.
- `cdp` and `page`, on the take and on `before`: a running app instead of a site (see "Not a website").
- Optional: `viewport` (`[1600, 900]` default, any 16:9), `voice` (a `say -v '?'` name), `rate` (185 words a minute),
  `narrate: false`, `voiceClips` (a folder of `voice-<n>.wav`, one per beat numbered through both sections, spoken
  elsewhere, such as a cloned voice in Takt; they time the beats instead of `say`; `voiceName` labels them),
  `audience: "client"` (for someone outside the team: no title card, section labels or end card in Takt, only the
  check callouts; for a scripted demo use takt-record-demo), `outlines: false`
  (no green outline on what a check looked at; a failure still shows red), `insecure: true` (an untrusted local HTTPS certificate), `project`
  (the Takt project's name).
- A beat: `say` (one line), `do` (actions, in order), `check` (claims), `holdMs` (extra time on screen after).
- `{run}` anywhere in the take becomes a stamp new to each run, for a value the app refuses twice: a sign-up's
  `"ash+{run}@example.com"`. Rehearsal is a run too, so without it the real take finds the email taken. A sign-up is
  often rate limited too (a few a minute): leave a minute between a rehearsal and the take.

**Targets:** `text=Save` (the element whose text is exactly that; `text=/save/i` for a pattern), `label=Email` (a field by
its label, aria-label or placeholder; a required field's trailing `*` is ignored), or any CSS selector. Prefer text and
label: they read like the UI and survive refactors.

**Actions:** `{ "click": t }`, `{ "hover": t }`, `{ "look": t }` (brings it into view with the cursor left alone; takt-record-demo's camera goes to it), `{ "type": t, "text": "…", "clear": true }`,
`{ "select": t, "option": "…" }` (a dropdown, by the option's words: its own menu never shows in a recording, so the
cursor presses it and the option is picked), `{ "upload": t, "file": "deals.csv" }` (`t` is the button that opens the
file picker, not the hidden file input; the path is absolute or relative to the take; the system's picker never shows,
so a chip names the file), `{ "press": "Enter" }` or
`"Meta+k"` (shortcuts show as a key chip), `{ "scroll": t }` or `{ "scroll": 600 }`, `{ "goto": "/path" }`,
`{ "wait": 800 }`, `{ "waitFor": t }`, `{ "waitForUrl": "/done" }`, `{ "click": t, "double": true }`,
`{ "rightClick": t }` (a context menu). `{ "drag": t, "by": [dx, dy] }` or `{ "drag": t, "to": t2 }` presses on the
target, moves with the button held and lets go: `"from": "left" | "right" | "center" | 0.25` is where it presses (an
edge to trim, a word to start a selection at), `"toFrom"` where in `to` it lets go, `"modifiers": "Meta"` holds keys
through the drag (shown as a key chip). A drag to a target reads where that target is after the first small move, so a
bar that appears once a drag starts does not throw it off. `{ "js": "expression" }` runs in the page, to note a value a
later check compares against. Add `"at": "a phrase of the line"` to an action to
make it land as that phrase is said; without it, actions follow each other at a natural pace. A click or hover first checks
that nothing is in front of its target: if something stays there, the beat fails and names it, so a click never lands on an
overlay unnoticed.

**Checks:** `{ "see": t }`, `{ "notSee": t }`, `{ "url": "part" }`, `{ "value": t, "is" | "has": "…" }`,
`{ "text": t, "is" | "has": "…" }`, `{ "count": t, "is" | "atLeast" | "atMost": n }`, and `{ "js": "expression" }`
for a claim nothing on screen spells out in words (an insert that got longer:
`"…getBoundingClientRect().width > window.__w + 20"` after a `js` action stored `window.__w`). Each retries for up to 4 s
(`timeoutMs`) so async UI settles. Give every check a `label`: the claim, as the viewer reads it in the callout.

## Not a website: an Electron app

An Electron window is a Chromium page, so the same recorder plays it: run the app with a debugging port and give the
take that port. Do not report an Electron app as impossible to record. Two builds run side by side, the base branch
and the PR, each sandboxed, muted, and never in front of the user (macOS). All apps share one virtual display,
"Takt record".

```bash
E=~/.claude/skills/takt-record/scripts/electron-app.mjs
# a worktree of the base branch and the PR's, each with node_modules and a production build (electron-vite build)
node $E start <base worktree> --port 9371 --home <scratch>/sb-main [--env K=V ...] [-- <app args>]
node $E start <PR worktree>   --port 9373 --home <scratch>/sb-pr   [--env K=V ...]
node $E eval --home <scratch>/sb-pr "document.title"    # explore and find selectors
node $E shot --home <scratch>/sb-pr window.png          # look at it
node $E stop --home <scratch>/sb-main                   # both, when the take is done
node $E display-stop                                    # only when the user asks: see below
```

The take names the running apps in place of sites. Leave `url` out, so the window is not reloaded:

```json
{ "title": "...", "cdp": "9373", "page": "index.html", "beats": [],
  "before": { "cdp": "9371", "page": "index.html", "ref": "main", "beats": [] } }
```

- **Leave the display open.** The first `start` opens it, later ones reuse it, in every session, and `stop` quits only
  the app. Opening or closing a display makes the user's screens rearrange, so relaunch as often as you need and do not
  run `display-stop` to tidy up. It refuses while any app is on the display.
- **Sandbox the data.** `start` gives the app its own `HOME`. An app that keeps data elsewhere needs its own override
  too: for AgentCanvas `--env AGENTCANVAS_USER_DATA_DIR=<scratch>/sb-pr/ud`, and build with `AGENTCANVAS_OWNER_BUILD=1`.
- **Reset before every rehearsal and take.** Nothing reloads, so what one run made is still there in the next. Keep a
  small script that puts both apps back to the same state: close first-run overlays, delete what was made, set the
  same zoom and position.
- **Name the exact element.** `text=` takes the first visible match, and an app window repeats its words: a menu's
  "Note" and a side panel's "Note" button, a tile's title and its row in a list. Scope with CSS
  (`[aria-label="Open a tile here"] button:nth-child(4)`), and check that the click did what the line says.
- **On a canvas, mind the zoom.** A handle is a pixel wide at 20% and the mouse misses it: 60% or more. The camera
  moves when something gets focus, so what the next beat needs may be off screen; bring it back with a click first.
- **Quit and reopen** (`stop`, then `start` with the same `--home`) to check what was saved. The app starts for real,
  so this is also the time for the checks unit tests cannot do.
- Never use the user's own running copy, and stop only what you started.

An app that is not Chromium inside (a native Mac app, a terminal program) cannot be driven this way: say so. A
simulator's screen is not covered either.

## Making it good

- **Before: the limitation, briefly.** One to three beats, 15 to 40 seconds: walk the same path the PR's beats walk
  and stop where it falls short: the error, the empty box, the missing button, the six clicks it took. Its checks
  prove the limitation ("Search box emptied", `notSee` "Load more"), so the viewer sees it is real, not narrated.
- **With this PR: the same ground, then the rest.** Open the PR's part by repeating the before section's path, so the
  difference is side by side, then show what else it adds and its edge cases.
- **One beat per behaviour**, 10 to 20 seconds each, 75 to 150 seconds in all. Skip the login (that is what `setup`
  is for).
- **The line says what is about to happen and why it matters**, in the present tense: "Filter to rare cards. The
  search term stays." Not "I'm going to click the rare button". Under 25 words a beat.
- **Anchor the key click** with `at` to the word that names it, so the screen and the voice agree.
- **Every claim the voice makes, a check proves.** The callouts are the receipt.
- **Show the edge case** the PR fixed, not just the happy path: the empty state, the error message, the second visit.
- The voice is the best installed English one: a Premium or Enhanced voice when there is one (System Settings →
  Accessibility → Spoken Content → System voice → Manage Voices), else Samantha.

## When Takt's render fails

`ffmpeg (footage) failed ... h264_videotoolbox ... Could not open encoder before EOF` on one take every time is Takt
splitting a tightened timeline into a piece with no frames. Send it again with the waits left in:
`send <bundle> --no-tighten`. The video is longer by the waits; the checks and voice are the same.

## Several agents at once

Takt (API version 5 and later) keeps the line itself. `send`, `notes` and `note-done` open the take's project in the
background and name it on every call, so several agents hand off at the same time. A render waits its turn in Takt's
render line and `send` prints "Waiting in Takt's render line, place N" with the estimated start. The user sees the
line under File → Queue… in Takt and can move a render to the front or take it out. A render they stopped or removed
comes back `cancelled` with a message that says so: tell the user, do not send it again. The window is never
switched: when the hand-off is done, Takt shows a notice that names the project and opens it on click. Before API
version 10 there is no notice, and `send` says to open the project from Takt's Home.

Against an older Takt the API works on the project open in its window, so hand-offs go one at a time: these commands
take that Takt's lock (`~/Movies/Takt QA/.locks/`) and print "Waiting for Takt: it is handing off ..." while another
take holds it. Recording never waits. A queue can outlast a 10-minute tool timeout, so when other agents are
recording, start `run` in the background, or `record` now and `send <bundle>` later. Never delete the lock to jump the
queue: a holder that crashed is pushed out by itself.

## Someone else's browser

`--cdp <port|ws url> --page <part of its URL>` records a browser that is already open (an AgentCanvas tile, a
logged-in session) instead of launching one. It sets the page to the take's layout size while recording and puts it
back after, and emulates window focus, since a window in the background drops keys and never starts a text
selection. Everything else is the same. For an Electron app see "Not a website"; a Takt that is
already running takes its port from `STORYBOARD_CDP_PORT`. An app's labels may use a thin space (U+2009) before a unit:
`2.5 s` in an `aria-label` does not match a plain space, so check a `data-` attribute or `aria-valuetext` instead.

## What a bundle holds

`~/Movies/Takt QA/<repo>/<pr-N or branch>/<time>/` (or `--out`): `screen.mp4` (1080p30 H.264, the voice at -16 LUFS),
`narration.wav`, `events.json` (every beat, action and check with its time, section and on-screen box, every page
visited, and `sections`: where before and with this PR start and end, their branch, commit and checks),
`take.json`, and after `send`, `takt.json` (the project and the rendered video). `notes` adds `notes.json`.
`<repo>` is the main checkout's folder name, also from a worktree. Takt keeps reading the recording from the bundle,
so never move a bundle.

The rendered video goes to `~/Movies/Takt/<repo>/<pr-N-title or branch>/<same name>-<time>.mp4` (with its `.srt`):
Takt writes it to `~/Movies/Takt/<project name>/` and `send` moves it there, so each repo's videos sit apart from
other projects'. A render started from Takt's own Render tab stays in Takt's folder.

## Whose Claude usage

The scripts make no Claude call: the narration is macOS `say`, the checks are browser reads. The usage of a take is the
usage of the agent session that runs `takt-record`. So run that session on the account the recording should bill to:

- **In a terminal:** start it with that account's alias. For work, `claude-work` (`CLAUDE_CONFIG_DIR=~/.claude-work`), not
  `claude`.
- **In a Takt terminal or Takt's own sessions:** Takt starts `claude` with the account folder set in Takt's Settings →
  Claude → Account folder. Set it to `~/.claude-work` for work. It applies from the next session start.

Takt reads transcripts from that same folder, so a session on the work account shows up in Takt under the work account.

## Needs

Node 22+, ffmpeg (`brew install ffmpeg`), a Chromium in Playwright's cache (`npx playwright install chromium`, or
`TAKT_RECORD_CHROME`), and Takt running for `send` and `notes` (`--takt-home <dir>` for a Takt started with
`TAKT_HOME`). Takt must have `storyboard_footage_import` and `storyboard_project_open` (VideoStoryboard PR
"agent recordings").
