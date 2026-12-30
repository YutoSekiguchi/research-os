import assert from 'node:assert/strict'
import test from 'node:test'
import cfg from '../src/config.js'
import { demo, empty, validate } from '../src/model.js'
import { parseRecord } from '../src/data.js'
import {
  protectedFile,
  openProtected,
  storageValue,
  fromStorage,
  derive,
  pack,
  unlock,
} from '../src/vault.js'
test('backup round trip and compatibility checks', async () => {
  const sample = { app: cfg.name, version: 1, data: demo }
  const phrase = 'local-only-test-passphrase'
  const bytes = await protectedFile(sample, phrase)
  const restored = await openProtected(bytes, phrase)
  assert.deepEqual(parseRecord(JSON.stringify(restored), cfg.name, empty, validate), demo)
  await assert.rejects(() => openProtected(bytes, 'incorrect-passphrase'))
  await assert.rejects(() => openProtected(new Blob(['{}']), phrase))
  assert.throws(() => parseRecord(JSON.stringify(restored), 'another-app', empty, validate))
  assert.throws(() =>
    parseRecord(JSON.stringify({ ...restored, version: 2 }), cfg.name, empty, validate),
  )
})

test('protected and plain records survive segmented browser storage', async () => {
  const data = {
    library: [
      { versions: [{ body: 'YWJjZA==' }, { body: '1234567890' }, { url: 'https://example.org/' }] },
    ],
  }
  const pass = 'unit-test-backup'
  for (const secret of [null, await derive(pass)]) {
    const entry = await pack(data, secret)
    const { header, values } = storageValue(entry, 4)
    assert.ok(values.length > 1)
    assert.equal(Boolean(header.cipher), Boolean(secret))
    if (secret) assert.equal(header.data, undefined)
    const value = await fromStorage(structuredClone(header), structuredClone(values))
    assert.deepEqual(value, entry)
    assert.deepEqual((await unlock(value, pass)).data, data)
    await assert.rejects(fromStorage(header, values.slice(1)))
    await assert.rejects(fromStorage(header, [undefined, ...values.slice(1)]))
  }
  assert.equal(storageValue(null).header, null)
  assert.deepEqual(await fromStorage(undefined), undefined)
})
test('protected object restores also reject reserved keys', () => {
  const sample = { app: cfg.name, version: 1, data: demo }
  assert.equal(parseRecord(sample, cfg.name, empty, validate), demo)
  const other = { ...sample, metadata: JSON.parse('{"__proto__":{"changed":true}}') }
  assert.throws(() => parseRecord(other, cfg.name, empty, validate))
  assert.throws(() => parseRecord(JSON.stringify(other), cfg.name, empty, validate))
})
