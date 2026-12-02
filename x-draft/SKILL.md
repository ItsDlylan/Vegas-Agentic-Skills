---
name: x-draft
description: Drafts posts for X from work done in this session or today, each one built on something a reader can save (a setting, a command, the lines of a file, a measurement) that Takt draws as a picture, and puts them in Takt's X posts queue as drafts. Use when the user says "x-draft", "draft a post about this", "post about what we did", "what can I post from today", or asks for X or Twitter posts about their own work. Nothing is posted to X.
---

# X draft

A post starts from one thing a reader can save or use. Find that thing first, then write one or two plain sentences
about it. Takt draws the thing as a 16:9 picture (a card), attaches it to the draft, and the user edits and schedules
the draft in Takt's Plan workspace. Takt never posts to X itself.

## Steps

1. **Read the queue**, so a draft does not repeat one there: `node <this skill>/scripts/x-draft.mjs list`.
2. **Find the things.** Look at what happened in this session and in the day's commits (`git log --since=midnight`).
   Keep only what a developer outside this project could use tomorrow:
   - a setting or the lines of a config file that changed how a tool behaves
   - a command or a short setup that works, with the versions it needs
   - a measurement taken here: the number, the machine, the conditions
   - a bug or a trade-off hit, with the cause and the fix
   Two or three is a good day. None is a fine answer: say so instead of padding.
3. **Write the card** for each: `title` (where the text is from or what it is: a file path, a tool, "Measured on an
   M5 Max"), `text` (the lines exactly as they are in the file or as they were run; cut to the lines that matter, never
   reword them) and `highlight` (the one setting or number that matters, written as it appears in the text). It fits 21
   rows of 112 letters at most, and fewer rows are drawn larger. A `## ` line is a heading, a line that starts with `#`
   or `//` is dimmed, a `- ` line wraps under its own text.
4. **Write the text**: one or two plain sentences that say what the thing is and who it helps. 280 characters at most.
5. **Send**: write `{ "posts": [{ "text", "card": { "title", "text", "highlight" }, "note", "channel" }] }` to a
   file in the scratchpad and run `node <this skill>/scripts/x-draft.mjs send <file>`. `note` says where the thing is
   from; `channel` is the name in the user's CHANNELS.md when you know it; `media` takes full paths of screenshots or
   recordings (png, jpg, gif, webp, mp4, mov) to attach with or without a card.
6. **Look at each picture** the command lists (Read the PNG). A line that wraps badly or a card that is hard to read
   on a phone means the text is too long: tell the user which draft to delete and send a shorter one.
7. **Tell the user** the text of each draft and where its picture is. They are drafts in Takt's Plan workspace under
   X posts.

## What the text must not do

- Claim anything that did not happen, or round a number up.
- Open with a hook, or frame the work as a stunt ("I used only X for a week").
- Ask a question to get replies.
- Carry a link. A link belongs in a reply under the post.
- Name something a stranger would not know: a pull request number, a branch, an internal codename.
- Report the day ("Today I fixed three bugs"). The post is about the thing, and the reader's use for it.

## What must stay out of the card

Secrets, tokens, customer names, private repository names, and paths that show a person's name. Replace a home folder
with `~`.

## An example

```json
{
  "posts": [
    {
      "text": "TIL subagents in Claude Code use your session's model unless you say otherwise. I had four research agents web searching on the most expensive one. Pass model: sonnet when you spawn them.",
      "note": "From the research run on 2026-12-01",
      "card": {
        "title": "Claude Code: which model a subagent runs on",
        "text": "# no model given: the subagent uses the session's model\nAgent({ subagent_type: \"general-purpose\", prompt: \"...\" })\n\n# set it on the call\nAgent({ subagent_type: \"general-purpose\", model: \"sonnet\", prompt: \"...\" })",
        "highlight": ["model: \"sonnet\""]
      }
    }
  ]
}
```

## When it fails

- "Takt is not running": ask the user to open Takt, then send again.
- "does not draw cards or take files yet": this Takt is older than the change that added cards. Send the text alone
  only if the user wants that.
- "does not fit one picture": cut the card's text to the lines that matter.
