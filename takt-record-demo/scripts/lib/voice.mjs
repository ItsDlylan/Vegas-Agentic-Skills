/** The narration in a voice saved in Takt: one voice-<n>.wav a beat. Only lines that changed are spoken again. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { client, endpoint } from '../../../takt-record/scripts/lib/takt.mjs'
import { durationMs, ffmpegTools, run, which } from '../../../takt-record/scripts/lib/util.mjs'

const SCRATCH_PROJECT = 'Voice lines (scratch)'

/** Speaks what is new; returns the 0-based numbers of the lines it spoke. */
export async function speak(lines, { dir, voice = 'me', taktHome, log = console.log }) {
  mkdirSync(dir, { recursive: true })
  const record = join(dir, 'spoken.json')
  const spoken = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {}
  const keyOf = (line) => JSON.stringify([voice, line.text, line.seed ?? 0])
  const clip = (i) => join(dir, `voice-${i + 1}.wav`)
  // Clips are found by what they say, so moving a line to another place does not speak it again.
  const audio = Object.fromEntries(Object.entries(spoken).flatMap(([name, key]) => (existsSync(join(dir, name)) ? [[key, readFileSync(join(dir, name))]] : [])))
  const fresh = lines.flatMap((line, i) => (line && !audio[keyOf(line)] ? [i] : []))
  if (fresh.length) {
    const api = client(endpoint({ taktHome }))
    const opened = await api('project/open', { name: SCRATCH_PROJECT, create: true, focus: false })
    const projectId = opened.projectId ?? opened.project?.id
    log(`Speaking ${fresh.length} of ${lines.filter(Boolean).length} lines as "${voice}"`)
    const { job } = await api('narration/start', { projectId, voice, captions: false, lines: fresh.map((i) => lines[i]) })
    let view
    do view = await api('narration/status', { jobId: job.id, waitMs: 30_000 })
    while (!view.narration && !['failed', 'stopped', 'error', 'cancelled'].includes(view.job.state))
    if (!view.narration) throw new Error(`Takt could not speak the lines: ${view.job.error ?? view.job.state}`)
    const { assets } = await api(`audio/list?projectId=${projectId}`)
    const asset = assets.find((a) => a.id === view.narration.assetId)
    if (!asset) throw new Error('Takt spoke the lines but does not list the audio')
    const { ffmpeg, ffprobe } = ffmpegTools()
    const total = await durationMs(ffprobe, asset.path)
    const tmp = mkdtempSync(join(tmpdir(), 'demo-voice-'))
    try {
      for (const [k, i] of fresh.entries()) {
        // Up to the next line's start: the end Takt gives can fall before the last word does.
        const from = view.narration.lines[k].fromMs / 1000
        const to = (view.narration.lines[k + 1]?.fromMs ?? total) / 1000
        const out = join(tmp, `${k}.wav`)
        const trim = 'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.15,areverse'
        await run(ffmpeg, ['-v', 'error', '-y', '-i', asset.path, '-ss', String(from), '-to', String(to), '-ar', '48000', '-ac', '1', '-af', `${trim},loudnorm=I=-16:TP=-1.5:LRA=11`, out])
        audio[keyOf(lines[i])] = readFileSync(out)
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  for (const name of Object.keys(spoken)) rmSync(join(dir, name), { force: true })
  const now = {}
  for (const [i, line] of lines.entries()) {
    if (!line) continue
    writeFileSync(clip(i), audio[keyOf(line)])
    now[`voice-${i + 1}.wav`] = keyOf(line)
  }
  writeFileSync(record, `${JSON.stringify(now, null, 2)}\n`)
  return fresh
}

/** What whisper hears in an audio or video file, or null when whisper is not set up. */
export async function hear(path) {
  const whisper = which('whisper-cli')
  const model = process.env.WHISPER_MODEL ?? join(homedir(), '.agentcanvas', 'models', 'ggml-base.en.bin')
  if (!whisper || !existsSync(model)) return null
  const tmp = mkdtempSync(join(tmpdir(), 'demo-hear-'))
  try {
    const wav = join(tmp, 'a.wav')
    // Whisper drops a last word that ends at the file's edge, so a second of silence follows it.
    await run(ffmpegTools().ffmpeg, ['-v', 'error', '-y', '-i', path, '-vn', '-af', 'apad=pad_dur=1', '-ar', '16000', '-ac', '1', wav])
    return (await run(whisper, ['-m', model, '-f', wav, '-nt'])).replace(/\s+/g, ' ').trim()
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const words = (s) => s.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g) ?? []

/** The line's words that were not heard, in order. A homophone or a name shows up here too, so a person judges it. */
export function unheard(line, heard) {
  const a = words(line)
  const b = words(heard)
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
  const missing = []
  for (let i = 0, j = 0; i < a.length; ) {
    if (j < b.length && a[i] === b[j]) i++, j++
    else if (j < b.length && best[i][j + 1] >= best[i + 1][j]) j++
    else missing.push(a[i++])
  }
  // "AgentCanvas" is often written down as two words.
  const joined = b.join('')
  return missing.filter((w) => w.length < 7 || !joined.includes(w))
}
