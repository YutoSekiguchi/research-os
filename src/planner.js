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
export function conflict(rows, day, start, end, skip) {
  if (!validClock(start) || !validClock(end) || end <= start) return []
  return rows.filter((x) => {
    if (x.id === skip || !selectedDate(x, day) || x.kind === 'deadline') return false
    const bounds = range(x)
    return (
      bounds.start &&
      bounds.end &&
      (x.day < day || bounds.start < end) &&
      (x.endDay > day || bounds.end > start)
    )
  })
}
export function freeTime(rows, day, minutes = 30, now = new Date()) {
  const from =
    day === localDay(0, now) ? Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 5) * 5 : 0
  const size = Math.max(5, Math.min(720, Math.round(minutes) || 30))
  const fmt = (n) => [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, '0')).join(':')
  for (let n = Math.max(9 * 60, from); n + size < 1440; n += 5) {
    const start = fmt(n),
      end = fmt(n + size)
    if (!conflict(rows, day, start, end).length) return { start, end }
  }
  return { start: '', end: '' }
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
      source.work.push(ref)
      continue
    }
    rows.push({
      id: ref.task ? 'task/' + item.id : 'hint/' + item.key,
      kind: 'task',
      source: 'folder',
      tag: ref.task ? 'タスク' : '確認候補',
      day: item.due,
      title: item.title,
      projects: p ? [p] : [],
      time: item.liveTime || item.follow?.time || '',
      work: [ref],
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
