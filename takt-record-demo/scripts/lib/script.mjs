/** The demo file: read, checked, and turned into the take the recorder plays. See ../../SKILL.md for the format. */
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { phraseAt } from '../../../takt-record/scripts/lib/narration.mjs'
import { slug } from '../../../takt-record/scripts/lib/util.mjs'

/** What each generated graphic must be given. */
const GRAPHICS = {
  title: ['title'],
  points: ['heading', 'items'],
  flow: ['items'],
  stat: ['value', 'label'],
  image: ['image'],
  end: ['title'],
  html: ['file']
}
const SHOW = ['callout', 'keyword', 'name-tag', 'stat', 'badge', 'code', 'terminal', 'bars', 'versus', 'receipt', 'split', 'trend']
/** Said at about this many words a second; used to estimate, never to time. */
const WORDS_PER_SECOND = 2.6

export const THEME = { background: '#101114', text: '#f4f3ef', muted: '#9a9da5', accent: '#7c5cff' }

const textOf = (item) => (typeof item === 'string' ? item : item.text)

export function loadDemo(path) {
  const file = resolve(path)
  const dir = dirname(file)
  const demo = JSON.parse(readFileSync(file, 'utf8'))
  const problems = []
  const need = (ok, message) => ok || problems.push(message)
  need(typeof demo.title === 'string' && demo.title, 'title: what the demo is about')
  need(Array.isArray(demo.scenes) && demo.scenes.length, 'scenes: at least one')
  need(demo.app?.url || demo.app?.cdp, 'app: { "url": "..." }, or { "cdp": port, "page": "..." } for an app that is already running')
  for (const key of Object.keys(demo.theme ?? {})) need(key in THEME, `theme.${key}: one of ${Object.keys(THEME).join(', ')}`)
  if (demo.music) {
    demo.music = { gainDb: -20, ...(typeof demo.music === 'string' ? { file: demo.music } : demo.music) }
    demo.music.file = resolve(dir, demo.music.file ?? '')
    need(existsSync(demo.music.file), `music: no file at ${demo.music.file}`)
  }

  const phrase = (line, at, where) => {
    if (!at) return
    try {
      phraseAt(line ?? '', at, 1)
    } catch (err) {
      problems.push(`${where}: ${err.message}`)
    }
  }
  for (const [i, scene] of (demo.scenes ?? []).entries()) {
    const where = `scenes[${i}]`
    if ('graphic' in scene === 'screen' in scene) {
      problems.push(`${where}: give "graphic" or "screen", one of them`)
      continue
    }
    if ('screen' in scene) {
      need(Array.isArray(scene.beats) && scene.beats.length, `${where}.beats: at least one beat`)
      for (const [j, beat] of (scene.beats ?? []).entries()) {
        for (const [k, g] of (beat.show ?? []).entries()) {
          need(SHOW.includes(g.kind), `${where}.beats[${j}].show[${k}].kind: one of ${SHOW.join(', ')}`)
          need(g.title, `${where}.beats[${j}].show[${k}].title: the words on it`)
          phrase(beat.say, g.at, `${where}.beats[${j}].show[${k}].at`)
        }
      }
      continue
    }
    const fields = GRAPHICS[scene.graphic]
    if (!fields) {
      problems.push(`${where}.graphic: one of ${Object.keys(GRAPHICS).join(', ')} (got ${scene.graphic})`)
      continue
    }
    for (const f of fields) need(scene[f] !== undefined, `${where}.${f}: a ${scene.graphic} graphic needs it`)
    need(scene.say || scene.holdMs, `${where}: a silent graphic needs holdMs, how long it stays`)
    for (const key of ['image', 'logo', 'file']) {
      if (!scene[key]) continue
      scene[key] = resolve(dir, scene[key])
      need(existsSync(scene[key]), `${where}.${key}: no file at ${scene[key]}`)
    }
    if (scene.items) {
      need(scene.items.length <= (scene.graphic === 'flow' ? 5 : 6), `${where}.items: ${scene.items.length} is too many to read; split the scene`)
      for (const [k, item] of scene.items.entries()) {
        need(textOf(item), `${where}.items[${k}]: text`)
        phrase(scene.say, item.at, `${where}.items[${k}].at`)
      }
    }
    if (scene.graphic === 'stat') need(Number.isFinite(scene.value), `${where}.value: a number (put units in prefix or suffix)`)
  }
  if (problems.length) throw new Error(`${path} is not a demo yet:\n  ${problems.join('\n  ')}`)
  const name = basename(file, extname(file))
  return { ...demo, theme: { ...THEME, ...demo.theme }, project: demo.project ?? `${demo.title} (demo)`, file, dir, name: slug(name), voiceDir: join(dir, `${name}-voice`), stateFile: join(dir, `${name}-takt.json`) }
}

/** Every beat in order, with the scene it belongs to. A graphic is one beat; what it does plays unseen behind it. */
export function beatsOf(demo) {
  return demo.scenes.flatMap((scene, s) => ('graphic' in scene ? [{ scene: s, beat: { say: scene.say, seed: scene.seed, do: scene.do, holdMs: scene.holdMs ?? 500 } }] : scene.beats.map((beat) => ({ scene: s, beat }))))
}

/** The lines as Takt's voice speaks them: null for a silent beat. */
export const linesOf = (demo) => beatsOf(demo).map(({ beat }) => (beat.say ? { text: beat.say, ...(beat.seed === undefined ? {} : { seed: beat.seed }) } : null))

export function takeOf(demo, { voiced }) {
  const say = demo.voice?.say
  return {
    title: demo.title,
    project: demo.project,
    audience: 'client',
    outlines: false,
    before: { skip: 'A demo shows the product as it is.' },
    ...demo.app,
    ...(voiced && !say ? { voiceClips: demo.voiceDir, voiceName: `${demo.voice ?? 'me'} (Takt)` } : {}),
    ...(say ? { voice: say } : {}),
    beats: beatsOf(demo).map(({ beat }) => ({
      ...(beat.say ? { say: beat.say } : {}),
      ...(beat.do ? { do: beat.do } : {}),
      ...(beat.check ? { check: beat.check } : {}),
      ...(beat.holdMs ? { holdMs: beat.holdMs } : {})
    }))
  }
}

/** The running order with an estimated length, for the user to read before anything is recorded. */
export function runningOrder(demo) {
  let total = 0
  const rows = demo.scenes.flatMap((scene, s) => {
    const beats = beatsOf(demo).filter((b) => b.scene === s).map((b) => b.beat)
    const seconds = beats.reduce((sum, b) => sum + (b.say ? b.say.split(/\s+/).length / WORDS_PER_SECOND + 0.6 : 0) + (b.holdMs ?? 0) / 1000, 0)
    total += seconds
    const what = 'graphic' in scene ? `${scene.graphic} graphic: ${scene.title ?? scene.heading ?? scene.label ?? basename(scene.file ?? scene.image ?? '')}` : `screen: ${scene.screen}`
    return [`${s + 1}. ${what} (about ${Math.round(seconds)} s)`, ...beats.map((b) => `     ${b.say ? `"${b.say}"` : '(silent)'}`)]
  })
  return { text: rows.join('\n'), seconds: Math.round(total) }
}

/** The scenes with their place in the recording. They meet end to end, so nothing uncovered shows between them. */
export function placed(demo, events) {
  const owners = beatsOf(demo)
  if (owners.length !== events.beats.length) throw new Error(`The recording has ${events.beats.length} beats and the demo ${owners.length}: record it again`)
  const firstBeat = demo.scenes.map((_, s) => owners.findIndex((o) => o.scene === s))
  return demo.scenes.map((scene, s) => {
    const startMs = s === 0 ? 0 : events.beats[firstBeat[s]].startMs
    const endMs = s + 1 < demo.scenes.length ? events.beats[firstBeat[s + 1]].startMs : events.durationMs
    const beats = owners.flatMap((o, i) => (o.scene === s ? [{ ...o.beat, played: events.beats[i] }] : []))
    return { scene, startMs, durationMs: endMs - startMs, beats }
  })
}

/** Scene-local ms at which each item of a graphic comes in: as its phrase is said, else spread over the line. */
export function cuesOf({ scene, startMs, durationMs, beats }) {
  const played = beats[0].played
  const lead = played.startMs - startMs
  const span = played.voiceMs || durationMs - lead
  const n = scene.items?.length ?? 0
  // A point never comes in before the one above it.
  let previous = -Infinity
  return (scene.items ?? []).map((item, i) => {
    const wanted = item.at ? Math.max(0, phraseAt(scene.say, item.at, played.voiceMs) - 150) : 500 + (i * span * 0.75) / n
    previous = Math.max(previous + 350, Math.round(lead + wanted))
    return previous
  })
}
