#!/usr/bin/env node
/**
 * Runs an Electron app to record: sandboxed, on a virtual display of its own, muted, never in front of the user.
 * See "Not a website: an Electron app" in ../SKILL.md. macOS only.
 *
 *   electron-app.mjs start <app dir> --port <cdp port> --home <sandbox dir> [--env K=V ...] [-- <args for the app>]
 *   electron-app.mjs stop --home <sandbox dir>
 *   electron-app.mjs eval --home <sandbox dir> "<js>"      run JS in the app's window: explore, or seed state
 *   electron-app.mjs shot --home <sandbox dir> <out.png>   a picture of the window
 *
 * <app dir> holds the built app (its package.json "main" exists) and node_modules/electron. HOME for the app is
 * <sandbox dir>/home, so files it keeps under ~ are not the user's. Options: --page <url part>, --scale <n> (1.2).
 */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachPage, browserSocket, connect, pageOf } from './lib/cdp.mjs'
import { sleep } from './lib/util.mjs'

const HERE = join(dirname(fileURLToPath(import.meta.url)), 'electron')

function parse(argv) {
  const opts = { _: [], env: [], args: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { opts.args = argv.slice(i + 1); break }
    if (a === '--env') opts.env.push(argv[++i])
    else if (a.startsWith('--')) opts[a.slice(2)] = argv[++i]
    else opts._.push(a)
  }
  return opts
}

const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const stateFile = (home) => join(home, 'takt-electron.json')
const readState = (home) => {
  if (!existsSync(stateFile(home))) throw new Error(`Nothing was started in ${home}`)
  return JSON.parse(readFileSync(stateFile(home), 'utf8'))
}
const listener = (port) => {
  try { return Number(execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0]) || null } catch { return null }
}

function displayTool() {
  const src = join(HERE, 'display.m')
  const bin = join(tmpdir(), `takt-record-display-${Math.round(statSync(src).mtimeMs)}`)
  if (!existsSync(bin)) execFileSync('clang', ['-w', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'CoreGraphics', src, '-o', bin])
  return bin
}

async function start(opts) {
  const app = resolve(opts._[0] ?? '.')
  const port = Number(opts.port)
  if (!port || !opts.home) throw new Error('start needs --port and --home')
  const main = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).main
  if (!main || !existsSync(join(app, main))) throw new Error(`${app} is not built: ${main ?? 'no "main" in package.json'} is missing`)
  if (listener(port)) throw new Error(`Port ${port} is taken: pick another`)
  const home = resolve(opts.home)
  mkdirSync(join(home, 'home'), { recursive: true })

  const out = join(home, 'display.id')
  rmSync(out, { force: true })
  const display = spawn(displayTool(), ['2560', '1440', String(port)], { detached: true, stdio: ['ignore', openSync(out, 'w'), openSync(`${out}.log`, 'w')] })
  display.unref()
  let id = ''
  for (let i = 0; i < 50 && !id; i++) { await sleep(100); id = readFileSync(out, 'utf8').trim() }
  if (!id) throw new Error('The virtual display did not start')
  writeFileSync(stateFile(home), JSON.stringify({ port, display: display.pid, page: opts.page ?? null }))

  const log = join(home, 'app.log')
  const electron = join(realpathSync(join(app, 'node_modules/electron')), 'dist/Electron.app')
  const env = [`HOME=${join(home, 'home')}`, `TAKT_DISPLAY_ID=${id}`, `NODE_OPTIONS=--require=${join(HERE, 'hook.cjs')}`, ...opts.env]
  // `open -g` keeps the user's app in front; running the binary directly would not.
  execFileSync('open', ['-g', '-n', '-a', electron, '--stdout', log, '--stderr', log, ...env.flatMap((e) => ['--env', e]),
    '--args', app, '--use-mock-keychain', `--remote-debugging-port=${port}`, `--force-device-scale-factor=${opts.scale ?? 1.2}`, ...opts.args])
  let pages = []
  for (let i = 0; i < 120 && !pages.length; i++) {
    await sleep(500)
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => [])
    pages = list.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://') && p.url !== 'about:blank')
  }
  const pid = listener(port)
  writeFileSync(stateFile(home), JSON.stringify({ port, display: display.pid, pid, page: opts.page ?? null }))
  if (!pages.length) throw new Error(`The app opened no window in 60 s; see ${log}`)
  console.log(`Running: pid ${pid}, CDP port ${port}, display ${id}\n${pages.map((p) => `  ${p.url}`).join('\n')}\nLog: ${log}`)
}

async function stop(opts) {
  const s = readState(resolve(opts.home))
  // Only the process still holding the port we started it on, never a reused pid.
  if (s.pid && listener(s.port) === s.pid) {
    process.kill(s.pid)
    for (let i = 0; i < 50 && alive(s.pid); i++) await sleep(100)
    if (alive(s.pid)) process.kill(s.pid, 'SIGKILL')
  }
  if (s.display && alive(s.display)) process.kill(s.display)
  rmSync(stateFile(resolve(opts.home)))
  console.log('Stopped')
}

async function onPage(opts, fn) {
  const s = readState(resolve(opts.home))
  const conn = await connect(await browserSocket(s.port))
  try {
    const { sessionId } = await attachPage(conn, opts.page ?? s.page)
    return await fn(pageOf(conn, sessionId))
  } finally {
    conn.close()
  }
}

const opts = parse(process.argv.slice(3))
const commands = {
  start: () => start(opts),
  stop: () => stop(opts),
  eval: () => onPage(opts, async (page) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression: opts._[0], awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    console.log(typeof result.value === 'string' ? result.value : JSON.stringify(result.value, null, 1))
  }),
  shot: () => onPage(opts, async (page) => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(opts._[0], Buffer.from(data, 'base64'))
    console.log(opts._[0])
  })
}
const run = commands[process.argv[2]]
if (!run) {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n')
  console.log(lines.slice(2, lines.indexOf(' */')).map((l) => l.replace(/^ \* ?/, '')).join('\n'))
  process.exit(process.argv[2] ? 2 : 0)
}
run().then(() => process.exit(0), (err) => { console.error(`electron-app: ${err.message}`); process.exit(1) })
