#!/usr/bin/env node
/**
 * Makes a scripted product demo: generated scenes and screen recordings under one narration. See ../SKILL.md.
 *
 *   demo.mjs plan <demo.json>       the running order, every line and an estimated length
 *   demo.mjs rehearse <demo.json>   play the screen scenes fast, no recording: are the targets and checks right?
 *   demo.mjs voice <demo.json>      speak the lines that changed and list words that were not heard
 *   demo.mjs run <demo.json>        voice, record, lay out in Takt, render, then check the video
 *   demo.mjs lay <demo.json>        lay the last recording out again and render it (after changing graphics, zooms, music)
 *
 * Options: --takt-home <dir>  --no-render (stop at the picture of every scene)  --headed
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clock, durationMs, ffmpegTools, gitInfo, run } from '../../takt-record/scripts/lib/util.mjs'
import { linesOf, loadDemo, runningOrder, takeOf } from './lib/script.mjs'
import { lay, render, sheet } from './lib/studio.mjs'
import { hear, speak, unheard } from './lib/voice.mjs'

const RECORDER = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'takt-record', 'scripts', 'takt-record.mjs')

function parse(argv) {
  const opts = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--takt-home') opts.taktHome = argv[++i]
    else if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = true
    else opts._.push(argv[i])
  }
  return opts
}

/** Runs the takt-record recorder on the demo's take. Not spawnSync: that stops this process from seeing Takt close an idle connection, and the next call to Takt then fails on it. */
async function recorder(command, demo, args, opts, voiced) {
  // Beside the demo file, so an upload's path is relative to the file the author wrote.
  const file = join(demo.dir, `.${demo.name}-take.json`)
  try {
    writeFileSync(file, JSON.stringify(takeOf(demo, { voiced }), null, 2))
    const child = spawn(process.execPath, [RECORDER, command, file, ...args, ...(opts.headed ? ['--headed'] : [])], { stdio: 'inherit' })
    return await new Promise((done, fail) => child.on('error', fail).on('close', (code) => done(code ?? 1)))
  } finally {
    rmSync(file, { force: true })
  }
}

async function voice(demo, opts) {
  if (demo.voice?.say) return console.log(`Voice: macOS ${demo.voice.say}`)
  const lines = linesOf(demo)
  const fresh = await speak(lines, { dir: demo.voiceDir, voice: demo.voice, taktHome: opts.taktHome })
  if (!fresh.length) return console.log('Voice: every line is already spoken')
  for (const i of fresh) {
    const heard = await hear(join(demo.voiceDir, `voice-${i + 1}.wav`))
    if (heard === null) return console.log('Not checked: whisper-cli or its model is missing (brew install whisper-cpp, WHISPER_MODEL)')
    const missing = unheard(lines[i].text, heard)
    console.log(`${missing.length ? '?' : '✓'} ${i + 1}. ${lines[i].text}${missing.length ? `\n     heard: ${heard}\n     not heard: ${missing.join(', ')}` : ''}`)
  }
}

async function finish(demo, bundle, opts) {
  const laid = await lay(demo, bundle, { taktHome: opts.taktHome })
  console.log(`Every scene: ${await sheet(laid)}`)
  if (opts['no-render']) return 0
  const video = await render(laid, demo)
  const { ffmpeg, ffprobe } = ffmpegTools()
  const last = join(bundle, 'last-frame.png')
  await run(ffmpeg, ['-v', 'error', '-y', '-sseof', '-0.3', '-i', video, '-frames:v', '1', '-update', '1', last])
  const ms = await durationMs(ffprobe, video)
  const heard = await hear(video)
  const missing = heard === null ? null : unheard(linesOf(demo).filter(Boolean).map((l) => l.text).join(' '), heard)
  console.log(`Last frame:  ${last}`)
  console.log(`Length:      ${clock(ms)}${Math.abs(ms - laid.events.durationMs) > 500 ? ` (the recording is ${clock(laid.events.durationMs)}: look for a cut end)` : ''}`)
  console.log(`Narration:   ${missing === null ? 'not checked, whisper is missing' : missing.length ? `not heard: ${missing.join(', ')}` : 'every word heard'}`)
  console.log(`Video:       ${video}`)
  return 0
}

async function main() {
  const opts = parse(process.argv.slice(2))
  const [command, file] = opts._
  if (!command || !file) {
    const source = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n')
    console.log(source.slice(2, source.indexOf(' */')).map((l) => l.replace(/^ \* ?/, '')).join('\n'))
    return command ? 2 : 0
  }
  const demo = loadDemo(file)
  switch (command) {
    case 'plan': {
      const order = runningOrder(demo)
      console.log(`${demo.title}\n\n${order.text}\n\nAbout ${clock(order.seconds * 1000)}`)
      return 0
    }
    case 'rehearse':
      return recorder('rehearse', demo, [], opts, false)
    case 'voice':
      await voice(demo, opts)
      return 0
    case 'run': {
      await voice(demo, opts)
      const git = await gitInfo(process.cwd())
      const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.')
      const bundle = join(homedir(), 'Movies', 'Takt QA', git?.repo ?? 'web', `demo-${demo.name}`, stamp)
      mkdirSync(bundle, { recursive: true })
      const status = await recorder('record', demo, ['--out', bundle], opts, true)
      if (status) throw new Error('A step or check failed on camera, so nothing went to Takt. Fix it, reset the app, and run again.')
      // Kept before the hand-off, so `lay` can pick this recording up when Takt could not be reached.
      const state = existsSync(demo.stateFile) ? JSON.parse(readFileSync(demo.stateFile, 'utf8')) : { projectDir: null, scenes: [], clips: [] }
      writeFileSync(demo.stateFile, `${JSON.stringify({ ...state, bundle }, null, 2)}\n`)
      return finish(demo, bundle, opts)
    }
    case 'lay': {
      const root = existsSync(demo.stateFile) ? JSON.parse(readFileSync(demo.stateFile, 'utf8')).bundle : null
      if (!root) throw new Error('Nothing recorded yet: use run')
      return finish(demo, root, opts)
    }
    default:
      throw new Error(`Unknown command ${command}`)
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`demo: ${err.message}`)
    process.exit(1)
  }
)
