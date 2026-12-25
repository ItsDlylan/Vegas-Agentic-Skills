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

/** The camera moves the demo asks for: `zoom` on a beat closes in on everything its actions and checks touched. */
export function zooms(scenes, viewport, log = () => {}) {
  return scenes.flatMap(({ beats }) =>
    beats.flatMap(({ zoom, played }) => {
      if (!zoom) return []
      const boxes = [...played.actions, ...played.checks].flatMap((x) => (x.box?.width ? [x.box] : []))
      if (!boxes.length) return []
      const left = clamp(Math.min(...boxes.map((b) => b.x)) / viewport.width, 0, 0.98)
      const top = clamp(Math.min(...boxes.map((b) => b.y)) / viewport.height, 0, 0.98)
      const right = clamp(Math.max(...boxes.map((b) => b.x + b.width)) / viewport.width, left + 0.01, 1)
      const bottom = clamp(Math.max(...boxes.map((b) => b.y + b.height)) / viewport.height, top + 0.01, 1)
      // Closer than this would cut off part of what the beat is about.
      const fits = 0.95 / Math.max(right - left, bottom - top)
      if (fits < (typeof zoom === 'number' ? zoom : 1.25)) log(`Beat ${played.n}: what it touches spans too much of the screen for this zoom${fits < 1.25 ? ', so it stays wide' : `, so it zooms ${fits.toFixed(2)}×`}`)
      if (fits < 1.25) return []
      const scale = typeof zoom === 'number' ? Math.min(zoom, fits) : clamp(0.6 / Math.max(right - left, bottom - top), 1.25, 1.8)
      const fromMs = Math.max(played.startMs, (played.actions[0]?.startMs ?? played.startMs) - 300)
      return [{ fromMs: Math.round(fromMs), toMs: Math.round(played.endMs - 150), scale: Number(scale.toFixed(2)), target: { kind: 'box', box: { x: left, y: top, w: right - left, h: bottom - top } } }]
    })
  )
}

async function setCamera(api, sourceId, demo, beats, log) {
  if (demo.camera === 'follow') {
    await api('screen/camera', { sourceId, on: true })
    return log('Camera: Takt follows the clicks and typing')
  }
  if (!beats.length) return
  let view = await api('screen/camera', { sourceId, on: true, beats })
  for (const end = Date.now() + 180_000; view.finding && Date.now() < end; await sleep(3000)) view = await api('screen/camera', { sourceId })
  // Takt plans zooms of its own around these; the demo keeps only the ones it asked for.
  const drop = view.beats.filter((b) => b.by === 'auto').map((b) => b.fromMs)
  if (drop.length) view = await api('screen/camera', { sourceId, drop })
  log(`Camera: ${view.beats.length} zooms${view.finding ? ' (Takt is still studying the recording and may add its own: look at them)' : ''}`)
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
  await setCamera(api, sourceId, demo, zooms(scenes, events.viewport, log), log)
  if (demo.music) state.clips = await addMusic(api, demo.music, events.durationMs)
  save()

  const { errors = [] } = await api('preview/errors')
  if (errors.length) throw new Error(`A scene has errors: ${errors.map((e) => `${e.sceneId ?? ''} ${e.message}`).join('; ')}`)
  return { api, window, project, scenes, events }
}

/** One picture of the whole demo: each generated scene once it has built and as it holds, each screen beat as it ends. */
export async function sheet({ api, scenes }) {
  const times = scenes.flatMap(({ scene, startMs, durationMs: ms, beats }) => ('graphic' in scene ? [startMs + ms * 0.35, startMs + ms * 0.8] : beats.map((b) => b.played.endMs - 400)))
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
