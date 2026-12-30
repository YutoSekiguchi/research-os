// Personal edition. Bind to loopback only. No browsing of paths or uploads.
import { createUpdates } from './mac/updates.js'
import { createServer } from 'node:http'
import { finderInfo, finderFolder, listArrivals, getArrival } from './mac/finder.js'
import { readFileSync, realpathSync, statSync, existsSync, createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { extract, plain, suggestionKey } from './src/intake.js'
import { localDay, safeURL } from './src/data.js'
import config from './src/config.js'
import { canLoadTool } from './src/toolRoutes.js'
import { fromEvent } from './src/event.js'
const run = promisify(execFile)
const base = fileURLToPath(new URL('.', import.meta.url))
const docs = path.resolve(base, 'docs')
const companions = new Set(config.apps.map(([name]) => name).filter((x) => x !== config.name))
function installedApps() {
  return Array.from(companions).filter((name) => {
    const dir = path.resolve(base, '..', name)
    try {
      return (
        JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).name === name &&
        realpathSync(path.join(dir, 'docs', 'index.html')) === path.join(dir, 'docs', 'index.html')
      )
    } catch {
      return false
    }
  })
}
function streamFile(file, res) {
  const stream = createReadStream(file)
  stream.on('error', () => res.destroy())
  stream.pipe(res)
}
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
}
function json(response, code, data) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(data))
}
function loadCatalog(root) {
  const file = path.join(root, 'catalog.json')
  if (!existsSync(file)) return { version: '', folders: [] }
  if (realpathSync(file) !== file || statSync(file).size > 12_000_000) throw Error()
  return JSON.parse(readFileSync(file, 'utf8'))
}
async function bodyOf(req) {
  let str = ''
  for await (const buf of req) {
    str += buf
    if (str.length > 3000) throw Error()
  }
  return JSON.parse(str)
}
export function messagesToActions(list, kind) {
  const output = []
  for (const m of list.slice(0, 80)) {
    if (!m || typeof m.text !== 'string') continue
    const anchor = localDay(0, new Date(m.time || Date.now()))
    if (
      !/研究|スライド|プログラム|ゼミ|論文|執筆|査読|提出|原稿|返答|実験|学会|添削|報告書|校正|発表|投稿|研究会|カメラレディ|\b(?:paper|camera.?ready|CHI|WISS|HCI|ICMI|UIST|submission|proofs?|presentation|rebuttal|TAPS)\b/i.test(
        m.text,
      )
    )
      continue
    if (/newsletter|配信停止|advertisement|sponsored by|セール中/i.test(m.text)) continue
    for (const s of extract(m.text.slice(0, 3400), { kind, anchor, limit: 3 })) {
      output.push({
        ...s,
        why: kind === 'slack' ? 'Slackのメッセージ' : 'メールの依頼',
        url: kind === 'slack' ? safeURL(m.url) : '',
        key: suggestionKey(kind, m.key || anchor, s.title),
      })
    }
  }
  return output.slice(0, 24)
}
async function macRows(name) {
  const script = path.join(base, 'mac', name + '.jxa')
  const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', script], {
    timeout: 35000,
    maxBuffer: 2000000,
  })
  return JSON.parse(stdout)
}
export async function refresh(kind) {
  if (kind === 'calendar') {
    return (await macRows(kind))
      .map((item) => fromEvent(item))
      .filter(Boolean)
      .map((s) => ({ ...s, key: suggestionKey(kind, s.origin) }))
  }
  if (kind === 'mail') return messagesToActions(await macRows(kind), kind)
  if (kind === 'slack' && process.env.SLACK_USER_TOKEN) {
    const url = new URL('https://slack.com/api/search.messages')
    url.search = new URLSearchParams({
      query: 'to:me after:' + localDay(-21),
      sort: 'timestamp',
      sort_dir: 'desc',
      count: '50',
    })
    const r = await fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + process.env.SLACK_USER_TOKEN },
    })
    const body = await r.json()
    if (!r.ok || !body.ok) throw Error()
    return messagesToActions(
      (body.messages?.matches || []).map((m) => ({
        text: m.text,
        time: Number(m.ts) * 1000,
        key: m.ts,
        url: m.permalink,
      })),
      kind,
    )
  }
  if (kind === 'github') {
    const { stdout } = await run(
      'gh',
      [
        'api',
        '--method',
        'GET',
        'user/issues',
        '-f',
        'filter=assigned',
        '-f',
        'state=open',
        '-f',
        'sort=updated',
        '-f',
        'direction=desc',
        '-f',
        'per_page=50',
      ],
      { timeout: 16000, maxBuffer: 8_000_000, env: { ...process.env, GH_PROMPT_DISABLED: '1' } },
    )
    return JSON.parse(stdout)
      .filter((x) => !x.pull_request && Date.parse(x.updated_at) > Date.now() - 100 * 86400000)
      .map((x) => ({
        key: suggestionKey('github', String(x.id)),
        kind: 'github',
        title: plain(x.title),
        minutes: 25,
        why: plain(x.repository?.name) + ' #' + x.number,
        url: safeURL(x.html_url),
        evidence: '担当している未完了のIssue',
      }))
  }
  throw Error('unavailable')
}
export function server({
  port = 5361,
  root = process.env.RESEARCH_OS_HOME || path.resolve(base, '../.research-os-personal'),
  sync = refresh,
  autoStudy = false,
  study,
  reveal = (folder) => run('/usr/bin/open', [folder], { timeout: 8000 }),
} = {}) {
  const installed = installedApps()
  root = path.resolve(root)
  const secret = randomBytes(32).toString('hex')
  const cloud = study || (autoStudy ? createUpdates(root) : null)
  const app = createServer(async (req, res) => {
    const host = '127.0.0.1:' + (port || req.socket.localPort)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    // Only opt-in index pages of installed companion apps can be framed here.
    const framed = canLoadTool(req, installed)
    res.setHeader('X-Frame-Options', framed ? 'SAMEORIGIN' : 'DENY')
    res.setHeader('Permissions-Policy', 'camera=(),geolocation=()')
    const name = req.url.split('/')[1]
    const net =
      name === 'project-dock'
        ? 'https:'
        : name === 'paper-radar'
          ? 'https://api.crossref.org'
          : 'https://api.github.com'
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; connect-src 'self' " +
        net +
        "; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors " +
        (framed ? "'self'" : "'none'"),
    )
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
      return json(res, 403, { error: 'Origin' })
    try {
      const route = req.url.split('?')[0]
      if (route.startsWith('/private/')) {
        if (
          req.headers['x-research-session'] !== secret ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        )
          return json(res, 403, { error: 'Session' })
        if (req.method === 'GET' && route.startsWith('/private/apps/')) {
          const slug = route.slice('/private/apps/'.length)
          if (!installed.includes(slug)) return json(res, 404, { error: 'App' })
          const file = path.join(root, 'apps', slug + '.json')
          if (!existsSync(file)) return json(res, 200, { app: slug, version: 1, data: null })
          const info = statSync(file)
          if (!info.isFile() || info.size > 128 * 1048576 || realpathSync(file) !== file) throw Error()
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': info.size,
          })
          return streamFile(file, res)
        }
        if (req.method === 'GET' && /^\/private\/availability\/\d{4}-\d{2}-\d{2}$/.test(route)) {
          const day = route.slice(-10)
          return json(res, 200, { periods: cloud?.busyOn?.(day) ?? null })
        }
        if (route === '/private/updates') {
          if (req.method === 'GET') return json(res, 200, cloud?.view() || { enabled: false })
          if (
            req.method !== 'POST' ||
            req.headers.origin !== 'http://' + host ||
            !/^application\/json(?:$|;)/i.test(req.headers['content-type'] || '')
          )
            return json(res, 403, { error: 'Origin' })
          if (!cloud?.control?.(await bodyOf(req))) return json(res, 400, { error: 'Request' })
          return json(res, 200, cloud.view())
        }
        if (route === '/private/catalog' && req.method === 'GET')
          return json(res, 200, {
            ...loadCatalog(root),
            finder: await finderInfo(root),
            linked: !!cloud?.enabled,
            slack: !!process.env.SLACK_USER_TOKEN,
            mac: process.platform === 'darwin',
          })
        if (route === '/private/arrivals' && req.method === 'GET')
          return json(res, 200, await listArrivals(root))
        if (/^\/private\/arrival\/[a-f0-9]{64}$/.test(route) && req.method === 'GET') {
          const file = await getArrival(root, route.split('/').pop())
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': 'attachment',
            'Content-Length': file.length,
          })
          return res.end(file)
        }
        if (route === '/private/reveal' && req.method === 'POST') {
          const { project, collection } = await bodyOf(req)
          const folder = await finderFolder(root, project, collection)
          await reveal(folder)
          return json(res, 200, { ok: true })
        }
        if (route === '/private/refresh' && req.method === 'POST') {
          const { kind } = await bodyOf(req)
          if (!['slack', 'calendar', 'mail', 'github'].includes(kind))
            return json(res, 400, { error: 'Source' })
          try {
            return json(res, 200, { actions: await sync(kind) })
          } catch {
            return json(res, 502, { error: '接続先を確認してください。' })
          }
        }
        if (
          req.method === 'GET' &&
          /^\/private\/files\/[a-z0-9_-]+\.(?:pdf|docx|pptx|png|jpe?g|webp)$/i.test(route)
        ) {
          const id = route.split('/').pop()
          const source = loadCatalog(root)
            .folders.flatMap((f) => f.files || [])
            .find((f) => f.localId === id)
          if (!source) return json(res, 404, { error: 'Not found' })
          const file = path.join(root, 'files', id)
          if (file !== realpathSync(file) || statSync(file).size !== source.size) throw Error()
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': source.size,
            'Content-Disposition': 'attachment',
          })
          createReadStream(file)
            .on('error', () => res.destroy())
            .pipe(res)
          return
        }
        return json(res, 404, { error: 'Not found' })
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method' })
      if (route === '/health') return json(res, 200, { app: 'research-os', version: 1 })
      const application = installed.includes(name)
      const folder = application ? path.resolve(base, '..', name, 'docs') : docs
      if (application && route === '/' + name) {
        res.writeHead(302, { Location: '/' + name + '/' })
        return res.end()
      }
      const asset = application ? route.slice(name.length + 1) : route
      if (
        !/^\/(?:(?:assets|suite)\/)?[\w.-]*$/.test(asset) ||
        asset.includes('..') ||
        asset === '/sw.js'
      )
        throw Error()
      const file = path.join(folder, asset === '/' ? 'index.html' : asset.slice(1))
      const type = types[path.extname(file)]
      if (!type || file !== realpathSync(file) || !statSync(file).isFile()) throw Error()
      res.setHeader('Content-Type', type)
      if (file === path.join(folder, 'index.html')) {
        const tags =
          '<meta name="research-session" content="' +
          secret +
          '"><meta name="research-apps" content="' +
          [config.name, ...installed].join(' ') +
          '">'
        return res.end(readFileSync(file, 'utf8').replace('<head>', '<head>' + tags))
      }
      streamFile(file, res)
    } catch {
      if (!res.headersSent) json(res, 404, { error: 'Not found' })
      else res.destroy()
    }
  })
  if (cloud?.enabled) {
    app.once('listening', () => cloud.start())
    app.once('close', () => cloud.stop())
  }
  return app
}
// Only the signed menu app holds the writing end. A lost menu process
// must not leave a second copy of the private service behind.
export function closeWithLauncher(app, input) {
  const stop = () => {
    if (app.listening) app.close()
  }
  input.once('end', stop)
  input.once('close', stop)
  input.once('error', stop)
  app.once('close', () => {
    input.off('end', stop)
    input.off('close', stop)
    input.off('error', stop)
    input.pause()
  })
  input.resume()
}
if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const port = 5361,
    address = 'http://127.0.0.1:' + port + '/'
  const launch = () => {
    if (process.argv.includes('--open') && process.platform === 'darwin')
      spawn('/usr/bin/open', [address], { stdio: 'ignore' })
  }
  const app = server({ port, autoStudy: true })
  app.on('error', async (e) => {
    if (e.code === 'EADDRINUSE') {
      try {
        const r = await fetch(address + 'health', {
          redirect: 'error',
          signal: AbortSignal.timeout(1000),
        })
        if ((await r.json()).app === 'research-os') {
          launch()
          return
        }
      } catch {}
    }
    console.error('ポート5361を使用できません。')
    process.exitCode = 1
  })
  app.listen(port, '127.0.0.1', () => {
    if (process.argv.includes('--menu-bar')) closeWithLauncher(app, process.stdin)
    console.log(
      'Research OS  ' +
        address +
        '\nこのウインドウを開いている間、このMacから利用できます。終了は Ctrl+C。',
    )
    launch()
  })
}
