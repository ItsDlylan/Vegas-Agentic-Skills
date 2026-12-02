#!/usr/bin/env node
/**
 * Sends drafts of posts for X to Takt's queue through its local API (the route behind storyboard_x_draft), or lists the
 * queue. Takt draws each draft's card as a 16:9 picture and attaches it; nothing goes to X.
 *
 *   node x-draft.mjs list                 the queue: each post's state, text and files
 *   node x-draft.mjs send <posts.json>    adds the drafts in the file: { "posts": [{ text, channel?, at?, note?, card?, media? }] }
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CARD_API_VERSION = 7

function endpoint() {
  const file =
    process.env.TAKT_API_ENDPOINT ??
    (process.env.TAKT_HOME ? join(process.env.TAKT_HOME, 'userData', 'api-endpoint.json') : join(homedir(), '.videostoryboard', 'api-endpoint.json'))
  if (!existsSync(file)) throw new Error(`Takt is not running (there is no ${file}). Open Takt, then run this again.`)
  const ep = JSON.parse(readFileSync(file, 'utf8'))
  if (ep.pid) {
    try {
      process.kill(ep.pid, 0)
    } catch {
      throw new Error(`Takt is not running (${file} is left from an earlier run). Open Takt, then run this again.`)
    }
  }
  return ep
}

async function call(ep, route, body) {
  const res = await fetch(`${ep.url}/api/storyboard/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${ep.token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
  if (json.ok === false) throw new Error(`Takt ${route}: ${json.error ?? `HTTP ${res.status}`}`)
  return json
}

const show = (p) =>
  [`${p.state}  ${p.id}  ${p.length} characters${p.at ? `  ${p.at}` : ''}${p.channel ? `  ${p.channel}` : ''}`, `  ${p.text.replace(/\n/g, '\n  ')}`, ...p.media.map((m) => `  file: ${m}`)].join('\n')

async function main() {
  const [command, file] = process.argv.slice(2)
  if (command !== 'list' && !(command === 'send' && file)) {
    console.error('Usage: x-draft.mjs list | x-draft.mjs send <posts.json>')
    process.exit(2)
  }
  const ep = endpoint()
  if (command === 'list') {
    const { posts } = await call(ep, 'x-posts')
    console.log(posts.length ? posts.map(show).join('\n\n') : 'The queue is empty.')
    return
  }
  const body = JSON.parse(readFileSync(file, 'utf8'))
  const posts = Array.isArray(body) ? body : body.posts
  if (!Array.isArray(posts) || !posts.length) throw new Error(`${file} holds no posts: it needs { "posts": [{ "text": "…" }] }.`)
  if (posts.some((p) => p.card || p.media)) {
    const version = Number((await call(ep, 'status')).app?.apiVersion)
    if (!(version >= CARD_API_VERSION))
      throw new Error(`This Takt (API version ${version}) does not draw cards or take files yet: it needs version ${CARD_API_VERSION}. Update Takt, or send the text alone.`)
  }
  const res = await call(ep, 'x-posts/draft', { posts })
  const drafted = res.posts.filter((p) => res.drafted.includes(p.id))
  console.log(`${drafted.length} ${drafted.length === 1 ? 'draft' : 'drafts'} added to X posts in Takt's Plan workspace:\n\n${drafted.map(show).join('\n\n')}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
