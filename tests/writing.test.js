import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { empty, validate, dossier } from '../src/model.js'
import { resolveRef } from '../src/research.js'
import { newFolder, suggestedWork, takeAction } from '../src/intake.js'
import {
  attachReference,
  citePage,
  draftMarkdown,
  freezeDraft,
  insertAt,
  newDraft,
  nextSteps,
  putDraft,
  removeDraft,
  restoreDraft,
  validWriting,
} from '../src/writing.js'
import { wordDocument } from '../src/wordExport.js'

const project = { ...newFolder('対象フォルダ'), question: '対象の問いは何か', goal: '達成目標' }
const other = newFolder('別フォルダ')
const d = {
  ...empty,
  projects: [project, other],
  notes: [{ id: 'note', pid: other.id, title: '含めない', at: '2031-02-01T00:00:00Z' }],
}
const s = {
  d,
  dates: [],
  items: [
    { pid: project.id, title: '候補を検討する' },
    { pid: other.id, title: '含めない' },
  ],
  records: [],
  b: { today: '2031-02-07' },
}
const draft = newDraft(s, project)
test('generated briefs use scoped facts and do not create new work on save', () => {
  assert.ok(draft.body.includes('対象の問い') && draft.body.includes('達成目標'))
  assert.ok(!draft.body.includes('含めない'))
  const saved = putDraft(d, project.id, draft)
  assert.ok(validate(saved))
  assert.ok(dossier(saved, saved.projects[0]).includes('## 作業机'))
  assert.equal(suggestedWork(saved).length, 0)
  assert.equal(saved.projects[1], other)
  assert.equal(removeDraft(saved, project.id, draft.id).projects[0].writing.length, 0)
})
test('explicit steps only, with a stable anchor across midnight and no duplicates', () => {
  const body = [
    '- [ ] 明日までに原稿を直す',
    '- [x] 書き直し済み',
    '> - [ ] 引用を除く',
    '~~~',
    '- [ ] コード中の説明',
    '~~~',
    '発表の締切は明日',
    'TODO: 題目を決定する',
  ].join('\n')
  const next = nextSteps(body, [], '2031-02-07')
  assert.equal(next.length, 2)
  assert.equal(next[0].due, '2031-02-08')
  assert.deepEqual(nextSteps(body + '\n- [ ] 明日までに原稿を直す', next, '2031-02-08'), next)
  const data = putDraft(d, project.id, { ...draft, body, next })
  const step = suggestedWork(data)[0]
  assert.equal(step.draftId, draft.id)
  assert.equal(step.kind, 'writing')
  const committed = takeAction(data, step, 'keep')
  assert.equal(committed.tasks[0].fromDraft, draft.id)
  assert.equal(suggestedWork(committed).length, 1)
  assert.equal(
    suggestedWork(putDraft(data, project.id, { ...draft, body: body.replace('- [ ]', '- [x]') })).length,
    1,
  )
})
test('references always resolve to the cited edition, including after an update', () => {
  const v = { id: 'edition1', pages: ['page1', 'page2'], url: 'https://example.com' }
  const r = { id: 'paper', name: '原稿', versions: [v] }
  const ref = citePage({ r, v, page: 2 })
  const first = attachReference({ ...draft, body: '文章' }, ref, 2)
  const second = attachReference(first.draft, ref, first.cursor)
  assert.equal(second.draft.body, '文章[1][1]')
  assert.equal(second.draft.refs.length, 1)
  assert.equal(insertAt('abc', 1, 2, 'X'), 'aXc')
  assert.equal(
    resolveRef([{ ...r, versions: [{ id: 'edition2', pages: ['replacement'] }, v] }], ref).v,
    v,
  )
  assert.equal(resolveRef([{ ...r, versions: [{ id: 'edition2', pages: ['replacement'] }] }], ref), null)
  assert.ok(draftMarkdown(second.draft).includes('第1版　p. 2'))
  assert.ok(!validWriting([{ ...draft, refs: [{ ...ref, url: 'javascript:noop' }] }]))
})
test('restoring snapshots keeps the version it displaced and validates a backup roundtrip', () => {
  const v1 = freezeDraft(draft)
  const restored = restoreDraft({ ...v1, body: '改訂後' }, v1.editions[0].id)
  assert.equal(restored.body, draft.body)
  assert.equal(restored.editions.length, 2)
  assert.equal(restored.editions[0].body, '改訂後')
  const backup = JSON.parse(JSON.stringify(putDraft(d, project.id, restored)))
  assert.ok(validate(backup))
  assert.ok(!validWriting([...backup.projects[0].writing, null]))
  assert.ok(!validWriting([restored, restored]))
  assert.ok(!validWriting([{ ...draft, editions: 'x' }]))
})
test('Word export preserves unicode, headings and citations as literal text only', () => {
  const bytes = wordDocument({
    ...draft,
    body: '## テスト\n<図>&🐾\x07\n- [ ] 要修正',
    refs: [{ label: '原稿 p. 2' }],
  })
  const files = unzipSync(bytes)
  const text = strFromU8(files['word/document.xml'])
  assert.ok(text.includes('&lt;図&gt;&amp;🐾') && text.includes('Heading2'))
  assert.ok(!text.includes('\x07'))
  assert.ok(text.includes('☐ 要修正') && text.includes('[1] 原稿 p. 2'))
  assert.ok(files['[Content_Types].xml'] && files['word/styles.xml'])
})
