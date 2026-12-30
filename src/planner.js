import { localDay, uid } from './data.js'
import { milestoneDone, norm, validDay } from './intake.js'
import { inRole, orderDates, withLocal } from './live.js'
import { matchesQuery } from './research.js'

export const addDays = (day, n) => localDay(n, day + 'T12:00:00')
export function offsetMonth(day, n) {
  const start = new Date(day.slice(0, 7) + '-01T12:00:00')
  start.setMonth(start.getMonth() + n)
  const end = new Date(start)
  end.setMonth(end.getMonth() + 1, 0)
  return localDay(Math.min(end.getDate(), Number(day.slice(-2))) - 1, start)
}
export function calendarDays(day, week = false) {
  const first = week ? day : day.slice(0, 7) + '-01'
  const leading = (new Date(first + 'T12:00:00').getDay() + 6) % 7
  const last = +addDays(offsetMonth(first, 1), -1).slice(-2)
  return Array.from({ length: week ? 7 : Math.ceil((last + leading) / 7) * 7 }, (_, n) =>
    addDays(first, n - leading),
  )
}

export const selectedDate = (x, day) => x.day <= day && (x.endDay || x.day) >= day

// Persist only the view of a calendar on a same-tab reload. Search phrases,
// event identifiers and links can contain personal material.
export function calendarView(plan, projects, fallback) {
  const { day = fallback, mode = 'month', role = 'all', pid = '', group = '' } = plan || {}
  if (
    !validDay(day) ||
    !['month', 'week', 'list'].includes(mode) ||
    !['all', 'lead', 'coauthor'].includes(role) ||
    !['', 'deadline', 'event', 'work', 'slot', 'optional'].includes(group) ||
    typeof pid !== 'string' ||
    (pid && !projects.some((p) => p.id === pid && inRole(p, role)))
  )
    return null
  return { day, mode, role, pid, group }
}

export const validClock = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
export function validSessions(rows) {
  return (
    rows === undefined ||
    (Array.isArray(rows) &&
      rows.every(
        (r) =>
          r &&
          typeof r.id === 'string' &&
          typeof r.title === 'string' &&
          r.title.trim() &&
          validDay(r.day) &&
          validClock(r.start) &&
          validClock(r.end) &&
          r.start < r.end &&
          ['detail', 'sourceKey', 'taskId'].every((k) => r[k] === undefined || typeof r[k] === 'string'),
      ) &&
      new Set(rows.map((r) => r.id)).size === rows.length)
  )
}
export function changeSession(data, pid, value, remove = false) {
  if (!data.projects.some((x) => x.id === pid)) throw Error('研究フォルダが見つかりません。')
  const row = { ...value, id: value.id || uid() }
  if (!remove && !validSessions([row])) throw Error('研究名・日付・開始と終了の時刻を確認してください。')
  return {
    ...data,
    projects: data.projects.map((p) => {
      if (p.id !== pid) return p
      const rest = (p.sessions || []).filter((r) => r.id !== row.id)
      return { ...p, sessions: remove ? rest : [...rest, row] }
    }),
  }
}

const range = (x) => {
  const m = x.time?.match(/^(\d{2}:\d{2})(?:[–—－〜~～-](?:\d{2}\/\d{2} )?(\d{2}:\d{2}))?$/)
  return m && validClock(m[1]) ? { start: m[1], end: validClock(m[2]) ? m[2] : '' } : {}
}
const toMinutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
// A due task remains actionable after its due time. Only scheduled intervals
// with a known end can be removed from the next-event display during the day.
export function stillAhead(row, today, now = new Date()) {
  const last = row.endDay || row.day
  if (row.done || row.superseded || row.hidden || !last || last < today) return false
  if (last > today || !['event', 'slot'].includes(row.kind)) return true
  const { start, end } = range(row)
  if (!end || (row.day === last && end <= start)) return true
  return toMinutes(end) > now.getHours() * 60 + now.getMinutes()
}
export const clockAt = (n) =>
  [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, '0')).join(':')
const nextStart = (now) => Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 5) * 5

// Work with half-open ranges so that the instant a meeting ends is available.
// A date on its own is not evidence that the entire day is occupied.
function occupied(rows, day, skip) {
  return rows
    .flatMap((row) => {
      if ((skip && row.id === skip) || !selectedDate(row, day) || row.kind === 'deadline') return []
      const bounds = range(row)
      if (!bounds.start || !bounds.end) return []
      const start = row.day < day ? 0 : toMinutes(bounds.start)
      const end = row.endDay > day ? 1440 : toMinutes(bounds.end)
      return end > start ? [{ row, start, end }] : []
    })
    .sort((a, b) => a.start - b.start)
}
export function conflict(rows, day, start, end, skip) {
  if (!validClock(start) || !validClock(end) || end <= start) return []
  return occupied(rows, day, skip)
    .filter((x) => x.start < toMinutes(end) && x.end > toMinutes(start))
    .map((x) => x.row)
}
// Only pass the result to the controls that check a day's availability.
// Agenda, search, export and reports always consume the original rows.
export function schedulingRows(rows, day, periods) {
  if (!validDay(day) || !Array.isArray(periods)) return rows
  const known = occupied(rows, day)
  const extra = periods.flatMap((r) => {
    if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isInteger)) return []
    const [start, end] = r
    if (
      start < 0 ||
      end > 1440 ||
      start >= end ||
      known.some((x) => x.start <= start && x.end >= end && !x.row.slot)
    )
      return []
    return [
      {
        day,
        endDay: end === 1440 ? addDays(day, 1) : day,
        kind: 'busy',
        time: clockAt(start) + '–' + clockAt(end % 1440),
        title: 'Google カレンダー（予定あり）',
      },
    ]
  })
  return extra.length ? [...rows, ...extra] : rows
}
export function freeTime(rows, day, minutes = 30, now = new Date(), before = '') {
  const from = day === localDay(0, now) ? nextStart(now) : 0
  const size = Math.max(5, Math.min(720, Math.round(minutes) || 30))
  const blocked = occupied(rows, day)
  const until = validClock(before) ? toMinutes(before) : 1439
  for (let n = Math.max(9 * 60, from); n + size <= until; n += 5) {
    if (!blocked.some((x) => x.start < n + size && x.end > n))
      return { start: clockAt(n), end: clockAt(n + size) }
  }
  return { start: '', end: '' }
}

const action = (w) => w.task || w.suggestion
const keyOfWork = (w) => (w.task ? 'task/' + w.task.id : 'source/' + w.suggestion.key)

function workLimits(rows, day) {
  const limits = new Map()
  for (const row of rows) {
    if (row.day !== day || row.slot || row.optional || !row.work?.length) continue
    const time = range(row).start
    if (!time) continue
    for (const w of row.work) {
      const key = keyOfWork(w)
      if (!limits.has(key) || time < limits.get(key)) limits.set(key, time)
    }
  }
  return limits
}

function limitOf(w, limits) {
  const item = action(w)
  const time = range({ time: item.liveTime || item.follow?.time }).start
  return [time, limits.get(keyOfWork(w))].filter(Boolean).sort()[0] || ''
}

export function workDueTime(rows, w) {
  if (!w || !action(w).due) return ''
  return limitOf(w, workLimits(rows, action(w).due))
}

export function slotIssue(rows, row, today) {
  if (!row.slot || row.done || row.day < today) return ''
  const { start, end } = row.slot
  for (const w of row.work) {
    const due = action(w).due
    const by = due === row.day && workDueTime(rows, w)
    if (due && (due < row.day || (by && by < end))) return '期限より後'
  }
  return conflict(rows, row.day, start, end, row.id).length ? '研究予定と重複' : ''
}

// Only defer the item from the home queue if its reservation still fits.
// An earlier deadline, a deleted slot or an active timer brings it straight back.
export function homeWork(items, rows, today, active) {
  const reserved = new Map()
  const issues = new Map()
  for (const r of rows) {
    if (!r.slot || r.done || r.day < today) continue
    const issue = slotIssue(rows, r, today)
    if (issue) issues.set(r, issue)
    for (const w of r.work) {
      const x = action(w),
        key = x.key || x.id
      if (!reserved.has(key)) reserved.set(key, r)
    }
  }
  const current = [],
    future = []
  for (const x of items) {
    const when = reserved.get(x.key || x.id)
    if (
      when &&
      !issues.has(when) &&
      when.day > today &&
      (!x.due || x.due >= when.day) &&
      !(active && x.id === active)
    )
      future.push(x)
    else current.push(x)
  }
  const priority = (x) => {
    const r = reserved.get(x.key || x.id)
    if (active && x.id === active) return '0'
    if (x.due && x.due < today) return '1'
    if (r && r.day === today) return '2' + r.slot.start
    return '3'
  }
  current.sort((a, b) => priority(a).localeCompare(priority(b)))
  future.sort((a, b) => {
    const row = (x) => reserved.get(x.key || x.id)
    return orderDates(row(a), row(b))
  })
  return { current, future, reserved, issues }
}

export function availableWork(data, items, dates, today, { pid = '', role = 'all', budget = 0 } = {}) {
  const allowed = new Set(
    data.projects
      .filter((p) => p.phase !== '完了' && (!pid || p.id === pid) && inRole(p, role))
      .map((p) => p.id),
  )
  const used = new Set()
  for (const r of dates) {
    if (!r.slot || r.day < today) continue
    if (r.slot.taskId) used.add('task/' + r.slot.taskId)
    if (r.slot.sourceKey) used.add('source/' + r.slot.sourceKey)
    for (const w of r.work || []) used.add(keyOfWork(w))
  }
  return [
    ...data.tasks.filter((t) => !t.done && t.id !== data.timer?.task).map((task) => ({ task })),
    ...items.map((suggestion) => ({ suggestion })),
  ].filter((w) => {
    const it = action(w)
    if (
      !allowed.has(it.pid) ||
      (budget && it.minutes > budget) ||
      used.has(keyOfWork(w)) ||
      (it.sourceKey && used.has('source/' + it.sourceKey))
    )
      return false
    used.add(keyOfWork(w))
    if (it.sourceKey) used.add('source/' + it.sourceKey)
    return true
  })
}

export function workWindow(day, now = new Date()) {
  const today = localDay(0, now)
  const first = day === today ? Math.max(540, nextStart(now)) : 540
  const late = first > 23 * 60
  const start = late ? 540 : first
  return {
    day: late ? addDays(today, 1) : day,
    start: clockAt(start),
    end: clockAt(Math.min(start + 120, 1439)),
    gap: 5,
  }
}

// Fit the most urgent work first. Keep spare time before a meeting available
// for shorter items, including when a longer item cannot fit anywhere.
export function arrangeWork(
  rows,
  work,
  { day, start, end, gap, skipped = new Set() },
  now = new Date(),
) {
  const today = localDay(0, now)
  if (!validDay(day) || day < today) return { error: '今日以降の日付を指定してください。' }
  if (!validClock(start) || !validClock(end) || start >= end)
    return { error: '終了を開始より後の時刻にしてください。' }
  if (![0, 5, 10, 15].includes(gap)) return { error: '休憩時間を選んでください。' }
  const from = Math.max(toMinutes(start), day === today ? now.getHours() * 60 + now.getMinutes() + 1 : 0)
  const to = toMinutes(end)
  if (from >= to) return { error: 'この時間帯は過ぎています。日付か終了時刻を変えてください。' }
  const busy = []
  for (const x of occupied(rows, day)) {
    const a = Math.max(from, x.start),
      b = Math.min(to, x.end)
    if (b <= a) continue
    const last = busy.at(-1)
    if (last && last.end >= a) last.end = Math.max(last.end, b)
    else busy.push({ start: a, end: b })
  }
  let cursor = from
  const free = []
  for (const block of busy) {
    if (cursor < block.start) free.push({ start: cursor, end: block.start })
    cursor = block.end
  }
  if (cursor < to) free.push({ start: cursor, end: to })

  const limits = workLimits(rows, day)
  const entries = work
    .map((w) => {
      const item = action(w),
        key = keyOfWork(w)
      const time = item.due === day && limitOf(w, limits)
      const limit = time ? toMinutes(time) : 1440
      const minutes = Math.max(1, Math.round(Number(item.minutes)) || 25)
      return { key, item, minutes, limit, checked: !skipped.has(key), suggested: !!w.suggestion }
    })
    .sort(
      (a, b) =>
        (a.item.due || '9999-12-31').localeCompare(b.item.due || '9999-12-31') ||
        a.limit - b.limit ||
        Number(!!b.item.star) - Number(!!a.item.star),
    )

  const slots = []
  let total = 0
  for (const entry of entries) {
    const { item, checked, minutes, limit, suggested } = entry
    if (!checked) continue
    if (item.due && item.due < day) {
      entry.reason = '期限後'
      continue
    }
    const i = free.findIndex((x) => x.start + minutes <= Math.min(x.end, limit))
    if (i < 0) {
      entry.reason = limit < to ? '期限前に空きなし' : '空き不足'
      continue
    }
    const a = free[i].start,
      b = a + minutes
    entry.start = clockAt(a)
    entry.end = clockAt(b)
    slots.push({
      pid: item.pid,
      value: {
        day,
        start: entry.start,
        end: entry.end,
        title: item.title,
        ...(suggested ? { sourceKey: item.key } : { taskId: item.id }),
      },
    })
    total += minutes
    // A break may straddle a short existing meeting. Pad both edges so
    // backfilling an earlier gap also respects previously placed work.
    for (const x of free) {
      if (x.end <= a) x.end = Math.min(x.end, a - gap)
      else if (x.start >= a) x.start = Math.max(x.start, b + gap)
    }
  }
  slots.sort((a, b) => a.value.start.localeCompare(b.value.start))
  const timeline = [
    ...busy.map((x) => ({ ...x, label: '予定あり', occupied: true })),
    ...slots.map(({ value }) => ({
      start: toMinutes(value.start),
      end: toMinutes(value.end),
      label: value.title,
    })),
  ].sort((a, b) => a.start - b.start)
  return { entries, slots, timeline, total, from, to }
}

// One occurrence can involve several folders and generate multiple pieces of work.
// Keep a single event with linked actions and retain the source's original time.
export function planningRows(data, live) {
  const projects = new Map(data.projects.map((p) => [p.id, p]))
  const rows = withLocal(live, data)
    .filter((x) => !x.hidden && !x.superseded && validDay(x.day))
    .map((x) => {
      const match =
        x.binding &&
        live.forProject(projects.get(x.projects[0].id))?.events?.find((e) => e.liveId === x.id)
      return { ...x, title: match?.label || x.title, work: [] }
    })
  const byLive = new Map(rows.map((r) => [r.id, r]))
  const goals = new Map()
  for (const p of data.projects) {
    const add = (r) => {
      const row = { source: 'folder', projects: [p], work: [], ...r }
      rows.push(row)
      return row
    }
    if (p.phase !== '完了' && validDay(p.due)) {
      goals.set(
        'due/' + p.id,
        add({
          id: 'due/' + p.id,
          kind: 'deadline',
          day: p.due,
          title: (p.venue || p.short || p.title) + ' 締切',
          tag: '研究の締切',
        }),
      )
    }
    for (const m of p.milestones || []) {
      if (!validDay(m.due) || milestoneDone(data, m)) continue
      goals.set(
        'goal/' + p.id + '/' + m.id,
        add({ id: 'goal/' + p.id + '/' + m.id, kind: 'goal', title: m.title, day: m.due, tag: '目標' }),
      )
    }
    for (const slot of p.sessions || []) {
      const task = data.tasks.find(
        (t) =>
          t.pid === p.id && (t.id === slot.taskId || (slot.sourceKey && t.sourceKey === slot.sourceKey)),
      )
      const suggestion =
        !task && slot.sourceKey && live.items.find((i) => i.pid === p.id && i.key === slot.sourceKey)
      const entry = add({
        id: 'slot/' + p.id + '/' + slot.id,
        day: slot.day,
        time: slot.start + '–' + slot.end,
        title: slot.title,
        detail: slot.detail,
        kind: 'slot',
        slot,
        tag: '作業枠',
        done: !!task?.done,
      })
      if (task && !task.done) entry.work.push({ task })
      else if (suggestion) entry.work.push({ suggestion })
    }
  }
  for (const ref of [
    ...data.tasks.filter((x) => !x.done).map((task) => ({ task })),
    ...live.items.map((suggestion) => ({ suggestion })),
    ...(live.paused || []).map((suggestion) => ({ suggestion, paused: true })),
  ]) {
    const item = ref.task || ref.suggestion
    if (!validDay(item.due)) continue
    const p = projects.get(item.pid)
    const source =
      byLive.get(item.liveId || item.follow?.id) ||
      (item.checkpoint && goals.get('goal/' + item.pid + '/' + item.checkpoint)) ||
      (item.kind === 'plan' && goals.get('due/' + item.pid)) ||
      (item.kind === 'coach' &&
        rows.find(
          (x) =>
            x.kind === 'event' &&
            x.source === 'folder' &&
            x.day === item.due &&
            x.projects.some((y) => y.id === item.pid),
        ))
    if (source && source.day === item.due && source.projects.some((y) => y.id === item.pid)) {
      if (!ref.paused) source.work.push(ref)
      continue
    }
    rows.push({
      id: ref.task ? 'task/' + item.id : 'hint/' + item.key,
      kind: 'task',
      source: 'folder',
      tag: ref.task ? 'タスク' : ref.paused ? '保留中の候補' : '確認候補',
      day: item.due,
      title: item.title,
      projects: p ? [p] : [],
      time: item.liveTime || item.follow?.time || '',
      work: ref.paused ? [] : [ref],
      url: item.url || item.link,
      record: item.record || item.fromRecord,
    })
  }
  return rows.sort(orderDates)
}

export const hasDueDate = (row) => !row.optional && ['task', 'goal', 'deadline'].includes(row.kind)
export function filterPlan(rows, { pid = '', role = 'all', group = '', text = '' } = {}) {
  // Narrow the participant list before searching or exporting. A shared
  // rehearsal may also involve a study outside the selected author role.
  const selected =
    pid || role !== 'all'
      ? rows.flatMap((row) => {
          const projects = row.projects.filter((p) => (!pid || p.id === pid) && inRole(p, role))
          if (!projects.length) return []
          const work = row.work.filter((w) =>
            projects.some((p) => p.id === (w.task || w.suggestion).pid),
          )
          return [{ ...row, projects, work }]
        })
      : rows
  return selected.filter((r) => {
    if (group === 'deadline' && !hasDueDate(r)) return false
    if (group === 'optional' && !r.optional) return false
    if (group === 'work' && !['slot', 'task', 'goal'].includes(r.kind) && !r.work.length) return false
    if (group && !['deadline', 'work', 'optional'].includes(group) && r.kind !== group) return false
    return (
      !text ||
      matchesQuery(
        norm(
          [
            r.title,
            r.tag,
            r.detail,
            r.day,
            ...r.projects.flatMap((p) => [p.title, p.short, p.venue]),
            ...r.work.map((w) => (w.suggestion || w.task).title),
          ]
            .filter(Boolean)
            .join(' '),
        ),
        text,
      )
    )
  })
}

// Calendar file contains only the displayed events. A deadline with a clock
// is a point in time, never an invented meeting. Date-only ends are exclusive.
const icalText = (s) =>
  String(s)
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;')
const icalDate = (day) => day.replaceAll('-', '')
const icalTime = (dt) => new Date(dt).toISOString().replace(/[-:]|\.\d+/g, '')
export function lineFold(line) {
  const encoder = new TextEncoder()
  let n = 0,
    out = ''
  for (const ch of line) {
    const k = encoder.encode(ch).length
    if (n + k > 75) {
      out += '\r\n '
      n = 1
    }
    n += k
    out += ch
  }
  return out
}
export async function exportSchedule(rows, now = new Date()) {
  const stamp = icalTime(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Research OS//Schedule//JA',
    'CALSCALE:GREGORIAN',
  ]
  // A source key can contain an internal thread ID, task text or a link.
  // Stable opaque calendar IDs let a repeat import refer to the same event.
  const encoder = new TextEncoder()
  const ids = await Promise.all(
    rows.map(async (x) => {
      const bytes = await crypto.subtle.digest('SHA-256', encoder.encode('research-os/calendar/' + x.id))
      return Array.from(new Uint8Array(bytes).slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join(
        '',
      )
    }),
  )
  for (const [index, x] of rows.entries()) {
    const { start, end } = range(x)
    const day = x.day,
      endDay = x.endDay || day
    const dt = (day, time) => icalTime(day + 'T' + time + ':00+09:00')
    const summary =
      (x.kind === 'task' || x.kind === 'slot' || x.kind === 'goal' || x.optional
        ? '[' + x.tag + '] '
        : '') + x.title
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + ids[index] + '@research-os',
      'DTSTAMP:' + stamp,
      'SUMMARY:' + icalText(summary),
    )
    if (start) {
      lines.push('DTSTART:' + dt(day, start))
      if (end && (endDay > day || end > start)) lines.push('DTEND:' + dt(endDay, end))
    } else {
      lines.push(
        'DTSTART;VALUE=DATE:' + icalDate(day),
        'DTEND;VALUE=DATE:' + icalDate(addDays(endDay, 1)),
      )
    }
    if (x.projects.length)
      lines.push('DESCRIPTION:' + icalText(x.projects.map((p) => p.title).join(' / ')))
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR', ''].map(lineFold).join('\r\n')
}
