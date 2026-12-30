import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo, validate, empty, schedule, upcoming, asCalendar } from '../src/model.js'
import { localDay, parseRecord } from '../src/data.js'
test('ordering and completed projects', () => {
  assert.equal(upcoming(demo)[0].pid, 'a')
  assert.equal(
    upcoming({ ...demo, projects: demo.projects.map((v) => ({ ...v, phase: '完了' })) }).length,
    0,
  )
})
test('cannot import invalid links or orphan tasks', () => {
  assert.ok(validate(demo))
  assert.ok(validate(empty))
  assert.equal(validate({ ...demo, projects: [] }), false)
  assert.throws(() => parseRecord('{"app":"different"}', 'research-os', empty, validate))
})
test('schedule finishes on the deadline', () => {
  assert.equal(schedule(localDay(6), '発表準備').at(-1).due, localDay(6))
  assert.equal(schedule(localDay(-3), '分析').length, 0)
})
test('ics has no cancelled tasks and escapes text', () => {
  const s = asCalendar([
    { id: 'a', due: localDay(), title: 'review; blue, gray' },
    { id: 'b', done: true, due: localDay(), title: 'absent' },
  ])
  assert.ok(s.includes('review\\; blue\\, gray'))
  assert.ok(!s.includes('absent'))
})

import { dossier } from '../src/model.js'
test('status export only contains this project', () => {
  const t = dossier(demo, demo.projects[0])
  assert.ok(t.includes(demo.projects[0].title))
  assert.ok(!t.includes(demo.tasks.find((x) => x.pid === 'b').title))
})

import { elapsed, flipTimer, writeSession } from '../src/model.js'
test('logged time excludes pauses and works after reloading or reviewing', () => {
  let timer = { task: demo.tasks[0].id, elapsed: 1, start: 1000 }
  assert.equal(elapsed(timer, 12500), 12.5)
  timer = flipTimer(timer, 12500)
  assert.equal(elapsed(timer, 80000), 12.5)
  timer = flipTimer(timer, 81000)
  const data = { ...demo, timer }
  assert.ok(validate(data))
  const result = writeSession(data, '確認を続ける', elapsed(timer, 132000), true)
  assert.ok(result.tasks[0].done)
  assert.equal(result.notes[0].seconds, 64)
  assert.match(result.notes[0].title, /1分4秒/)
  assert.equal(result.timer, null)
  assert.ok(validate(result))
  assert.equal(demo.tasks[0].done, false)
})

import { planImport } from '../src/model.js'
test('Markdown import uses only unchecked tasks and avoids duplicate project work', () => {
  const original = dossier(demo, demo.projects[0])
  assert.equal(planImport(original, demo.tasks, 'a').rows.length, 0)
  const plan = planImport(
    '# 作業\n- [ ] 計測する（2027-06-01）\n- [x] 実験\n- [ ] 計測する（2027-06-01）\n本文\n- [ ] 共有する',
    [],
    'b',
    '2027-06-08',
  )
  assert.equal(plan.duplicate, 1)
  assert.equal(plan.completed, 1)
  assert.deepEqual(plan.rows, [
    { title: '計測する', pid: 'b', due: '2027-06-01' },
    { title: '共有する', pid: 'b', due: '2027-06-08' },
  ])
  assert.deepEqual(
    planImport('1. Test\n2. Note', [], 'b').rows.map((x) => x.title),
    ['Test', 'Note'],
  )
  assert.throws(() => planImport('タスク（2027-02-29）', [], 'b'))
  assert.throws(() => planImport('a'.repeat(501), [], 'a'))
})

import { logWeek, duration } from '../src/model.js'
test('seven days ending today separate ordinary notes from actual timed logs', () => {
  const end = new Date(2026, 0, 3, 12)
  const notes = [
    { at: new Date(2025, 11, 27, 23, 55).toISOString(), seconds: 420 },
    { at: new Date(2025, 11, 28, 0, 5).toISOString(), seconds: 3600 },
    { at: new Date(2026, 0, 3, 2).toISOString() },
    { at: end.toISOString(), seconds: 65 },
  ]
  const w = logWeek(notes, 0, end)
  assert.equal(w.days[0].day, '2025-12-28')
  assert.equal(w.days[6].count, 2)
  assert.equal(w.total, 3)
  assert.equal(w.timed, 2)
  assert.equal(duration(w.seconds), '1時間1分5秒')
  assert.equal(duration(logWeek(notes, -1, end).seconds), '7分')
  assert.equal(duration(logWeek([], 0, end).seconds), '0秒')
})
