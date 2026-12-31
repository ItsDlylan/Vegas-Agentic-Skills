/** Lays a recorded demo out in its own Takt project: the recording, a scene over each stretch of it, the camera, the music. */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { phraseAt } from '../../../takt-record/scripts/lib/narration.mjs'
import { client, endpoint, fileUnderRepo, waitForRender } from '../../../takt-record/scripts/lib/takt.mjs'
import { clamp, clock, durationMs, ffmpegTools, sleep } from '../../../takt-record/scripts/lib/util.mjs'
import { cuesOf, placed } from './script.mjs'

const PAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scenes')

export async function openProject(demo, { taktHome } = {}) {
  const window = client(endpoint({ taktHome }))
  const opened = await window('project/open', { name: demo.project, create: true, focus: false })
  const projectId = opened.projectId ?? opened.project?.id
  if (!projectId) throw new Error('This Takt cannot work on a project in the background: update Takt')
  return { window, project: opened.project, created: opened.created, api: (route, body = {}) => window(route, { ...body, projectId }) }
}

/** The scenes and music an earlier send of this demo put there. Anything else in the project stops the send: it is someone's work. */
async function earlier(api, demo, project) {
  const mine = existsSync(demo.stateFile) ? JSON.parse(readFileSync(demo.stateFile, 'utf8')) : null
  const known = mine?.projectDir === project.dir ? mine : { scenes: [], clips: [] }
  const timeline = await api('timeline/get')
  const others = timeline.scenes.filter((s) => !known.scenes.includes(s.id))
  if (others.length) throw new Error(`The Takt project "${demo.project}" has scenes this demo did not make (${others.map((s) => s.name).join(', ')}). Give the demo another "project" name.`)
  if (timeline.scenes.length) await api('checkpoint/save', { name: `Before the demo was sent again, ${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` })
  const clips = (timeline.tracks ?? []).flatMap((t) => t.clips ?? []).concat(timeline.clips ?? []).map((c) => c.id)
  return { scenes: timeline.scenes.map((s) => s.id), clips: known.clips.filter((id) => clips.includes(id)) }
}

/** Writes a scene's page and its scene.json: overlay, so the recording shows wherever the page paints nothing. */
function writeScene(files, demo, at) {
  const { scene } = at
  const props = { theme: demo.theme }
  if ('screen' in scene) copyFileSync(join(PAGES, 'screen', 'index.html'), join(files.dir, 'index.html'))
  else {
    const { do: _do, say: _say, seed: _seed, file, ...shown } = scene
    Object.assign(props, shown, { cues: cuesOf(at), opens: at.startMs === 0, closes: at.last, afterCard: at.afterCard, beforeCard: at.beforeCard })
    for (const key of ['image', 'logo']) {
      if (!scene[key]) continue
      mkdirSync(files.assets, { recursive: true })
      const name = `${key}${extname(scene[key])}`
      copyFileSync(scene[key], join(files.assets, name))
      props[key] = `assets/${name}`
    }
    if (scene.graphic === 'html') {
      cpSync(dirname(file), files.dir, { recursive: true, filter: (from) => basename(from) !== 'scene.json' })
      if (basename(file) !== 'index.html') copyFileSync(file, join(files.dir, 'index.html'))
    } else copyFileSync(join(PAGES, 'graphic', 'index.html'), join(files.dir, 'index.html'))
  }
  const meta = JSON.parse(readFileSync(files.meta, 'utf8'))
  writeFileSync(files.meta, `${JSON.stringify({ ...meta, overlay: true, layout: 'responsive', props }, null, 2)}\n`)
}

/** What the viewer watches while these play: the camera goes to each in turn. */
const WATCHED = new Set(['click', 'rightClick', 'drag', 'hover', 'type', 'select', 'upload', 'look'])
/** These move the page itself, so the camera lets go of what it held before them. */
const PAGE_MOVES = new Set(['goto', 'scroll'])
/** The camera sets off this long before the action, and a shot shorter than SHOT_MS joins the next one. */
const LEAD_MS = 450
const SHOT_MS = 800
/** Two shots this close pan from one to the next; further apart, the picture goes wide between them. */
const PAN_MS = 1500
/** A field is as wide as the page, and the words are at its start: a typing shot frames this much of it. */
const TYPED_SHARE = 0.3
const [LEAST, USUAL, MOST] = [1.25, 1.6, 2.2]

const unionOf = (a, b) => {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}
/** The closest a shot can go without cutting off its box. */
const fitOf = (box) => 0.9 / Math.max(box.w, box.h)

/**
 * The camera moves the demo asks for. A beat with `zoom` is one shot per thing it touches, in order: each click or field
 * as the cursor gets to it, then the result, which is its `look`s, or else what its checks found. One box round all of
 * them would be centred on the empty space between a button on the left and the panel it opens on the right.
 */
export function zooms(scenes, { viewport, navigations = [] }, log = () => {}) {
  const share = (box, kind) => {
    const x = clamp(box.x / viewport.width, 0, 0.98)
    const y = clamp(box.y / viewport.height, 0, 0.98)
    const right = clamp((box.x + box.width) / viewport.width, x + 0.01, 1)
    return { x, y, w: Math.min(right - x, kind === 'type' ? TYPED_SHARE : 1), h: clamp((box.y + box.height) / viewport.height, y + 0.01, 1) - y }
  }
  return scenes.flatMap(({ beats }) => {
    const shots = []
    // When the page moved under the camera. A new page is logged once the next step is done, so it counts from the end of the click that opened it.
    const played = beats.flatMap((b) => b.played.actions)
    const opened = navigations.flatMap(({ atMs }) => played.findLast((a) => WATCHED.has(a.kind) && a.endMs <= atMs && atMs <= (played[played.indexOf(a) + 1]?.endMs ?? a.endMs) + 100)?.endMs ?? [])
    const moved = played.filter((a) => PAGE_MOVES.has(a.kind)).map((a) => a.startMs - 200).concat(opened)
    for (const { zoom, do: steps = [], played } of beats) {
      if (!zoom) continue
      const asked = typeof zoom === 'number' ? zoom : null
      const own = []
      let free = played.startMs
      for (const a of played.actions) {
        if (WATCHED.has(a.kind) && a.box?.width) own.push({ fromMs: Math.max(free, a.startMs - LEAD_MS), box: share(a.box, a.kind), scale: steps[a.n - 1]?.scale ?? asked, what: a.target })
        if (PAGE_MOVES.has(a.kind) || a.kind.startsWith('waitFor')) free = a.endMs
      }
      const seen = played.checks.filter((c) => c.box?.width)
      if (seen.length && !played.actions.some((a) => a.kind === 'look')) {
        own.push({ fromMs: Math.max(free, played.actions.at(-1)?.endMs ?? 0), box: seen.map((c) => share(c.box)).reduce(unionOf), scale: asked, what: seen.map((c) => c.label).join(', ') })
      }
      own.forEach((s, i) => { s.toMs = own[i + 1]?.fromMs ?? played.endMs })
      for (const shot of own) {
        const fits = fitOf(shot.box)
        if (fits < LEAST) {
          log(`Beat ${played.n}: "${shot.what}" is too wide to zoom on, so it stays wide. Use look on something smaller`)
          continue
        }
        const scale = Math.min(shot.scale ?? clamp(0.45 / Math.max(shot.box.w, shot.box.h), USUAL, MOST), fits)
        const last = shots.at(-1)
        const still = last && shot.fromMs - last.toMs <= PAN_MS && !moved.some((ms) => ms >= last.fromMs && ms <= shot.fromMs)
        const both = still ? unionOf(last.box, shot.box) : null
        // Side by side already: the camera holds still instead of nudging over. Too short to settle: go straight to the next.
        if (both && fitOf(both) >= Math.max(scale, last.scale)) Object.assign(last, { box: both, scale: Math.max(scale, last.scale), toMs: shot.toMs, what: `${last.what}, ${shot.what}` })
        else if (still && last.toMs - last.fromMs < SHOT_MS) Object.assign(last, { ...shot, scale, fromMs: last.fromMs })
        else {
          if (still) last.toMs = shot.fromMs
          shots.push({ ...shot, scale })
        }
      }
    }
    // Wide before the page moves.
    for (const s of shots) s.toMs = Math.min(s.toMs, ...moved.filter((ms) => ms > s.fromMs))
    return shots
      .filter((s) => s.toMs - s.fromMs >= SHOT_MS)
      .map((s) => ({ fromMs: Math.round(s.fromMs), toMs: Math.round(s.toMs), scale: Number(s.scale.toFixed(2)), target: { kind: 'box', box: s.box }, what: s.what }))
  })
}

async function setCamera(api, sourceId, demo, shots, log) {
  if (demo.camera === 'follow') {
    await api('screen/camera', { sourceId, on: true })
    return log('Camera: Takt follows the clicks and typing')
  }
  if (!shots.length) return
  const beats = shots.map(({ what: _what, ...beat }) => beat)
  let view = await api('screen/camera', { sourceId, on: true, style: 'lock', beats })
  for (const end = Date.now() + 180_000; view.finding && Date.now() < end; await sleep(3000)) view = await api('screen/camera', { sourceId })
  // Takt plans zooms of its own around these; the demo keeps only the ones it asked for.
  const drop = view.beats.filter((b) => b.by === 'auto').map((b) => b.fromMs)
  if (drop.length) view = await api('screen/camera', { sourceId, drop })
  log(`Camera: ${view.beats.length} zooms${view.finding ? ' (Takt is still studying the recording and may add its own: look at them)' : ''}`)
  for (const s of shots) log(`  ${(s.fromMs / 1000).toFixed(1)}–${(s.toMs / 1000).toFixed(1)} s at ${s.scale}×: ${s.what}`)
}

async function addMusic(api, music, totalMs) {
  const { asset } = await api('audio/import', { path: music.file, kind: 'music' })
  const length = await durationMs(ffmpegTools().ffprobe, music.file)
  const clips = []
  for (let at = 0; at < totalMs; at += length) {
    const last = at + length >= totalMs
    const { clip } = await api('clip/add', { assetId: asset.id, trackKind: 'music', startMs: at, durationMs: Math.round(Math.min(length, totalMs - at)), gainDb: music.gainDb, ...(at === 0 ? { fadeInMs: 600 } : {}), ...(last ? { fadeOutMs: Math.min(2000, Math.round(totalMs - at)) } : {}) })
    clips.push(clip.id)
  }
  return clips
}

export async function lay(demo, bundle, { taktHome, log = console.log } = {}) {
  const events = JSON.parse(readFileSync(join(bundle, 'events.json'), 'utf8'))
  const scenes = placed(demo, events)
  scenes.at(-1).last = true
  // Between two cards the panel stays: sliding it away would show the recording for a moment.
  const card = (s) => s && 'graphic' in s.scene && s.scene.graphic !== 'html'
  scenes.forEach((s, i) => { s.afterCard = card(s) && card(scenes[i - 1]); s.beforeCard = card(s) && card(scenes[i + 1]) })
  const { api, project, created, window } = await openProject(demo, { taktHome })
  log(`${created ? 'Made' : 'Opened'} the Takt project "${project.name}" in the background`)
  const old = await earlier(api, demo, project)

  const state = { projectDir: project.dir, bundle, scenes: [...old.scenes], clips: [...old.clips] }
  const save = () => writeFileSync(demo.stateFile, `${JSON.stringify(state, null, 2)}\n`)
  const imported = await api('footage/import', { paths: [join(bundle, 'screen.mp4')], replace: true })
  if (imported.skipped.length) throw new Error(`Takt could not use the recording: ${imported.skipped[0].reason}`)
  const sourceId = imported.sources[0].sourceId

  for (const at of scenes) {
    const name = at.scene.screen ?? at.scene.title ?? at.scene.heading ?? at.scene.label ?? at.scene.graphic
    const { scene } = await api('scene/create', { name: String(name).slice(0, 80), durationMs: at.durationMs, runtime: 'web' })
    state.scenes.push(scene.id)
    save()
    writeScene(scene.files, demo, at)
  }
  // After the new ones are in: Takt keeps at least one scene in a project.
  for (const sceneId of old.scenes) await api('scene/delete', { sceneId })
  for (const clipId of old.clips) await api('clip/remove', { clipId })
  Object.assign(state, { scenes: state.scenes.filter((id) => !old.scenes.includes(id)), clips: [] })
  save()
  let shown = 0
  for (const { beats } of scenes) {
    for (const { show = [], say, played } of beats) {
      for (const { at, ...g } of show) {
        await api('graphic/add', { ...g, atMs: played.startMs + (at ? phraseAt(say, at, played.voiceMs) : 200) })
        shown++
      }
    }
  }
  log(`Laid out ${scenes.filter((s) => 'graphic' in s.scene).length} generated scenes, ${scenes.filter((s) => 'screen' in s.scene).length} screen scenes and ${shown} graphics over them`)
  if (demo.frame) await api('screen/style', { sourceId, look: { padding: 0.05, radius: 0.02, shadow: true, ...(typeof demo.frame === 'string' ? { background: demo.frame } : demo.frame) } })
  const shots = zooms(scenes, events, log)
  await setCamera(api, sourceId, demo, shots, log)
  if (demo.music) state.clips = await addMusic(api, demo.music, events.durationMs)
  save()

  const { errors = [] } = await api('preview/errors')
  if (errors.length) throw new Error(`A scene has errors: ${errors.map((e) => `${e.sceneId ?? ''} ${e.message}`).join('; ')}`)
  return { api, window, project, scenes, events, shots: demo.camera === 'follow' ? [] : shots }
}

/** One picture of the whole demo: each generated scene once it has built and as it holds, each screen beat as it ends and each zoom as it holds. */
export async function sheet({ api, scenes, shots }) {
  const times = scenes.flatMap(({ scene, startMs, durationMs: ms, beats }) => ('graphic' in scene ? [startMs + ms * 0.35, startMs + ms * 0.8] : beats.map((b) => b.played.endMs - 400))).concat(shots.map((s) => (s.fromMs + s.toMs) / 2)).sort((a, b) => a - b)
  const step = Math.ceil(times.length / 24)
  const { image } = await api('frame/contact-sheet', { timesMs: times.filter((_, i) => i % step === 0).map(Math.round) })
  return image.path
}

/** Files every shape of one render, and its captions, together; returns where the first one went. */
export function fileAll(video, formats, repo, name) {
  const stem = basename(video, extname(video)).replace(new RegExp(`-(${(formats ?? []).join('|') || '$^'})$`), '')
  const siblings = readdirSync(dirname(video)).filter((f) => f.startsWith(stem) && f !== basename(video))
  const from = dirname(video)
  const filed = fileUnderRepo(video, repo, name)
  for (const f of siblings) if (existsSync(join(from, f))) fileUnderRepo(join(from, f), repo, name)
  return filed
}

export async function render({ api, window, project, events }, demo, log = console.log) {
  const { job } = await api('render/start', { quality: 'final', loudnessLufs: -14, ...(demo.captions ? { captions: true } : {}), ...(demo.formats ? { formats: demo.formats } : {}) })
  const video = fileAll(await waitForRender(api, job.id, log), demo.formats, events.git?.repo, project.name)
  await window('project/open', { name: project.name, create: false }).catch((err) => log(`Could not show the project in Takt's window: ${err.message}`))
  log(`Rendered ${clock(events.durationMs)}`)
  return video
}
