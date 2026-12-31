---
name: catch-up
description: Bring the user back into a session they left, in a few lines they can read in 15 seconds. For any terminal outside AgentCanvas; when AGENT_CANVAS_TERMINAL_ID is set, use agent-canvas-catch-up instead. Use when the user says "catch up", "catch me up", "where were we", "what happened while I was away" or "is this still worth doing", or comes back to an old session and asks what is left. Checks the real state of the branch, pull request and running work first, and changes nothing.
---

# Catch up

The user has been away and has lost the thread. Tell them where the work stands and give them one
thing to do. This is read-only: do not edit, commit, rebase, push, comment, close or stop anything
until they answer.

## 1. Check what is true now

The conversation is out of date, so look. Run these together, and skip what does not apply:

- `git status --short`, `git log --oneline -5`, and `git fetch` followed by
  `git log --oneline HEAD..origin/<default branch>` for what landed since.
- `gh pr view --json number,title,url,state,mergeable,reviewDecision,statusCheckRollup`, plus review
  comments posted since the user's last message.
- Work this session started: background commands, subagents, workflows, dev servers. Say what
  finished, what failed and what is still running.
- Whether the problem still exists. It may have been fixed, removed or replaced on the default
  branch, or a teammate may have an open pull request that is further along.

If a check fails, say which one. Do not fill the gap from memory.

## 2. Decide: continue or drop

Recommend **drop** only when the evidence is clear: already merged, already fixed, or replaced by
something newer. A borderline case is **continue**.

## 3. Answer

Use at most about 120 words, in plain sentences, with no commit list and no account of how you checked.

- **You asked:** their last real request, in their own words, shortened if it is long.
- **Where it is:** what is built, the pull request link, and whether checks and reviews pass.
- **While you were away:** only what changes what they should do. Leave this out if nothing did.
- **Next:** one action or one decision, with your recommendation first.

If a question of yours is still unanswered, that question is the **Next** line. Ask it again in full,
with its choices, because they will not scroll up to find it.

To recommend dropping, replace **Next** with the reason and exactly what you would close or clean up,
then wait for a yes. Never close or merge someone else's pull request.

The idea comes from the catch-up skill in github.com/t3dotgg/tstack (MIT).
