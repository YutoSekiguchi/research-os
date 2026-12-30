import { addDays, stillAhead } from './planner.js'
import { orderDates, materialKey, seriesKey, labels } from './live.js'
import { resolveRef, scheduleOf, matchesQuery, queryIndex } from './research.js'
import { norm } from './intake.js'
import { current } from './library.js'
import { meetingKey, meetingDraft, previousDecisions } from './writing.js'
import { dateText, localDay, safeURL } from './data.js'

// Pick a real occurrence before choosing material. The day, participant and
// edition remain separate so changing a shared event never reuses another
// folder's files, notes or rehearsal link.
export function nextMeeting(dates, today, now = new Date(), pid = '') {
  const through = addDays(today, 7)
  return dates
    .filter(
      (x) =>
        x.kind === 'event' &&
        !x.optional &&
        x.day <= through &&
        stillAhead(x, today, now) &&
        x.projects.some((p) => p.phase !== '完了' && (!pid || p.id === pid)),
    )
    .sort(orderDates)[0]
}
// Pick a later rehearsal without carrying its selection to a different series.
export function meetingSeries(dates, first, today, now, selection) {
  if (!first) return null
  const group = seriesKey(first)
  const anchor = meetingKey(first)
  const through = addDays(today, 45)
  const rows = group
    ? dates
        .filter(
          (x) => !x.optional && x.day <= through && stillAhead(x, today, now) && seriesKey(x) === group,
        )
        .sort(orderDates)
    : [first]
  const event =
    (selection?.anchor === anchor && rows.find((x) => meetingKey(x) === selection.key)) || first
  return { anchor, event, rows }
}

export function presentationMaterial(s, p) {
  const own = s.records.filter((r) => r.pid === p.id)
  const preferred = (p.picks || [])
    .map((item) => resolveRef(own, item))
    .find((x) => x?.r.kind === 'slides' && x.v.pages.length > 1)
  const slides = preferred?.r || own.find((r) => r.kind === 'slides' && current(r).pages.length > 1)
  return slides ? { slides, v: preferred?.v || current(slides) } : null
}
export function nextPresentation(s) {
  const ready = scheduleOf(s.live.projects, s.b.today).find(
    (x) => x.p.coach && x.p.phase === '発表準備' && x.talk && !x.optional,
  )
  if (!ready || ready.date > addDays(s.b.today, 45)) return null
  const material = presentationMaterial(s, ready.p)
  return material ? { ...ready, ...material } : null
}

export function meetingKit(s, event, selected) {
  const key = meetingKey(event)
  const projects = event.projects.filter((p) => p.phase !== '完了')
  const p =
    (selected?.key === key && projects.find((x) => x.id === selected.pid)) ||
    projects.find((x) => x.role === '筆頭') ||
    projects[0]
  if (!p) return null
  const upcoming = scheduleOf([s.live.forProject(p)], s.b.today).filter(
    (x) =>
      !x.optional && x.date >= event.day && x.date <= addDays(event.day, 45) && x.liveId !== event.id,
  )
  const deck = presentationMaterial(s, p)
  const last =
    p.coach && s.d.notes.find((n) => n.pid === p.id && n.rehearsal?.deck === p.coach)?.rehearsal
  const records = s.records.filter((r) => r.pid === p.id)
  const choices = [
    ...(event.record ? [{ id: event.record }] : []),
    ...(p.picks || []),
    ...records
      .filter((r) => ['paper', 'slides', 'file', 'link'].includes(r.kind))
      .map((r) => ({ id: r.id })),
  ]
  const pick = choices.find((ref) => {
    const x = resolveRef(records, ref)
    return x && x.r.id !== deck?.slides.id && !['mail', 'slack'].includes(x.r.kind)
  })
  const used = materialKey(resolveRef(records, pick)?.v.url)
  // A coauthor may have a program entry without an allocated speaking time.
  const talk =
    upcoming.find((x) => x.talk) ||
    upcoming.find((x) => pick && x.date > event.day && x.refs?.some((r) => r.id === pick.id))
  const performance =
    talk &&
    s.dates.find(
      (row) =>
        row.kind === 'event' &&
        row.day === talk.date &&
        row.projects.some((y) => y.id === p.id) &&
        (talk.liveId ? row.id === talk.liveId : row.source === 'folder' && row.title === talk.label),
    )
  const file = s.live
    .filesFor(p.id)
    .filter(
      (x) =>
        x.kind === 'material' &&
        !x.hidden &&
        !x.superseded &&
        x.projects.some((y) => y.id === p.id) &&
        safeURL(x.url) &&
        (!used || materialKey(x.url) !== used),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  const draft = meetingDraft(p, event)
  const recent =
    deck &&
    resumeReading(records, s.d.reading).find((x) => x.r.id === deck.slides.id && x.v.id === deck.v.id)
  const ref = draft?.anchor
    ? undefined
    : deck
      ? { id: deck.slides.id, version: deck.v.id, page: recent?.item.page || 1 }
      : pick
  return {
    key,
    projects,
    p,
    deck,
    talk,
    performance,
    last,
    pick,
    file,
    draft,
    request: { event, day: event.day, ref, side: 'editor' },
    previous: previousDecisions(p, event, s.dates),
  }
}

export function resumeReading(records, reading = []) {
  return reading.flatMap((item) => {
    const r = records.find((x) => x.id === item.record)
    const v = r?.versions.find((x) => x.id === item.version)
    if (
      !v ||
      !Number.isSafeInteger(item.page) ||
      item.page < 1 ||
      item.page > Math.max(1, v.pages.length)
    )
      return []
    return [{ r, v, item }]
  })
}

// Index the same visible titles users can find inside each project. Keep the
// expanded index in memory, with the source of a hit visible in list view.
export function directoryIndex(data, live, dates = [], today = localDay(), now = new Date()) {
  const base = queryIndex(data.projects, data.library || [])
  const result = new Map(data.projects.map((p) => [p.id, { base: base.get(p.id), entries: [] }]))
  function add(pid, label, title, aliases = '') {
    if (!title || !result.has(pid)) return
    const caption = [label, title].filter(Boolean).join(' ・ ')
    result.get(pid).entries.push({ caption, text: norm(caption + ' ' + aliases) })
  }
  // Prefer a dated future entry over chatter about rescheduled or cancelled days.
  for (const x of dates) {
    if (x.optional || !['event', 'deadline'].includes(x.kind) || !stillAhead(x, today, now)) continue
    const date = x.day < today ? '期間中' : dateText(x.day)
    const short = Number(x.day.slice(5, 7)) + '/' + Number(x.day.slice(8))
    for (const p of x.projects)
      add(
        p.id,
        [date, x.time].filter(Boolean).join('　'),
        x.title,
        [x.day, short, labels[x.source]].filter(Boolean).join(' '),
      )
  }
  for (const item of live.items) add(item.pid, '候補', item.title)
  for (const task of data.tasks) if (!task.done) add(task.pid, '作業', task.title)
  for (const p of data.projects) for (const doc of p.writing || []) add(p.id, '作業机', doc.title)
  for (const row of live.rows) {
    if (row.hidden || row.superseded) continue
    for (const p of row.projects) add(p.id, labels[row.source], row.title)
  }
  for (const entry of result.values())
    entry.text = [entry.base, ...entry.entries.map((x) => x.text)].join(' ')
  return result
}
export function directoryMatch(entry, query) {
  if (!query.trim() || matchesQuery(entry.base, query)) return ''
  if (!matchesQuery(entry.text, query)) return null
  return (
    entry.entries.find((x) => matchesQuery(entry.base + ' ' + x.text, query))?.caption ||
    '複数の登録内容に一致'
  )
}
export function directoryActivity(s, now = new Date()) {
  const activity = new Map(s.d.projects.map((p) => [p.id, { tasks: 0, checks: 0, next: null }]))
  for (const t of s.d.tasks) {
    if (!t.done && activity.has(t.pid)) activity.get(t.pid).tasks++
  }
  for (const item of s.items) if (activity.has(item.pid)) activity.get(item.pid).checks++
  for (const event of s.dates) {
    if (event.optional || !stillAhead(event, s.b.today, now)) continue
    for (const p of event.projects) {
      const info = activity.get(p.id)
      if (info && (!info.next || orderDates(info.next, event) > 0)) info.next = event
    }
  }
  return activity
}
export function inOrder(rows, activity, order) {
  if (order === 'group') return rows
  const count = ({ tasks, checks }) => tasks + checks
  const byDay = (a, b) =>
    a.next && b.next ? orderDates(a.next, b.next) : Number(!a.next) - Number(!b.next)
  return [...rows].sort((a, b) => {
    const from = activity.get(a.id)
    const to = activity.get(b.id)
    const work = count(to) - count(from)
    const day = byDay(from, to)
    return order === 'date' ? day || work : work || day
  })
}
