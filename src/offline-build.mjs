import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const read = (file) => fs.readFileSync(join('docs', file))
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const applicable = [...Object.keys(pkg.dependencies), 'scheduler'].sort()
const notices = []
for (const name of applicable) {
  const dir = join('node_modules', name)
  const meta = JSON.parse(fs.readFileSync(join(dir, 'package.json'), 'utf8'))
  const license = fs
    .readFileSync(join(dir, name === 'postal-mime' ? 'LICENSE.txt' : 'LICENSE'), 'utf8')
    .trim()
    .replace(/[ \t]+\n/g, '\n')
  notices.push(name + ' ' + meta.version + '\n\n' + license)
}
if (pkg.dependencies['pdfjs-dist']) {
  for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
    const base = join('node_modules', 'pdfjs-dist', dir)
    for (const item of fs
      .readdirSync(base)
      .sort()
      .filter((x) => x.startsWith('LICENSE'))) {
      const value = fs
        .readFileSync(join(base, item), 'utf8')
        .trim()
        .replace(/[ \t]+\n/g, '\n')
      notices.push('pdfjs-dist/' + dir + '/' + item + '\n\n' + value)
    }
  }
}
fs.writeFileSync(
  'docs/THIRD_PARTY_NOTICES.txt',
  notices.join('\n\n----------------------------\n\n') + '\n',
)
const files = [
  ...(fs.existsSync('docs/apps.html') ? ['apps.html'] : []),
  ...fs.readdirSync('docs').filter((f) => /^pdf-(?:cmaps|fonts|images)\.zip$/.test(f)),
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
