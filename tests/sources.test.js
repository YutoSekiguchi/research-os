import assert from 'node:assert/strict'
import test from 'node:test'
import { jobsFor, normalizeRepository, fromApp, repoItems } from '../src/sources.js'
import { messagesToActions, server } from '../local-server.js'
import { Readable } from 'node:stream'
import { once } from 'node:events'
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'

test('Mac connectors require specific opt-ins. Configured Mac sources stay dormant on the public site', () => {
  const list = { mail: true, calendar: true, github: true, slack: true }
  assert.deepEqual(jobsFor({}, true), [])
  assert.deepEqual(jobsFor(list, false), [])
  assert.equal(jobsFor({ ...list, mail: 'true' }, true).length, 3)
  assert.equal(jobsFor({ ...list, suite: true }, true).length, 9)
  assert.equal(jobsFor({ repos: [{ repo: 'user/repo', pid: '' }] }, false)[0].label, 'user/repo')
})
test('companion tools report only actionable entries', () => {
  const prev = globalThis.document
  globalThis.document = { baseURI: 'http://127.0.0.1:5361/' }
  try {
    const a = { id: 'r', title: 'A' }
    assert.equal(
      fromApp('paper-radar', {
        papers: [
          { ...a, status: '資料内引用' },
          { ...a, status: '読む予定' },
        ],
      }).length,
      1,
    )
    assert.equal(
      fromApp('paper-checker', {
        reviews: [{ ...a, done: true }],
        folders: [{ data: { reviews: [a] } }],
      }).length,
      1,
    )
    assert.equal(
      fromApp('pp-checker-replay', {
        cases: [{ task: 't', steps: [{ id: 'begin' }, a] }],
        annotations: [{ step: 'r' }],
      }).length,
      0,
    )
    const d = { decks: [{ ...a, minutes: 5 }], history: [] }
    assert.equal(fromApp('presentation-coach', d)[0].minutes, 5)
    assert.equal(fromApp('presentation-coach', { ...d, history: [{ deck: 'r', total: 299 }] }).length, 0)
    assert.match(
      fromApp('presentation-coach', { ...d, history: [{ deck: 'r', total: 310, id: 'a' }] })[0].title,
      /調整/,
    )
    assert.equal(fromApp('project-dock', { tasks: [a, { ...a, done: true }], projects: [] }).length, 1)
  } finally {
    if (prev === undefined) delete globalThis.document
    else globalThis.document = prev
  }
})
test('the GitHub reader checks repository form and filters pull requests and stale items', async (t) => {
  for (const invalid of [
    '../other',
    'u/repo/raw/main',
    'https://example.org/u/repo',
    'https://github.com/u/r?arg=1',
    '',
  ])
    assert.equal(normalizeRepository(invalid), '')
  assert.equal(normalizeRepository('https://github.com/user/repo.git'), 'user/repo')
  const current = {
    id: 1,
    number: 4,
    title: 'Issue',
    updated_at: new Date().toISOString(),
    html_url: 'https://github.com/user/repo/issues/4',
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/user\/repo\/issues\?state=open/)
    assert.equal(opts.credentials, 'omit')
    return Response.json([
      current,
      { ...current, pull_request: {} },
      { ...current, updated_at: '2000-01-01' },
    ])
  })
  const rows = await repoItems('user/repo', 'p')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].pid, 'p')
})
test('Mac message reduction only emits relevant cues. It drops original bodies and irrelevant mail', () => {
  const time = +new Date(2025, 0, 10, 8)
  const all = [
    { text: '明日までにスライドを修正してください。\n> 別の原稿も提出してください。', time, key: '1' },
    { text: 'Newsletter\n原稿を確認してください。', time, key: '2' },
    { text: '洋服を洗ってください。', time, key: '3' },
  ]
  const hits = messagesToActions(all, 'mail')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].due, '2025-01-11')
  assert.equal(JSON.stringify(hits).includes('別の原稿'), false)
})

// Exercise the same request handler on a mock stream. No user directory,
// live account, Apple event, or network port is accessed by these tests.
test('Mac catalog requires a same-origin session. Requests cannot choose arbitrary files or commands', async (t) => {
  const seen = []
  const app = server({
    port: 0,
    root: resolve('tests/absent-test-fixture'),
    study: { busyOn: (day) => (day === '2032-01-04' ? [[730, 780]] : null) },
    sync: async (kind) => {
      seen.push(kind)
      return []
    },
  })
  t.after(() => app.close())
  async function request(url, headers = {}, body) {
    const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
      url,
      method: body ? 'POST' : 'GET',
      socket: { localPort: 53535 },
      headers: { host: '127.0.0.1:53535', ...headers },
    })
    const res = Object.assign(new EventEmitter(), {
      headers: {},
      status: 200,
      setHeader(k, v) {
        this.headers[k] = v
      },
      writeHead(code) {
        this.status = code
      },
      end(s) {
        this.data = s
        this.emit('finish')
      },
    })
    const done = once(res, 'finish')
    app.emit('request', req, res)
    await done
    return res
  }
  const home = await request('/')
  assert.equal(home.status, 200)
  assert.match(home.headers['Cache-Control'], /no-store/)
  const token = home.data.match(/name="research-session" content="([0-9a-f]+)"/)[1]
  const headers = { 'x-research-session': token }
  const hours = '/private/availability/2032-01-04'
  assert.equal((await request(hours)).status, 403)
  assert.equal((await request(hours, { ...headers, origin: 'https://example.org' })).status, 403)
  assert.equal((await request(hours + '-extra', headers)).status, 404)
  assert.deepEqual(JSON.parse((await request(hours, headers)).data), { periods: [[730, 780]] })
  assert.equal((await request(hours, headers, {})).status, 404)
  // Reject origins from opaque documents, even with a session header.
  assert.equal(
    (await request('/private/refresh', { ...headers, origin: 'null' }, { kind: 'calendar' })).status,
    403,
  )
  const catalog = '/private/catalog'
  assert.equal((await request(catalog)).status, 403)
  assert.equal((await request(catalog, { ...headers, origin: 'https://example.org' })).status, 403)
  assert.equal((await request(catalog, { ...headers, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await request('/', { host: 'example.org' })).status, 403)
  assert.deepEqual(JSON.parse((await request(catalog, headers)).data).folders, [])
  assert.equal((await request('/private/arrivals')).status, 403)
  assert.equal((await request('/private/arrivals', headers)).status, 404)
  assert.equal(
    (await request('/private/reveal', headers, { project: 'none', collection: '' })).status,
    404,
  )
  assert.equal((await request('/private/arrival/not-a-token', headers)).status, 404)
  assert.equal((await request('/private/files/absent.pdf', headers)).status, 404)
  assert.equal((await request('/private/apps/unknown', headers)).status, 404)
  assert.equal((await request('/private/refresh', headers, { kind: 'other' })).status, 400)
  assert.deepEqual(seen, [])
  assert.equal((await request('/private/refresh', headers, { kind: 'calendar' })).status, 200)
  assert.deepEqual(seen, ['calendar'])
  assert.equal((await request('/health')).status, 200)
})
