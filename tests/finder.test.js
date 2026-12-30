import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, realpath, rm, link, symlink, writeFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { finderInfo, finderFolder, listArrivals, getArrival } from '../mac/finder.js'
import { pendingFiles, prepareArrivals, importArrivals } from '../src/arrivals.js'
import { attachSeed } from '../src/library.js'
import { empty, validate } from '../src/model.js'
import { suggestedWork } from '../src/intake.js'

async function createSource(t) {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'study-inbox-')))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = path.join(dir, 'library')
  const paper = path.join(dir, '研究フォルダ')
  const sections = ['Field', 'Study', 'Notes']
  const shelf = path.join(paper, ...sections)
  await mkdir(shelf, { recursive: true })
  await mkdir(root)
  const stored = path.join(shelf, 'original.md')
  await writeFile(stored, 'Old')
  const meta = await stat(stored)
  const index = {
    version: 1,
    auto: true,
    locations: [
      { project: '', collection: '', parts: [] },
      { project: 'record', collection: '', parts: sections.slice(0, 2) },
      {
        project: 'record',
        collection: 'notes',
        parts: sections,
        stored: [{ seed: 'guide', name: 'original.md', size: meta.size, modified: meta.mtimeMs }],
      },
    ],
  }
  const mapping = path.join(root, 'finder.json')
  await writeFile(mapping, JSON.stringify(index))
  return { root, shelf, stored, mapping, index, paper, dir }
}
test('the local library is limited to listed folders and supported files; revisions are rechecked', async (t) => {
  const { root, shelf, stored, dir, paper } = await createSource(t)
  assert.deepEqual((await finderInfo(root)).projects, ['', 'record'])
  assert.equal(await finderFolder(root, 'record', 'notes'), shelf)
  await assert.rejects(finderFolder(root, 'record', 'other'))
  assert.equal((await listArrivals(root)).items.length, 0)
  const original = path.join(dir, 'outside.txt')
  await writeFile(original, 'private')
  await symlink(original, path.join(shelf, 'shortcut.md'))
  await link(original, path.join(shelf, 'linked.md'))
  await mkdir(path.join(shelf, 'unlisted'))
  await writeFile(path.join(shelf, 'unlisted', 'unused.md'), 'text')
  for (const name of [
    '.hidden.md',
    '~$draft.docx',
    'image.png',
    'data.csv',
    'info.html',
    'secret.txt',
    'password.md',
  ])
    await writeFile(path.join(shelf, name), 'excluded')
  await writeFile(stored, 'Changed')
  await writeFile(path.join(paper, 'draft.md'), 'added')
  const res = await listArrivals(root)
  assert.equal(res.items.length, 2)
  assert.equal(JSON.stringify(res).includes(dir), false)
  const row = res.items.find((v) => v.project === 'record')
  assert.equal(row.seed, 'guide')
  assert.equal(row.collection, 'notes')
  assert.equal((await getArrival(root, row.revision)).toString(), 'Changed')
  await writeFile(stored, 'New version')
  await assert.rejects(getArrival(root, row.revision))
  await assert.rejects(getArrival(root, 'other'))
})
test('an invalid or redirected library is disabled rather than traversed', async (t) => {
  const { root, index, mapping, paper } = await createSource(t)
  await symlink(root, path.join(paper, 'Field', 'Link'))
  index.locations.push({ project: 'secondary', collection: '', parts: ['Field', 'Link'] })
  await writeFile(mapping, JSON.stringify(index))
  assert.equal((await listArrivals(root)).missing, 1)
  await assert.rejects(finderFolder(root, 'secondary', ''))
  index.locations[1].parts = ['..', 'library']
  await writeFile(mapping, JSON.stringify(index))
  assert.equal(await finderInfo(root), null)
  await assert.rejects(listArrivals(root))
})
const start = () =>
  attachSeed(empty, {
    version: 'v0',
    folders: [
      { id: 'x', title: '呼称', phase: '分析', files: [], anchors: ['Design A'] },
      { id: 'y', title: '別', phase: '分析', files: [] },
    ],
  })
const fake = (id, revision, text, project = 'x') => ({
  id,
  name: 'meeting.md',
  collection: project ? 'notes' : '',
  modified: 1735810000000,
  project,
  revision: revision.repeat(64),
  size: new Blob([text]).size,
  text,
})
const get = async (item) => new Blob([item.text])
test('new files supply work suggestions; revisions keep local moves, old versions and previous decisions', async () => {
  const d = start(),
    first = fake('a', '1', '- [ ] 原稿の図を修正する')
  const prepared = await prepareArrivals(d, [first], get)
  assert.equal(prepared.errors.length, 0)
  const result = importArrivals(d, prepared.ready)
  assert.equal(validate(result.data), true)
  assert.equal(result.added, 1)
  assert.equal(result.recent.length, 1)
  assert.equal(suggestedWork(result.data, [], '2025-01-03').length, 1)
  assert.equal(importArrivals(result.data, prepared.ready).data, result.data)
  const value = result.data
  const pid = value.projects[1].id
  value.library[0].pid = pid
  value.library[0].collection = 'custom'
  const second = fake('a', '2', '- [ ] 資料を修正する')
  const updates = await prepareArrivals(value, [first, second], get)
  const next = importArrivals(value, updates.ready)
  assert.equal(next.updated, 1)
  assert.equal(next.data.library.length, 1)
  const r = next.data.library[0]
  assert.equal(r.pid, pid)
  assert.equal(r.collection, 'custom')
  assert.equal(r.versions.length, 2)
  assert.equal(pendingFiles({ ...next.data, library: [] }, [second]).length, 0)
  assert.equal(validate(next.data), true)
})
test('top-level routing honors topic hints and skips failed, canceled, or missing inputs', async () => {
  const d = start()
  const rows = [
    fake('t', '1', 'Design A data', ''),
    fake('u', '2', 'unsorted', ''),
    fake('v', '3', 'gone', 'missing'),
  ]
  const bad = await prepareArrivals(d, rows, async () => new Blob(['x']))
  assert.equal(bad.errors.length, 2)
  assert.equal(bad.ready.length, 0)
  const canceled = await prepareArrivals(d, rows, get, () => false)
  assert.equal(canceled.ready.length, 0)
  const sorted = await prepareArrivals(d, rows, get)
  const { data } = importArrivals(d, sorted.ready)
  assert.equal(data.library.length, 2)
  assert.equal(data.projects.find((x) => x.id === data.library[0].pid).title, '未整理')
  assert.equal(data.library[1].pid, d.projects[0].id)
  assert.equal(validate(data), true)
})

test('a duplicate in another project consumes space and cannot block a partial import', async () => {
  const d = start()
  const first = fake('a', '1', 'one note')
  const initial = await prepareArrivals(d, [first], get)
  const previous = importArrivals(d, initial.ready).data
  const row = previous.library[0]
  previous.library.push({
    ...row,
    id: 'filler',
    name: 'other.md',
    versions: [
      {
        ...row.versions[0],
        id: 'filler-version',
        name: 'other.md',
        size: 96 * 1048576 - first.size * 2,
        digest: 'different',
        finderId: undefined,
      },
    ],
  })
  const same = fake('b', '2', first.text, 'y')
  const other = fake('c', '3', 'another', 'y')
  const next = await prepareArrivals(previous, [same, other], get)
  assert.equal(next.ready.length, 1)
  assert.equal(next.over, 1)
  assert.equal(importArrivals(previous, next.ready).added, 1)
})
