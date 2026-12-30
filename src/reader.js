import { unzipSync, strFromU8 } from 'fflate'

const bundles = {
  cMapUrl: 'pdf-cmaps.zip',
  standardFontDataUrl: 'pdf-fonts.zip',
  wasmUrl: 'pdf-images.zip',
}
const memory = new Map()
function resources(file) {
  if (!memory.has(file)) {
    memory.set(
      file,
      fetch(new URL(file, document.baseURI), { credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then(async (response) => {
          if (!response.ok) throw Error('PDF用リソースを取得できません。')
          return unzipSync(new Uint8Array(await response.arrayBuffer()), {
            filter: (f) => !f.name.startsWith('LICENSE'),
          })
        })
        .catch((error) => {
          memory.delete(file)
          throw error
        }),
    )
  }
  return memory.get(file)
}
class PdfResourceReader {
  async fetch({ kind, filename }) {
    if (!Object.hasOwn(bundles, kind)) throw Error('Unknown PDF resource type')
    const all = await resources(bundles[kind])
    if (!Object.hasOwn(all, filename)) throw Error('Unknown PDF resource')
    return all[filename].slice()
  }
}
export async function pdfSource(f, password) {
  if (f.size > 60 * 1024 * 1024) throw Error('60 MB以内のPDFを選んでください。')
  const pdf = await import('pdfjs-dist/build/pdf.mjs')
  pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdf.GlobalWorkerOptions.rendererSrc = (
    await import('pdfjs-dist/build/pdf.renderer.min.mjs?url')
  ).default
  const task = pdf.getDocument({
    BinaryDataFactory: PdfResourceReader,
    useWorkerFetch: false,
    cMapPacked: true,
    data: new Uint8Array(await f.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true,
    stopAtErrors: false,
    password,
  })
  try {
    return await task.promise
  } catch {
    await task.destroy().catch(() => {})
    throw Error('PDFを開けません。パスワードのないPDFを指定してください。')
  }
}
export async function pageString(page) {
  const content = await page.getTextContent()
  let last = null,
    txt = ''
  for (const item of content.items) {
    if (!('str' in item)) continue
    const [, , , , x, y] = item.transform
    if (last && !txt.endsWith('\n')) {
      if (Math.abs(last.y - y) > Math.max(3, item.height * 0.55)) txt += '\n'
      else if (x - last.x > Math.max(1, item.height * 0.13)) txt += ' '
    }
    txt += item.str + (item.hasEOL ? '\n' : '')
    last = { y, x: x + item.width }
  }
  return txt.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim()
}

const nodes = (parent, name) => Array.from(parent?.getElementsByTagNameNS('*', name) || [])
const paragraphs = (xml) =>
  nodes(xml, 'p')
    .map((p) =>
      nodes(p, 't')
        .map((n) => n.textContent)
        .join(''),
    )
    .join('\n')
    .trim()
async function officeData(f, notes = false) {
  if (f.size > 60 * 1024 * 1024) throw Error('60 MB以内のファイルを選択してください。')
  let total = 0
  const data = unzipSync(new Uint8Array(await f.arrayBuffer()), {
    filter: (entry) => {
      const allowed =
        /^(?:ppt\/(?:slides\/slide\d+\.xml|presentation\.xml|_rels\/presentation\.xml\.rels)|word\/document\.xml)$/.test(
          entry.name,
        )
      const speaker =
        notes &&
        /^ppt\/(?:slides\/_rels\/slide\d+\.xml\.rels|notesSlides\/notesSlide\d+\.xml)$/.test(entry.name)
      if (!allowed && !speaker) return false
      total += entry.originalSize
      if (!Number.isFinite(total) || total > 24000000) throw Error('展開後のテキストが大きすぎます。')
      return true
    },
  })
  const get = (key) => {
    if (!data[key]) return null
    const text = strFromU8(data[key])
    if (/<!DOCTYPE/i.test(text)) throw Error('このOffice文書のXMLは読み込めません。')
    const xml = new DOMParser().parseFromString(text, 'application/xml')
    if (nodes(xml, 'parsererror').length) throw Error('Office文書の文字を抽出できませんでした。')
    return xml
  }
  return { data, get }
}
export async function presentation(f, notes = true) {
  const { data, get } = await officeData(f, notes)
  const list = Object.keys(data)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (!list.length || list.length > 400) throw Error('スライドは1〜400枚で指定してください。')
  const rel = (file, type) =>
    nodes(get(file), 'Relationship').filter(
      (t) => t.getAttribute('Type')?.endsWith('/' + type) && t.getAttribute('TargetMode') !== 'External',
    )
  const lookup = new Map(
    rel('ppt/_rels/presentation.xml.rels', 'slide').map((t) => [
      t.getAttribute('Id'),
      t.getAttribute('Target'),
    ]),
  )
  const ids = nodes(get('ppt/presentation.xml'), 'sldId')
  const ordered = ids.map((node) => {
    const rid = Array.from(node.attributes).find((a) => a.localName === 'id' && a.namespaceURI)?.value
    const file = lookup.get(rid)?.match(/(?:^|\/)(slide\d+\.xml)$/)?.[1]
    return file ? 'ppt/slides/' + file : null
  })
  const files =
    ordered.length && ordered.every((k) => k && data[k]) && new Set(ordered).size === ordered.length
      ? ordered
      : list
  return files.map((key) => {
    const text = paragraphs(get(key))
    if (!notes) return { text }
    const file = key.split('/').at(-1)
    const noteRef = rel('ppt/slides/_rels/' + file + '.rels', 'notesSlide')[0]
      ?.getAttribute('Target')
      ?.match(/(?:^|\/)(notesSlide\d+\.xml)$/)?.[1]
    const target = noteRef && get('ppt/notesSlides/' + noteRef)
    const content = nodes(target, 'sp').filter((n) =>
      nodes(n, 'ph').some((p) => p.getAttribute('type') === 'body'),
    )
    return { text, notes: content.map(paragraphs).filter(Boolean).join('\n') }
  })
}
export async function readPages(f, progress = () => {}) {
  if (f.size > 60 * 1024 * 1024) throw Error('60 MB以内のファイルを選択してください。')
  const ext = f.name.split('.').pop().toLowerCase()
  let pages = []
  if (ext === 'pdf') {
    const doc = await pdfSource(f)
    try {
      if (doc.numPages > 400) throw Error('400ページ以内に分けて読み込んでください。')
      for (let n = 1; n <= doc.numPages; n++) {
        progress(n, doc.numPages)
        let page = await doc.getPage(n)
        pages.push(await pageString(page))
        page.cleanup()
      }
    } finally {
      await doc.loadingTask.destroy()
    }
  } else if (ext === 'pptx') {
    pages = (await presentation(f, false)).map((x) => x.text)
  } else if (ext === 'docx') {
    const { get } = await officeData(f)
    pages = [paragraphs(get('word/document.xml'))]
  } else {
    if (f.size > 8 * 1024 * 1024) throw Error('テキストは8 MB以内で指定してください。')
    const txt = await f.text()
    pages = txt.split(/\r?\n---+\s*\r?\n|\f/g)
  }
  if (!pages.some((p) => p.trim()))
    throw Error('文字を読み取れません。画像のみの文書はテキスト化してからお試しください。')
  return pages
}
export const docs = '.txt,.md,.tex,.docx,.pptx,.pdf,.csv'
export const readDocument = async (file, progress) => (await readPages(file, progress)).join('\n\n')
