import assert from 'node:assert/strict'
import test from 'node:test'
import { foldedQuery, quickFind } from '../src/quickFind.js'

const doc = {
  label: '原稿',
  context: '共同の研究',
  type: 'PDF',
  group: '資料',
  version: { pages: ['概要', '背景', '今後の予定'], notes: ['', '追加の確認', '追加の確認 と 結論'] },
}
const call = { label: '連絡', type: 'Slack', group: '連絡', text: '共同の研究　追加の確認' }
const options = [
  call,
  doc,
  { label: '共同の研究', type: '研究', group: '研究', onlySearch: true },
  { label: '会議', type: '打ち合わせ', group: '予定', context: '2030-03-08' },
]
test('search matches normalized acronyms, Japanese, dates and punctuation', () => {
  assert.equal(foldedQuery('Ａbc – ０４'), foldedQuery('abc04'))
  assert.equal(quickFind(options, '2030/3/08').list[0].label, '会議')
  assert.equal(quickFind(options, '３月８日').list[0].type, '打ち合わせ')
  assert.equal(quickFind(options, '2030.03.08').list[0].label, '会議')
  assert.equal(quickFind(options, '共同の研究').list[0].type, '研究')
  assert.equal(quickFind(options, '', '研究').list.length, 1)
})
test('use strongest matching page and retain channel totals without including body text in the subtitle', () => {
  const result = quickFind(options, '共同 追加の確認', '資料')
  assert.equal(result.list.length, 1)
  assert.equal(result.list[0].page, 2)
  assert.equal(result.list[0].detail, 'p. 2 発表ノート　共同の研究')
  assert.equal(result.total, 2)
  assert.equal(result.counts['連絡'], 1)
  assert.equal(quickFind(options, '追加の確認 結論').list[0].page, 3)
  assert.equal(quickFind(options, '概要 確認').list[0].label, '原稿')
  assert.equal(quickFind(options, '議事録 追加の確認').list.length, 0)
})
test('older materials remain reachable and changing editions invalidates the page index', () => {
  const messages = Array.from({ length: 93 }, (_, i) => ({ ...call, label: '連絡' + i }))
  assert.equal(quickFind([...messages, doc], '共同').total, 94)
  assert.equal(quickFind([...messages, doc], '共同', '資料').list.length, 1)
  assert.equal(quickFind([doc], '背景').list[0].page, 2)
  assert.equal(quickFind([{ ...doc, version: { pages: ['背景'] } }], '背景').list[0].page, 1)
})
