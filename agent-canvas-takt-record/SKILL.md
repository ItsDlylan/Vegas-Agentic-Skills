---
name: agent-canvas-takt-record
description: Records a narrated, checked before-and-after video of a web app change from inside an AgentCanvas terminal, hands it to Takt to title, tighten and render, then puts the rendered video on the canvas as a Video tile linked to the terminal. Use when running inside an AgentCanvas terminal and the user asks for a video, recording, walkthrough, demo or "show me it working" of a change, PR or feature in a browser, says "record your browser", "verify in Takt" or "QA video", or when they review your notes on such a video in Takt.
---

# Takt record in an AgentCanvas terminal

This is `/takt-record` with three changes for a canvas terminal:

- You explore the app in a browser tile on the canvas, where the user can watch.
- The video Takt renders goes on the canvas as a Video tile beside your terminal.
- When the work belongs to a task tile, the video is recorded as that task's output.

The recorder, the take format and the rules for a good take are the same. They live in
`~/.claude/skills/takt-record/SKILL.md`. Read that file before you write a take. This skill does not repeat it.

## Check that this is a canvas terminal

```bash
echo "$AGENT_CANVAS_API" "$AGENT_CANVAS_TERMINAL_ID" "$AGENT_BROWSER_CDP_PORT"
```

All three must be set. If they are not, use `/takt-record` and tell the user the video path at the end.

Canvas API rules: every request with a body sends `-H 'Content-Type: application/json'` (anything else gets 415).
curl, Node's `fetch` and the AgentCanvas MCP tools all qualify.

## Steps, in order

```bash
R=~/.claude/skills/takt-record/scripts/takt-record.mjs
C=~/.claude/skills/agent-canvas-takt-record/scripts/to-canvas.mjs
```

1. **Know what to prove, and find a site on the base branch.** Steps 1 and 2 of `/takt-record`, unchanged.
2. **Explore off camera in a browser tile.** Follow `/agent-canvas-agent-browser`: discover the tiles linked to your
   terminal, open one with your `terminalId`, check `get url` before you click, and pass your own `--session`. Never
   run `agent-browser close --all`. Walk the flow on both sites and read `snapshot` for the words on buttons and
   fields. Takes use those words.
3. **Write the take** in your scratchpad, then `node $R rehearse take.json` until every target is found and every
   check passes for the right reason.
4. **Record and render:** `node $R run take.json`. It prints `Bundle: <dir>`. Exit 1 means a check failed on camera;
   the video still renders and shows it. A render can wait in Takt's line longer than a tool timeout, so start `run`
   in the background when other agents are recording.
5. **Put the video on the canvas:**

   ```bash
   node $C <bundle>                    # a Video tile linked to your terminal
   node $C <bundle> --task <taskId>    # also the task's output
   ```

   Pass `--task` when you claimed a task for this work (`task_claim`) or the user named one.
6. **Tell the user** the tile's name, the Takt project name, the checks line (it splits before and with this PR), and
   the video path.
7. **Notes.** When the user says they left notes in Takt, run `node $R notes <bundle>`, fix each one, mark it with
   `node $R note-done <bundle> <noteId> "what you changed"`, take again, and run step 5 on the new bundle.

## What `to-canvas.mjs` does

- Reads `<bundle>/takt.json` for the rendered video and the Takt project, and `<bundle>/events.json` for the title
  and the checks. The tile is named `<take title> (<passed> of <total> checks)`.
- Opens the tile with `POST /api/video/open` and your terminal as `linkedTerminalId`, so it lands beside the
  terminal with an edge to it and joins the terminal's grouping.
- Closes the tile of an earlier take of the same PR (a video in the same export folder, linked to your terminal), so
  each PR has one tile. `--keep-old` leaves it open.
- With `--task`, calls `POST /api/task/update` with `addOutput` (`id: "qa-video"`, `type: "video"`,
  `status: "ready"`). A second take replaces the first as that output.
- Stops with a message that names the video path when the take was never sent, Takt has not rendered it, or this
  AgentCanvas build has no Video tiles.

With the AgentCanvas MCP server connected, `video_open`, `video_list` and `video_close` do the same by hand.

## How the Video tile treats the file

- It plays the file where Takt wrote it (`~/Movies/Takt/<repo>/<pr or branch>/<same name>-<time>.mp4`). Nothing is copied.
- Closing or removing the tile never deletes the video. Never move the video or its bundle afterwards: the tile and
  Takt both read them in place.
- A tile shows a still frame until someone focuses it, so adding one costs the canvas no video decoding.

## Recording inside the browser tile

By default the recorder plays the take in its own Chromium. To record the tile itself, for a session that is logged
in only there, pass the tile's port and part of its URL:

```bash
node $R run take.json --cdp "$CDP_PORT" --page "<part of the tile's URL>"
```

The recorder sets the page to the take's layout size while it records and puts it back after. The user sees the take
play in the tile. Do not click in that tile while it records.

## Needs

Everything `/takt-record` needs (Node 22+, ffmpeg, a Chromium in Playwright's cache, Takt running), and an
AgentCanvas build that has Video tiles (`GET $AGENT_CANVAS_API/api/videos` answers 200).
