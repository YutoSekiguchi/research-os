import { addVersions, allowed, extension, isCode } from './library.js'
import { guessProject, norm } from './intake.js'

const endings = new Set(allowed.split(',').map((x) => x.slice(1)))
const skip =
  /^(?:node_modules|out|build|target|dist|vendor|coverage|private|cache|keys?|tokens?|secrets?|credentials?|passwords?|sessions?|auth|cookies?|config|package-lock|yarn\.lock|pnpm-lock|id_rsa|id_ed25519)(?:[._-]|$)/i
const documentKinds = new Set('pdf pptx ppt key odp docx tex md markdown txt bib ris'.split(' '))
export function folderPlan(files) {
  const rows = [],
    groups = new Set()
  let skipped = 0
  for (const file of files) {
    const path = file.intakePath || file.webkitRelativePath || file.name
    const parts = path.split('/')
    const ext = extension(file.name)
    if (
      !endings.has(ext) ||
      !file.size ||
      file.size > 60 * 1048576 ||
      parts.some((p) => !p || p.startsWith('.') || skip.test(p))
    ) {
      skipped++
      continue
    }
    const root = parts.length > 1 ? parts[0] : '未整理'
    const group = parts.length > 2 ? parts[1] : root
    const type = documentKinds.has(ext)
      ? 'docs'
      : isCode(ext)
        ? 'code'
        : ['jpeg', 'png', 'jpg', 'webp'].includes(ext)
          ? 'images'
          : ['eml', 'ics', 'json'].includes(ext)
            ? 'messages'
            : 'data'
    rows.push({ file, path, root, group, type })
    groups.add(group)
  }
  return {
    rows: rows.sort((a, b) => a.path.localeCompare(b.path, 'ja', { numeric: true })),
    groups: [...groups],
    skipped,
  }
}
export function resolveTarget(projects, row, mode, pid) {
  if (mode === 'current') return { pid }
  if (mode === 'auto') return { pid: guessProject(projects, row.path), folder: '' }
  const title = (mode === 'group' ? row.group : row.root).slice(0, 180)
  const match =
    projects.find((p) => p.phase !== '完了' && norm(p.title) === norm(title))?.id ||
    guessProject(projects, title)
  return match ? { pid: match } : { folder: title }
}
export function groupImport(d, items) {
  let data = d
  const summary = { added: 0, updated: 0, duplicates: 0, folders: [] }
  for (const { version, target } of items) {
    const result = addVersions(data, [version], target)
    data = result.data
    if (!summary.folders.includes(result.pid)) summary.folders.push(result.pid)
    for (const k of ['added', 'updated', 'duplicates']) summary[k] += result[k]
  }
  return { ...summary, pid: summary.folders.length === 1 ? summary.folders[0] : '', data }
}
export function importFiles(d, versions, target) {
  if (target.pid || target.recordId || versions.length <= 1) return addVersions(d, versions, target)
  return groupImport(
    d,
    versions.map((version) => ({ version, target: {} })),
  )
}

// Resolve only entries supplied by a user drop. Do not read their bodies until
// the user confirms which ones to keep. Many browsers paginate readEntries().
export async function droppedTree(roots) {
  const files = []
  let visited = 0
  async function walk(entry, prefix, level = 0) {
    if (++visited > 4500 || level > 12)
      throw Error('フォルダが大きいため、取り込む範囲を分けてください。')
    if (!entry || entry.name.startsWith('.') || skip.test(entry.name)) return
    const path = prefix + entry.name
    if (entry.isFile) {
      const f = await new Promise((ok, no) => entry.file(ok, no))
      Object.defineProperty(f, 'intakePath', { value: path, configurable: true })
      files.push(f)
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      let items
      do {
        items = await new Promise((ok, no) => reader.readEntries(ok, no))
        for (const child of items) await walk(child, path + '/', level + 1)
      } while (items.length)
    }
  }
  for (const root of roots) await walk(root, '')
  return files
}
