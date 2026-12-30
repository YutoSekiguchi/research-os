// Folder assignment uses local topic names, exact aliases and source context.
// A meeting shared by several authors is one event with multiple destinations.
import { createHash } from 'node:crypto'
export const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')
export const itemKey = (source, ...labels) => source + '-' + digest(...labels).slice(0, 32)
export const compact = (text = '') =>
  String(text || '')
    .normalize('NFKC')
    .replace(/[\s\-ー‐–—_:：.,。、/・'’"()[\]「」【】]/gu, '')
    .toLowerCase()
export const dayInJapan = (date, offset = 0) =>
  new Date(new Date(date).getTime() + 9 * 3600000 + offset * 86400000).toISOString().slice(0, 10)
export const clean = (text = '', max = 112) =>
  String(text || '')
    .normalize('NFC')
    .replace(/<https?:\/\/[^>\s]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[@#!][^>]{1,170}>/g, ' ')
    .replace(/[\w+.-]+@[\w.-]+\.[a-z]+/gi, ' ')
    .replace(/:[a-z0-9_+-]{2,}:/gi, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—_*#•>|・\s]+|[-–—_*#•>|・\s]+$/g, '')
    .trim()
    .slice(0, max)
export function link(value, domains) {
  try {
    const u = new URL(value)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !domains.some((d) => u.hostname === d || u.hostname.endsWith('.' + d))
    )
      return ''
    return u.href
  } catch {
    return ''
  }
}
export function canonical(value) {
  try {
    const u = new URL(value)
    const file =
      /(?:^|\.)(?:drive|docs)\.google\.com$/.test(u.hostname) &&
      (u.pathname.match(/\/(?:d|folders)\/([\w-]{10,})/)?.[1] || u.searchParams.get('id'))
    if (file) return 'g/' + file
    if (u.hostname === 'mail.google.com') return u.hash ? 'mail/' + u.hash.split('/').at(-1) : u.href
    if (/\.google\.com$/.test(u.hostname) && u.pathname.includes('calendar')) {
      const event = u.searchParams.get('eid')
      return event ? 'event/' + event : u.href
    }
    if (u.search && !/\.slack\.com$/.test(u.hostname)) return u.href
    return u.hostname + u.pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}
const validName = /^[\w-]{1,90}$/
const normalize = (words) => [...new Set((words || []).map(compact).filter((x) => x.length >= 2))]
export function routing(config, catalog, driveFiles = []) {
  const folders = catalog.folders
  const ids = new Set(folders.map((f) => f.id))
  const destinations = (a) => [
    ...new Set((a || []).filter((id) => typeof id === 'string' && ids.has(id) && validName.test(id))),
  ]
  const previous = new Map()
  const documents = new Map()
  const remember = (key, targets) => {
    if (key.startsWith('g/') && targets.length) {
      documents.set(key, [...new Set([...(documents.get(key) || []), ...targets])])
    }
  }
  for (const f of folders)
    for (const r of f.files || []) {
      if (!r.url) continue
      const url = canonical(r.url)
      if (!url) continue
      previous.set(url, [...new Set([...(previous.get(url) || []), f.id])])
      if (!r.url.includes('/folders/')) remember(url, [f.id])
    }
  for (const r of driveFiles) {
    if (r.source !== 'drive' || r.kind !== 'material' || r.tag === 'フォルダ') continue
    remember(canonical(r.url), destinations(r.targets))
  }
  // Compare file IDs locally. Never fetch a URL from the text, index a query
  // parameter as a second link, or persist link labels and sharing tokens.
  function byDocument(value) {
    if (!value || !documents.size) return []
    const targets = new Set()
    for (const part of String(value)
      .slice(0, 9000)
      .matchAll(/https?:\/\/[^\s<>"'|、。）」]+/gi)) {
      const raw = part[0]
      if (!/^https:\/\/(?:docs|drive)\.google\.com\/(?:[^?#]*\/d\/[\w-]{10,}|(?:open|uc)\?)/i.test(raw))
        continue
      const key = canonical(raw)
      if (!key.startsWith('g/')) continue
      for (const id of documents.get(key) || []) targets.add(id)
    }
    return [...targets]
  }
  const skip = new Set(normalize(config.ambiguous))
  const sets = folders.map((f) => ({
    id: f.id,
    strong: normalize([...(f.anchors || []), ...(config.terms?.[f.id] || [])]).filter(
      (x) => !skip.has(x),
    ),
    other: normalize([f.title, f.short, ...(f.aliases || [])]).filter(
      (x) => !skip.has(x) && x.length > 2,
    ),
  }))
  const marked = (config.identifiers || [])
    .map((g) => ({
      scope: normalize(g.scope),
      labels: normalize(g.labels),
      targets: destinations(g.targets),
    }))
    .filter((g) => g.targets.length === 1 && g.scope.length && g.labels.length)
  const shared = (config.shared || [])
    .map((g) => ({
      terms: normalize(g.terms),
      targets: destinations(g.targets),
      label: clean(g.label, 60),
    }))
    .filter((g) => g.targets.length)
  const blocked = normalize(config.exclude)
  function allowed(text) {
    const s = compact(text)
    return !blocked.some((x) => s.includes(x))
  }
  const contains = (haystack, term) => {
    if (!haystack.includes(term)) return false
    if (/^[a-z]{2,4}$/.test(term)) return false
    if (
      /[0-9]$/.test(term) &&
      !haystack
        .split(term)
        .slice(1)
        .some((part) => !/^\d/.test(part))
    )
      return false
    return true
  }
  function match(text, options = {}) {
    if (!text || !allowed(text)) return null
    const direct = previous.get(canonical(options.url))
    const s = compact(text)
    const exact = marked.filter(
      (g) => g.scope.some((term) => contains(s, term)) && g.labels.some((term) => contains(s, term)),
    )
    if (exact.length === 1) return { targets: exact[0].targets, why: '発表先と投稿番号' }
    const cohort = shared.find((v) => v.terms.some((x) => contains(s, x)))
    const hits = sets
      .map((f) => {
        const strength = Math.max(
          0,
          ...f.strong.map((x) => (contains(s, x) ? x.length + 100 : 0)),
          ...f.other.map((x) => (contains(s, x) ? x.length : 0)),
        )
        return { id: f.id, strength }
      })
      .filter((f) => f.strength > 0)
      .sort((a, b) => b.strength - a.strength)
    if (direct?.length === 1 && !cohort?.targets.includes(direct[0]))
      return { targets: direct, why: '登録済みの資料' }
    const context = destinations(options.context)
    if (
      hits.length &&
      hits[0].strength !== hits[1]?.strength &&
      (!cohort || cohort.targets.includes(hits[0].id) || hits[0].strength >= 100)
    ) {
      return { targets: [hits[0].id], why: '研究名・キーワード' }
    }
    if (cohort) return { targets: cohort.targets, shared: cohort.label, why: '同じ発表先' }
    if (direct?.length) return { targets: direct, why: '登録済みの資料' }
    const refs = byDocument(options.references)
    if (refs.length > 1 || (refs.length && context.length && !context.includes(refs[0]))) return null
    if (refs.length) return { targets: refs, why: '資料のリンク' }
    if (context.length)
      return {
        targets: context,
        shared: context.length > 1 ? clean(options.label, 55) : '',
        why: '対象の研究グループ',
      }
    return null
  }
  return {
    match,
    allowed,
    previous,
    folders,
    roles: new Map(folders.map((p) => [p.id, p.role])),
    withDrive: (files) => routing(config, catalog, files),
  }
}
export const suspicious = (s) =>
  /password|passcode|one.time.code|verification code|reset link|パスワード|認証番号|認証コード|ワンタイム|暗証番号|秘密鍵|api[_ -]?key|authorization:\s*bearer|xox[bap]-|ghp_[a-zA-Z0-9]{10,}|ログイン情報|参加者(?:名簿|リスト)|学籍番号|個人情報|^\s*private\s*$/im.test(
    s,
  )
export function datesOf(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return ''
  return new Date(value).toISOString()
}
