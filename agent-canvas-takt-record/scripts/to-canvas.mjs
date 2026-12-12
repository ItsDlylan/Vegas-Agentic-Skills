#!/usr/bin/env node
/**
 * to-canvas.mjs <bundle> [--task <taskId>] [--keep-old]
 *
 * Puts the video Takt rendered for a take on the AgentCanvas canvas, as a Video tile linked to this terminal.
 * Reads <bundle>/takt.json (written by `takt-record.mjs run` or `send`) for the video and the Takt project, and
 * <bundle>/events.json for the title and the checks.
 *
 * - The tile references the video where it is. Nothing is copied, and closing a tile never deletes the file.
 * - An earlier take of the same PR (a video in the same folder, linked to this terminal) has its tile closed, so
 *   there is one tile per PR. Pass --keep-old to leave it.
 * - --task <taskId> also records the video as that task's output.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  if (i === -1) return null
  const value = args[i + 1]
  args.splice(i, 2)
  return value ?? ''
}
const taskId = flag('--task')
const keepOld = args.includes('--keep-old')
const bundle = args.find((a) => !a.startsWith('--'))

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const api = process.env.AGENT_CANVAS_API
const terminalId = process.env.AGENT_CANVAS_TERMINAL_ID
if (!bundle) fail('Usage: to-canvas.mjs <bundle> [--task <taskId>] [--keep-old]')
if (!api || !terminalId) fail('Not an AgentCanvas terminal (AGENT_CANVAS_API and AGENT_CANVAS_TERMINAL_ID are not set). Tell the user the video path instead.')

const readJson = (name) => {
  const path = join(resolve(bundle), name)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8'))
}
const handoff = readJson('takt.json')
if (!handoff) fail(`No takt.json in ${bundle}: the take has not been sent to Takt. Run \`takt-record.mjs send ${bundle}\` first.`)
if (!handoff.video) fail(`Takt has not rendered this take yet (takt.json names no video). Project: "${handoff.project}".`)
if (!existsSync(handoff.video)) fail(`The rendered video is not at ${handoff.video}. It may have been moved.`)
const events = readJson('events.json') ?? {}

const call = async (method, path, body) => {
  const res = await fetch(api + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  })
  let json = null
  try {
    json = await res.json()
  } catch {
    /* not JSON: a route this build does not have */
  }
  return { status: res.status, json }
}

const checks = typeof events.total === 'number' ? `${events.passed} of ${events.total} checks` : null
const title = events.title ?? handoff.project ?? 'QA video'
const label = checks ? `${title} (${checks})` : title

const listed = await call('GET', '/api/videos')
if (listed.status === 404 || !listed.json?.ok) {
  fail(`This AgentCanvas build has no Video tiles (GET /api/videos answered ${listed.status}). The video is at ${handoff.video}`)
}
const mine = listed.json.videos.filter((v) => v.linkedTerminalId === terminalId)
const already = mine.find((v) => v.sourcePath === handoff.video)
if (already) {
  console.log(`Already on the canvas: "${already.label}" (${already.videoId})`)
} else {
  if (!keepOld) {
    for (const old of mine.filter((v) => dirname(v.sourcePath) === dirname(handoff.video))) {
      await call('POST', '/api/video/close', { videoId: old.videoId })
      console.log(`Closed the earlier take's tile: "${old.label}"`)
    }
  }
  const opened = await call('POST', '/api/video/open', { path: handoff.video, label, linkedTerminalId: terminalId })
  if (!opened.json?.ok) fail(`AgentCanvas refused the video: ${opened.json?.error ?? `HTTP ${opened.status}`}. It is at ${handoff.video}`)
  console.log(`On the canvas: "${label}" (${opened.json.videoId})${opened.json.hasPoster ? '' : ', no poster frame (ffmpeg not found)'}`)
}

if (taskId) {
  const updated = await call('POST', '/api/task/update', {
    taskId,
    addOutput: { id: 'qa-video', ref: handoff.video, type: 'video', title: label, status: 'ready' }
  })
  console.log(updated.json?.ok ? `Recorded as the output of task ${taskId}` : `Could not add the video to task ${taskId}: ${updated.json?.error ?? `HTTP ${updated.status}`}`)
}

console.log(`Takt project: "${handoff.project}"`)
console.log(`Video: ${handoff.video}`)
