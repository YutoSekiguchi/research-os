import { localDay, uid, safeURL } from './data.js'
import {
  extract,
  plain,
  norm,
  guessProject,
  matchOrCreate,
  newFolder,
  sourceLabel,
  validDay,
} from './intake.js'

export const fileKinds = {
  slides: 'スライド',
  paper: '原稿',
  file: '参考資料',
  slip: 'メモ',
  code: 'コード',
  calendar: '予定',
  mail: 'メール',
  slack: 'Slack',
  data: 'データ',
  link: 'リンク',
}
export const allowed =
  '.pdf,.pptx,.key,.ppt,.odp,.docx,.tex,.txt,.md,.markdown,.csv,.tsv,.bib,.ris,.ics,.eml,.json,.png,.jpg,.jpeg,.webp,.py,.js,.ts,.tsx,.jsx,.swift,.c,.java,.r,.pde,.ipynb'
export const extension = (s) => String(s).split('.').pop().toLowerCase()
export const isCode = (s) => /^(?:py|js|ts|jsx|tsx|swift|c|java|r|pde|ipynb)$/.test(s)
export const baseName = (s) => s.replace(/\.[^./]{1,9}$/, '')
export const kindFor = (name, ext = extension(name)) => {
  if (isCode(ext)) return 'code'
  if (ext === 'ics') return 'calendar'
  if (ext === 'eml') return 'mail'
  if (ext === 'json' && (/slack/i.test(name) || /\d{4}-\d\d-\d\d\.json$/.test(name))) return 'slack'
  if (['pptx', 'key', 'ppt', 'odp'].includes(ext) || /slides?|発表資料|スライド|プレゼン/i.test(name))
    return 'slides'
  if (['docx', 'tex'].includes(ext) || /原稿|論文|draft|manuscript/i.test(name)) return 'paper'
  if (['json', 'csv', 'tsv'].includes(ext)) return 'data'
  return 'file'
}
export const formatBytes = (n) =>
  !n
    ? ''
    : n < 1024
      ? n + ' B'
      : n < 1048576
        ? Math.ceil(n / 1024) + ' KB'
        : (n / 1048576).toFixed(1) + ' MB'
export const isLocal = () =>
  typeof document !== 'undefined' &&
  location.hostname === '127.0.0.1' &&
  !!document.querySelector('meta[name="research-session"]')
export async function mac(path, body) {
  if (!isLocal()) throw Error('Mac 版で利用できます。')
  const meta = document.querySelector('meta[name="research-session"]')
  const request = () =>
    fetch('/private/' + path, {
      cache: 'no-store',
      mode: 'same-origin',
      // Keep a same-origin POST's Origin intact on WebKit. External
      // navigation and cross-origin referrers remain disabled.
      referrerPolicy: 'same-origin',
      redirect: 'error',
      credentials: 'omit',
      headers: {
        'X-Research-Session': meta.content,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    })
  let r = await request()
  // A Mac restart rotates the loopback session. Negotiate a fresh one from
  // the same local app so an open draft or long reading session can continue.
  if (r.status === 403) {
    const home = await fetch('/', {
      mode: 'same-origin',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    })
    const token =
      home.ok &&
      (await home.text()).match(/<meta name="research-session" content="([a-f0-9]{64})">/)?.[1]
    if (token) {
      meta.content = token
      r = await request()
    }
  }
  if (!r.ok) throw Error('Mac との接続を確認し、ページを開き直してください。')
  return path.startsWith('files/') ? r.blob() : r.json()
}
export async function bytesFor(v) {
  if (v.localId) {
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(v.localId)) throw Error('ファイルを確認できません。')
    const file = await mac('files/' + v.localId)
    return new File([file], v.name, { type: v.mime || file.type })
  }
  if (!v.body) throw Error('元のファイルがありません。')
  const result = atob(v.body)
  const u = new Uint8Array(result.length)
  for (let i = 0; i < u.length; i++) u[i] = result.charCodeAt(i)
  return new File([u], v.name, { type: v.mime || 'application/octet-stream' })
}
async function encode(file) {
  if (typeof FileReader === 'undefined') {
    const data = new Uint8Array(await file.arrayBuffer())
    if (typeof data.toBase64 === 'function') return data.toBase64()
    let str = ''
    for (let i = 0; i < data.length; i += 16384)
      str += String.fromCharCode(...data.subarray(i, i + 16384))
    return btoa(str)
  }
  return new Promise((ok, no) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result.split(',')[1])
    reader.onerror = () => no(Error('ファイルを開けませんでした。'))
    reader.readAsDataURL(file)
  })
}
export const current = (r) => r.versions[0]
const trimName = (s) => plain(s).slice(0, 180)
function clipParts(parts, cap = 350000) {
  let left = cap
  return parts.slice(0, 400).map((x) => {
    const v = String(x || '').slice(0, left)
    left -= v.length
    return v
  })
}
export function markPages(pages, notes, kind, anchor, reference) {
  let signals = []
  const seen = new Set()
  for (let i = 0; i < pages.length; i++) {
    const items = extract([pages[i], notes?.[i]].filter(Boolean).join('\n'), { kind, anchor, reference })
    for (const x of items) {
      if (seen.has(norm(x.title))) continue
      seen.add(norm(x.title))
      signals.push({ ...x, page: i + 1 })
      if (signals.length >= 60) return signals
    }
  }
  return signals
}
export function noteVersion(raw, kind = 'slip', anchor = localDay(), label = '') {
  const text = String(raw || '').trim()
  const pages = [text]
  const name = trimName(label || text.split('\n')[0].slice(0, 48) || 'メモ')
  return {
    id: uid(),
    at: new Date().toISOString(),
    name,
    kind,
    pages,
    signals: extract(text, { kind, anchor }),
  }
}
export function linkVersion(url, name, kind = 'link') {
  const addr = safeURL(url)
  if (!addr) throw Error('http または https のリンクを指定してください。')
  return {
    id: uid(),
    at: new Date().toISOString(),
    name: trimName(name || new URL(addr).hostname),
    kind,
    url: addr,
    pages: [],
    signals: [],
  }
}
export async function processFile(f, progress = () => {}, override = '') {
  const ext = extension(f.name)
  if (!allowed.split(',').includes('.' + ext)) throw Error('この種類のファイルは登録できません。')
  if (!f.size || f.size > 60 * 1048576) throw Error('空のファイルか60 MBを超えています。')
  const kind = override || kindFor(f.name)
  const at = new Date().toISOString(),
    anchor = localDay(0, f.lastModified || Date.now())
  // Compare copies of a linked original without storing its bytes a second time.
  let digest = ''
  if (globalThis.crypto?.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))
    digest = Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('')
  }
  const version = {
    digest,
    id: uid(),
    at,
    name: f.name,
    kind,
    ext,
    mime: f.type,
    size: f.size,
    pages: [],
    signals: [],
  }
  let pages = [],
    notes = []
  if (['key', 'ppt', 'odp'].includes(ext)) {
    version.body = await encode(f)
    return version
  } else if (ext === 'ics') {
    const { calendarEvents, fromEvent } = await import('./calendar.js')
    const events = calendarEvents(await f.text())
    version.signals = events.map((x) => fromEvent(x, true)).filter(Boolean)
    pages = events.map((e) => e.day + ' ' + e.time + ' ' + e.title)
  } else if (ext === 'eml') {
    const { default: PostalMime } = await import('postal-mime')
    const msg = await PostalMime.parse(await f.arrayBuffer())
    const date = Number.isFinite(Date.parse(msg.date)) ? localDay(0, msg.date) : anchor
    const body =
      msg.text ||
      String(msg.html || '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]{1,1000}>/g, ' ')
    pages = [msg.subject + '\n' + body]
    version.signals = extract(pages[0], { kind: 'mail', anchor: date })
  } else if (ext === 'json') {
    const obj = JSON.parse(await f.text())
    if (Array.isArray(obj) && obj.some((r) => typeof r?.text === 'string')) {
      version.kind = 'slack'
      const records = obj
        .filter((x) => !x?.bot_id && typeof x?.text === 'string' && !x.subtype)
        .slice(-400)
      pages = records.map((x) => x.text)
      version.signals = records
        .flatMap((m) =>
          extract(m.text, {
            kind: 'slack',
            anchor: Number(m.ts) > 0 ? localDay(0, Number(m.ts) * 1000) : anchor,
          }),
        )
        .slice(-60)
    } else pages = [JSON.stringify(obj, null, 2).slice(0, 80000)]
  } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    const image = await createImageBitmap(f)
    image.close()
  } else if (ext === 'pdf') {
    const { pdfSource, pageString } = await import('./reader.js')
    const pdf = await pdfSource(f)
    try {
      if (pdf.numPages > 400) throw Error('PDFは400ページ以内で登録してください。')
      const first = await pdf.getPage(1)
      const viewport = first.getViewport({ scale: 1 })
      if (!override && kind === 'file' && viewport.width / viewport.height > 1.24)
        version.kind = 'slides'
      try {
        const canvas = document.createElement('canvas')
        const view = first.getViewport({ scale: 360 / Math.max(viewport.width, viewport.height) })
        canvas.width = Math.ceil(view.width)
        canvas.height = Math.ceil(view.height)
        await first.render({ canvas, viewport: view }).promise
        version.cover = canvas.toDataURL('image/jpeg', 0.84)
      } catch {
        /* Page text and the original remain available. */
      }
      for (let i = 1; i <= pdf.numPages; i++) {
        progress(i, pdf.numPages)
        const page = i === 1 ? first : await pdf.getPage(i)
        pages.push(await pageString(page))
        page.cleanup()
      }
    } finally {
      await pdf.loadingTask.destroy()
    }
  } else if (ext === 'pptx') {
    const { presentation } = await import('./reader.js')
    const slides = await presentation(f)
    pages = slides.map((x) => x.text)
    notes = slides.map((x) => x.notes)
  } else if (ext === 'docx') {
    const { readPages } = await import('./reader.js')
    pages = await readPages(f)
  } else {
    if (f.size > 8 * 1048576) throw Error('テキストは8 MB以内で登録してください。')
    const text = await f.text()
    if (ext === 'ipynb') {
      const cells = JSON.parse(text).cells || []
      pages = cells.map((x) => (Array.isArray(x.source) ? x.source.join('') : String(x.source || '')))
    } else pages = text.split(/\r?\n---+\s*\r?\n|\f/g)
  }
  version.pages = clipParts(pages)
  if (notes.length) version.notes = clipParts(notes, 100000)
  if (!['ics', 'eml', 'json'].includes(ext))
    version.signals = markPages(
      version.pages,
      version.notes,
      version.kind,
      anchor,
      /議事録|打ち?合わ?せ|会議メモ|meeting[-_ ]?(?:note|minutes)/i.test(f.name)
        ? false
        : ['pdf', 'docx', 'pptx', 'tex', 'csv', 'tsv', 'bib', 'ris'].includes(ext) ||
            ['slides', 'paper'].includes(version.kind),
    )
  version.body = await encode(f)
  return version
}
export function librarySize(d) {
  return (d.library || []).reduce(
    (n, r) => n + r.versions.reduce((m, v) => m + (v.body ? v.size || 0 : 0), 0),
    0,
  )
}
export function addVersions(
  d,
  versions,
  { pid = '', recordId = '', folder = '', existingOnly = false } = {},
) {
  const target = d.library?.find((x) => x.id === recordId)
  if (recordId && !target) throw Error('保存先が見つかりません。')
  const matched =
    target?.pid ||
    pid ||
    (!folder &&
      guessProject(d.projects, [versions[0]?.name, versions[0]?.pages?.[0]?.slice(0, 230)].join(' ')))
  const fallback =
    folder ||
    (!matched && versions.length === 1 && ['slides', 'paper'].includes(versions[0]?.kind)
      ? baseName(versions[0].name)
      : '')
  if (existingOnly && !matched) throw Error('登録先を選択してください。')
  const { p, projects } = matchOrCreate(d, matched, fallback)
  let bytes = librarySize(d)
  let library = [...(d.library || [])]
  let added = 0,
    updated = 0,
    duplicates = 0
  for (const v of versions) {
    const orig =
      (target && library.find((r) => r.id === target.id)) ||
      library.find(
        (r) =>
          r.pid === p.id &&
          ((v.body &&
            current(r).name === v.name &&
            (!v.path || !current(r).path || v.path === current(r).path)) ||
            (v.url && current(r).url === v.url) ||
            (!v.body && !v.url && r.name === v.name && current(r).pages[0] === v.pages[0])),
      )
    // A file may have been renamed on export. Never duplicate a copy of a
    // known document in the same research folder just because its name changed.
    const sameBytes = (x) =>
      x.body === v.body || (x.localId && v.digest && v.digest === x.digest && x.size === v.size)
    const renamedCopy =
      v.body &&
      v.digest &&
      !target &&
      ['pdf', 'pptx', 'docx', 'key', 'ppt', 'odp'].includes(v.ext) &&
      library.some(
        (r) => r.pid === p.id && r.versions.some((x) => x.digest === v.digest && sameBytes(x)),
      )
    if (
      renamedCopy ||
      (orig &&
        orig.versions.some((x) =>
          v.body
            ? sameBytes(x)
            : v.url
              ? v.url === x.url && (!v.pages.length || x.pages[0] === v.pages[0])
              : !x.body && !x.url && x.pages[0] === v.pages[0],
        ))
    ) {
      duplicates++
      continue
    }
    bytes += v.body ? v.size : 0
    if (bytes > 96 * 1048576)
      throw Error('登録済みファイルと合わせて96 MBを超えます。元の資料へのリンクも登録できます。')
    const record = orig
      ? { ...orig, versions: [v, ...orig.versions] }
      : { id: uid(), pid: p.id, name: v.name, kind: v.kind, versions: [v] }
    if (orig) updated++
    else added++
    library = [record, ...library.filter((r) => r.id !== record.id)]
  }
  return {
    data: added || updated ? { ...d, projects, library } : d,
    pid: p.id,
    added,
    updated,
    duplicates,
  }
}

export function validLibrary(d) {
  const str = (v) => typeof v === 'string'
  const opt = (x, k) => x[k] === undefined || str(x[k])
  return (
    (!d.rules ||
      (Array.isArray(d.rules) &&
        d.rules.every(
          (r) => r && str(r.key) && str(r.title) && str(r.until) && (!r.until || validDay(r.until)),
        ))) &&
    (!d.library ||
      (Array.isArray(d.library) &&
        d.library.every(
          (r) =>
            r &&
            str(r.id) &&
            str(r.name) &&
            Object.hasOwn(fileKinds, r.kind) &&
            d.projects.some((p) => p.id === r.pid) &&
            Array.isArray(r.versions) &&
            r.versions.length > 0 &&
            r.versions.every(
              (v) =>
                v &&
                str(v.id) &&
                str(v.name) &&
                (!v.cover ||
                  (str(v.cover) && /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v.cover))) &&
                opt(v, 'ext') &&
                opt(v, 'mime') &&
                str(v.at) &&
                Number.isFinite(Date.parse(v.at)) &&
                opt(v, 'body') &&
                opt(v, 'localId') &&
                (!v.localId || /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(v.localId)) &&
                (!v.digest || (str(v.digest) && /^[0-9a-f]{64}$/.test(v.digest))) &&
                (!v.size || (Number.isSafeInteger(v.size) && v.size > 0)) &&
                (!v.body ||
                  (Number.isSafeInteger(v.size) &&
                    v.size > 0 &&
                    v.body.length === 4 * Math.ceil(v.size / 3) &&
                    !/[^A-Za-z0-9+/=]/.test(v.body))) &&
                (!v.seconds ||
                  (Array.isArray(v.seconds) &&
                    v.seconds.every((n) => n === null || Number.isFinite(n)))) &&
                opt(v, 'url') &&
                Array.isArray(v.pages) &&
                v.pages.every(str) &&
                (!v.notes || (Array.isArray(v.notes) && v.notes.every(str))) &&
                Array.isArray(v.signals) &&
                v.signals.every(
                  (s) =>
                    s &&
                    str(s.title) &&
                    opt(s, 'why') &&
                    opt(s, 'evidence') &&
                    opt(s, 'url') &&
                    opt(s, 'origin') &&
                    (!s.page || Number.isSafeInteger(s.page)) &&
                    (!s.until || validDay(s.until)) &&
                    (!s.minutes || Number.isFinite(s.minutes)) &&
                    Object.hasOwn(sourceLabel, s.kind) &&
                    (!s.due || validDay(s.due)),
                ),
            ),
        ))) &&
    d.projects.every(
      (x) =>
        opt(x, 'goal') &&
        opt(x, 'venue') &&
        opt(x, 'color') &&
        opt(x, 'coach') &&
        opt(x, 'checker') &&
        (!x.relatedApps || (Array.isArray(x.relatedApps) && x.relatedApps.every(str))) &&
        (!x.goalSource ||
          (str(x.goalSource.id) && Number.isSafeInteger(x.goalSource.page) && x.goalSource.page > 0)) &&
        (!x.aliases || (Array.isArray(x.aliases) && x.aliases.every(str))) &&
        (!x.milestones ||
          (Array.isArray(x.milestones) &&
            x.milestones.every(
              (m) =>
                m &&
                str(m.id) &&
                str(m.title) &&
                typeof m.done === 'boolean' &&
                (!m.due || validDay(m.due)),
            ))),
    ) &&
    (!d.sources ||
      (typeof d.sources === 'object' &&
        (!d.sources.repos ||
          (Array.isArray(d.sources.repos) &&
            d.sources.repos.every((x) => x && str(x.repo) && str(x.pid)))) &&
        (!d.sources.dirs ||
          (Array.isArray(d.sources.dirs) &&
            d.sources.dirs.every((x) => x && str(x.id) && str(x.name) && str(x.pid))))))
  )
}
export function attachSeed(d, seed) {
  if (!seed?.folders?.length || d.localImport === seed.version) return d
  let next = {
    ...d,
    localImport: seed.version,
    projects: [...d.projects],
    library: [...(d.library || [])],
  }
  for (const f of seed.folders) {
    const found = next.projects.find((p) => p.localId === f.id || p.title === f.title)
    const p = found || {
      ...newFolder(f.title, f.phase),
      localId: f.id,
      goalSource: f.source,
      relatedApps: f.tools || [],
      coach: f.coach || '',
      checker: f.checker || '',

      goal: f.goal || '',
      venue: f.venue || '',
      aliases: f.aliases || [],
      links: f.links || [],
      color: f.color || '',
    }
    if (!found) next.projects.push(p)
    else if (found.localId === f.id) {
      // Only enrich existing references. User edits to names, goals and stages take priority.
      const enriched = {
        ...found,
        coach: found.coach || f.coach || '',
        checker: found.checker || f.checker || '',
      }
      next.projects = next.projects.map((x) => (x === found ? enriched : x))
    }
    for (const r of f.files || []) {
      const existing = next.library.find((x) => x.localSeed === r.id)
      const v = {
        id: uid(),
        name: r.name,
        kind: r.kind,
        at: r.at,
        ext: r.ext || '',
        size: r.size || 0,
        url: r.url || '',
        localId: r.localId || '',
        digest: r.digest || '',
        cover: r.cover || '',
        seconds: r.seconds || [],
        signals: r.signals || [],
        pages: r.pages || [],
        notes: r.notes || [],
      }
      if (existing) {
        // A reference can acquire an offline preview without resetting a
        // folder choice, an annotation, a renamed item or an edited version.
        const old = current(existing)
        if (v.localId && v.url && old.url === v.url && !old.localId && !old.body && !old.pages.length) {
          const entry = { ...existing, versions: [{ ...v, id: old.id }, ...existing.versions.slice(1)] }
          next.library = next.library.map((x) => (x === existing ? entry : x))
        }
        continue
      }
      next.library.push({
        id: uid(),
        name: r.name,
        pid: p.id,
        kind: r.kind,
        localSeed: r.id,
        versions: [v],
      })
    }
  }
  return next
}

export async function portable(data) {
  const library = []
  let bytes = librarySize(data)
  for (const r of data.library || []) {
    const versions = []
    for (const v of r.versions) {
      if (!v.localId) {
        versions.push(v)
        continue
      }
      const file = await bytesFor(v)
      bytes += file.size
      if (bytes > 143 * 1048576)
        throw Error('原本を含むとファイルが大きくなりすぎます。原本を外して書き出してください。')
      if (v.size && v.size !== file.size)
        throw Error(v.name + 'のサイズが変わっています。元の資料を確認してください。')
      const next = { ...v, body: await encode(file), size: file.size }
      delete next.localId
      versions.push(next)
    }
    library.push({ ...r, versions })
  }
  const result = { ...data, library }
  delete result.sources
  return result
}
