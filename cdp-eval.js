// Uso: node cdp-eval.js "<expressao JS>"  — avalia na janela principal do TurboDown via CDP :9222
const expr = process.argv[2]
if (!expr) { console.log('uso: node cdp-eval.js "expr"'); process.exit(1) }

const list = await (await fetch('http://localhost:9222/json')).json()
const page = list.find((t) => t.type === 'page')
if (!page) { console.log('sem page target'); process.exit(1) }

const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
const send = (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id
  pending.set(mid, { res, rej })
  ws.send(JSON.stringify({ id: mid, method, params }))
})
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id) }
}
await new Promise((r) => (ws.onopen = r))
const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 20000 })
console.log(JSON.stringify(r.result?.result?.value ?? r.result, null, 2)?.slice(0, 4000))
ws.close()
process.exit(0)
