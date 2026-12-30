import test from 'node:test'
import assert from 'node:assert/strict'
import { projectActivity, roundup, hasReport } from '../src/roundup.js'
import { addDays, filterPlan } from '../src/planner.js'
import { localDay } from '../src/data.js'
import { meetingBody } from '../src/writing.js'

const today = localDay(0, '2032-01-04T12:00:00')
const at = (n) => addDays(today, n) + 'T12:00:00'
const a = {
  id: 'a',
  title: '筆頭の研究',
  role: '筆頭',
  events: [
    { date: addDays(today, -6), label: '対応済み' },
    { date: today, label: '未確認の予定', scheduled: true },
  ],
}
const b = {
  id: 'b',
  title: '共同の研究',
  role: '共著',
  writing: [{ title: '議事メモ', updated: at(0), body: '本文の転載は不要' }],
}
const c = { id: 'c', title: '候補のみ', goal: '計画の整理' }
const d = { id: 'd', title: '連絡のみ' }
const row = {
  id: 'r',
  kind: 'message',
  at: at(-6),
  title: '私信の件名',
  detail: '非公開の内容',
  url: 'https://example.org/m',
}
const sample = {
  b: { today },
  live: {
    inFolder: new Map([
      ['a', [row, { ...row, id: 'o', at: at(-7) }, { ...row, id: 's', superseded: true }]],
      ['b', [row]],
      ['d', [{ ...row, id: 'd', kind: 'material' }]],
    ]),
  },
  d: {
    projects: [a, b, c, d],
    tasks: [
      { title: '着手中', pid: 'a', due: at(1).slice(0, 10) },
      { title: '終了済み', pid: 'b', done: true },
    ],
    notes: [
      { pid: 'b', at: at(-5), title: '草稿を更新', seconds: 75 },
      { pid: 'a', at: at(1), title: '未来の記録' },
      { pid: 'b', at: at(-7), title: '前週の記録' },
    ],
    reviews: [
      { pid: 'a', state: '確認待ち', title: '査読の原文' },
      { pid: 'b', state: '完了' },
    ],
  },
  dates: [
    { id: 'e', day: addDays(today, 30), projects: [a, b], kind: 'event', title: '合同会議' },
    { id: 'p', day: addDays(today, -1), projects: [a], kind: 'event', title: '過去' },
    { id: 'x', day: addDays(today, 31), projects: [a], kind: 'event', title: '将来' },
    { id: 's', day: today, projects: [a], kind: 'slot', title: '自分の作業枠' },
  ],
  items: [{ pid: 'c', title: '依頼らしい文' }],
}
test('period boundaries, unique global count, private contents and candidates', () => {
  const activity = projectActivity(sample)
  const r = roundup(activity)
  assert.equal(r.updates, 2)
  assert.equal(r.activitySeen, 3)
  assert.ok(r.overlaps)
  assert.equal(r.total, 1)
  assert.equal(r.seconds, 75)
  assert.equal(r.plan.length, 1)
  for (const text of [
    '合同会議',
    '草稿を更新',
    '議事メモ',
    '対応済み',
    '着手中',
    '未解決の査読コメント',
  ])
    assert.ok(r.doc.body.includes(text), text)
  for (const text of [
    '私信',
    '非公開',
    'https://',
    '査読の原文',
    '本文の転載',
    '終了済み',
    '未確認の予定',
    '将来',
    '過去',
    '自分の作業枠',
    '候補のみ',
    '依頼らしい文',
    '前週の記録',
    '未来の記録',
  ])
    assert.ok(!r.doc.body.includes(text), text)
  assert.equal(roundup(projectActivity(sample, 14)).updates, 3)
})
test('role and selected projects also filter shared event names', () => {
  const activity = projectActivity(sample)
  const co = roundup(activity, { role: 'coauthor' })
  assert.equal(co.updates, 1)
  assert.equal(co.activitySeen, 1)
  assert.equal(co.plan.length, 1)
  assert.equal(co.overlaps, false)
  assert.match(co.doc.body, /合同会議　（共同の研究）/)
  assert.doesNotMatch(co.doc.body, /筆頭|査読|着手中/)
  assert.equal(roundup(activity, { role: 'coauthor', ids: ['a'] }).doc.body, '')
  assert.equal(roundup(activity, { ids: [] }).doc.body, '')
  assert.match(roundup(activity, { ids: ['a'] }).doc.body, /合同会議　（筆頭の研究）/)
})
test('the selected count follows the visible options including updates and goals', () => {
  const activity = projectActivity(sample)
  const candidate = activity.rows.find((x) => x.p.id === 'c')
  assert.equal(hasReport(candidate), false)
  assert.equal(hasReport(candidate, { goals: true }), true)
  assert.match(roundup(activity, { showChecks: true }).doc.body, /依頼らしい文/)
  assert.doesNotMatch(roundup(activity, { goals: true }).doc.body, /依頼らしい文/)
  const noUpdates = roundup(activity, { showCounts: false })
  assert.equal(noUpdates.activitySeen, 2)
  assert.doesNotMatch(noUpdates.doc.body, /連絡のみ|関連する更新/)
})
test('only an explicit selection can add decisions from recent meetings to a report', () => {
  const memo = {
    title: '議事メモ',
    type: 'meeting',
    updated: at(0),
    body: meetingBody({
      topics: '相談中の話題',
      decisions: '確定した修正',
      actions: '検討中の候補',
      context: '未公開の資料',
    }),
  }
  const older = { ...memo, updated: at(-9), body: meetingBody({ decisions: '前週の決定' }) }
  const project = { ...b, writing: [memo, older] }
  const data = { ...sample, d: { ...sample.d, projects: [a, project, c] } }
  const activity = projectActivity(data)
  const withDecisions = { showDecisions: true }
  assert.doesNotMatch(roundup(activity).doc.body, /確定した修正|会議で決まったこと/)
  const body = roundup(activity, withDecisions).doc.body
  assert.match(body, /確定した修正/)
  assert.doesNotMatch(body, /前週の決定|相談中の話題|検討中の候補|未公開の資料/)
  assert.doesNotMatch(roundup(activity, { ...withDecisions, role: 'lead' }).doc.body, /確定した修正/)
  assert.match(roundup(projectActivity(data, 14), withDecisions).doc.body, /前週の決定/)
})
test('deadline navigation retains mandatory milestones and excludes optional submissions', () => {
  const base = { projects: [a], work: [], day: today }
  const rows = ['goal', 'task', 'deadline', 'slot', 'event'].map((kind) => ({ ...base, kind }))
  rows.push({ ...base, kind: 'deadline', optional: true })
  assert.deepEqual(
    filterPlan(rows, { group: 'deadline' }).map((x) => x.kind),
    ['goal', 'task', 'deadline'],
  )
  assert.deepEqual(filterPlan(rows, { group: 'optional' }), [rows.at(-1)])
})
