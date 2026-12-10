---
name: takt-record-for-clients
description: Records a narrated video of one feature for a client or anyone outside the team, with the takt-record recorder. It shows only the new behaviour (no before section), narrates in the user's own voice saved in Takt instead of macOS say, and leaves out the developer graphics (title card, branch, check count, end card). Use when the user asks for a client video, a demo for a client or dealership, "record for client", a takt-record "just the new feature", or a video in their own voice. For a QA video of a change that shows before and after for developers, use takt-record.
---

# Takt record for clients

A client video shows one feature working, start to finish, in the user's voice. It uses takt-record's recorder and
Takt hand-off (read `~/.claude/skills/takt-record/SKILL.md` for the take format, targets, actions and checks), with
these differences from a QA video:

| | QA video (takt-record) | Client video (this skill) |
|---|---|---|
| Viewer | the user and other developers | a client, dealership or anyone outside the team |
| Before section | required, from the base branch | skipped: `"before": { "skip": "This video shows <feature>." }` |
| Opening | title card with branch and commit, before cards | none: it opens on the screen |
| Checks | callouts, then "N of N checks passed" | callouts only: `"audience": "client"` drops the title, labels and end card |
| Voice | macOS `say` | the user's voice saved in Takt, spoken first, one clip a beat: `"voiceClips"` |
| Words | branch, PR, ticket ids, field names | what the person on screen sees and does, and what it saves them |
| Ending | end card | holds on the finished result: `"holdMs"` on the last beat |
| Takt project | one per PR | its own: `"project": "<Product>: <feature> (client)"` |

```bash
S=~/.claude/skills/takt-record-for-clients/scripts
R=~/.claude/skills/takt-record/scripts/takt-record.mjs
node $S/speak.mjs lines.json voice me           # speak the lines in the saved voice "me"
$S/check-voice.sh voice                          # transcribe each clip: every word there?
node $R rehearse take.json                       # no recording: fix targets and checks
node $R run take.json                            # record, send to Takt, render
```

## The loop

1. **Know what the client should come away knowing.** Two to five things, in their words, not the PR's. Each becomes
   one or two beats. Ask the user when it isn't clear who the client is or what they care about.
2. **Explore off camera** with `agent-browser` in your own `--session` (never `close --all`). Read `snapshot -i` for
   the exact words on buttons and fields. Note every piece of data the take changes.
3. **Write a reset script** that undoes everything the take changes (renamed records, new rows, queue items), so a
   rehearsal and the real take start from the same data. Run it before each rehearsal and before the take. If the
   feature queues a job the video shows the result of, run a queue worker in the background during the take and stop
   it by its process id afterwards.
4. **Write the lines** in `lines.json`, one per beat (rules below).
5. **Speak and check the voice.** `speak.mjs` sends the lines to Takt's narration in the saved voice, then cuts the
   narration into `voice-1.wav`, `voice-2.wav` and so on, each running to where the next line starts, with the
   trailing silence trimmed. Run `check-voice.sh` on the folder and compare each transcript with its line.
6. **Write the take** from `references/example-take.json`: `audience`, `before.skip`, `project`, `voiceClips` (the
   clip folder, absolute), `voiceName` (for the log), the logins in `setup`, and each beat's `say` equal to its line.
7. **Rehearse** until every check passes for the right reason. Never weaken a check to make it pass.
8. **Reset, then run.** Exit 1 means a check failed on camera: the callout shows it red. Report it, don't hide it.
9. **Watch the result before reporting it** (below), then give the user the export path, the length and the
   transcript.

## Lines for a client

- One line a beat, under 25 words, present tense: what happens and why it matters to the person doing it. "Use this
  part fills in the form: the name, the description, the cost and price."
- Name things by what the client sees on screen: the button's words, the page's title. Never a branch, PR, ticket id,
  table or field name, "checks" or "tests".
- Say the saving in their terms: steps skipped, typing avoided, a mistake that can't happen now.
- Run the deslop-copy skill on the lines when it is installed.

## The voice model drops words

Takt's cloned voice (Ming) sometimes drops a word at the end of a clause: "price book" came out as "price", "list
price." lost "price". So check every clip with `check-voice.sh`, which pads each clip with a second of silence
before transcribing (without it whisper drops a final word too).

When a word is missing:
- Reword the line so the word isn't last in its clause, or
- Give the line a seed: `{ "text": "...", "seed": 2 }`, and speak again.

To change some lines and keep the others, put only the changed lines in a new file and speak them with
`--first <n>` into a scratch folder, check them, then copy the clips over the old ones. The beat count and the clip
count must match: `voice-<n>.wav` is beat n.

## The take

```json
{
  "title": "Parts now start from the Triton catalog",
  "project": "Triton: parts catalog (client)",
  "audience": "client",
  "url": "https://demo.app.test/login",
  "insecure": true,
  "voiceClips": "/absolute/path/to/voice",
  "voiceName": "Me (Takt)",
  "setup": [{ "click": "text=System Admin" }, { "waitForUrl": "/dashboard" }],
  "before": { "skip": "This video shows the new parts catalog." },
  "beats": [
    { "say": "…", "do": [ … ], "check": [ … ] },
    { "say": "…", "do": [ … ], "check": [ … ], "holdMs": 3000 }
  ]
}
```

- Do every login in `setup`, including a second site's (an admin or platform host) when a later beat goes there, so
  no login is on camera. A later `goto` to that site then lands signed in.
- `holdMs: 3000` on the last beat keeps the finished result on screen after the voice ends.
- Split a beat whose line runs much longer than its clicks, or the screen sits still while the voice talks.
- Keep a check on every beat. The callouts are what the client reads as proof; give each a plain label ("Set of 4
  added to the form"), not a technical one.

## Watch it before reporting

1. Transcribe the rendered export: every line present, none cut off mid-word.
   `ffmpeg -i export.mp4 -ar 16000 -ac 1 -af apad=pad_dur=1 all.wav`, then `whisper-cli -m <model> -f all.wav`.
2. Look at the last frame: `ffmpeg -sseof -0.5 -i export.mp4 -frames:v 1 last.png`. It should show the finished
   result, not a spinner, a half-loaded page or a toast mid-animation.
3. Check the length with `ffprobe`. A client video runs 45 to 120 seconds; Takt's tightening cuts the long waits.

The export lands in `~/Movies/Takt/<repo>/<project>/export-<time>.mp4`. Tell the user the path and length. Don't
show the client the check count or the code.

## Needs

Everything takt-record needs, plus:
- Takt running with a saved voice (`voice/status` on Takt's API lists them; the user's is `me`). `speak.mjs` reads
  Takt's API address from `~/.videostoryboard/api-endpoint.json`.
- `whisper-cli` (`brew install whisper-cpp`) and an English model, by default
  `~/.agentcanvas/models/ggml-base.en.bin` (`WHISPER_MODEL` overrides it).
