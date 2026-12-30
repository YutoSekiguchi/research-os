import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, stillAhead, planningRows } from '../src/planner.js'
import { liveDesk } from '../src/live.js'
import { empty } from '../src/model.js'
import { newFolder, takeAction } from '../src/intake.js'
import { meetingKey, meetingBody } from '../src/writing.js'
import {
  nextMeeting,
  meetingKit,
  meetingSeries,
  nextPresentation,
  presentationMaterial,
  resumeReading,
  directoryActivity,
  directoryIndex,
  directoryMatch,
  inOrder,
} from '../src/preparation.js'

const today = '2032-02-27'
test('the next confirmed time outranks older messages about the same meeting', () => {
  const rows = [{ ...event, title: '共同の練習を取りやめ', source: 'slack', day: '' }]
  const index = directoryIndex(d, { items: [], rows }, [event, next, later], today, now)
  assert.match(directoryMatch(index.get(a.id), '共同の練習'), /2月28日.*10:30/)
  assert.match(directoryMatch(index.get(a.id), '2\/28 共同の練習'), /2月28日/)
  assert.match(directoryMatch(index.get(a.id), 'Slack 共同の練習'), /^Slack/)
  assert.equal(directoryMatch(index.get(c.id), '共同の練習'), null)
})
test('folder search matches only the relevant folders, visible titles and unfinished work', () => {
  const source = { source: 'slack', title: '校正刷りの確認', projects: [a, b] }
  const index = directoryIndex(
    {
      ...d,
      tasks: [
        { pid: a.id, title: '校正する' },
        { pid: c.id, title: '記録を作る', done: true },
      ],
    },
    {
      items: [{ pid: c.id, title: '判定待ち' }],
      rows: [
        source,
        { ...source, title: '取り消した連絡', hidden: true },
        { ...source, title: '旧版の予定', superseded: true },
      ],
    },
  )
  assert.equal(directoryMatch(index.get(a.id), '筆頭 Ｓｌａｃｋ 校正刷り'), 'Slack ・ 校正刷りの確認')
  assert.equal(directoryMatch(index.get(b.id), '作業 校正する'), null)
  assert.equal(directoryMatch(index.get(b.id), '共著 校正刷り'), 'Slack ・ 校正刷りの確認')
  assert.equal(directoryMatch(index.get(c.id), '校正刷り'), null)
  assert.equal(directoryMatch(index.get(c.id), '記録を作る'), null)
  assert.equal(directoryMatch(index.get(c.id), '判定待ち'), '候補 ・ 判定待ち')
  assert.equal(directoryMatch(index.get(b.id), '取り消した連絡'), null)
  assert.equal(directoryMatch(index.get(a.id), '旧版の予定'), null)
})
test('postponing a standalone suggestion preserves the original date without scheduling duplicate work', () => {
  const job = { key: 'source', pid: c.id, title: '確認する', kind: 'mail', due: day(5) }
  const held = takeAction(d, job, 'later', now, day(3))
  const live = liveDesk(held, null, [job], today)
  assert.equal(live.items.length, 0)
  const due = planningRows(held, live).find((x) => x.title === job.title)
  assert.equal(due.day, day(5))
  assert.equal(due.work.length, 0)
  const earlier = { ...job, due: day(2) }
  const changed = liveDesk(held, null, [earlier], today)
  assert.equal(changed.items.length, 1)
  const dates = planningRows(held, changed).filter((x) => x.title === job.title)
  assert.equal(dates.length, 1)
  assert.equal(dates[0].day, day(2))
  assert.equal(dates[0].work.length, 1)
})
const now = new Date(today + 'T11:00')
const day = (n) => addDays(today, n)
const a = {
  ...newFolder('A'),
  role: '筆頭',
  phase: '発表準備',
  coach: 'practice',
  picks: [{ id: 'a', version: 'ref' }],
  events: [{ date: day(12), talk: true, scheduled: true, label: '口頭発表' }],
}
const b = {
  ...newFolder('B'),
  role: '共著',
  picks: [{ id: 'a' }, { id: 'b' }],
  events: [{ date: day(13), label: '共同の発表', scheduled: true, refs: [{ id: 'b' }] }],
}
const c = { ...newFolder('C'), role: '共著' }
const deck = {
  id: 'a',
  kind: 'slides',
  pid: a.id,
  versions: [
    { id: 'new', pages: ['n1', 'n2'] },
    { id: 'ref', pages: ['p1', 'p2', 'p3'] },
  ],
}
const link = {
  id: 'b',
  kind: 'link',
  pid: b.id,
  versions: [{ id: 'program', url: 'https://example.org/program', pages: [] }],
}
const event = {
  id: 'first',
  kind: 'event',
  day: today,
  time: '10:30–11:00',
  source: 'calendar',
  title: '共同の練習',
  projects: [b, a],
}
const next = { ...event, day: day(1), id: 'second' }
const later = { ...event, day: day(4), id: 'third' }
const projects = [a, b, c]
const records = [deck, link]
const d = { ...empty, projects, library: records, reading: [{ record: 'a', version: 'ref', page: 3 }] }
const fake = (pid, url, at = '2032-02-26') => ({ kind: 'material', at, projects: [{ id: pid }], url })
const files = [
  fake(b.id, 'https://example.org/file'),
  fake(a.id, 'https://example.org/wrong', today),
  fake(b.id, 'https://example.org/program', today),
  fake(b.id, 'javascript:alert(1)', today),
  { ...fake(b.id, 'https://example.org/hidden', today), hidden: true },
]
const s = {
  d,
  records,
  items: [],
  dates: [event, next, later],
  b: { today },
  live: { projects, forProject: (p) => p, filesFor: () => files },
}
test('the next appointment excludes past intervals, suppressed occurrences and dormant folders', () => {
  const skip = [
    event,
    { ...event, kind: 'slot' },
    { ...event, time: '12:00–13:00', hidden: true },
    { ...event, time: '12:00–13:00', optional: true },
    { ...next, projects: [{ ...b, phase: '完了' }] },
    { ...next, superseded: true },
    { ...next, day: day(8) },
  ]
  assert.equal(nextMeeting(skip, today, now), undefined)
  assert.equal(nextMeeting([...skip, later, next], today, now), next)
  assert.equal(nextMeeting([next], today, now, c.id), undefined)
  assert.equal(nextMeeting([event], today, new Date(today + 'T10:59')), event)
  assert.equal(stillAhead({ ...event, kind: 'deadline' }, today, now), true)
  assert.equal(stillAhead({ ...event, time: '10:00' }, today, now), true)
  assert.equal(
    stillAhead({ ...event, day: day(-1), endDay: today, time: '18:00–02/27 10:45' }, today, now),
    false,
  )
  assert.equal(stillAhead({ ...event, endDay: day(1) }, today, now), true)
})
test('a date switch stays within the current shared series and resets on roll-over', () => {
  const dates = [
    event,
    next,
    later,
    { ...later, id: 'other', projects: [a, c] },
    { ...later, id: 'different', title: '相談' },
    { ...later, id: 'optional', optional: true },
  ]
  const selection = { anchor: meetingKey(next), key: meetingKey(later) }
  const group = meetingSeries(dates, next, today, now, selection)
  assert.deepEqual(group.rows, [next, later])
  assert.equal(group.event, later)
  assert.equal(meetingSeries(dates, next, today, now, { ...selection, anchor: 'stale' }).event, next)
  assert.equal(meetingSeries([next], next, today, now, selection).event, next)
  assert.equal(meetingSeries([], undefined, today, now, null), null)
})
test('preview, presentation and meeting editor agree on the cited edition and most recent page', () => {
  const kit = meetingKit(s, next)
  assert.equal(kit.p.id, a.id)
  assert.equal(kit.talk.date, day(12))
  assert.equal(kit.deck.v.id, 'ref')
  assert.deepEqual(kit.request.ref, { id: 'a', page: 3, version: 'ref' })
  assert.equal(nextPresentation(s).v.id, 'ref')
  const different = meetingKit(
    { ...s, d: { ...d, reading: [{ record: 'a', version: 'new', page: 2 }] } },
    next,
  )
  assert.equal(different.request.ref.page, 1)
  assert.equal(presentationMaterial(s, b), null)
})
test('coauthor notes, dates, material and previous decisions belong to this occurrence and project', () => {
  const saved = {
    type: 'meeting',
    meeting: meetingKey(next),
    anchor: { id: 'b' },
    body: meetingBody({ decisions: '次の説明' }),
  }
  const current = { ...b, writing: [saved] }
  const e = { ...next, projects: [a, current] }
  const choice = { key: meetingKey(e), pid: b.id }
  const kit = meetingKit(s, e, choice)
  assert.equal(kit.draft, saved)
  assert.equal(kit.request.ref, undefined)
  assert.equal(kit.file.url, 'https://example.org/file')
  assert.equal(kit.pick.id, 'b')
  assert.equal(kit.deck, null)
  assert.equal(kit.talk.date, day(13))
  assert.equal(meetingKit(s, e).draft, undefined)
  const another = { ...later, projects: [a, current] }
  assert.equal(meetingKit(s, another, choice).p.id, a.id)
  const same = meetingKit(s, another, { ...choice, key: meetingKey(another) })
  assert.equal(same.draft, undefined)
  assert.equal(same.previous.decisions, '次の説明')
  assert.equal(meetingKit(s, another).previous, null)
  assert.equal(meetingKit(s, { ...e, projects: [] }), null)
})
test('missing records, old pages out of range and stale version identifiers are not resumable', () => {
  const good = d.reading[0]
  const list = resumeReading(records, [
    { ...good, record: 'x' },
    { ...good, version: 'missing' },
    { ...good, page: 0 },
    { ...good, page: 4 },
    good,
  ])
  assert.deepEqual(
    list.map((x) => [x.r.id, x.v.id, x.item.page]),
    [['a', 'ref', 3]],
  )
})
test('directory ordering is stable and accounts for automatic suggestions, the shared date and active tasks', () => {
  const activity = directoryActivity(
    {
      ...s,
      d: { ...d, tasks: [{ pid: c.id, done: true }, { pid: b.id }] },
      items: [{ pid: b.id }, { pid: c.id }],
    },
    now,
  )
  assert.equal(activity.get(c.id).tasks, 0)
  assert.equal(activity.get(c.id).checks, 1)
  assert.equal(activity.get(a.id).next, next)
  assert.deepEqual(inOrder(projects, activity, 'date'), [b, a, c])
  assert.deepEqual(inOrder(projects, activity, 'work'), [b, c, a])
  assert.deepEqual(inOrder(projects, activity, 'group'), [a, b, c])
  assert.deepEqual(projects, [a, b, c])
})
test('local optional and multi-day dates retain their status in the planner', () => {
  const p = {
    ...a,
    events: [{ date: day(-1), endDay: day(2), scheduled: true, label: '候補日', optional: true }],
  }
  const data = { ...empty, projects: [p] }
  const dates = planningRows(data, liveDesk(data, null, [], today))
  assert.equal(dates[0].endDay, day(2))
  assert.equal(dates[0].optional, true)
  assert.equal(nextMeeting(dates, today, now), undefined)
})
