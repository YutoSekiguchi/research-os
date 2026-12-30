import { norm, validDay } from './intake.js'
import { safeURL } from './data.js'

export const groupOf = (p) => p.group?.trim() || '未分類'
export const keyOf = (p) => p.localId || p.id
export const recordKey = (r) => r.localSeed || r.id
export const shelfOf = (r) =>
  r.collection?.trim() ||
  {
    slides: '発表資料',
    paper: '論文・原稿',
    code: '実装',
    data: 'データ・分析',
    mail: '連絡・予定',
    slack: '連絡・予定',
    calendar: '連絡・予定',
    slip: '研究メモ',
  }[r.kind] ||
  '参考資料'
export function groups(rows, by) {
  const m = new Map()
  for (const r of rows) {
    const k = by(r)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(r)
  }
  return [...m]
}

const string = (x) => typeof x === 'string'
const optional = (v, check) => v === undefined || check(v)
const all = (x, check) => Array.isArray(x) && x.every(check)
const refsOK = (a) =>
  optional(a, (x) =>
    all(
      x,
      (r) =>
        r &&
        string(r.id) &&
        optional(r.label, string) &&
        optional(r.page, (v) => Number.isSafeInteger(v) && v > 0) &&
        optional(r.version, string),
    ),
  )
export function validBrief(p) {
  return (
    ['group', 'role', 'localId', 'short', 'question', 'summary', 'period'].every((k) =>
      optional(p[k], string),
    ) &&
    optional(p.destinations, (items) =>
      all(
        items,
        (x) =>
          x &&
          string(x.label) &&
          string(x.target) &&
          ['project-dock', 'paper-radar', 'paper-checker'].includes(x.app),
      ),
    ) &&
    optional(p.priority, Number.isFinite) &&
    optional(p.related, (a) => all(a, string)) &&
    optional(p.anchors, (a) => all(a, string)) &&
    optional(p.points, (a) => all(a, (x) => x && string(x.label) && string(x.text) && refsOK(x.refs))) &&
    optional(p.events, (a) =>
      all(
        a,
        (x) =>
          x &&
          string(x.label) &&
          string(x.date) &&
          validDay(x.date) &&
          optional(x.detail, string) &&
          optional(x.practice, string) &&
          optional(x.talk, (t) => typeof t === 'boolean') &&
          optional(x.scheduled, (t) => typeof t === 'boolean') &&
          refsOK(x.refs),
      ),
    ) &&
    optional(p.picks, refsOK) &&
    optional(p.briefEdited, (x) => typeof x === 'boolean') &&
    optional(p.followup, (x) => x && string(x.title) && string(x.text) && refsOK(x.refs))
  )
}
export function validFiling(r) {
  return (
    ['localSeed', 'collection', 'caption', 'citation', 'credit', 'tag'].every((k) =>
      optional(r[k], string),
    ) &&
    optional(r.report, string) &&
    optional(r.priority, Number.isFinite) &&
    r.versions.every((v) => optional(v.seedId, string))
  )
}

// A cited page belongs to a specific edition. New uploads can change pagination.
export function resolveRef(records, ref) {
  const r = ref && records.find((r) => recordKey(r) === ref.id || r.id === ref.id)
  if (!r) return null
  const v = ref.version
    ? r.versions.find((x) => x.id === ref.version)
    : r.localSeed && r.localSeed === ref.id
      ? r.versions.find((x) => x.seedId === ref.id)
      : r.versions[0]
  if (!v || (ref.page > 1 && ref.page > v.pages.length)) return null
  return {
    r,
    v,
    page: ref.page || 1,
    external: !v.localId && !v.body && !v.pages.length && safeURL(v.url),
  }
}
export function connectionsOf(projects, p) {
  const direct = (p.related || []).map((id) => projects.find((q) => keyOf(q) === id || q.id === id))
  const back = projects.filter((q) => (q.related || []).some((id) => id === keyOf(p) || id === p.id))
  return [...new Set([...direct, ...back])].filter((q) => q && q !== p && q.id !== p.id)
}
export function scheduleOf(projects, today) {
  return projects
    .filter((p) => p.phase !== '完了')
    .flatMap((p) =>
      (p.events || [])
        .filter((x) => x.scheduled && (x.endDay || x.date) >= today)
        .map((x) => ({ ...x, p })),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
}
export function overviewText(p) {
  return [
    p.title,
    p.short,
    p.group,
    p.role,
    p.venue,
    p.goal,
    p.phase,
    p.period,
    p.summary,
    p.question,
    ...(p.aliases || []),
    ...(p.anchors || []),
    ...(p.points || []).flatMap((x) => [x.label, x.text]),
    ...(p.events || []).flatMap((x) => [x.date, x.label, x.detail]),
    p.followup?.title,
    p.followup?.text,
  ]
    .filter(Boolean)
    .join(' ')
}
export function materialText(r) {
  return [r.name, r.collection, r.tag, r.credit, r.citation, r.caption, r.versions[0].name]
    .filter(Boolean)
    .join(' ')
}
export function queryIndex(projects, records) {
  const text = new Map(projects.map((p) => [p.id, norm(overviewText(p))]))
  for (const r of records) text.set(r.pid, (text.get(r.pid) || '') + ' ' + norm(materialText(r)))
  return text
}
export function matchesQuery(haystack, q) {
  const folded = (x) => x.replace(/[‐‑‒–—_./-]+/gu, '')
  return q
    .trim()
    .split(/[\s　]+/)
    .filter(Boolean)
    .every((word) => {
      const term = norm(word)
      return haystack.includes(term) || (folded(term) && folded(haystack).includes(folded(term)))
    })
}
export function highlightProjects(d, items, day, limit = 4) {
  const next = scheduleOf(d.projects, day)
  const rank = (p) => {
    const dest = next.find((x) => x.p.id === p.id)
    const delta = dest ? Math.round((Date.parse(dest.date) - Date.parse(day)) / 86400000) : Infinity
    const due = p.due ? Math.round((Date.parse(p.due) - Date.parse(day)) / 86400000) : Infinity
    return (
      (p.pin ? 1000 : 0) +
      (d.tasks.some((t) => t.pid === p.id && !t.done) ? 190 : 0) +
      (delta <= 60 && p.role !== '共著' ? 150 - delta : 0) +
      (due < 60 ? 125 - Math.max(0, due) : 0) +
      (items.some((x) => x.pid === p.id) ? 45 : 0) +
      (p.priority || 0)
    )
  }
  return d.projects
    .filter((p) => p.phase !== '完了')
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, limit)
}
export function chapterMarkdown(data, p) {
  const cite = (refs = []) =>
    refs
      .map((ref) => {
        const x = resolveRef(data.library || [], ref)
        if (!x) return ''
        const lbl = x.r.name + (ref.page ? ' p. ' + ref.page : '')
        const url = safeURL(x.v.url)
        return url ? '[' + lbl + '](' + url + ')' : lbl
      })
      .filter(Boolean)
      .join(' / ')
  return [
    [p.group, p.role, p.period].filter(Boolean).join('　'),
    p.question && '## 研究の問い\n\n' + p.question,
    p.summary,
    ...(p.points || []).map((x) =>
      ['### ' + x.label, x.text, cite(x.refs)].filter(Boolean).join('\n\n'),
    ),
    p.followup &&
      ['### 次に検討すること（案）', p.followup.title, p.followup.text, cite(p.followup.refs)]
        .filter(Boolean)
        .join('\n\n'),
    ...(p.events?.length
      ? [
          '## 経過と予定',
          ...p.events.map(
            (x) => '- ' + [x.date, x.label, x.detail, cite(x.refs)].filter(Boolean).join('　'),
          ),
        ]
      : []),
    ...connectionsOf(data.projects, p).map((x) => '関連する研究　' + x.title),
  ]
    .filter(Boolean)
    .join('\n\n')
}
