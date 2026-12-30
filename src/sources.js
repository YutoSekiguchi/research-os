import { localDay, safeURL, uid, repoLink } from './data.js'
import { plain, extract, suggestionKey } from './intake.js'
import { isLocal, mac, extension, isCode } from './library.js'
export const companions = {
  'paper-radar': '文献',
  'paper-checker': '査読対応',
  'pp-checker-replay': '分類',
  'presentation-coach': '発表練習',
  'project-dock': '未完了タスク',
}
const post = (x, extra) => ({ title: plain(x.title), due: x.due || '', minutes: 15, ...extra })
export function fromApp(name, d) {
  const url = new URL('../' + name + '/', document.baseURI).href
  const item = (kind, x, why) => post(x, { kind, key: suggestionKey(name, x.id, x.title), url, why })
  if (name === 'paper-radar')
    return d.papers
      .filter((x) => x.status === '読む予定')
      .map((x) => item('radar', { ...x, title: '読む　' + x.title }, '読む予定'))
  if (name === 'paper-checker')
    return [d, ...(d.folders || []).map((f) => f.data)].flatMap((g) =>
      g.reviews
        .filter((x) => !x.done)
        .map((x) =>
          item(
            'checker',
            { ...x, title: '査読に対応　' + (x.title || x.comment || x.text || 'コメント') },
            '未完了の指摘',
          ),
        ),
    )
  if (name === 'pp-checker-replay') {
    const marked = new Set(d.annotations.map((x) => x.step))
    return d.cases.flatMap((c) => {
      const n = c.steps.slice(1).filter((x) => !marked.has(x.id)).length
      return n ? [item('replay', { id: c.id, title: c.task + ' の変更を分類' }, n + '件が未分類')] : []
    })
  }
  if (name === 'presentation-coach')
    return d.decks.flatMap((deck) => {
      const last = d.history.find((x) => x.deck === deck.id)
      if (!last)
        return [item('coach', deck, '練習記録なし')].map((x) => ({
          ...x,
          title: '通し練習　' + x.title,
          minutes: deck.minutes,
        }))
      if (last.total > Number(deck.minutes) * 60)
        return [
          {
            ...item('coach', deck, '前回は目標時間を超過'),
            title: '時間を調整　' + deck.title,
            minutes: deck.minutes,
            key: suggestionKey(name, last.id || last.at, deck.title),
          },
        ]
      return []
    })
  if (name === 'project-dock')
    return d.tasks
      .filter((x) => !x.done)
      .map((x) => item('dock', x, d.projects.find((p) => p.id === x.pid)?.title || '未完了'))
  return []
}
async function readOther(name) {
  if (!Object.hasOwn(companions, name)) throw Error()
  let db
  try {
    const dbname = name + '-v1'
    if (indexedDB.databases && !(await indexedDB.databases()).some((x) => x.name === dbname)) return []
    db = await new Promise((ok, no) => {
      const r = indexedDB.open(dbname)
      r.onupgradeneeded = () => r.transaction.abort()
      r.onerror = () => no(Error('未使用'))
      r.onsuccess = () => ok(r.result)
    })
    const data = await new Promise((ok, no) => {
      const r = db.transaction('data', 'readonly').objectStore('data').get('personal')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(Error())
    })
    if (data?.cipher) throw Error('ロック済み')
    return data?.data ? fromApp(name, data.data).slice(0, 80) : []
  } finally {
    db?.close()
  }
}
export function normalizeRepository(name) {
  const repo = String(name || '')
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '')
  return repoLink(repo) && !repo.includes('..') ? repo : ''
}
export async function repoItems(name, pid = '', signal = null) {
  const repo = normalizeRepository(name)
  if (!repo) throw Error('リポジトリ名を確認')
  const r = await fetch(
    'https://api.github.com/repos/' +
      repo +
      '/issues?state=open&sort=updated&direction=desc&per_page=60',
    {
      signal: signal || AbortSignal.timeout(15000),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    },
  )
  if (!r.ok) throw Error(r.status === 403 || r.status === 429 ? '利用上限' : '公開範囲を確認')
  return (await r.json())
    .filter((x) => !x.pull_request && Date.parse(x.updated_at) > Date.now() - 100 * 86400000)
    .map((x) =>
      post(x, {
        pid,
        kind: 'github',
        url: safeURL(x.html_url),
        minutes: 25,
        key: suggestionKey('github', String(x.id)),
        why: repo + ' #' + x.number,
        evidence: plain(x.body || '未完了のIssue'),
      }),
    )
}
function handleStore() {
  return new Promise((ok, no) => {
    const req = indexedDB.open('research-os-file-access-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('folders')
    req.onerror = () => no(Error('フォルダ参照を保存できません。'))
    req.onsuccess = () => ok(req.result)
  })
}
async function storedDir(id, handle) {
  const db = await handleStore()
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction('folders', handle === undefined ? 'readonly' : 'readwrite')
      const s = tx.objectStore('folders')
      const r = handle === undefined ? s.get(id) : handle === null ? s.delete(id) : s.put(handle, id)
      tx.oncomplete = () => ok(r.result)
      tx.onerror = () => no(Error('参照を保存できません。'))
      tx.onabort = () => no(Error('保存を中止しました。'))
    })
  } finally {
    db.close()
  }
}
export async function attachDir(pid) {
  const handle = await window.showDirectoryPicker({ mode: 'read', id: 'research-notes' })
  const id = uid()
  await storedDir(id, handle)
  return { name: handle.name, id, pid }
}
export const removeDir = (id) => storedDir(id, null)
export async function requestDir(id) {
  const folder = await storedDir(id)
  if (!folder) throw Error('もう一度フォルダを選択してください。')
  if ((await folder.requestPermission({ mode: 'read' })) !== 'granted')
    throw Error('参照は許可されませんでした。')
}
export async function inspectDir(info) {
  const folder = await storedDir(info.id)
  if (!folder || (await folder.queryPermission({ mode: 'read' })) !== 'granted')
    throw Error('再許可が必要')
  const records = []
  let visited = 0
  async function walk(dir, prefix, level) {
    for await (const [name, h] of dir.entries()) {
      if (++visited > 1800 || records.length >= 240) break
      if (
        name.startsWith('.') ||
        /^(node_modules|build|target|dist|vendor|coverage|private|cache|keys?|secrets?|credentials?|passwords?|auth)([._-]|$)/i.test(
          name,
        )
      )
        continue
      if (h.kind === 'directory') {
        if (level < 2) await walk(h, prefix + name + '/', level + 1)
        continue
      }
      const ext = extension(name)
      if (!isCode(ext) && !['txt', 'md', 'tex', 'markdown'].includes(ext)) continue
      const file = await h.getFile()
      if (file.size > 512000 || file.lastModified < Date.now() - 100 * 86400000) continue
      records.push({ file, ext, path: prefix + name })
    }
  }
  await walk(folder, '', 0)
  const result = []
  for (const { file, ext, path } of records
    .sort((a, b) => b.file.lastModified - a.file.lastModified)
    .slice(0, 75)) {
    const text = await file.text()
    const rows = extract(text, {
      kind: isCode(ext) ? 'code' : 'file',
      anchor: localDay(0, file.lastModified),
      limit: 8,
    })
    for (const x of rows)
      result.push({ ...x, why: path, pid: info.pid, key: suggestionKey(info.id, path, x.title) })
    if (result.length >= 50) break
  }
  return result
}
export function jobsFor(sources = {}, local = isLocal()) {
  const jobs = []
  if (local)
    for (const [kind, label] of Object.entries({
      github: 'GitHub 担当分',
      mail: 'メール',
      calendar: 'カレンダー',
      slack: 'Slack',
    })) {
      if (sources[kind] === true)
        jobs.push({ label, read: async () => (await mac('refresh', { kind })).actions })
    }
  if (sources.suite === true && (local || location.pathname.includes('/research-os/'))) {
    for (const [name, label] of Object.entries(companions))
      jobs.push({ label, read: () => readOther(name) })
  }
  for (const info of sources.repos || [])
    jobs.push({ label: info.repo, read: () => repoItems(info.repo, info.pid) })
  for (const info of sources.dirs || []) jobs.push({ label: info.name, read: () => inspectDir(info) })
  return jobs
}
export function statusOf(error) {
  if (
    [
      '未使用',
      'ロック済み',
      '参照先なし',
      '再許可が必要',
      '利用上限',
      '公開範囲を確認',
      'リポジトリ名を確認',
    ].includes(error.message)
  )
    return error.message
  return '取得できません。接続と権限を確認してください。'
}
