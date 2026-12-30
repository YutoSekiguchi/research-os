export const uid = () => crypto.randomUUID()
export const localDay = (n = 0, base = new Date()) => {
  const d = new Date(base)
  d.setDate(d.getDate() + n)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const dateText = (x) =>
  x
    ? new Intl.DateTimeFormat('ja-JP', { month: 'short', day: 'numeric', weekday: 'short' }).format(
        new Date(x.length === 10 ? x + 'T12:00' : x),
      )
    : '期限なし'
export const daysLeft = (d) =>
  d ? Math.round((Date.parse(d) - Date.parse(localDay())) / 86400000) : Infinity
export const countdown = (d) =>
  !d
    ? '未設定'
    : daysLeft(d) === 0
      ? '今日'
      : daysLeft(d) === 1
        ? '明日'
        : daysLeft(d) < 0
          ? -daysLeft(d) + '日超過'
          : 'あと' + daysLeft(d) + '日'
export const clock = (s) =>
  (Math.floor(s / 60) + '').padStart(2, '0') + ':' + (Math.floor(s % 60) + '').padStart(2, '0')
export const safeURL = (s) => {
  try {
    const u = new URL(s)
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''
  } catch {
    return ''
  }
}
export function download(filename, body, type = 'text/plain;charset=utf-8') {
  const u = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], { type }))
  const a = document.createElement('a')
  a.href = u
  a.download = filename.replace(/[\\/:*?"<>|]/g, '-')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(u), 15000)
}
export function csv(filename, rows) {
  const q = (s) => {
    const t = String(s ?? '')
    return '"' + (/^\s*[=+@\-\t\r]/.test(t) ? "'" : '') + t.replaceAll('"', '""') + '"'
  }
  download(
    filename,
    '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export function textOf(f, max = 8) {
  if (f.size > max * 1048576) throw Error(max + ' MB以内のファイルを指定してください。')
  return f.text()
}
export const formatError = (e) =>
  e?.name === 'AbortError' ? '処理を中止しました。' : e?.message || '処理できませんでした。'
export const replaceBy = (rows, item) =>
  rows.some((x) => x.id === item.id) ? rows.map((x) => (x.id === item.id ? item : x)) : [item, ...rows]
export function repoLink(repo) {
  return /^[\w.-]+\/[\w.-]+$/.test(repo) && !repo.split('/').some((s) => s === '..' || s === '.')
    ? 'https://github.com/' + repo
    : ''
}
export function checkObject(data, empty) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  return Object.entries(empty).every(
    ([key, val]) =>
      Object.hasOwn(data, key) &&
      (Array.isArray(val) ? Array.isArray(data[key]) : typeof data[key] === typeof val),
  )
}
export function parseRecord(raw, app, empty, validate) {
  // Decrypted records have already been parsed. Re-encoding them would
  // duplicate potentially hundreds of megabytes of document content.
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw
  const inspect = (entry) => {
    if (!entry || typeof entry !== 'object') return
    for (const key of Object.keys(entry)) {
      if (['constructor', 'prototype', '__proto__'].includes(key)) throw Error('不正なキーを含みます')
      inspect(entry[key])
    }
  }
  inspect(obj)
  if (obj?.app !== app || obj?.version !== 1 || !checkObject(obj.data, empty) || !validate(obj.data))
    throw Error('このアプリの形式のバックアップではありません。')
  return obj.data
}
