import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const read = (file) => fs.readFileSync(join('docs', file))
const files = [
  'index.html',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  ...['assets', 'suite'].flatMap((dir) =>
    fs
      .readdirSync(join('docs', dir), { withFileTypes: true })
      .filter((item) => item.isFile() && !item.name.startsWith('.'))
      .map((v) => dir + '/' + v.name),
  ),
].sort()
const entry = files.find((f) => /^assets\/index-[^/]+\.js$/.test(f))
if (!entry) throw Error('No production entry found')
const worker = fs.readFileSync('src/offline-worker.js', 'utf8')
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(read(file))
const revision = hash.update(worker).digest('hex').slice(0, 20)
const vars = Object.entries({ files, entry, revision })
  .map(([key, val]) => 'const ' + key + ' = ' + JSON.stringify(val) + '\n')
  .join('')
fs.writeFileSync('docs/sw.js', vars + worker)
fs.writeFileSync('docs/.nojekyll', '')
