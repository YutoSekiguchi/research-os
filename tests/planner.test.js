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
