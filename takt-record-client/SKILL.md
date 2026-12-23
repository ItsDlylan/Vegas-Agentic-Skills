---
name: takt-record-client
description: Records a client or investor demo video of one feature with the takt-record recorder, narrated in the user's own saved Takt voice, showing only the new behaviour with no title card, before section, check count or end card. Use when the user asks for a client video, client demo, investor demo, "record for client", a video "to give to my client" or "for investors", or a takt-record video "in my voice" instead of the robot voice. For a QA video of a change for the user's own review, use takt-record.
---

# Takt record, client video

A client video is a takt-record take with different settings and different words. The recorder, the take format, the
targets, actions and checks are takt-record's: read `~/.claude/skills/takt-record/SKILL.md` first, then apply what
this file changes.

| | QA video (takt-record) | Client video (this skill) |
|---|---|---|
| Viewer | the user and other developers | a client, their staff, an investor |
| Before section | required, from the base branch | skipped: `"before": { "skip": "This video shows <feature>." }` |
| Opening | title card and "before" cards | none: it opens on the screen |
| Checks | callouts, then "N of N checks passed" | callouts only, no count, no end card: `"audience": "client"` |
| Voice | macOS `say` | the user's saved Takt voice, spoken first, one clip a line: `"voiceClips"` |
| Words | branch, PR, ticket ids, field names | what the viewer's own people see and do |
| Ending | end card | holds on the finished result: `"holdMs": 3000` on the last beat |
| Takt project | one per PR | its own: `"project": "<Product>: <feature> (client)"` |

```bash
K=~/.claude/skills/takt-record-client/scripts
R=~/.claude/skills/takt-record/scripts/takt-record.mjs
node $K/speak.mjs lines.json voice me      # speak every line in the Takt voice "me": voice/voice-1.wav, voice-2.wav, ...
$K/check-voice.sh lines.json voice         # transcribe each clip beside its line
node $R rehearse take.json                 # fast, no recording
node $R run take.json                      # record, send to Takt, render
```

## Steps, in order

1. **Ask what the viewer should come away knowing** when the user hasn't said: two to five things, in the viewer's
   words. Each becomes one or two beats. Explore the site off camera first, as takt-record says.
2. **Write the lines** in `lines.json` in your scratchpad: one line a beat, under 25 words, present tense, about what
   the viewer's people see and do and what it saves them. No branch, PR, ticket ids, table or field names, "checks"
   or "tests".
3. **Speak them** with `speak.mjs` (Takt must be running; it makes the audio in a scratch Takt project, in the
   background). The third argument is the saved voice's name; the user's own is `me`.
4. **Check every clip** with `check-voice.sh`. Takt's voice model sometimes drops the last word of a clause ("order
   form" came out as "order"). Whisper mishears names and homophones ("in contact" for "and contact"), and those are
   fine; a missing word is not. Reword that line or give it a seed (`{ "text": "...", "seed": 2 }`), speak again, check
   again. To change some lines and keep the rest, speak only the changed lines into another folder and copy the clips
   into place under the right numbers.
5. **Write the take.** Start from `references/example-take.json`. Set `"audience": "client"`, the `before.skip`,
   `"voiceClips"` to the clip folder's absolute path, `"voiceName": "Me (Takt)"` and `"project"`. Each beat's `say`
   is its line, word for word, and beat N plays `voice-N.wav`. Do every login in `setup`. Keep a check on every beat:
   the callouts stay, and a failed check still shows. Write check labels for the viewer too ("23 open deals"), since
   they are drawn on screen.
6. **Write a reset script** that undoes everything the take changes (renames, new rows, imported data), like
   `references/example-reset.sh`. Run it before every rehearsal and before the real take: a rehearsal is a run and
   leaves its data behind. When the feature queues a job, run the project's queue worker in the background during
   the take and stop it by its process id afterwards.
7. **Rehearse until every check passes** for the right reason, reset, then `run`. Never weaken a check to make it
   pass.
8. **Watch the result before reporting.** Transcribe the rendered export (every line present, none cut off), compare
   its length with the recording's, and look at the last frame
   (`ffmpeg -sseof -0.5 -i export.mp4 -frames:v 1 last.png`): it shows the finished result, not a spinner or a
   half-loaded page.
9. **Report** the export path, the length and the transcript. Leave check counts and code out of anything the user
   will forward.

## A take that uploads a file or drags something

takt-record has no upload action and no drag action. `scripts/with-helper.sh` starts a headless Chromium, runs
`browser-helper.mjs` beside it and attaches takt-record to the same browser (`--cdp`):

```bash
$K/with-helper.sh rehearse take.json --file /abs/path/leads.csv \
  --drag-from '[data-test^="deal-card-"]' --drag-text 'Example Garden Supply' --drag-to '[aria-label^="Discovery"]'
```

- **Upload:** the take clicks the page's own "Choose file" button; the helper answers the file chooser with `--file`
  every time one opens.
- **Drag:** the take hovers the thing to drag and then waits:
  `{ "hover": "text=Example Garden Supply", "at": "Drag" }, { "wait": 3400 }`. When the cursor has rested on
  an element matching `--drag-from` (and holding `--drag-text`) for a third of a second with no dialog open, the
  helper presses, carries it to the middle of `--drag-to`, lets go and brings the cursor back. Give the check after
  it `"timeoutMs": 9000`. The helper drags whenever that hover happens, so don't rest the cursor on that element in
  another beat unless it should move again.

## Targets that have tripped a take

- `label=` doesn't match icon buttons: use `button[aria-label="More actions"]` and similar.
- The recorder finds things with `querySelectorAll`, so `>>` chains and `:has-text()` don't work. To pick one of
  many by its words, use `text=`.
- A custom dropdown (a button with `aria-haspopup="listbox"`) is not a `select`: click the button, then click the
  option's `text=`.
- A searchable combobox: type, `waitFor` the option's text, then click it.
- A local HTTPS site with an untrusted certificate needs `"insecure": true`; attached with `--cdp`, use the `http://`
  address instead.

## Where things land

The bundle goes under `~/Movies/Takt QA/<repo>/<branch>/<time>/` and the render under
`~/Movies/Takt/<repo>/<project name>/`, as with takt-record. The scratch narration audio stays in the Takt project
"Voice lines (scratch)". When the user is working in their own Takt and asks agents to stay out of it, point both
`speak.mjs` (`TAKT_HOME=<dir>`) and takt-record (`--takt-home <dir>`) at the isolated Takt.

## Needs

Everything takt-record needs, Takt running with a saved voice, and `whisper-cli` with a model
(`brew install whisper-cpp`; `WHISPER_MODEL` names the model file) for the clip check.
