import path from 'node:path'
import { createHash } from 'node:crypto'
import { constants, open, lstat, realpath, opendir, readFile } from 'node:fs/promises'

const canonical = (text) => text.normalize('NFC')
const allowed = /\.(?:pdf|docx|pptx|txt|md|markdown|tex|ics)$/i
const excluded =
  /^(?:[.~]|__MACOSX|\.#)|(?:^|[._ -])(?:secret|password|credential|keychain|\.env)(?:[._ -]|$)|パスワード|個人情報|名簿|成績表/i
const key = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex')
const safePart = (name) => typeof name === 'string' && name.length && !/^[.~]|[/\\:\0\r\n]/.test(name)
const assertPath = async (file, folder = false) => {
  const info = await lstat(file)
  if (
    (folder ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) ||
    canonical(await realpath(file)) !== canonical(file)
  )
    throw Error('対象外の場所です。')
  return info
}
function tokenOf(info, id) {
  return key(id, info.size, info.mtimeMs, info.ino, info.ctimeMs)
}
async function manifest(root) {
  const file = path.join(root, 'finder.json')
  const metadata = await assertPath(file)
  if (metadata.size > 1000000) throw Error()
  const index = JSON.parse(await readFile(file, 'utf8'))
  if (index.version !== 1 || !Array.isArray(index.locations) || index.locations.length > 400)
    throw Error()
  // Only a fixed sibling directory is allowed. Requests never supply path components.
  const library = path.resolve(root, '..', '研究フォルダ')
  await assertPath(library, true)
  const dirs = []
  const seen = new Set()
  for (const row of index.locations) {
    if (
      !Array.isArray(row.parts) ||
      ![0, 2, 3].includes(row.parts.length) ||
      !row.parts.every(safePart) ||
      (row.parts.length ? !/^[a-zA-Z0-9_-]{1,100}$/.test(row.project) : row.project !== '') ||
      typeof row.collection !== 'string' ||
      (row.parts.length === 3) !== !!row.collection
    )
      throw Error()
    const folder = path.join(library, ...row.parts)
    if (seen.has(canonical(folder))) throw Error()
    seen.add(canonical(folder))
    const stored = new Map()
    for (const item of row.stored || []) if (safePart(item.name)) stored.set(canonical(item.name), item)
    dirs.push({ ...row, stored, folder })
  }
  return { dirs, initial: index.auto === true }
}
export async function finderInfo(root) {
  try {
    const { dirs, initial } = await manifest(root)
    return { initial, projects: [...new Set(dirs.map((d) => d.project))] }
  } catch {
    return null
  }
}
export async function finderFolder(root, project, collection) {
  if (typeof project !== 'string' || typeof collection !== 'string') throw Error()
  const { dirs } = await manifest(root)
  const dir = dirs.find((d) => d.project === project && d.collection === collection)
  if (!dir) throw Error()
  await assertPath(dir.folder, true)
  return dir.folder
}
async function collect(root) {
  const { dirs } = await manifest(root)
  let skipped = 0,
    missing = 0,
    checked = 0
  const items = []
  for (const dir of dirs) {
    try {
      await assertPath(dir.folder, true)
      const reader = await opendir(dir.folder)
      for await (const file of reader) {
        if (++checked > 7500) {
          skipped++
          break
        }
        if (
          !file.isFile() ||
          !allowed.test(file.name) ||
          !safePart(file.name) ||
          excluded.test(file.name)
        )
          continue
        const name = canonical(file.name)
        const known = dir.stored.get(name)
        const filename = path.join(dir.folder, file.name)
        let info
        try {
          info = await assertPath(filename)
        } catch {
          continue
        }
        if (known && info.size === known.size && Math.abs(info.mtimeMs - known.modified) < 1) continue
        const max = /\.(?:docx|pptx|pdf)$/i.test(name) ? 60 : 8
        if (!info.size || info.size > max * 1048576) {
          skipped++
          continue
        }
        const id = key(dir.project, dir.collection, name)
        items.push({
          filename,
          project: dir.project,
          collection: dir.collection,
          name,
          id,
          seed: known?.seed || '',
          size: info.size,
          modified: Math.floor(info.mtimeMs),
          revision: tokenOf(info, id),
        })
      }
      if (checked > 7500) break
    } catch {
      missing++
    }
  }
  return { items: items.sort((a, b) => b.modified - a.modified), skipped, missing }
}
export async function listArrivals(root) {
  const { items, skipped, missing } = await collect(root)
  return { items: items.map(({ filename, ...row }) => row), skipped, missing }
}
export async function getArrival(root, revision) {
  if (!/^[a-f0-9]{64}$/.test(revision)) throw Error()
  const row = (await collect(root)).items.find((r) => r.revision === revision)
  if (!row) throw Error()
  const file = await open(row.filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const check = async () => {
      const info = await file.stat()
      if (
        !info.isFile() ||
        info.nlink !== 1 ||
        tokenOf(info, row.id) !== revision ||
        canonical(await realpath(row.filename)) !== canonical(row.filename)
      )
        throw Error()
    }
    await check()
    const buffer = Buffer.alloc(row.size)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset)
      if (!bytesRead) throw Error()
      offset += bytesRead
    }
    await check()
    return buffer
  } finally {
    await file.close()
  }
}
