import test from 'node:test'
import assert from 'node:assert/strict'
import { empty, validate, writeSession } from '../src/model.js'
import {
  validDay,
  relativeDay,
  extract,
  guessProject,
  newFolder,
  matchOrCreate,
  takeAction,
  deferOptions,
  deferLimit,
  suggestedWork,
  milestoneDone,
} from '../src/intake.js'
import { markPages } from '../src/library.js'

const anchor = '2024-12-31'
const now = Date.parse(anchor + 'T15:00:00')
const st = (text, kind = 'file') => extract(text, { anchor, kind })
const project = () => ({ ...newFolder('研究A'), aliases: ['研究-a', 'paper-one'], venue: 'ABC' })
const workspace = () => ({ ...empty, projects: [project()] })

test('a date choice never crosses the next real work block and is reversible without creating a task', () => {
  const d = workspace(),
    p = d.projects[0]
  const item = { pid: p.id, key: 'work', title: '資料を確認', kind: 'mail', due: '2025-01-12' }
  p.sessions = [
    { sourceKey: 'work', day: '2025-01-06' },
    { sourceKey: 'other', day: '2025-01-02' },
  ]
  const event = { kind: 'event', projects: [p], day: '2025-01-04' }
  const range = deferOptions(d, item, anchor, [{ ...event, day: '2025-01-02', optional: true }, event])
  assert.equal(range.max, '2025-01-06')
  assert.equal(range.min, '2025-01-01')
  assert.deepEqual(range.choices, [
    ['2025-01-01', '明日'],
    ['2025-01-03', '次の予定の前日'],
    ['2025-01-06', '次の月曜'],
  ])
  for (const date of [anchor, '2025-01-07', '2025-02-30', 'bad'])
    assert.equal(takeAction(d, item, 'later', now, date), d)
  const held = takeAction(d, item, 'later', now, '2025-01-05')
  assert.equal(held.tasks.length, 0)
  assert.equal(held.projects, d.projects)
  assert.equal(suggestedWork(held, [item], '2025-01-04').length, 0)
  assert.equal(suggestedWork(held, [item], '2025-01-05')[0].key, 'work')
  const moved = { ...item, due: '2025-01-02' }
  assert.equal(suggestedWork(held, [moved], anchor)[0].due, moved.due)
  assert.equal(suggestedWork(takeAction(held, item, 'restore', now), [item], anchor).length, 1)
  assert.equal(deferLimit(d, { ...item, until: anchor }, anchor), anchor)
  assert.equal(takeAction(d, { ...item, due: anchor }, 'later', now), d)
})

test('date anchors are local, reject impossible dates, and cross the year in both directions', () => {
  assert.equal(validDay('2024-02-29'), true)
  for (const v of [null, 0, '2025-02-29', '2024-6-07', '曜日', '2024-11-31'])
    assert.equal(validDay(v), false)
  const cases = [
    ['明日まで', '2025-01-01'],
    ['1月10日', '2025-01-10'],
    ['2月31日', ''],
    ['２月末まで', '2025-02-28'],
    ['再来月の末', '2025-02-28'],
    ['来月の15日', '2025-01-15'],
    ['来週月曜', '2025-01-06'],
    ['今週の金曜日', '2025-01-03'],
    ['再来週の水曜', '2025-01-15'],
    ['2024.11.03', '2024-11-03'],
    ['３／２まで', '2025-03-02'],
    ['本日', '2024-12-31'],
    ['tomorrow', '2025-01-01'],
    ['締切日まで', ''],
    ['期限未定', ''],
    ['3/5試行のデータ', ''],
    ['図3-5を明日までに確認', '2025-01-01'],
    ['スライド3-5ページを明後日までに更新', '2025-01-02'],
    ['1/10会議用、1/8までに修正', '2025-01-08'],
  ]
  for (const [s, expected] of cases) assert.equal(relativeDay(s, anchor), expected, s)
  assert.equal(relativeDay('12/29', '2025-01-04'), '2024-12-29')
  assert.equal(relativeDay('来月31日', '2024-01-31'), '')
  assert.equal(relativeDay('明日', 'invalid'), '')
})
test('quoted mail, completed work, cancellations and rhetorical questions do not add deadlines', () => {
  const rows = st(
    'From: sender\nSubject: 資料について\n明日までにスライドを共有してください。\n> 昨日の結果を修正してください。\n旧版を提出してください。',
    'mail',
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].due, '2025-01-01')
  assert.equal(rows[0].minutes, 10)
  assert.equal(
    st(
      '- [x] 原稿を提出\n修正しました。\n確認は不要です。\n提出しないでください。\nTODO: 発表をキャンセルしました。',
      'slack',
    ).length,
    0,
  )
  assert.equal(st('明日までに提出できますか？', 'slip')[0].due, '')
  assert.equal(st('原稿を確認してください。', 'mail')[0].due, '')
})
test('reading notes, edits in a manuscript, code TODOs, and short personal reminders use separate cues', () => {
  assert.equal(
    st('次に手法を説明します。\n課題：図を読みなさい\n実験を開始してください。', 'slides').length,
    0,
  )
  assert.equal(st('次回までに図を直す', 'paper')[0].title, '次回までに図を直す')
  assert.equal(st('\\todo{図の軸ラベルを修正}', 'paper')[0].title, '図の軸ラベルを修正')
  assert.deepEqual(
    st('const x="TODO: test"\n# FIXME: 1月5日までに分析を更新\n// TODO: 出力を比較', 'code').map(
      (x) => x.due,
    ),
    ['2025-01-05', ''],
  )
  assert.equal(st('## TODO\n- [ ] 表を修正\n- [x] 凡例を更新\n\n雑記\n# TODO: 画像出力を確認').length, 2)
  assert.equal(st('例の論文', 'slip')[0].title, '例の論文')
  assert.equal(st('例の論文', 'file').length, 0)
  assert.equal(
    st('2024-04-22 11:12 user: 明日までにスライドを更新してください。', 'slack')[0].due,
    '2024-04-23',
  )
})
test('page locations include speaker notes and suppress repeated headers', () => {
  const hits = markPages(
    ['タイトル', 'TODO: 図を修正', 'TODO: 図を修正'],
    ['', '', '要確認: 目盛を追加'],
    'slides',
    anchor,
  )
  assert.deepEqual(
    hits.map((x) => x.page),
    [2, 3],
  )
})
test('unique aliases win, a tie is not filed in either project', () => {
  const a = project(),
    b = { ...newFolder('研究B'), venue: 'ABC' }
  assert.equal(guessProject([a, b], 'ABC'), '')
  assert.equal(guessProject([a, b], 'ABC Paper-One.docx'), a.id)
  assert.equal(guessProject([{ ...a, phase: '完了' }], 'paper-one'), '')
  const dest = matchOrCreate(empty)
  assert.equal(dest.p.title, '未整理')
  assert.equal(matchOrCreate(dest).p.id, dest.p.id)
})
test('candidates stay suggestions until acted upon. Snooze, dismiss and restore do not alter tasks', () => {
  const d = workspace(),
    source = [{ title: 'ABC 原稿の修正', kind: 'mail', key: 'one' }]
  const x = suggestedWork(d, source, anchor)[0]
  assert.equal(x.pid, d.projects[0].id)
  const later = takeAction(d, x, 'later', now)
  assert.equal(later.tasks.length, 0)
  assert.equal(suggestedWork(later, source, anchor).length, 0)
  assert.equal(suggestedWork(later, source, '2025-01-01').length, 1)
  const hide = takeAction(later, x, 'hide', now)
  assert.equal(suggestedWork(hide, source, '2026-01-01').length, 0)
  assert.equal(suggestedWork(takeAction(hide, x, 'restore', now), source, anchor).length, 1)
})
test('one tap starts the timer, records completion and picks up the next action without looping', () => {
  const d = workspace()
  const items = [
    { kind: 'mail', title: 'ABC スライドを確認する', url: 'javascript:alert(1)', key: 'request' },
  ]
  const x = suggestedWork(d, items, anchor)[0]
  const start = takeAction(d, x, 'start', now)
  assert.equal(start.tasks.length, 1)
  assert.equal(start.tasks[0].link, '')
  assert.equal(start.timer.task, start.tasks[0].id)
  assert.equal(takeAction(start, x, 'start', now), start)
  const finish = writeSession(start, '次は 明日までに図を修正', 42, true, new Date(now).toISOString())
  assert.equal(validate(finish), true)
  assert.equal(finish.tasks[0].done, true)
  assert.equal(finish.timer, null)
  assert.equal(finish.notes[0].seconds, 42)
  assert.equal(takeAction(finish, x, 'finish', now), finish)
  const next = suggestedWork(finish, items, anchor)
  assert.equal(next.length, 1)
  assert.equal(next[0].due, '2025-01-01')
  assert.equal(suggestedWork(takeAction(finish, next[0], 'finish', now), items, anchor).length, 0)
})
test('a saved milestone follows the linked task through completion', () => {
  const d = workspace(),
    m = { id: 'target', title: '実験データを点検', done: false }
  d.projects[0].milestones = [m]
  const x = suggestedWork(d, [], anchor)[0]
  const keep = takeAction(d, x, 'keep', now)
  assert.equal(keep.tasks.length, 1)
  assert.equal(suggestedWork(keep, [], anchor).length, 0)
  const done = takeAction(keep, x, 'finish', now)
  assert.equal(milestoneDone(done, m), true)
  assert.equal(done.notes.length, 1)
  assert.equal(suggestedWork(done, [], anchor).length, 0)
})
test('open reviews are actionable and completed or archived projects are quiet', () => {
  const d = workspace()
  d.projects[0].phase = '査読対応'
  d.projects[0].due = '2025-01-12'
  d.reviews = [{ id: 'r1', pid: d.projects[0].id, title: '根拠を明記', state: '未対応' }]
  assert.deepEqual(
    suggestedWork(d, [], anchor).map((x) => x.kind),
    ['review'],
  )
  d.reviews[0].state = '完了'
  assert.equal(suggestedWork(d, [], anchor)[0].kind, 'plan')
  d.projects[0].phase = '完了'
  assert.deepEqual(suggestedWork(d, [], anchor), [])
})

test('recurrent seminars show only the nearest occurrence, defer across midnight, and return after completion', () => {
  const d = workspace()
  const series = ['2025-01-14', '2025-01-07', '2024-12-24'].map((day) => ({
    kind: 'calendar',
    key: 's-' + day,
    pid: d.projects[0].id,
    title: '準備する 研究ゼミ',
    due: day,
    until: day,
  }))
  const rows = suggestedWork(d, series, anchor)
  assert.deepEqual(
    rows.map((x) => x.due),
    ['2025-01-07'],
  )
  const tomorrow = takeAction(d, rows[0], 'later', now)
  assert.deepEqual(suggestedWork(tomorrow, series, anchor), [])
  assert.equal(suggestedWork(tomorrow, series, '2025-01-01')[0].due, '2025-01-07')
  const finished = takeAction(d, rows[0], 'finish', now)
  assert.deepEqual(
    suggestedWork(finished, series, anchor).map((x) => x.due),
    ['2025-01-14'],
  )
  assert.equal(suggestedWork(finished, series, '2025-01-15').length, 0)
})
