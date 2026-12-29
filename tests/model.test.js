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
