import assert from 'node:assert/strict'
import test from 'node:test'
import { empty, validate } from '../src/model.js'
import { newFolder, suggestedWork } from '../src/intake.js'
import { folderPlan, resolveTarget, groupImport, importFiles, droppedTree } from '../src/folders.js'
import {
  processFile,
  bytesFor,
  addVersions,
  librarySize,
  attachSeed,
  linkVersion,
  noteVersion,
  portable,
} from '../src/library.js'
import { calendarEvents, fromEvent } from '../src/calendar.js'
import { localDay } from '../src/data.js'

const date = new Date(2025, 4, 5, 10)
const paper = (content, name = '作業.md') =>
  new File([content], name, { type: 'text/plain', lastModified: +date })
const bundle = (s) =>
  ('BEGIN:VCALENDAR\nVERSION:2.0\n' + s.trim() + '\nEND:VCALENDAR\n').replace(/\n/g, '\r\n')
const calendar = bundle(
  'BEGIN:VEVENT\nUID:a\nDTSTART;VALUE=DATE:20250505\nSUMMARY:研究ゼミ\nRRULE:FREQ=WEEKLY;COUNT=4\nEXDATE;VALUE=DATE:20250512\nEND:VEVENT\n' +
    'BEGIN:VEVENT\nUID:a\nRECURRENCE-ID;VALUE=DATE:20250519\nDTSTART;VALUE=DATE:20250520\nSUMMARY:進捗発表\nEND:VEVENT\n' +
    'BEGIN:VEVENT\nUID:a\nRECURRENCE-ID;VALUE=DATE:20250526\nDTSTART;VALUE=DATE:20250526\nSTATUS:CANCELLED\nSUMMARY:取り消し\nEND:VEVENT\n' +
    'BEGIN:VEVENT\nUID:b\nDTSTART;VALUE=DATE:20250504\nSUMMARY:済\nEND:VEVENT',
)
test('calendar exceptions suppress the original instance and respect all-day dates', () => {
  const events = calendarEvents(calendar, date)
  assert.deepEqual(
    events.map((e) => [e.day, e.time, e.title]),
    [
      ['2025-05-05', '', '研究ゼミ'],
      ['2025-05-20', '', '進捗発表'],
    ],
  )
  assert.match(fromEvent(events[1]).title, /通し練習/)
  assert.equal(fromEvent({ title: 'ランチ', day: '2025-05-08' }), null)
  assert.match(fromEvent({ title: '原稿締切', day: '2025-05-08' }).title, /提出物/)
  assert.throws(() => calendarEvents('hello', date))
})
test('an IANA timezone is converted into the device timezone before deciding the due day', () => {
  const events = calendarEvents(
    bundle('BEGIN:VEVENT\nUID:b\nDTSTART;TZID=Asia/Tokyo:20250511T001500\nSUMMARY:研究会\nEND:VEVENT'),
    date,
  )
  const ref = new Date('2025-05-10T15:15:00Z')
  assert.equal(events[0].day, localDay(0, ref))
  assert.equal(
    events[0].time,
    [ref.getHours(), ref.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'),
  )
})
test('calendar, original mail and exported Slack messages anchor actions to the correct date', async () => {
  const tomorrow = localDay(1)
  const ics = await processFile(
    paper(
      bundle(
        'BEGIN:VEVENT\nUID:day1\nSUMMARY:発表\nDTSTART;VALUE=DATE:' +
          tomorrow.replaceAll('-', '') +
          '\nEND:VEVENT',
      ),
      'calendar.ics',
    ),
  )
  assert.equal(ics.signals[0].due, tomorrow)
  const msg = await processFile(
    paper(
      'Date: ' +
        date.toUTCString() +
        '\r\nSubject: Review\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n明日までに図を修正してください。\r\n> 旧版を送付してください。',
      'note.eml',
    ),
  )
  assert.equal(msg.signals.length, 1)
  assert.equal(msg.signals[0].due, '2025-05-06')
  const chat = await processFile(
    paper(
      JSON.stringify([
        { text: '<@X> 明後日までに表を修正してください。', ts: String(+date / 1000) },
        { text: '送付してください', bot_id: 'a' },
        { text: 'TODO: task', subtype: 'message_deleted' },
      ]),
      '2025-05-05.json',
    ),
  )
  assert.equal(chat.signals.length, 1)
  assert.equal(chat.signals[0].due, '2025-05-07')
})
test('memo signals keep the source link and a different message on that link creates a revision', () => {
  const a = { ...noteVersion('TODO: 表を確認'), url: 'https://example.org/notes' }
  const b = { ...noteVersion('TODO: 原稿を確認'), url: a.url }
  const initial = addVersions(empty, [a])
  const edit = addVersions(initial.data, [b], { pid: initial.pid })
  assert.equal(edit.updated, 1)
  assert.equal(edit.data.library[0].versions.length, 2)
  assert.equal(addVersions(edit.data, [b], { pid: initial.pid }).duplicates, 1)
  assert.deepEqual(
    suggestedWork(edit.data).map((s) => s.title),
    ['原稿を確認'],
  )
  assert.throws(() => linkVersion('javascript:alert(1)'))
  assert.equal(addVersions(edit.data, [linkVersion(a.url)], { pid: initial.pid }).duplicates, 1)
})
test('files round trip byte-for-byte, versions only use the newest cues, identical imports are no-ops', async () => {
  const f = paper('TODO: 明日までに確認', 'メモ.md')
  const a = await processFile(f)
  assert.equal(a.signals[0].due, '2025-05-06')
  assert.equal(await (await bytesFor(a)).text(), await f.text())
  const first = addVersions(empty, [a])
  const again = addVersions(first.data, [await processFile(f)], { pid: first.pid })
  assert.equal(again.duplicates, 1)
  assert.equal(again.data, first.data)
  const v2 = await processFile(paper('- [x] 完了', 'メモ.md'))
  const revised = addVersions(first.data, [v2], { pid: first.pid })
  assert.equal(validate(revised.data), true)
  assert.deepEqual(suggestedWork(revised.data), [])
  assert.equal(revised.data.library[0].versions[1].id, a.id)
  assert.equal(librarySize(revised.data), a.size + v2.size)
  assert.deepEqual(await portable(revised.data), revised.data)
  await assert.rejects(processFile(paper('', 'blank.md')))
  await assert.rejects(processFile(paper('x', 'unknown.abc')))
  assert.throws(() => addVersions(empty, [{ ...a, size: 97 * 1048576 }]), /96 MB/)
})
test('re-importing an indexed Mac original does not duplicate its file or discard original notes', async () => {
  const a = await processFile(paper('研究会', 'メモ.md'))
  const seed = {
    version: 'v1',
    folders: [
      {
        title: '資料A',
        phase: '資料整理',
        id: 'a',
        files: [{ ...a, id: 'r', localId: 'a.pdf', notes: ['発表ノート'] }],
      },
    ],
  }
  const d = attachSeed(empty, seed)
  assert.equal(validate(d), true)
  assert.equal(attachSeed(d, seed), d)
  const same = addVersions(d, [a], { pid: d.projects[0].id })
  assert.equal(same.duplicates, 1)
  assert.equal(librarySize(same.data), 0)
  const renamed = addVersions(d, [{ ...a, ext: 'pdf', name: 'renamed.pdf' }], { pid: d.projects[0].id })
  assert.equal(renamed.duplicates, 1)
  assert.equal(renamed.data.library.length, 1)
  assert.equal(same.data.library[0].versions[0].notes[0], '発表ノート')
  const changed = await processFile(paper('研究室', 'メモ.md'))
  assert.equal(addVersions(d, [changed], { pid: d.projects[0].id }).updated, 1)
})
test('directory planning skips hidden paths, common secrets and dependencies before reading file data', async () => {
  const names = [
    'root/A/slides.md',
    'root/B/text.md',
    'root/.hidden/secret.md',
    'root/.env',
    'root/.git/config.json',
    'root/A/auth.json',
    'root/B/node_modules/a.js',
    'root/B/credentials.json',
  ]
  const plan = folderPlan(
    names.map((path) => ({ name: path.split('/').pop(), size: 1, intakePath: path })),
  )
  assert.equal(plan.skipped, 6)
  assert.deepEqual(plan.groups, ['A', 'B'])
  const project = newFolder('A')
  const d = { ...empty, projects: [project] }
  const result = groupImport(
    d,
    plan.rows.map((row) => ({
      target: resolveTarget(d.projects, row, 'group', ''),
      version: noteVersion(row.file.name),
    })),
  )
  assert.equal(result.folders.length, 2)
  assert.equal(result.data.projects.length, 2)
  assert.equal(result.data.library.find((x) => x.name === 'slides.md').pid, project.id)
  assert.equal(validate(result.data), true)
  const subfiles = await Promise.all(
    ['A-first.md', 'B-second.md'].map((n) => processFile(paper('文', n))),
  )
  const multi = importFiles(
    {
      ...empty,
      projects: [
        { ...project, aliases: ['A-first'] },
        { ...newFolder('B'), aliases: ['B-second'] },
      ],
    },
    subfiles,
    {},
  )
  assert.equal(multi.folders.length, 2)
})
test('dragged folders read all pages, without descending into hidden directories', async () => {
  const file = (name) => ({
    name,
    isFile: true,
    file(ok) {
      ok(paper('a', name))
    },
  })
  const groups = [[file('a.md'), { name: '.private', isDirectory: true }], [file('b.md')], []]
  const root = {
    name: 'Root',
    isDirectory: true,
    createReader() {
      return {
        readEntries(ok) {
          ok(groups.shift())
        },
      }
    },
  }
  assert.deepEqual(
    (await droppedTree([root])).map((f) => f.intakePath),
    ['Root/a.md', 'Root/b.md'],
  )
})
test('invalid restored fields, sizes, deadlines and links are rejected before rendering', async () => {
  const { data: d } = addVersions(empty, [await processFile(paper('text'))])
  for (const patch of [
    { seconds: [{}] },
    { digest: 'short' },
    { notes: [1] },
    { size: -1 },
    { body: 'A' },
    { localId: '../path.pdf' },
    { signals: [{ kind: 'mail', title: 'x', due: '2025-02-29' }] },
  ]) {
    const damaged = structuredClone(d)
    Object.assign(damaged.library[0].versions[0], patch)
    assert.equal(validate(damaged), false)
  }
  for (const patch of [
    { relatedApps: [null] },
    { links: [null] },
    { aliases: [{}] },
    { goalSource: { id: 'r', page: -1 } },
  ]) {
    const damaged = structuredClone(d)
    Object.assign(damaged.projects[0], patch)
    assert.equal(validate(damaged), false)
  }
})

test('a linked document gains its local preview once and keeps user edits', () => {
  const source = { ...linkVersion('https://example.org/p', '資料'), id: 'first' }
  const folder = { id: 'f', title: '研究', phase: '資料整理', files: [source] }
  const d = attachSeed(empty, { version: '1', folders: [folder] })
  d.library[0].name = '自分で付けた名前'
  const v = { ...source, name: 'document.pdf', localId: 'document.pdf', ext: 'pdf', pages: ['text'] }
  const newer = attachSeed(d, { version: '2', folders: [{ ...folder, files: [v] }] })
  assert.equal(newer.library.length, 1)
  assert.equal(newer.library[0].name, '自分で付けた名前')
  assert.equal(newer.library[0].versions[0].id, d.library[0].versions[0].id)
  assert.equal(newer.library[0].versions[0].localId, 'document.pdf')
  assert.equal(newer.library[0].versions.length, 1)
  assert.equal(validate(newer), true)
})
