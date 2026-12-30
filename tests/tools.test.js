import test from 'node:test'
import assert from 'node:assert/strict'
import { addRehearsal, targetFor } from '../src/rehearsals.js'
import { canLoadTool, resolveTool, hostedApp } from '../src/toolRoutes.js'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { closeWithLauncher, server } from '../local-server.js'

test('only the menu-owned server stops when its launcher pipe closes', async () => {
  for (const abrupt of [true, false]) {
    const input = new PassThrough()
    const app = new EventEmitter()
    let closed = 0
    app.listening = true
    app.close = () => {
      app.listening = false
      closed++
      app.emit('close')
    }
    const done = once(app, 'close')
    closeWithLauncher(app, input)
    input.write('still alive')
    assert.equal(closed, 0)
    if (abrupt) input.destroy()
    else input.end()
    await done
    assert.equal(closed, 1)
    assert.equal(input.listenerCount('end'), 0)
  }
})
const base = 'http://127.0.0.1:5361/'
const apps = new Set([
  'paper-radar',
  'paper-checker',
  'presentation-coach',
  'pp-checker-replay',
  'project-dock',
])
test('only explicitly installed tools on the same origin accept workspace links', () => {
  const href = '/presentation-coach/#deck=abc'
  const target = resolveTool(href, base, apps)
  assert.equal(target.src, base + 'presentation-coach/?workspace=1#deck=abc')
  assert.equal(target.href, base + href.slice(1))
  assert.ok(resolveTool('/paper-checker/#transfer=id&set=ab', base, apps).transfer)
  assert.ok(resolveTool('../paper-radar/', hostedApp + '/research-os/', null))
  assert.equal(resolveTool(href, base, new Set()), null)
  assert.equal(resolveTool(href, base, null), null)
  for (const url of [
    '/',
    '/research-os/',
    '/private/catalog',
    '/unknown/',
    '/presentation-coach/assets/',
    'https://example.com/presentation-coach/',
    '//name@127.0.0.1:5361/paper-radar/',
    'http://127.0.0.1:1111/paper-radar/',
    '/paper-radar/?url=bad',
    'javascript:void(0)',
    '/paper-radar/#deck=wrong',
    '/paper-radar/#topic=one&topic=two',
    '/paper-checker/#transfer=',
  ])
    assert.equal(resolveTool(url, base, apps), null, url)
})
test('server permits framing only for same-origin reads of opt-in app entry points', () => {
  const req = {
    method: 'GET',
    url: '/paper-radar/?workspace=1',
    headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' },
  }
  assert.ok(canLoadTool(req, [...apps]))
  assert.ok(!canLoadTool(req, []))
  for (const changed of [
    { url: '/?workspace=1' },
    { url: '/paper-radar/' },
    { method: 'POST' },
    { url: '/paper-radar/index.html?workspace=1' },
    { url: '/private/catalog?workspace=1' },
    { headers: { 'sec-fetch-site': 'cross-site' } },
    { headers: { 'sec-fetch-dest': 'document' } },
  ]) {
    assert.ok(!canLoadTool({ ...req, ...changed }, [...apps]))
  }
})
test('both the main document and all private paths retain DENY even when queried as tools', () => {
  const host = server({ port: 5361 })
  for (const url of [
    '/',
    '/?workspace=1',
    '/private/catalog?workspace=1',
    '/paper-checker/',
    '/private/apps/paper-radar?workspace=1',
  ]) {
    const headers = {}
    let status
    const res = {
      setHeader: (name, value) => {
        headers[name.toLowerCase()] = value
      },
      writeHead: (n) => {
        status = n
      },
      end: () => {},
    }
    host.emit('request', { url, method: 'GET', headers: { host: '127.0.0.1:5361' } }, res)
    assert.equal(headers['x-frame-options'], 'DENY')
    assert.ok(headers['content-security-policy'].includes("frame-ancestors 'none'"))
    if (url.startsWith('/private/')) assert.equal(status, 403)
  }
})
test('reflect only a matching personal rehearsal and never infer completion for a partial run', () => {
  const tool = resolveTool('/presentation-coach/#deck=id&script=1', base, apps)
  const data = { projects: [{ id: 'p', coach: 'id' }], notes: [] }
  assert.equal(targetFor(data, tool), data.projects[0])
  assert.equal(
    targetFor({ ...data, projects: [...data.projects, { id: 'q', coach: 'id' }] }, tool),
    null,
  )
  const note = {
    type: 'research-os:rehearsal',
    id: crypto.randomUUID(),
    deck: 'id',
    at: new Date().toISOString(),
    seconds: 37,
    spoken: 2,
    slides: 4,
    limit: 180,
    transcript: 'private',
  }
  const result = addRehearsal(data, 'p', note)
  assert.equal(result.notes[0].seconds, 37)
  assert.ok(result.notes[0].title.includes('一部'))
  assert.ok(!JSON.stringify(result).includes('private'))
  assert.equal(addRehearsal(result, 'p', note), result)
  for (const change of [
    { deck: 'wrong' },
    { id: 'bad' },
    { spoken: 5 },
    { seconds: Infinity },
    { at: '2019-06-12' },
  ])
    assert.equal(addRehearsal(data, 'p', { ...note, ...change }), data)
  assert.equal(addRehearsal({ ...data, timer: {} }, 'p', note).notes[0].seconds, undefined)
})
