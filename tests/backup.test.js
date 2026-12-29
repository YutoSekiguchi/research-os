import assert from 'node:assert/strict'
import test from 'node:test'
import cfg from '../src/config.js'
import { demo, empty, validate } from '../src/model.js'
import { parseRecord } from '../src/data.js'
import { protectedFile, openProtected } from '../src/vault.js'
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
