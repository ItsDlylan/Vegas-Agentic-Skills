// Speaks each line in a voice saved in Takt (Settings > Voice), then cuts the narration into voice-<n>.wav, one per line.
// Usage: node speak.mjs <lines.json> <out folder> [voice id, default "me"] [Takt scratch project] [--first <n>]
// lines.json is a list of strings or { "text": "...", "seed": 2 }. --first numbers the clips from n, so a re-spoken
// subset of lines lands on the numbers of the beats it replaces.
import { readFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const args = process.argv.slice(2)
const firstAt = args.indexOf('--first')
const first = firstAt >= 0 ? Number(args.splice(firstAt, 2)[1]) : 1
const [linesFile, outDir, voice = 'me', projectName = 'Voice lines (scratch)'] = args
if (!linesFile || !outDir || !Number.isInteger(first) || first < 1) {
  console.error('Usage: node speak.mjs <lines.json> <out folder> [voice] [project] [--first <n>]')
  process.exit(2)
}
const ep = JSON.parse(readFileSync(join(homedir(), '.videostoryboard', 'api-endpoint.json'), 'utf8'))
const api = async (route, body) => {
  const res = await fetch(`${ep.url}/api/storyboard/${route}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${ep.token}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const json = await res.json()
  if (!json.ok) throw new Error(`${route}: ${json.error}`)
  return json
}
const lines = JSON.parse(readFileSync(linesFile, 'utf8'))
mkdirSync(outDir, { recursive: true })
const opened = await api('project/open', { name: projectName, create: true, focus: false })
const projectId = opened.projectId ?? opened.project?.id
console.log('project', projectId)
let { job } = await api('narration/start', { projectId, voice, captions: false, lines: lines.map((l) => (typeof l === 'string' ? { text: l } : l)) })
let view
for (;;) {
  view = await api('narration/status', { jobId: job.id, waitMs: 30000 })
  console.log(view.job.state, view.job.done ?? '', view.job.of ?? '')
  if (view.narration || ['failed', 'stopped', 'error'].includes(view.job.state)) break
}
if (!view.narration) throw new Error(JSON.stringify(view.job))
const n = view.narration
const assets = await api(`audio/list?projectId=${projectId}`)
const list = assets.assets ?? assets.audio ?? assets.items ?? []
const asset = list.find((a) => a.id === n.assetId)
if (!asset) throw new Error('narration asset not found: ' + JSON.stringify(Object.keys(assets)))
console.log('asset', asset.path, 'doubts', JSON.stringify(n.doubts))
const total = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', asset.path]).toString()) * 1000
n.lines.forEach((line, i) => {
  const out = join(outDir, `voice-${first + i}.wav`)
  // To the next line's start (the aligner's toMs can fall before the last word ends), then only the trailing silence trimmed.
  const endMs = n.lines[i + 1]?.fromMs ?? total
  const trim = 'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.15,areverse'
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', asset.path, '-ss', String(line.fromMs / 1000), '-to', String(endMs / 1000), '-ar', '48000', '-ac', '1', '-af', `${trim},loudnorm=I=-16:TP=-1.5:LRA=11`, out])
  const ms = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString()) * 1000
  console.log(`voice-${first + i}.wav ${(ms / 1000).toFixed(1)} s (aligner said ${((line.toMs - line.fromMs) / 1000).toFixed(1)} s)`)
})
