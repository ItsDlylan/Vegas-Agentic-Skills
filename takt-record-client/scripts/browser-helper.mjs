// Runs beside takt-record on the same browser, for the two things a take has no action for:
//   a file upload: answers the page's file chooser with --file, each time one opens;
//   a drag: when the take rests the cursor on the element --drag-from (optionally the one holding --drag-text),
//           presses, carries it to --drag-to and lets go, then brings the cursor back.
// Usage: node browser-helper.mjs --port 9631 [--file /abs/leads.csv] [--drag-from '<css>' --drag-to '<css>' [--drag-text 'words']]
// Start a Chromium with --remote-debugging-port, start this, then run takt-record with --cdp <port> --page about:blank.
const args = {}
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
const { port, file } = args
if (!port) {
  console.error('Usage: node browser-helper.mjs --port <cdp port> [--file <path>] [--drag-from <css> --drag-to <css> [--drag-text <words>]]')
  process.exit(2)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let target = null
for (let i = 0; i < 100 && !target; i++) {
  const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => [])
  target = pages.find((p) => p.type === 'page')
  if (!target) await sleep(200)
}
if (!target) throw new Error(`No page on port ${port}`)

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
let seq = 0
const waiting = new Map()
const send = (method, params = {}) => new Promise((ok, fail) => {
  const id = ++seq
  waiting.set(id, { ok, fail })
  ws.send(JSON.stringify({ id, method, params }))
})
ws.onmessage = async (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && waiting.has(msg.id)) {
    const w = waiting.get(msg.id)
    waiting.delete(msg.id)
    msg.error ? w.fail(new Error(msg.error.message)) : w.ok(msg.result)
    return
  }
  if (msg.method === 'Page.fileChooserOpened' && file) {
    console.log('file chooser: setting', file)
    await send('DOM.setFileInputFiles', { files: [file], backendNodeId: msg.params.backendNodeId }).catch((e) => console.log('setting the file failed:', e.message))
  }
}
ws.onclose = () => process.exit(0)

await send('Page.enable')
if (file) await send('Page.setInterceptFileChooserDialog', { enabled: true })
console.log('helper ready')
if (!args['drag-from'] || !args['drag-to']) await new Promise(() => {})

const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: 'left', ...extra })
const glide = async (from, to, ms, extra) => {
  const steps = Math.max(8, Math.round(ms / 16))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
    await mouse('mouseMoved', from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, extra)
    await sleep(ms / steps)
  }
}

// The hovered source, unless a dialog is open or the source already sits inside the destination.
const probe = `(() => {
  const shown = (d) => d.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && d.getBoundingClientRect().width > 0
  if ([...document.querySelectorAll('[role=dialog]')].some(shown)) return null
  const text = ${JSON.stringify(args['drag-text'] ?? '')}
  const source = [...document.querySelectorAll(${JSON.stringify(args['drag-from'])})].find((c) => c.matches(':hover') && c.textContent.includes(text))
  const dest = document.querySelector(${JSON.stringify(args['drag-to'])})
  if (!source || !dest || dest.contains(source)) return null
  const c = source.getBoundingClientRect(), g = dest.getBoundingClientRect()
  return { from: { x: c.x + c.width / 2, y: c.y + c.height / 2 }, to: { x: g.x + g.width / 2, y: g.y + Math.min(130, g.height / 2) } }
})()`

let since = 0
for (;;) {
  await sleep(100)
  const { result } = await send('Runtime.evaluate', { expression: probe, returnByValue: true }).catch(() => ({ result: {} }))
  const hit = result?.value
  if (!hit) { since = 0; continue }
  if (!since) { since = Date.now(); continue }
  if (Date.now() - since < 350) continue
  console.log('dragging', args['drag-text'] ?? args['drag-from'], 'to', args['drag-to'])
  const { from, to } = hit
  const drop = { x: to.x + 6, y: to.y + 10 }
  await mouse('mouseMoved', from.x, from.y)
  await sleep(150)
  await mouse('mousePressed', from.x, from.y, { clickCount: 1, buttons: 1 })
  await sleep(120)
  await glide(from, { x: from.x + 14, y: from.y + 6 }, 120, { buttons: 1 })
  await glide({ x: from.x + 14, y: from.y + 6 }, to, 900, { buttons: 1 })
  await glide(to, drop, 150, { buttons: 1 })
  await sleep(200)
  await mouse('mouseReleased', drop.x, drop.y, { clickCount: 1 })
  await sleep(500)
  await glide(drop, from, 600)
  since = 0
}
