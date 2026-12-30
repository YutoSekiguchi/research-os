import fs from 'node:fs'
import { zipSync } from 'fflate'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
// Include the resources PDF.js requests for non-embedded CID fonts and
// specialized image codecs, without relying on an external font or asset CDN.
const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
const types = {
  'pdf-cmaps.zip': ['cmaps', /\.bcmap$/],
  'pdf-fonts.zip': ['standard_fonts', /\.(?:ttf|pfb)$/],
  'pdf-images.zip': ['wasm', /^(?:jbig2|openjpeg|qcms_bg)\.wasm$/],
}
export function localPdfAssets() {
  const archives = new Map()
  function asset(name) {
    if (!archives.has(name)) {
      const [dir, match] = types[name]
      const files = {}
      for (const f of fs.readdirSync(join(root, dir)).sort()) {
        if (match.test(f) || f.startsWith('LICENSE'))
          files[f] = new Uint8Array(fs.readFileSync(join(root, dir, f)))
      }
      if (!Object.keys(files).some((f) => match.test(f))) throw Error('Missing PDF assets for ' + dir)
      archives.set(name, zipSync(files, { level: 6, mtime: new Date(2001, 0, 1) }))
    }
    return archives.get(name)
  }
  return {
    name: 'local-pdf-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0]?.slice(1)
        if (!Object.hasOwn(types, path)) return next()
        res.setHeader('Content-Type', 'application/zip')
        res.end(asset(path))
      })
    },
    generateBundle() {
      for (const name of Object.keys(types))
        this.emitFile({ type: 'asset', fileName: name, source: asset(name) })
    },
  }
}
