import { localDay } from './data.js'
import { inRole } from './live.js'
import { addDays } from './planner.js'
import { conferenceLabel } from './venues.js'
import { duration } from './model.js'
import { meetingSheet } from './writing.js'

const singleLine = (value) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
const during = (at, from, to) => {
  if (!at || !Number.isFinite(Date.parse(at))) return false
  const day = localDay(0, at)
  return from <= day && day <= to
}
export function projectActivity({ d, live, dates, items, b }, days = 7) {
  const from = addDays(b.today, 1 - days)
  const until = addDays(b.today, 30)
  const recent = (at) => during(at, from, b.today)
  const planned = dates.filter(
    (x) =>
      (x.endDay || x.day) >= b.today &&
      x.day <= until &&
      !x.done &&
      x.kind !== 'task' &&
      x.kind !== 'slot',
  )
  const rows = d.projects
    .map((p) => {
      const byId = (x) => x.pid === p.id
      const writes = (p.writing || []).filter((x) => recent(x.updated))
      const decisions = writes.flatMap((x) => {
        if (x.type !== 'meeting') return []
        const value = meetingSheet(x.body)?.decisions.trim()
        return value ? [singleLine(x.title || '会議メモ') + '　' + singleLine(value)] : []
      })
      const logs = d.notes.filter((x) => byId(x) && recent(x.at))
      const tasks = d.tasks.filter((x) => byId(x) && !x.done)
      const checks = items.filter(byId)
      const reviews = d.reviews.filter((x) => byId(x) && x.state !== '完了')
      const updates = (live.inFolder.get(p.id) || []).filter((r) => !r.superseded && recent(r.at))
      const events = (p.events || []).filter((x) => x.date >= from && x.date <= b.today && !x.scheduled)
      const upcoming = planned.filter((x) => x.projects.some((y) => p.id === y.id))
      const seconds = logs.reduce(
        (t, n) => t + (Number.isFinite(n.seconds) && n.seconds > 0 ? n.seconds : 0),
        0,
      )
      const score =
        (logs.length + events.length + writes.length) * 1000 +
        (tasks.length + checks.length + reviews.length) * 100 +
        upcoming.length * 10 +
        updates.length
      return {
        p,
        logs,
        writes,
        decisions,
        tasks,
        checks,
        reviews,
        updates,
        events,
        upcoming,
        seconds,
        score,
      }
    })
    .sort((a, b) => b.score - a.score)
  return { from, to: b.today, until, rows, planned }
}
export function hasReport(x, { showChecks = false, showCounts = true, goals = false } = {}) {
  return !!(
    x.logs.length ||
    x.events.length ||
    x.writes.length ||
    x.tasks.length ||
    x.reviews.length ||
    x.upcoming.length ||
    (showCounts && x.updates.length) ||
    (showChecks && x.checks.length) ||
    (goals && x.p.goal?.trim())
  )
}
export function roundup(
  activity,
  {
    role = 'all',
    ids,
    showChecks = false,
    showCounts = true,
    showDecisions = false,
    goals = false,
  } = {},
) {
  const { from, to, rows, planned } = activity
  const kept = rows.filter(
    (x) =>
      inRole(x.p, role) &&
      (!ids || ids.includes(x.p.id)) &&
      hasReport(x, { showChecks, showCounts, goals }),
  )
  const filter = new Set(kept.map((x) => x.p.id))
  const plan = planned.filter((x) => x.projects.some((p) => filter.has(p.id)))
  const lines = []
  const header = (title, items) => {
    if (items.length) lines.push('### ' + title, ...items.map((t) => '- ' + t), '')
  }
  const updates = new Set(kept.flatMap((x) => x.updates.map((r) => r.id)))
  const seconds = kept.reduce((n, x) => n + x.seconds, 0)
  const total = kept.reduce((n, x) => n + x.logs.length, 0)
  for (const x of kept) {
    const p = x.p
    const venue = conferenceLabel(p.venue)
    const line = lines.length
    lines.push(
      '## ' +
        singleLine(p.short || p.title) +
        [p.role, venue]
          .filter(Boolean)
          .map((t) => '　' + singleLine(t))
          .join(''),
    )
    if (goals && p.goal) lines.push('目標　' + singleLine(p.goal))
    if (x.seconds) lines.push('計測時間　' + duration(x.seconds))
    if (showCounts && x.updates.length) {
      const docs = x.updates.filter((r) => r.kind === 'material').length
      const messages = x.updates.filter((r) => r.kind === 'message').length
      lines.push(
        '関連する更新　' +
          [
            docs && '資料 ' + docs + '件',
            messages && '連絡 ' + messages + '件',
            x.updates.length - docs - messages > 0 &&
              '予定・締切 ' + (x.updates.length - docs - messages) + '件',
          ]
            .filter(Boolean)
            .join('、'),
      )
    }
    header(
      '作業の記録',
      x.logs.map((n) => localDay(0, n.at) + '　' + singleLine(n.title)),
    )
    header(
      '研究の経過',
      x.events.map((e) => e.date + '　' + singleLine(e.label)),
    )
    header(
      '編集した文書',
      x.writes.map((e) => localDay(0, e.updated) + '　' + singleLine(e.title || '無題')),
    )
    if (showDecisions) header('会議で決まったこと', x.decisions)
    header(
      '未完了の作業',
      x.tasks.map((t) => singleLine(t.title) + (t.due ? '　' + t.due : '')),
    )
    if (x.reviews.length) lines.push('未解決の査読コメント　' + x.reviews.length + '件')
    if (showChecks)
      header(
        '確認候補（未確定）',
        x.checks.map((t) => singleLine(t.title)),
      )
    if (lines.length === line + 1) lines.pop()
    else if (lines.at(-1)) lines.push('')
  }
  if (plan.length) {
    lines.push('## 今後30日間の予定・締切')
    for (const r of plan) {
      const projects = r.projects
        .filter((p) => filter.has(p.id))
        .map((p) => singleLine(p.short || p.title))
      const day = r.endDay && r.endDay > r.day ? r.day + '〜' + r.endDay : r.day
      lines.push(
        '- ' +
          [day, r.time, r.optional ? '任意' : '', singleLine(r.title), '（' + projects.join('、') + '）']
            .filter(Boolean)
            .join('　'),
      )
    }
  }
  const activitySeen = kept.length
  const overlaps = updates.size < kept.reduce((n, x) => n + x.updates.length, 0)
  const stats = [
    total ? '記録 ' + total + '件' : '',
    seconds ? '計測 ' + duration(seconds) : '',
    showCounts && updates.size ? '関連する更新 ' + updates.size + '件' : '',
  ]
    .filter(Boolean)
    .join('　')
  const body = lines.length ? [stats, lines.join('\n').trim()].filter(Boolean).join('\n\n') : ''
  return {
    doc: { title: '研究の進捗　' + from + ' 〜 ' + to, body, refs: [] },
    total,
    activitySeen,
    overlaps,
    updates: updates.size,
    seconds,
    plan,
  }
}
