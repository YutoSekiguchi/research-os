import { safeURL } from './data.js'
import { keyOf, recordKey } from './research.js'
import { workByStatus, validDay } from './intake.js'

export const labels = {
  gmail: 'Gmail',
  slack: 'Slack',
  drive: 'Google Drive',
  calendar: 'Google カレンダー',
  folder: '登録済み',
}
export const roles = [
  ['all', 'すべて'],
  ['lead', '筆頭'],
  ['coauthor', '共著'],
]
export const inRole = (p, scope) =>
  scope === 'coauthor' ? p.role === '共著' : scope === 'lead' ? p.role === '筆頭' : true
export const isAhead = (item, today) =>
  !!item.day && !item.superseded && (item.endDay || item.day) >= today
export const stamp = (date) =>
  new Date(Number.isFinite(date) ? date : Date.parse(date)).toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const sourceTime = (r) =>
  [r.time, r.originClock && '原文 ' + r.originClock].filter(Boolean).join('　')
export function materialKey(url) {
  try {
    const u = new URL(url)
    const google = /^(docs|drive)\.google\.com$/.test(u.hostname)
    const file =
      google && (u.pathname.match(/\/(?:d|folders)\/([\w-]{10,})/)?.[1] || u.searchParams.get('id'))
    if (file) return 'g/' + file
    if (u.hostname.endsWith('.slack.com')) return u.hostname + u.pathname
    if (u.hostname === 'mail.google.com' && u.hash) return 'm/' + u.hash.split('/').at(-1)
    return u.href
  } catch {
    return ''
  }
}
export function withLocal(live, d) {
  const projects = new Map(d.projects.map((p) => [p.id, p]))
  const linked = new Set(
    live.rows.filter((x) => x.kind === 'material').flatMap((x) => x.previous.map((r) => r.id)),
  )
  const added = []
  for (const p of live.projects) {
    for (const [index, e] of (p.events || []).entries()) {
      if (e.liveId || !e.scheduled || !e.date) continue
      const r = d.library?.find((x) => x.pid === p.id && e.refs?.some((ref) => recordKey(x) === ref.id))
      added.push({
        id: 'date/' + p.id + '/' + index,
        source: 'folder',
        projects: [p],
        kind: 'event',
        tag: '発表・予定',
        day: e.date,
        ...(validDay(e.endDay) && e.endDay > e.date ? { endDay: e.endDay } : {}),
        ...(e.optional ? { optional: true } : {}),
        ...(e.liveTime ? { time: e.liveTime } : {}),
        detail: e.detail || '',
        title: e.label,
        record: r?.id,
        url: r?.versions[0].url,
        at: e.date + 'T00:00:00+09:00',
        why: '研究フォルダの予定',
      })
    }
  }
  for (const r of d.library || []) {
    if (linked.has(r.id) || !projects.has(r.pid) || ['calendar', 'slack', 'mail'].includes(r.kind))
      continue
    const v = r.versions[0]
    if (!v?.at || !Number.isFinite(Date.parse(v.at))) continue
    added.push({
      id: 'local/' + r.id,
      source: 'folder',
      projects: [projects.get(r.pid)],
      kind: 'material',
      tag: r.tag || { paper: '論文', slides: 'スライド', link: 'リンク' }[r.kind] || '資料',
      title: r.name,
      at: v.at,
      record: r.id,
      url: v.url,
      why: 'フォルダに登録した資料',
    })
  }
  return [...live.all, ...added].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}
export const orderDates = (a, b) =>
  a.day.localeCompare(b.day) ||
  (a.time || '').localeCompare(b.time || '') ||
  Number(!!a.optional) - Number(!!b.optional)
export function overviewOf(items, projects, scope = 'all', pid = '', source = '', filter = '', today) {
  const list = projects.filter((p) => inRole(p, scope))
  const allowed = new Set(list.filter((p) => !pid || p.id === pid).map((p) => p.id))
  const tokens = filter.normalize('NFKC').trim().toLowerCase().split(/\s+/)
  const matching = items.filter((r) => {
    if (source && r.source !== source) return false
    if (!r.projects.some((p) => allowed.has(p.id))) return false
    if (!filter.trim()) return true
    const text = [
      r.title,
      r.day,
      r.tag,
      r.detail,
      r.shared,
      labels[r.source],
      ...r.projects.flatMap((p) => [p.short, p.title, p.venue]),
    ]
      .filter(Boolean)
      .join(' ')
      .normalize('NFKC')
      .toLowerCase()
    return tokens.every((q) => text.includes(q))
  })
  const hidden = matching.filter((x) => x.hidden)
  const rows = matching.filter((x) => !x.hidden)
  const dates = rows.filter((x) => isAhead(x, today)).sort(orderDates)
  const history = rows
    .filter((x) => x.day && !isAhead(x, today))
    .sort((a, b) => b.day.localeCompare(a.day))
  const files = rows.filter((x) => x.kind === 'material')
  const messages = rows.filter((x) => x.kind === 'message')
  const recent = rows.filter((x) => !x.day)
  return { list, allowed, rows, dates, files, messages, recent, history, hidden }
}

function mergeCalendar(project, updates) {
  const dates = updates.filter((x) => x.day)
  if (!dates.length) return project
  const events = [...(project.events || [])]
  for (const r of dates) {
    const bound = r.binding?.folder === keyOf(project)
    const index = bound
      ? events.findIndex((e) => e.scheduled && e.date === r.binding.date && !e.liveId)
      : -1
    const old = index >= 0 ? events[index] : null
    if (r.superseded && !old) continue
    const detail = [
      sourceTime(r),
      r.projects.length > 1 ? (r.shared || '共有予定') + '・' + r.projects.length + '研究' : null,
      r.superseded ? '後続の通知あり' : r.optional ? '任意' : null,
      old && !r.originClock ? old.detail : null,
    ]
      .filter(Boolean)
      .join('　')
    const event = {
      ...old,
      label: old?.label || r.title,
      date: r.day,
      scheduled: !r.superseded,
      liveId: r.id,
      groupKey: seriesKey(r),
      liveTime: r.time,
      endDay: r.endDay || r.day,
      detail,
      liveURL: r.followup || r.url,
      liveSource: labels[r.source],
      optional: r.optional,
    }
    if (old) events[index] = event
    else events.push(event)
  }
  return { ...project, events }
}
export function liveDesk(d, snapshot, legacy = [], today) {
  const folders = new Map(d.projects.map((p) => [keyOf(p), p]))
  const records = d.library || []
  const saved = new Map()
  for (const r of records) {
    const k = materialKey(r.versions[0]?.url)
    if (k) saved.set(r.pid + '/' + k, r)
  }
  const all = []
  const local = d.updateRules || {}
  for (const row of snapshot?.items || []) {
    if (!safeURL(row.url) || !Array.isArray(row.targets)) continue
    const explicit = local[row.id]
    const original = row.targets.map((key) => folders.get(key)).filter(Boolean)
    const assigned = explicit && folders.get(explicit)
    const projects = assigned ? [assigned] : original
    if (!projects.length) continue
    const previous = projects.map((p) => saved.get(p.id + '/' + materialKey(row.url))).filter(Boolean)
    const binding = assigned && keyOf(assigned) !== row.binding?.folder ? null : row.binding
    all.push({
      ...row,
      projects,
      hidden: explicit === '!',
      assigned: !!assigned,
      original,
      previous,
      binding,
    })
  }
  const rows = all.filter((r) => !r.hidden)
  const inFolder = new Map(d.projects.map((p) => [p.id, []]))
  const actions = []
  const matches = new Map()
  for (const row of rows) {
    for (const p of row.projects) inFolder.get(p.id).push(row)
    if (row.binding) matches.set(row.binding.source, row)
  }
  const linked = new Set()
  // Overlay only a matching seed signal. Its key stays the same, so done,
  // hidden or postponed work is respected even after a deadline changes.
  const library = matches.size
    ? records.map((r) => {
        const update = matches.get(recordKey(r))
        const [active, ...rest] = r.versions
        if (
          !update ||
          !update.projects.some((p) => p.id === r.pid) ||
          !active.signals?.length ||
          (active.seedId && active.seedId !== recordKey(r))
        )
          return r
        linked.add(update.id)
        const signals =
          update.superseded || update.optional
            ? []
            : active.signals.map((x) => ({
                ...x,
                due: update.day,
                until: update.endDay || update.day,
                liveId: update.id,
                liveTime: update.time,
                why: [labels[update.source], sourceTime(update)].filter(Boolean).join('　'),
                url: update.url,
                evidence: [x.evidence, update.detail].filter(Boolean).join('\n'),
              }))
        return { ...r, versions: [{ ...active, signals }, ...rest] }
      })
    : records
  for (const row of rows) {
    if (linked.has(row.id) || row.superseded || row.optional || row.projects.length !== 1) continue
    for (const task of row.actions || []) {
      actions.push({
        ...task,
        pid: row.projects[0].id,
        kind: row.source === 'gmail' ? 'mail' : row.source,
        liveId: row.id,
        liveTime: task.time || row.time,
        why: [labels[row.source], row.tag, task.time || row.time, task.originClock]
          .filter(Boolean)
          .join('　'),
        url: row.url,
      })
    }
  }
  const { items, paused } = workByStatus({ ...d, library }, [...actions, ...legacy], today)
  const projects = rows.length ? d.projects.map((p) => mergeCalendar(p, inFolder.get(p.id))) : d.projects
  const projectIndex = new Map(projects.map((p) => [p.id, p]))
  return {
    all,
    rows,
    projects,
    items,
    paused,
    inFolder,
    forProject: (p) => projectIndex.get(p.id) || p,
    filesFor: (pid) =>
      (pid ? inFolder.get(pid) || [] : rows).filter(
        (x) => x.kind === 'material' && !x.previous.some((r) => !pid || r.pid === pid),
      ),
  }
}
export function orderedSchedule(entries) {
  const ids = new Set()
  return entries.filter((x) => {
    if (!x.liveId) return true
    if (ids.has(x.liveId)) return false
    ids.add(x.liveId)
    return true
  })
}
export function changeRule(data, id, value) {
  const updateRules = { ...data.updateRules }
  if (!value) delete updateRules[id]
  else updateRules[id] = value
  return { ...data, updateRules }
}

export function seriesKey(row) {
  if (row.kind !== 'event' || row.source !== 'calendar' || row.projects?.length < 2) return ''
  return JSON.stringify([row.title, row.projects.map(keyOf).sort()])
}
export function compactDates(rows) {
  const out = []
  for (const row of rows) {
    const key = row.groupKey || seriesKey(row)
    const previous = out.at(-1)
    if (key && previous?.groupKey === key) {
      previous.following.push(row)
    } else out.push({ ...row, groupKey: key, following: [] })
  }
  return out
}

// A live reference has no persisted version, editable body or file payload.
export const autoReference = Symbol('live source')
export function shelfRecords(stored, live, pid = '') {
  const links = live.filesFor(pid).map((row) => {
    const p = pid || row.projects[0].id
    const kind =
      row.tag === 'スライド' || /スライド|\.pptx?\b|\.key\b/i.test(row.title + ' ' + (row.detail || ''))
        ? 'slides'
        : row.tag === '共有原稿' || /論文|原稿|\.pdf\b/i.test(row.title)
          ? 'paper'
          : row.tag === 'スプレッドシート'
            ? 'data'
            : row.source === 'slack'
              ? 'slack'
              : row.source === 'gmail'
                ? 'mail'
                : 'link'
    return {
      [autoReference]: true,
      id: 'source/' + row.id,
      pid: p,
      kind,
      name: row.title,
      tag: labels[row.source],
      collection: row.tag,
      caption: row.detail || '',
      versions: [{ id: row.id, name: row.title, at: row.at, url: row.url, pages: [] }],
    }
  })
  return [...stored, ...links]
}

// Retain the exact last imported due date as a guard against overwriting edits.
// An accepted task remains the user's record even if its source disappears.
export function reconcileDueDates(data, rows) {
  if (!rows.length || !data.tasks.length) return data
  const current = new Map(
    rows.filter((r) => !r.hidden && !r.superseded && !r.optional).map((r) => [r.id, r]),
  )
  let changed = false
  const tasks = data.tasks.map((t) => {
    if (t.done || !t.sourceKey || t.follow === false) return t
    let row
    if (t.follow) {
      if (t.follow.due !== (t.due || '')) return t
      row = current.get(t.follow.id)
    } else if (t.fromRecord && t.due) {
      const record = data.library?.find((r) => r.id === t.fromRecord && r.pid === t.pid)
      if (!record?.localSeed) return t
      row = rows.find(
        (r) => r.binding?.source === record.localSeed && r.binding.date === t.due && current.has(r.id),
      )
    }
    if (!row || !row.projects.some((p) => p.id === t.pid)) return t
    const signal = row.actions?.find((x) => x.key === t.sourceKey)
    const due = signal?.due || row.day
    const time = signal?.time || row.time || ''
    if (!validDay(due) || (t.follow && t.due === due && t.follow.time === time && t.link === row.url))
      return t
    changed = true
    return { ...t, due, link: safeURL(row.url) || t.link, follow: { id: row.id, due, time } }
  })
  return changed ? { ...data, tasks } : data
}
