import { addVersions, availableBytes, processFile, mac } from './library.js'
import { guessProject } from './intake.js'

export function pendingFiles(data, items) {
  const known = new Set(data.finderSeen || [])
  const available = new Set(data.projects.map((p) => p.localId).filter(Boolean))
  return items.filter(
    (item) => !known.has(item.revision) && (!item.project || available.has(item.project)),
  )
}

export async function prepareArrivals(
  data,
  items,
  get = async (row) => mac('arrival/' + row.revision),
  active = () => true,
) {
  const pending = pendingFiles(data, items)
  let preview = data
  let over = 0
  const ready = [],
    errors = []
  for (const row of pending) {
    if (!active()) return { ready: [], errors, over }
    const seed = row.seed && data.library?.find((r) => r.localSeed === row.seed)
    if (row.size > availableBytes(preview) && !seed) {
      over++
      continue
    }
    try {
      const blob = await get(row)
      if (blob.size !== row.size) throw Error('内容が更新されたため、次に確認します。')
      const file = new File([blob], row.name, { lastModified: row.modified })
      const version = await processFile(file, undefined, seed?.kind || '')
      version.finderId = row.id
      version.finderRevision = row.revision
      version.at = new Date(row.modified).toISOString()
      // Use the same folder, version and duplicate rules when reserving
      // space as when committing. Equal files in different projects count twice.
      try {
        preview = importArrivals(preview, [{ row, version }]).data
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
        over++
        continue
      }
      ready.push({ row, version })
    } catch (e) {
      errors.push({ name: row.name, message: e?.message || 'ファイルを開けませんでした。' })
    }
  }
  return { ready, errors, over }
}

export function importArrivals(data, ready) {
  let value = data
  const seen = new Set(value.finderSeen || [])
  const recent = []
  let added = 0,
    updated = 0
  for (const { row, version } of ready) {
    if (seen.has(row.revision)) continue
    const folder = row.project && value.projects.find((p) => p.localId === row.project)
    if (row.project && !folder) continue
    // If a document was moved within the app, keep its current location.
    const prior = value.library?.find(
      (r) => (row.seed && r.localSeed === row.seed) || r.versions.some((v) => v.finderId === row.id),
    )
    const pid =
      prior?.pid ||
      folder?.id ||
      guessProject(value.projects, [row.name, version.pages[0]?.slice(0, 280)].join(' '))
    const result = addVersions(value, [version], {
      pid,
      recordId: prior?.id || '',
      folder: pid ? '' : '未整理',
      collection: row.collection,
    })
    seen.add(row.revision)
    added += result.added
    updated += result.updated
    value = result.data
    const record = value.library?.find((r) => r.versions[0].id === version.id)
    if (record) recent.push({ name: record.name, pid: record.pid, id: record.id })
  }
  if (seen.size !== (data.finderSeen || []).length)
    value = { ...value, finderSeen: [...seen].slice(-20000) }
  return { data: value, added, updated, recent }
}
