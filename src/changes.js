// A read receipt holds only a hashed item key and a revision digest.
// No titles, folder names, source URLs or message text go into localStorage.
const key = 'research-os:seen-revisions-v1'
export function seenByBrowser() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}
export function storeReadState(value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* session still works without persistent storage */
  }
}
export async function revisions(items) {
  const encode = new TextEncoder()
  const pairs = await Promise.all(
    items.map(async (x) => {
      const raw = [
        x.id,
        x.title,
        x.detail,
        x.day,
        x.endDay,
        x.time,
        x.tag,
        x.kind,
        x.at,
        x.optional,
        x.superseded,
        x.targets,
      ]
      const hash = await crypto.subtle.digest('SHA-256', encode.encode(JSON.stringify(raw)))
      return [
        x.id,
        Array.from(new Uint8Array(hash).slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join(''),
      ]
    }),
  )
  return Object.fromEntries(pairs)
}
export function changesFor(snapshot, versions, stored) {
  if (!snapshot?.items) return { data: snapshot, seen: stored }
  const seen = { ...stored },
    rows = []
  for (const [source, svc] of Object.entries(snapshot.sources)) {
    if (!svc.active) {
      delete seen[source]
      continue
    }
    const sourceRows = snapshot.items.filter((x) => x.source === source)
    const prior = stored[source]
    // The initial import is the starting point. Existing papers are not new mail.
    if (!prior && (!svc.lastGood || svc.busy || svc.error || svc.limited)) continue
    const entries = {}
    for (const r of sourceRows) {
      const v = versions[r.id]
      entries[r.id] = !prior ? v : prior[r.id] || ''
      if (prior && v && entries[r.id] !== v) rows.push([r.id, v])
    }
    seen[source] = entries
  }
  const changed = new Map(rows)
  const items = snapshot.items.map((r) => (changed.has(r.id) ? { ...r, fresh: changed.get(r.id) } : r))
  return { data: { ...snapshot, items }, seen }
}
export function acknowledge(state, item) {
  if (!item.fresh || !Object.hasOwn(state[item.source] || {}, item.id)) return state
  return { ...state, [item.source]: { ...state[item.source], [item.id]: item.fresh } }
}
