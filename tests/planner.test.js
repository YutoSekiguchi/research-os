import assert from 'node:assert/strict'
import test from 'node:test'
import ICAL from 'ical.js'
import { empty, validate } from '../src/model.js'
import { newFolder, takeAction } from '../src/intake.js'
import { liveDesk } from '../src/live.js'
import {
  addDays,
  offsetMonth,
  calendarDays,
  selectedDate,
  conflict,
  freeTime,
  exportSchedule,
  filterPlan,
  planningRows,
  changeSession,
  validSessions,
  availableWork,
  arrangeWork,
  workWindow,
  calendarView,
  schedulingRows,
  homeWork,
  slotIssue,
  workDueTime,
} from '../src/planner.js'

const lead = { ...newFolder('A'), role: '筆頭' }
const co = { ...newFolder('B'), role: '共著' }
const d = { ...empty, projects: [lead, co] }
const day = '2032-02-29'
const shared = {
  id: 'cal',
  day,
  kind: 'event',
  source: 'calendar',
  tag: '共同',
  title: '発表練習',
  time: '11:00–12:00',
  targets: [lead.id, co.id],
  url: 'https://example.com/1',
}
const deadline = {
  ...shared,
  id: 'deadline',
  kind: 'deadline',
  targets: [lead.id],
  time: '20:59',
  source: 'gmail',
  title: '提出締切',
  actions: [{ title: '原稿を提出する', due: day }],
}
test('month and week obey local day boundaries and Monday starts', () => {
  assert.equal(offsetMonth('2032-01-31', 1), day)
  assert.equal(offsetMonth('2033-01-31', 1), '2033-02-28')
  assert.equal(offsetMonth('2031-12-04', 1), '2032-01-04')
  assert.equal(addDays(day, 1), '2032-03-01')
  for (const year of [2031, 2032])
    for (let i = 1; i <= 12; i++) {
      const start = year + '-' + String(i).padStart(2, '0') + '-01'
      const grid = calendarDays(start)
      assert.equal(grid.length % 7, 0)
      assert.equal(new Date(grid[0] + 'T12:00').getDay(), 1)
      assert.ok(grid.includes(addDays(offsetMonth(start, 1), -1)))
      assert.equal(calendarDays(start, true).length, 7)
    }
})
test('multi-project events stay single and attached actions stay with the date', () => {
  const snap = {
    items: [
      shared,
      deadline,
      { ...deadline, id: 'old', superseded: true },
      { ...shared, id: 'opt', optional: true, targets: [co.id], actions: deadline.actions },
    ],
  }
  const live = liveDesk(d, snap, [], day)
  const events = planningRows(d, live)
  assert.equal(events.length, 3)
  assert.equal(events.find((r) => r.id === 'cal').projects.length, 2)
  assert.equal(filterPlan(events, { role: 'coauthor' }).length, 2)
  assert.equal(filterPlan(events, { role: 'lead', pid: co.id }).length, 0)
  assert.equal(filterPlan(events, { group: 'work' })[0].id, deadline.id)
  assert.equal(filterPlan(events, { text: 'Ａ 発表' }).length, 1)
  assert.equal(live.items.length, 1)
  assert.equal(live.items[0].pid, lead.id)
  const active = takeAction(d, live.items[0], 'keep')
  const next = planningRows(active, liveDesk(active, snap, [], day))
  assert.equal(next.length, 3)
  assert.equal(next.find((r) => r.id === 'deadline').work[0].task.id, active.tasks[0].id)
  const moved = {
    ...active,
    tasks: active.tasks.map((t) => ({ ...t, due: addDays(day, -1), follow: false })),
  }
  assert.equal(planningRows(moved, liveDesk(moved, snap, [], day)).length, 4)
})
test('user-hidden and replaced entries stay out of the planner', () => {
  const hidden = { ...d, updateRules: { cal: '!' } }
  const view = liveDesk(hidden, { items: [shared, { ...deadline, superseded: true }] }, [], day)
  assert.equal(planningRows(hidden, view).length, 0)
})
test('milestones and their tasks are linked without duplicating confirmed signals', () => {
  const project = { ...lead, milestones: [{ id: 'review', title: '本文を確認', due: day, done: false }] }
  const base = { ...d, projects: [project] }
  const live = liveDesk(base, null, [], day)
  assert.equal(planningRows(base, live).length, 1)
  const next = takeAction(base, live.items[0], 'keep')
  assert.equal(planningRows(next, liveDesk(next, null, [], day)).length, 1)
})
test('reserve, resize and delete local work leave source deadlines alone', () => {
  const live = liveDesk(d, { items: [deadline] }, [], day)
  const initial = changeSession(d, lead.id, {
    day,
    title: '確認',
    start: '12:00',
    end: '12:30',
    sourceKey: live.items[0].key,
  })
  const slot = initial.projects[0].sessions[0]
  assert.ok(validate(initial))
  assert.ok(!lead.sessions)
  assert.equal(planningRows(initial, live).find((x) => x.slot).work.length, 1)
  const next = changeSession(initial, lead.id, { ...slot, end: '13:30' })
  assert.equal(next.projects[0].sessions.length, 1)
  assert.equal(next.projects[0].sessions[0].end, '13:30')
  assert.throws(() => changeSession(next, lead.id, { ...slot, end: '12:00' }))
  assert.equal(validSessions([slot, slot]), false)
  assert.equal(validSessions([{ ...slot, start: '24:23' }]), false)
  assert.equal(changeSession(next, lead.id, slot, true).projects[0].sessions.length, 0)
  assert.equal(live.items[0].due, day)
})
test('free time skips overlapping and overnight events, supports adjacent sessions', () => {
  const span = { ...shared, id: 'many', endDay: addDays(day, 2), time: '13:00–03/02 01:00' }
  const list = [shared, span]
  const now = new Date(day + 'T10:47:00')
  assert.equal(selectedDate(span, addDays(day, 1)), true)
  assert.equal(conflict(list, day, '10:00', '11:00').length, 0)
  assert.equal(conflict(list, day, '11:30', '13:01').length, 2)
  assert.deepEqual(freeTime(list, day, 25, now), { start: '12:00', end: '12:25' })
  assert.deepEqual(freeTime(list, addDays(day, 1), 25, now), { start: '', end: '' })
  assert.equal(conflict(list, addDays(day, 2), '01:00', '02:00').length, 0)
})
const now = new Date('2032-02-28T10:32:19')
const hours = { day, start: '10:50', end: '12:40', gap: 5 }
const task = (id, minutes, due = day, pid = lead.id) => ({ id, pid, minutes, due, title: id })

test('work windows start in the future and roll into tomorrow late at night', () => {
  assert.deepEqual(workWindow(day, now), { day, start: '09:00', end: '11:00', gap: 5 })
  const before = addDays(day, -1)
  assert.equal(workWindow(before, now).start, '10:35')
  assert.equal(workWindow(before, new Date(before + 'T23:56')).day, day)
  for (const patch of [
    { day: '2032-02-30' },
    { day: addDays(before, -1) },
    { gap: -5 },
    { start: '13:40' },
    { end: '23:61' },
    { day: before, start: '10:00', end: '10:30' },
  ])
    assert.ok(arrangeWork([], [], { ...hours, ...patch }, now).error)
  const work = [{ task: task('a', 5) }]
  assert.equal(
    arrangeWork([], work, { ...hours, day: before, start: '10:00' }, now).slots[0].value.start,
    '10:33',
  )
})

test('shorter work backfills gaps across overlapping events without moving deadlines or accepting suggestions', () => {
  const paper = { task: task('a', 25) }
  const hint = { suggestion: { ...task('b', 10, addDays(day, 1), co.id), key: 'signal' } }
  const skipped = { task: task('c', 5) }
  const rows = [shared, { ...shared, id: 'later', time: '11:12–12:15' }]
  const plan = arrangeWork(rows, [hint, paper, skipped], { ...hours, skipped: new Set(['task/c']) }, now)
  assert.equal(plan.total, 35)
  assert.deepEqual(
    plan.slots.map((x) => [x.value.start, x.value.end]),
    [
      ['10:50', '11:00'],
      ['12:15', '12:40'],
    ],
  )
  assert.equal(plan.entries.find((x) => x.key === 'task/c').checked, false)
  assert.equal(plan.timeline.filter((x) => x.occupied).length, 1)
  assert.equal(plan.slots[0].value.sourceKey, 'signal')
  assert.equal(plan.slots[1].value.taskId, 'a')
  const updated = plan.slots.reduce((prev, { pid, value }) => changeSession(prev, pid, value), d)
  assert.ok(validate(updated))
  assert.equal(d.projects[0].sessions?.length || 0, 0)
  assert.equal(updated.tasks, d.tasks)
  assert.equal(updated.projects[1].sessions.length, 1)
  assert.equal(hint.suggestion.due, addDays(day, 1))
})
test('do not assign a slot past a same-day timed deadline or presentation', () => {
  const early = { task: { ...task('early', 10), follow: { time: '10:54' } } }
  const bound = { suggestion: { ...task('bound', 11), key: 'bound' } }
  const later = { task: task('later', 12) }
  const past = { task: task('past', 7, addDays(day, -1)) }
  const linked = { ...shared, work: [bound] }
  const plan = arrangeWork([linked], [past, later, bound, early], hours, now)
  assert.deepEqual(
    plan.entries.map((x) => x.reason),
    ['期限後', '期限前に空きなし', '期限前に空きなし', undefined],
  )
  assert.equal(plan.slots[0].value.start, '12:00')
  const short = arrangeWork([linked], [bound], { ...hours, start: '10:49' }, now)
  assert.equal(short.slots[0].value.end, '11:00')
})
test('retain rest time when placing work on both sides of an existing appointment', () => {
  const busy = [{ ...shared, time: '11:00–11:03' }]
  const work = [{ task: task('a', 20) }, { task: task('b', 6) }, { task: task('c', 3) }]
  const plan = arrangeWork(busy, work, { ...hours, gap: 10, end: '11:28' }, now)
  assert.deepEqual(
    plan.slots.map((x) => x.value.taskId),
    ['c', 'a'],
  )
  assert.equal(plan.entries.find((x) => x.key === 'task/b').reason, '空き不足')
  const overnight = { ...shared, day: addDays(day, -1), endDay: day, time: '22:30–02/29 11:06' }
  assert.equal(arrangeWork([overnight], work, hours, now).slots[0].value.start, '11:06')
})
test('unplanned work keeps project, author role and duration filters while suppressing duplicates', () => {
  const archived = { ...newFolder('closed'), phase: '完了' }
  const tasks = [
    task('a', 7),
    task('b', 5, day, co.id),
    task('active', 5),
    task('archived', 5, day, archived.id),
    task('lost', 5, day, 'unknown'),
    { ...task('done', 5), done: true },
    { ...task('converted', 5), sourceKey: 'old' },
  ]
  const data = { ...d, projects: [...d.projects, archived], tasks, timer: { task: 'active' } }
  const dates = [
    { day, slot: { sourceKey: 'old' } },
    { day: addDays(day, -1), slot: { taskId: 'a' } },
  ]
  const one = { ...task('c', 25), key: 'hint' }
  const list = (scope) =>
    availableWork(data, [one, { ...one }], dates, day, scope).map((x) => (x.task || x.suggestion).id)
  assert.deepEqual(list(), ['a', 'b', 'c'])
  assert.deepEqual(list({ role: 'coauthor' }), ['b'])
  assert.deepEqual(list({ pid: lead.id, budget: 10 }), ['a'])
  dates.push({ day, slot: { taskId: 'a' } }, { day: addDays(day, 3), slot: { sourceKey: 'hint' } })
  assert.deepEqual(list(), ['b'])
})
test('the home queue shows reserved work once and restores it if urgency changes', () => {
  const later = addDays(day, 1),
    planned = task('a', 10, later),
    same = task('b', 5)
  const rows = [
    { day, slot: { start: '12:00' }, work: [{ task: same }] },
    { day: later, slot: { start: '09:00' }, work: [{ task: planned }] },
  ]
  const plain = task('c', 11)
  const visible = homeWork([plain, planned, same], rows, day)
  assert.deepEqual(visible.current, [same, plain])
  assert.deepEqual(visible.future, [planned])
  assert.equal(visible.reserved.get(same.id), rows[0])
  assert.deepEqual(homeWork([{ ...planned, due: day }], rows, day).future, [])
  assert.deepEqual(homeWork([plain, planned], rows, day, planned.id).current, [planned, plain])
  assert.deepEqual(homeWork([planned], [], day).current, [planned])
  assert.deepEqual(homeWork([planned], rows, later).current, [planned])
})
test('a revised deadline or meeting prompts a review without overwriting the reservation', () => {
  const taskRef = { task: task('paper', 20) }
  const appointment = { ...shared, work: [taskRef] }
  const slot = {
    id: 'slot/1',
    day,
    work: [taskRef],
    slot: { start: '10:40', end: '11:00' },
    time: '10:40–11:00',
    kind: 'slot',
  }
  const before = addDays(day, -1)
  const rows = [appointment, slot]
  assert.equal(slotIssue(rows, slot, before), '')
  assert.equal(workDueTime(rows, taskRef), '11:00')
  const updated = [{ ...appointment, time: '10:55–11:55' }, slot]
  assert.equal(slotIssue(updated, slot, before), '期限より後')
  assert.deepEqual(homeWork([taskRef.task], updated, before).current, [taskRef.task])
  const clash = [{ ...appointment, work: [], time: '10:50–11:10' }, slot]
  assert.equal(slotIssue(clash, slot, before), '研究予定と重複')
  assert.equal(slotIssue(clash, { ...slot, done: true }, before), '')
  assert.equal(slotIssue(clash, slot, addDays(day, 1)), '')
  assert.equal(slotIssue([slot], slot, before), '')
  assert.equal(slot.time, '10:40–11:00')
  assert.deepEqual(freeTime(updated, day, 20, new Date(day + 'T10:23'), '10:55'), { start: '', end: '' })
  assert.deepEqual(freeTime([appointment], day, 20, new Date(day + 'T10:23'), '11:00'), {
    start: '10:25',
    end: '10:45',
  })
})
test('calendar resume validates filters and drops any text or source identifiers', () => {
  const chosen = { day, mode: 'week', pid: co.id, role: 'coauthor', group: 'event' }
  assert.deepEqual(
    calendarView({ ...chosen, text: 'private', id: 'sourceKey', jump: 1 }, d.projects),
    chosen,
  )
  for (const patch of [
    { day: 'invalid' },
    { mode: 'no' },
    { role: 'lead' },
    { group: 'unknown' },
    { pid: 'no' },
  ])
    assert.equal(calendarView({ ...chosen, ...patch }, d.projects), null)
  assert.equal(calendarView(null, d.projects, day).day, day)
})
test('private time intervals only affect placement and do not duplicate a visible meeting', async () => {
  const rows = [{ ...shared, projects: [lead], work: [] }]
  const periods = [[660, 720], [720, 735], [1390, 1440], [0, 2, 5], [1440, 3000], null]
  const schedule = schedulingRows(rows, day, periods)
  assert.equal(schedule.length, 3)
  assert.equal(conflict(schedule, day, '11:15', '11:30').length, 1)
  assert.equal(conflict(schedule, day, '23:58', '23:59').length, 1)
  assert.equal(conflict(schedule, addDays(day, 1), '00:00', '00:30').length, 0)
  assert.equal(freeTime(schedule, day, 15, new Date(day + 'T11:23:00')).start, '12:15')
  const work = [{ task: task('a', 25) }]
  assert.equal(arrangeWork(schedule, work, hours, now).slots[0].value.start, '12:15')
  assert.equal(rows.length, 1)
  assert.equal(schedulingRows(rows, day, null), rows)
  assert.equal((await exportSchedule(rows)).includes('予定あり'), false)
})
test('ICS export keeps JST times, exclusive all-day ends and no raw source URLs', async () => {
  const rows = [
    shared,
    deadline,
    {
      ...shared,
      id: 'range',
      endDay: addDays(day, 1),
      time: '',
      title: '論文, テスト;\r\nURL:例' + '注'.repeat(100),
    },
  ].map((r) => ({ ...r, projects: [lead] }))
  const ics = await exportSchedule(rows)
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  assert.ok(!ics.includes('https://') && !ics.includes('\r\nURL:'))
  const events = new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent')
  assert.equal(events.length, 3)
  assert.equal(events[0].getFirstPropertyValue('dtstart').toString(), '2032-02-29T02:00:00Z')
  assert.equal(events[1].getFirstPropertyValue('dtstart').toString(), '2032-02-29T11:59:00Z')
  assert.equal(events[2].getFirstPropertyValue('dtend').toString(), '2032-03-02')
  assert.equal(events[2].getFirstPropertyValue('summary'), rows[2].title.replace('\r', ''))
})

test('selected projects, linked work and exported calendar descriptions stay in scope', async () => {
  const source = {
    ...shared,
    id: 'event/mail-thread-private',
    projects: [lead, co],
    work: [
      { task: { pid: lead.id, title: '限定作業' } },
      { suggestion: { pid: co.id, title: '共同の作業' } },
    ],
  }
  const items = [source]
  const subset = filterPlan(items, { role: 'coauthor' })
  assert.deepEqual(subset[0].projects, [co])
  assert.deepEqual(subset[0].work, [source.work[1]])
  assert.equal(filterPlan(items, { role: 'coauthor', text: '限定作業' }).length, 0)
  assert.equal(filterPlan(items, { pid: lead.id, text: '共同の作業' }).length, 0)
  assert.equal(source.projects.length, 2)
  assert.equal(source.work.length, 2)
  const exported = await exportSchedule(subset)
  assert.ok(!exported.includes('mail-thread-private'))
  const first = (text) => new ICAL.Component(ICAL.parse(text)).getFirstSubcomponent('vevent')
  assert.equal(first(exported).getFirstPropertyValue('description'), co.title)
  const uid = first(exported).getFirstPropertyValue('uid')
  assert.match(uid, /^[a-f0-9]{32}@research-os$/)
  assert.equal(
    first(await exportSchedule([{ ...source, time: '10:00–11:00' }])).getFirstPropertyValue('uid'),
    uid,
  )
})
