import assert from 'node:assert/strict'
import test from 'node:test'
import { empty, validate, writeSession } from '../src/model.js'
import { conferenceLabel } from '../src/venues.js'
import { newFolder, guessProject, suggestionKey, takeAction, suggestedWork } from '../src/intake.js'
import { addVersions, attachSeed, processFile, availableBytes } from '../src/library.js'
import {
  chapterMarkdown,
  connectionsOf,
  highlightProjects,
  groups,
  groupOf,
  resolveRef,
  queryIndex,
  matchesQuery,
  scheduleOf,
  shelfOf,
  validBrief,
} from '../src/research.js'

test('folder captions distinguish meetings from notes, publication outlets and project metadata', () => {
  for (const value of [
    undefined,
    null,
    false,
    '',
    '　',
    '打合せメモ',
    'LMS',
    'M2 → D1',
    '学会誌',
    '情報学会論文誌',
    'Journal of Testing',
    '未定',
  ]) {
    assert.equal(conferenceLabel(value), '')
  }
  assert.equal(conferenceLabel('数理研究会 · 文献紹介 · Journal of Testing'), '数理研究会')
  assert.equal(conferenceLabel('UIST 2030 · 学会誌 · 実験ノート'), 'UIST 2030')
  assert.equal(conferenceLabel('HCI 研究会'), 'HCI 研究会')
  assert.equal(conferenceLabel('IUI'), 'IUI')
  assert.equal(conferenceLabel('IEEE VIS 2032 / ACM CHI 2033'), 'IEEE VIS 2032 · ACM CHI 2033')
})

test('conference abbreviations use capitals regardless of the input case', () => {
  assert.equal(conferenceLabel('hci · cHi · HCI'), 'HCI · CHI')
  assert.equal(conferenceLabel('ｈｃｉ 12 · Chi 2030'), 'HCI 12 · CHI 2030')
})

test('folder captions preserve meeting numbers, combine repeats and skip paper numbers', () => {
  const raw = ' ＡＢＣ １２・ １３ · UIST2031 · ABC 14・22番 · uist 2031 '
  assert.equal(conferenceLabel(raw), 'ABC 12・13・14 · UIST 2031')
  assert.equal(
    conferenceLabel('CHI’31、国際会議・情報シンポジウム'),
    'CHI 31 · 国際会議 · 情報シンポジウム',
  )
  assert.equal(conferenceLabel('ABC 12・23番'), 'ABC 12')
})

function catalog() {
  const source = { id: 'book', page: 2, label: '条件' }
  const record = {
    id: 'book',
    at: '2025-01-07',
    kind: 'paper',
    name: 'paper.pdf',
    localId: 'doc.pdf',
    ext: 'pdf',
    pages: ['1', '2'],
    collection: '草稿',
    citation: 'Author, Annual Workshop',
    signals: [],
  }
  return {
    version: 'edition-a',
    folders: [
      {
        id: 'base',
        title: '比較',
        goal: '計画',
        phase: '分析',
        role: '筆頭',
        group: '調査',
        aliases: ['Conference A'],
        anchors: ['Lab-42'],
        question: '測定の条件は何か',
        summary: '条件比較',
        files: [record],
        points: [{ label: '方法', text: '順序を変える', refs: [source] }],
        picks: [source],
        related: ['peer'],
        events: [
          { label: '記録', date: '2024-11-04' },
          { label: '報告予定', scheduled: true, date: '2025-01-21' },
        ],
        followup: { title: '順序を確認', text: '次の比較', refs: [source] },
      },
      {
        id: 'peer',
        title: '別の研究',
        phase: '分析',
        role: '共著',
        group: '調査',
        aliases: ['Conference A'],
        files: [],
      },
    ],
  }
}
test('search for a combination of author, subfolder, topic and normalized alias', () => {
  const data = attachSeed(empty, catalog())
  assert.equal(validate(data), true)
  const p = data.projects[0],
    index = queryIndex(data.projects, data.library)
  assert.equal(matchesQuery(index.get(p.id), '草稿　AUTHOR lab_42'), true)
  assert.equal(matchesQuery(index.get(p.id), '草稿 unrelated'), false)
  assert.equal(groups(data.projects, groupOf).length, 1)
  assert.equal(shelfOf(data.library[0]), '草稿')
  assert.equal(shelfOf({ kind: 'slides' }), '発表資料')
  assert.equal(guessProject(data.projects, 'Conference A'), '')
  assert.equal(guessProject(data.projects, 'conference a   lab42'), p.id)
  assert.equal(guessProject(data.projects, 'LAB-42 notes'), p.id)
})
test('an exact source edition outlives a replacement, or gracefully becomes unavailable', async () => {
  const data = attachSeed(empty, catalog())
  const [r] = data.library,
    [p, peer] = data.projects
  const copy = await processFile(new File(['replacement'], 'summary.txt'))
  const next = addVersions(data, [copy], { recordId: r.id, collection: 'other' }).data
  assert.equal(next.library[0].collection, '草稿')
  assert.equal(resolveRef(next.library, p.picks[0]).v.id, r.versions[0].id)
  assert.equal(resolveRef(next.library, { id: 'book', version: copy.id }).v.id, copy.id)
  assert.equal(resolveRef(next.library, { id: 'book', version: copy.id, page: 2 }), null)
  assert.equal(resolveRef(next.library, { id: 'book', version: 'absent' }), null)
  assert.equal(resolveRef([], p.picks[0]), null)
  assert.deepEqual(connectionsOf(data.projects, peer), [p])
  const md = chapterMarkdown(next, p)
  for (const text of ['測定の条件', 'paper.pdf p. 2', '順序を確認', '2025-01-21', '別の研究'])
    assert.ok(md.includes(text))
})
test('migrate defaults, preserving edits, stable identifiers and changed organization', () => {
  const seed = catalog(),
    data = attachSeed(empty, seed)
  const before = data.projects[0],
    f = seed.folders[0]
  before.title = 'edited'
  before.group = 'custom'
  before.briefEdited = true
  data.library[0].collection = 'moved'
  data.library[0].pid = data.projects[1].id
  const updated = structuredClone(seed)
  updated.version = 'edition-b'
  Object.assign(updated.folders[0], {
    previous: { title: f.title, goal: f.goal },
    title: 'after',
    goal: 'new goal',
    question: 'different',
  })
  const after = attachSeed(data, updated)
  const p = after.projects[0]
  assert.equal(p.title, 'edited')
  assert.equal(p.group, 'custom')
  assert.equal(p.id, before.id)
  assert.equal(p.goal, 'new goal')
  assert.equal(p.question, before.question)
  assert.equal(after.library[0].collection, 'moved')
  assert.equal(after.library[0].pid, data.projects[1].id)
  assert.equal(after.library.length, 1)
  assert.equal(attachSeed(after, updated), after)
  assert.equal(validate(after), true)
})
test('only current scheduled dates surface, and an upcoming coauthor item does not override a pin', () => {
  const data = attachSeed(empty, catalog())
  const [first, second] = data.projects
  second.events = [{ scheduled: true, label: '同日', date: '2025-01-15' }]
  assert.equal(scheduleOf(data.projects, '2025-01-14').length, 2)
  assert.equal(scheduleOf(data.projects, '2025-01-16').length, 1)
  assert.equal(scheduleOf(data.projects, '2025-01-22').length, 0)
  assert.equal(highlightProjects(data, [], '2025-01-14')[0], first)
  second.pin = true
  assert.equal(highlightProjects(data, [], '2025-01-14')[0], second)
  second.phase = '完了'
  assert.equal(scheduleOf(data.projects, '2025-01-14').length, 1)
})
test('invalid references or malformed session options are not restored', () => {
  for (const p of [
    { picks: [{ id: 'a', page: 0 }] },
    { related: ['ok', 5] },
    { points: [{ label: 1, text: '' }] },
    { events: [{ date: '2025-02-29', label: 'date' }] },
    { destinations: [{ app: 'unknown', label: 'a', target: 'b' }] },
    { followup: 'string' },
  ])
    assert.equal(!!validBrief(p), false)
  assert.equal(!!validate({ ...empty, finderSeen: [1] }), false)
})
test('additions stay in the selected subfolder even when another has a file of the same name', async () => {
  const p = newFolder('A')
  const doc = (text) => processFile(new File([text], 'draft.txt'))
  const before = addVersions({ ...empty, projects: [p] }, [await doc('first')], {
    pid: p.id,
    collection: 'one',
  }).data
  const after = addVersions(before, [await doc('second')], { pid: p.id, collection: 'two' }).data
  assert.equal(after.library.length, 2)
  const next = addVersions(after, [await doc('revised')], { pid: p.id, collection: 'two' })
  assert.equal(next.updated, 1)
  assert.deepEqual(
    next.data.library.map((r) => [r.collection, r.versions.length]),
    [
      ['two', 2],
      ['one', 1],
    ],
  )
  assert.equal(validate(next.data), true)
})
test('portable originals and individually added files share only the total cap', () => {
  const allocated = (normal, imported) => ({
    library: [
      {
        versions: [
          { size: normal * 1048576, body: 'x' },
          { size: imported * 1048576, body: 'x', importedOriginal: true },
        ],
      },
    ],
  })
  assert.equal(availableBytes(allocated(1, 192)), 95 * 1048576)
  assert.equal(availableBytes(allocated(3, 295)), 2 * 1048576)
  assert.equal(availableBytes(allocated(90, 245)), 0)
})

test('deleted items stay deleted when the catalog refreshes, unless re-import is explicit', () => {
  const seed = catalog()
  const before = attachSeed(empty, seed)
  before.library = []
  before.projects.pop()
  const updated = structuredClone(seed)
  updated.version = 'edition-b'
  updated.previous = { version: seed.version, projects: ['base', 'peer'], files: ['book'] }
  updated.folders[0].files.push({ ...updated.folders[0].files[0], id: 'extra', name: 'new.pdf' })
  const next = attachSeed(before, updated)
  assert.equal(validate(next), true)
  assert.deepEqual(
    next.projects.map((p) => p.localId),
    ['base'],
  )
  assert.deepEqual(
    next.library.map((r) => r.localSeed),
    ['extra'],
  )
  assert.equal(resolveRef(next.library, { id: 'book', page: 2 }), null)
  const refreshed = attachSeed({ ...next, localImport: '' }, updated)
  assert.equal(validate(refreshed), true)
  assert.equal(refreshed.projects.length, 2)
  assert.equal(refreshed.library.length, 2)
})
test('a citation does not silently shift to an unrelated edition after removal', () => {
  const data = attachSeed(empty, catalog())
  const r = data.library[0]
  r.versions = [{ ...r.versions[0], id: 'replacement', seedId: undefined, pages: ['other', 'edition'] }]
  assert.equal(resolveRef(data.library, { id: 'book', page: 2 }), null)
  assert.equal(resolveRef(data.library, { id: r.id, page: 2 }).v.id, 'replacement')
})

test('a consideration stays optional and starts a single tracked session without typing a task', () => {
  const data = attachSeed(empty, catalog())
  const p = data.projects[0]
  const { title } = p.followup
  const key = suggestionKey('proposal', p.id, title)
  const action = { kind: 'proposal', title, pid: p.id, key, record: data.library[0].id }
  assert.equal(
    suggestedWork(data).some((x) => x.key === key),
    false,
  )
  assert.equal(data.tasks.length, 0)
  const started = takeAction(data, action, 'start')
  assert(validate(started))
  assert.equal(started.tasks[0].id, started.timer.task)
  assert.equal(started.tasks[0].fromRecord, data.library[0].id)
  assert.equal(takeAction(started, action, 'start'), started)
  const saved = writeSession(started, '手順を確認した', 132, false)
  const resumed = takeAction(saved, action, 'start')
  assert.equal(resumed.tasks.length, 1)
  assert.equal(resumed.timer.task, started.timer.task)
  const done = writeSession(resumed, '確認を終えた', 18, true)
  assert(validate(done))
  assert.equal(done.tasks[0].done, true)
  assert.equal(done.notes.length, 2)
  assert.equal(takeAction(done, action, 'start'), done)
})
