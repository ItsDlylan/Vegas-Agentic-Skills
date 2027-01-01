/**
 * Handing a take to Takt through its local API (the same routes its storyboard_* MCP tools call): the PR's own
 * project, the recording on its footage track, a title, a callout for every check and an end card, the long waits
 * tightened, and the video rendered. Then the other way: the notes the user draws on that video, told in terms of
 * the page they were about.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { clock, lower, sleep } from './util.mjs'

/** Takt's API address and token, from the file the running app writes. */
export function endpoint({ taktHome } = {}) {
  const file =
    process.env.TAKT_API_ENDPOINT ??
    (taktHome ?? process.env.TAKT_HOME ? join(taktHome ?? process.env.TAKT_HOME, 'userData', 'api-endpoint.json') : join(homedir(), '.videostoryboard', 'api-endpoint.json'))
  if (!existsSync(file)) throw new Error(`Takt is not running (there is no ${file}). Open Takt, then run this again.`)
  const ep = JSON.parse(readFileSync(file, 'utf8'))
  if (ep.pid) {
    try {
      process.kill(ep.pid, 0)
    } catch {
      throw new Error(`Takt is not running (${file} is left from an earlier run). Open Takt, then run this again.`)
    }
  }
  return { ...ep, file }
}

const lockDir = (ep) => join(homedir(), 'Movies', 'Takt QA', '.locks', `takt-${createHash('sha1').update(ep.file).digest('hex').slice(0, 12)}`)

/** From this API version project/open without `focus` leaves the window alone and puts a notice in it. Before, it switched it. */
const NOTICE_API_VERSION = 10

/**
 * After a hand-off made in the background, has Takt show a notice that names the take's project and opens it on click.
 * The window is never switched. The notice comes only from an open that leaves `focus` out: `focus: false` shows none.
 */
async function noticeInWindow(api, name, log) {
  const fromHome = `Open "${name}" from Takt's Home to watch it`
  try {
    if (Number((await api('status')).app?.apiVersion) < NOTICE_API_VERSION) return log(fromHome)
    const opened = await api('project/open', { name, create: false })
    log(opened.focused ? `Takt's window shows "${name}"` : `Takt's window shows a notice that opens "${name}"`)
  } catch (err) {
    log(`${fromHome} (Takt could not show a notice: ${err.message})`)
  }
}

/** From this API version Takt keeps the line itself: renders wait their turn in Takt, and every call names its project. */
const QUEUE_API_VERSION = 5

/** True when this Takt keeps the line itself. TAKT_LOCK=1 takes the lock whatever the version. */
async function taktQueues(api) {
  if (process.env.TAKT_LOCK === '1') return false
  try {
    return Number((await api('status')).app?.apiVersion) >= QUEUE_API_VERSION
  } catch {
    return false
  }
}

/**
 * Opens the take's project and gives back a client for it. With a Takt that keeps the line itself, the project opens in
 * the background and every call names it, so two agents hand off at once and neither touches the other's project or the
 * window. Against an older Takt the project shows in the window and the calls act on it there (with the lock held).
 */
async function openProject(api, name, { create = true, background }) {
  const opened = await api('project/open', { name, create, ...(background ? { focus: false } : {}) })
  if (!background) return { ...opened, api }
  const projectId = opened.projectId ?? opened.project?.id
  if (!projectId) throw new Error(`Takt project/open gave no projectId for "${name}"`)
  return { ...opened, api: (route, body) => api(route, body === undefined || route === 'project/open' ? body : { ...body, projectId }) }
}

/**
 * The older rule, for a Takt before API version 5: its API works on the project open in its window, so two agents handing
 * off at once would put one take's footage, graphics and render in the other's project. Every conversation with such a
 * Takt holds its lock (one per Takt, under ~/Movies/Takt QA/.locks) from opening the project to the last call; the others
 * wait their turn. Recording never waits. A holder whose process is gone, or that has held it longer than any real
 * hand-off, is pushed out. A Takt that keeps the line itself takes no lock.
 */
async function holdingTakt(ep, label, log, work, { maxHoldMs = 40 * 60_000, maxWaitMs = 4 * 60 * 60_000 } = {}) {
  const background = await taktQueues(client(ep))
  if (background) return work(true)
  const dir = join(homedir(), 'Movies', 'Takt QA', '.locks')
  mkdirSync(dir, { recursive: true })
  const lock = lockDir(ep)
  const ownerFile = join(lock, 'owner.json')
  const me = { pid: process.pid, label, since: new Date().toISOString() }
  let said = ''
  for (const end = Date.now() + maxWaitMs; ; await sleep(2500 + Math.random() * 1000)) {
    try {
      mkdirSync(lock)
      writeFileSync(ownerFile, JSON.stringify(me))
      break
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
    }
    const holder = lockHolder(lock, ownerFile, maxHoldMs)
    if (!holder) {
      rmSync(lock, { recursive: true, force: true })
      continue
    }
    if (Date.now() > end) throw new Error(`Takt has been busy with other takes for ${clock(maxWaitMs)}; send this one later with: send <bundle>`)
    const line = `Waiting for Takt: it is handing off "${holder.label}" (pid ${holder.pid}, since ${new Date(holder.since).toLocaleTimeString('en-US')})`
    if (line !== said) log(line)
    said = line
  }

  const release = () => {
    try {
      const owner = JSON.parse(readFileSync(ownerFile, 'utf8'))
      if (owner.pid === me.pid && owner.since === me.since) rmSync(lock, { recursive: true, force: true })
    } catch {
      // Already gone, or pushed out as stale and taken by another take: not ours to remove.
    }
  }
  const onSignal = (signal) => {
    release()
    process.exit(signal === 'SIGINT' ? 130 : 143)
  }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  process.on('exit', release)
  for (const s of signals) process.on(s, onSignal)
  try {
    return await work()
  } finally {
    release()
    process.off('exit', release)
    for (const s of signals) process.off(s, onSignal)
  }
}

/** Who holds the lock, or null when it is stale: the holder's process is gone or it has held it too long. */
function lockHolder(lock, ownerFile, maxHoldMs) {
  let owner
  try {
    owner = JSON.parse(readFileSync(ownerFile, 'utf8'))
  } catch {
    // Taken a moment ago and its owner not written yet; or left behind by a crash between the two.
    try {
      return Date.now() - statSync(lock).mtimeMs < 30_000 ? { pid: '?', label: 'another take', since: new Date().toISOString() } : null
    } catch {
      return null
    }
  }
  if (Date.now() - Date.parse(owner.since) > maxHoldMs) return null
  try {
    process.kill(owner.pid, 0)
    return owner
  } catch (err) {
    return err.code === 'EPERM' ? owner : null
  }
}

/** How long a call waits for Takt to come back when it restarts mid-run (its line comes back with it). */
const RESTART_WAIT_MS = 5 * 60_000
/** Reads: safe to ask again when the answer was lost with the connection. */
const READS = new Set(['status', 'routes', 'render/status', 'agent/wait', 'agent/reply', 'timeline/get'])
/** True once a call of this run reached Takt: only then is a failure a restart and not "Takt is not open". */
let reached = false

/**
 * After Takt restarts it listens on a new port with a new token, so a call that cannot reach it reads the endpoint file
 * again and asks again, for up to five minutes. A change is asked again only when it cannot have arrived (connection
 * refused, or the token was refused), so nothing is applied twice.
 */
export function client(ep) {
  const once = callOnce(ep)
  return async (route, body) => {
    for (const since = Date.now(); ; ) {
      try {
        const json = await once(route, body)
        reached = true
        return json
      } catch (e) {
        const refused = e.cause?.code === 'ECONNREFUSED'
        const lost = e instanceof TypeError && (body === undefined || READS.has(route))
        if (!reached || !(refused || lost || e.status === 401) || Date.now() - since > RESTART_WAIT_MS) throw e
        await sleep(2000)
        const token = ep.token
        try {
          Object.assign(ep, JSON.parse(readFileSync(ep.file, 'utf8')))
        } catch {
          // Takt is not back yet.
        }
        if (e.status === 401 && ep.token === token) throw e
      }
    }
  }
}

function callOnce(ep) {
  return async (route, body) => {
    const res = await fetch(`${ep.url}/api/storyboard/${route}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${ep.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
    if (json.ok) return json
    if (json.code === 'NO_ROUTE') throw new Error(`This Takt has no ${route} route yet: update Takt (it came with storyboard_footage_import).`)
    const err = new Error(`Takt ${route}: ${json.error ?? `HTTP ${res.status}`}`)
    err.code = json.code
    err.status = res.status
    throw err
  }
}

/** The project a take goes in: one per PR, else one per branch. */
export function projectName(events) {
  if (events.project) return events.project
  const repo = events.git?.repo ?? 'QA'
  if (events.pr) return `${repo} #${events.pr.number}: ${events.pr.title}`.slice(0, 120)
  return `${repo}: ${events.git?.branch ?? events.title}`.slice(0, 120)
}

export async function send(bundle, { taktHome, render = true, tighten = true, log = console.log } = {}) {
  const events = JSON.parse(readFileSync(join(bundle, 'events.json'), 'utf8'))
  const ep = endpoint({ taktHome })
  const name = projectName(events)
  return holdingTakt(ep, name, log, async (background = false) => {
    const handoff = await handOff(bundle, events, client(ep), name, { render, tighten, log, background })
    if (background) await noticeInWindow(client(ep), name, log)
    return handoff
  })
}

async function handOff(bundle, events, window, name, { render, tighten = true, log, background = false }) {
  const { project, created, api } = await openProject(window, name, { background })
  log(`${created ? 'Made' : 'Opened'} the Takt project "${project.name}"${background ? ' in the background' : ''}`)

  const screen = join(bundle, 'screen.mp4')
  const imported = await api('footage/import', { paths: [screen], replace: true })
  if (imported.skipped.length) throw new Error(`Takt could not use ${screen}: ${imported.skipped[0].reason}`)
  log(`Put ${clock(imported.footageEndMs)} of recording on the footage track`)

  // Pinned to the recording (it starts at 0 after a replace), so they move with it when the waits are cut.
  const beats = events.beats
  const first = beats[0]?.startMs ?? 0
  const git = events.git
  const checks = beats.flatMap((b) => b.checks)
  const passed = checks.filter((c) => c.pass).length
  // A client video keeps the check callouts and drops what is for developers: the title card with the branch and
  // commit, which code is on screen, and the end card's tally.
  const client = events.audience === 'client'
  const graphics = client ? [...checkCallouts(checks)] : [
    {
      kind: 'chapter',
      title: events.title.slice(0, 500),
      subtitle: [git?.repo, git?.branch, git?.sha?.slice(0, 7)].filter(Boolean).join(' · '),
      atMs: first + 100,
      durationMs: 3500
    },
    ...sectionGraphics(events),
    ...checkCallouts(checks)
  ]
  const last = beats.at(-1)
  if (!client && checks.length && last) {
    const parts = (events.sections ?? []).length > 1 ? events.sections.map((sec) => `${lower(sec.label)}: ${sec.passed} of ${sec.total}`).join(' · ') : null
    graphics.push({
      kind: 'chapter',
      title: `${passed} of ${checks.length} checks passed`,
      subtitle: [parts, git?.sha?.slice(0, 7), new Date(events.recordedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(' · '),
      atMs: Math.max(first, last.voiceEndMs - 2500),
      durationMs: 3500
    })
  }
  const badges = []
  for (const g of graphics) {
    const { graphic } = await api('graphic/add', g)
    if (g.kind === 'badge') badges.push(graphic.id)
  }
  log(client ? `Added ${graphics.length} graphics: the check callouts (a client video: no title, labels or end card)` : `Added ${graphics.length} graphics: the title, ${(events.sections ?? []).length ? 'the before and after labels, ' : ''}${checks.length} checks and the end card`)

  const words = tighten && (await waitForWords(api, log))
  if (!tighten) {
    log('Left the waits in (--no-tighten)')
  } else if (words) {
    const t = await tightenSections(api, client ? [] : (events.sections ?? []), badges)
    log(`Tightened ${t.pauses + t.deadAir} waits (${(t.removedMs / 1000).toFixed(1)} s out)`)
  } else {
    log('No transcript yet, so the waits were left in: tighten them in Takt once it is ready')
  }

  let video = null
  if (render) {
    const { job } = await api('render/start', { quality: 'final', captions: true })
    video = fileUnderRepo(await waitForRender(api, job.id, log), events.git?.repo, name, log)
    log(`Rendered ${video}`)
  }
  const handoff = { project: project.name, projectDir: project.dir, sourceId: imported.sources[0]?.sourceId, video, sentAt: new Date().toISOString() }
  writeFileSync(join(bundle, 'takt.json'), `${JSON.stringify(handoff, null, 2)}\n`)
  return handoff
}

/**
 * Takt writes a render to <exports root>/<project name>/export-<time>.mp4 and its API takes no folder, so every repo's
 * takes would sit side by side with the user's other projects, in folders with spaces in their names. Moves the video
 * (and its .srt) to <exports root>/<repo>/<take>/<take>-<time>.mp4 instead, with no spaces, and removes Takt's folder
 * once it is empty. The time stays in the name so a new render never replaces an earlier one. Outside a repo there is
 * no <repo> folder. A render from Takt's own Render tab still goes to Takt's folder.
 */
export function fileUnderRepo(video, repo, name, log = () => {}) {
  if (!video) return video
  const inRepo = repo && (name.startsWith(`${repo} `) || name.startsWith(`${repo}:`))
  const take = pathName(inRepo ? name.slice(repo.length) : name).toLowerCase()
  const from = dirname(video)
  const dir = join(dirname(from), ...(repo ? [pathName(repo)] : []), take)
  if (from === dir) return video
  mkdirSync(dir, { recursive: true })
  const stem = basename(video, extname(video))
  const filed = `${take}-${stem.replace(/^export-/, '')}`
  for (const file of readdirSync(from)) {
    if (file === basename(video) || file.startsWith(`${stem}.`)) renameSync(join(from, file), join(dir, filed + file.slice(stem.length)))
  }
  try {
    rmdirSync(from)
  } catch {}
  log(`Filed it under ${dir}`)
  return join(dir, filed + extname(video))
}

/** A name as one folder or file name with no spaces: letters and digits of any script, dots, underscores and hyphens. */
function pathName(name) {
  return (
    String(name)
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}._]+/gu, '-')
      .replace(/^[.-]+/, '')
      .slice(0, 80)
      .replace(/[.-]+$/, '') || 'untitled'
  )
}

/**
 * Cuts the long waits one section at a time, last first so the earlier times still hold. A badge keeps its length when
 * the recording under it gets shorter, so each is then set to where its section starts and ends now.
 */
export async function tightenSections(api, sections, badges) {
  const waits = { longerThanMs: 1500, keepMs: 700 }
  if (!sections.length) return api('footage/tighten', waits)
  const total = { pauses: 0, deadAir: 0, removedMs: 0 }
  const lengths = []
  for (const [i, sec] of [...sections.entries()].reverse()) {
    const t = await api('footage/tighten', { ...waits, fromMs: sec.startMs, ...(i + 1 < sections.length ? { toMs: sec.endMs } : {}) })
    for (const k of Object.keys(total)) total[k] += t[k]
    lengths[i] = sec.endMs - sec.startMs - t.removedMs
  }
  let atMs = sections[0].startMs
  for (const [i, durationMs] of lengths.entries()) {
    await api('graphic/update', { graphicId: badges[i], atMs, durationMs: Math.max(1, durationMs) })
    atMs += durationMs
  }
  return total
}

/**
 * Which code is on screen: a badge that stays up top left through each section ("Before this PR · develop 1a2b3c4",
 * then "With this PR · its branch"), and a card at the cut into the PR, so the viewer always knows which they are
 * watching. A take that had nothing to show from before says why on a card after the title.
 */
function sectionGraphics(events) {
  const out = []
  const sections = events.sections ?? []
  for (const [i, sec] of sections.entries()) {
    const where = [sec.ref, sec.sha?.slice(0, 7)].filter(Boolean).join(' ')
    out.push({ kind: 'badge', title: [sec.label, where].filter(Boolean).join(' · ').slice(0, 500), position: 'top-left', atMs: sec.startMs, durationMs: Math.max(1, sec.endMs - sec.startMs) })
    if (i > 0) out.push({ kind: 'chapter', title: sec.label, subtitle: where || undefined, atMs: sec.startMs + 100, durationMs: 2500 })
  }
  if (events.beforeSkipped) {
    const first = events.beats[0]?.startMs ?? 0
    out.push({ kind: 'chapter', title: 'Nothing to show from before', subtitle: events.beforeSkipped.slice(0, 500), atMs: first + 3700, durationMs: 3000 })
  }
  return out
}

/**
 * A callout for each check when it happened; checks that finish within a few ms of each other go one after another
 * in the same corner, each up long enough to read, rather than on top of each other.
 */
function checkCallouts(checks) {
  const STEP_MS = 1600
  const starts = []
  // Just after it shows (never before: tightening can cut the still moment that leads up to it).
  for (const c of checks) starts.push(Math.max(c.atMs + 50, starts.length ? starts.at(-1) + STEP_MS : 0))
  return checks.map((c, i) => ({
    kind: 'callout',
    title: (c.pass || !c.saw ? `${c.pass ? '✓' : '✗'} ${c.label}` : `✗ ${c.label}, saw “${c.saw}”`).slice(0, 500),
    position: 'top-right',
    atMs: starts[i],
    durationMs: i + 1 < checks.length ? Math.min(3500, starts[i + 1] - starts[i]) : 3500
  }))
}

/** Waits for Takt's own transcript of the recording (tighten and pinned words need it); false when it never comes. */
async function waitForWords(api, log, timeoutMs = 240_000) {
  let said = ''
  for (const end = Date.now() + timeoutMs; Date.now() < end; await sleep(3000)) {
    const t = await api('footage/transcript', {})
    if (!t.pending.length) return t.words > 0
    const state = t.pending.map((p) => p.state).join(', ')
    if (state !== said) log(`Waiting for Takt's transcript (${state})`)
    said = state
    if (t.pending.every((p) => p.state === 'none' || p.state === 'failed')) return false
  }
  return false
}

export async function waitForRender(api, jobId, log, timeoutMs = 20 * 60_000) {
  let shown = -1
  let said = ''
  for (let end = Date.now() + timeoutMs; Date.now() < end; await sleep(2000)) {
    const { job } = await api('render/status', { jobId })
    if (job.state === 'done') return job.outputPath
    if (job.state === 'failed' || job.state === 'cancelled') throw new Error(`Takt's render ${job.state}: ${job.error ?? job.message ?? ''}`)
    if (job.state === 'queued') {
      // Other renders are ahead in Takt's line: the 20 minutes count from when this one starts.
      end = Date.now() + timeoutMs
      const line = `Waiting in Takt's render line, place ${job.queuePosition ?? '?'}${job.estimatedStartAt ? ` (starts about ${new Date(job.estimatedStartAt).toLocaleTimeString('en-US')})` : ''}`
      if (line !== said) log(line)
      said = line
      continue
    }
    const pct = Math.floor(job.progress * 10) * 10
    if (pct !== shown) log(`Rendering ${pct}%`)
    shown = pct
  }
  throw new Error('Takt is still rendering after 20 minutes: look in its Render tab')
}

/** The open notes on the take's video, each placed back on the page: which beat, what was on screen, what was near. */
export async function notes(bundle, { taktHome, all = false } = {}) {
  const events = JSON.parse(readFileSync(join(bundle, 'events.json'), 'utf8'))
  const ep = endpoint({ taktHome })
  return holdingTakt(ep, projectName(events), console.error, (background = false) => readNotes(bundle, events, client(ep), all, background))
}

async function readNotes(bundle, events, window, all, background = false) {
  const { api } = await openProject(window, projectName(events), { create: false, background })
  const { notes: list } = await api('notes/list', { all })
  const out = []
  for (const note of list) {
    let recordingMs = null
    let frame = null
    if (!note.cutAway) {
      try {
        const f = await api('footage/frame', { ms: note.atMs, maxEdge: 1280 })
        recordingMs = f.recordingMs
        frame = f.image.path
      } catch {
        // A note on a stretch with no recording (a title over nothing): it stays unplaced.
      }
    }
    out.push({ ...note, recordingMs, frame, place: recordingMs === null ? null : placeOn(events, recordingMs, note.marks) })
  }
  writeFileSync(join(bundle, 'notes.json'), `${JSON.stringify(out, null, 2)}\n`)
  return out
}

/** What the recording showed at `ms`: the beat, the page, the last thing done, and what each drawn mark landed on. */
function placeOn(events, ms, marks = []) {
  const beat = events.beats.find((b) => ms >= b.startMs && ms < b.endMs) ?? events.beats.findLast((b) => b.startMs <= ms) ?? null
  const url = events.navigations.findLast((n) => n.atMs <= ms)?.url ?? events.url ?? null
  const actions = events.beats.flatMap((b) => b.actions)
  const recent = actions.findLast((a) => a.startMs <= ms) ?? null
  const { width, height } = events.viewport
  const onPage = marks.map((m) => {
    const nums = (axis) => {
      const r = new RegExp(`${axis} ([0-9.]+)(?:–([0-9.]+))?`).exec(m.where)
      return r ? [Number(r[1]), Number(r[2] ?? r[1])] : null
    }
    const x = nums('x')
    const y = nums('y')
    if (!x || !y) return { label: m.label, where: m.where }
    const box = { x: Math.round(x[0] * width), y: Math.round(y[0] * height), width: Math.round((x[1] - x[0]) * width), height: Math.round((y[1] - y[0]) * height) }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const hit = actions
      .filter((a) => a.box && Math.abs(a.startMs - ms) < 20_000)
      .find((a) => cx >= a.box.x - 12 && cx <= a.box.x + a.box.width + 12 && cy >= a.box.y - 12 && cy <= a.box.y + a.box.height + 12)
    return { label: m.label, kind: m.kind, pagePx: box, ...(hit ? { target: hit.target } : {}) }
  })
  return { beat: beat ? { n: beat.n, say: beat.say, ...(beat.section ? { section: beat.section } : {}) } : null, url, lastAction: recent ? { kind: recent.kind, target: recent.target, atMs: recent.startMs } : null, marks: onPage }
}

export async function noteDone(bundle, noteId, summary, { taktHome } = {}) {
  const events = JSON.parse(readFileSync(join(bundle, 'events.json'), 'utf8'))
  const ep = endpoint({ taktHome })
  return holdingTakt(ep, projectName(events), console.error, async (background = false) => {
    const { api } = await openProject(client(ep), projectName(events), { create: false, background })
    return api('note/done', { noteId, summary })
  })
}
