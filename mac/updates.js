// The Mac companion owns this cache. The web bundle never gets account IDs,
// query rules, provider responses or a transport it can call directly.
import { lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join, dirname, resolve } from 'node:path'
import { ConnectorSession, ServiceError } from './connector.js'
import { checkSettings, retrieve, services } from './providers.js'
import { digest, itemKey, routing, compact } from './route.js'
import { validDay } from '../src/intake.js'

const minute = 60000
const cacheName = 'research-updates.json'
const setupName = 'connections.json'
function privateFile(path, optional = false) {
  let info
  try {
    info = lstatSync(path)
  } catch (e) {
    if (optional && e.code === 'ENOENT') return false
    throw new ServiceError('settings')
  }
  if (
    !info.isFile() ||
    info.nlink !== 1 ||
    info.size > 12000000 ||
    realpathSync(path) !== path ||
    (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0))
  )
    throw new ServiceError('settings')
  return true
}
function write(path, value) {
  privateFile(path, true)
  const temp = path + '.' + randomBytes(12).toString('hex') + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(value), {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
      flush: true,
    })
    renameSync(temp, path)
  } catch {
    try {
      unlinkSync(temp)
    } catch {
      /* nothing was written */
    }
    throw new ServiceError('disk')
  }
}
function read(path) {
  privateFile(path)
  return JSON.parse(readFileSync(path, 'utf8'))
}
const publicFields = [
  'id',
  'source',
  'targets',
  'shared',
  'why',
  'kind',
  'url',
  'title',
  'detail',
  'tag',
  'at',
  'day',
  'time',
  'endDay',
  'originalDate',
  'originClock',
  'optional',
  'actions',
]
function card(item) {
  return Object.fromEntries(publicFields.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]))
}
export function summarize(rows, adjust = []) {
  const newest = [...rows].sort((a, b) => b.at.localeCompare(a.at))
  const confirmations = new Map()
  const mailThreads = new Map()
  const output = []
  for (const row of newest) {
    const item = card(row)
    const ids = row.targets.slice().sort().join(',')
    // A generic receipt does not confirm specific final-version approval.
    if (row.source === 'gmail') {
      for (const step of row.approval || []) {
        const key = ids + '/' + step
        if (!confirmations.has(key)) confirmations.set(key, row)
      }
      const later = confirmations.get(ids + '/' + row.step)
      if (row.kind === 'deadline' && later && later.at > row.at) {
        item.superseded = true
        item.tag = '後続通知あり'
        item.followup = later.url
        item.actions = []
      }
      if (row.kind === 'message' && row.thread && !row.actions?.length) {
        const batch =
          row.shared &&
          /提出|発表|参加登録|プログラム|案内|通知|お知らせ|リマインダー|練習/.test(row.title)
        const key = ids + '/' + (batch ? row.at.slice(0, 10) : row.thread) + '/' + compact(row.title)
        const first = mailThreads.get(key)
        if (first) {
          first.earlier = (first.earlier || 0) + 1
          continue
        }
        mailThreads.set(key, item)
      }
    }
    // Match a curated record by project and stage or by its exact calendar UID.
    // Neither the private UID nor a user's edited task is changed or sent here.
    const rule =
      row.day &&
      adjust.find(
        (x) =>
          row.targets.includes(x.folder) &&
          (x.event
            ? row.source === 'calendar' && itemKey('calendar', x.event, '') === row.id
            : row.source === 'gmail' && row.step && row.step === x.step),
      )
    if (rule) item.binding = { folder: rule.folder, source: rule.source, date: rule.date }
    output.push(item)
  }
  return output
}
function errorCode(e) {
  const codes = ['client', 'auth', 'rate', 'account', 'closed', 'format', 'timeout', 'disk', 'settings']
  return e instanceof ServiceError && codes.includes(e.code) ? e.code : 'service'
}
export function createUpdates(
  dir,
  { factory = (cwd) => new ConnectorSession(cwd), clock = Date.now, load = retrieve } = {},
) {
  const root = resolve(dir)
  const setup = join(root, setupName),
    file = join(root, cacheName)
  let options,
    router,
    store,
    timer,
    session,
    failure = ''
  let hours = null
  let closed = false,
    refreshing = null
  const pending = new Set(),
    generations = new Map(),
    retry = new Map()
  const blank = () => ({ enabled: false })
  try {
    if (!privateFile(setup, true)) return { enabled: false, start() {}, stop() {}, view: blank }
    const info = lstatSync(root)
    if (
      !info.isDirectory() ||
      realpathSync(root) !== root ||
      (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0))
    )
      throw new ServiceError('settings')
    const catalog = read(join(root, 'catalog.json'))
    options = checkSettings(read(setup), catalog)
    router = routing(options, catalog)
    const rules = { ...options }
    delete rules.active
    delete rules.interval
    const owner = digest('routing-2', rules, catalog.version)
    const empty = { version: 1, owner, sources: {} }
    store = empty
    if (privateFile(file, true)) {
      try {
        const prev = read(file)
        if (
          prev?.version === 1 &&
          prev.owner === owner &&
          prev.sources &&
          Object.values(prev.sources).every((s) => Array.isArray(s.entries))
        )
          store = prev
      } catch {
        /* A malformed snapshot is rebuilt from the connected sources. */
      }
    }
  } catch {
    return {
      enabled: true,
      start() {},
      stop() {},
      view: () => ({ enabled: true, problem: 'settings', sources: {}, items: [] }),
    }
  }
  function view() {
    const sources = {},
      rows = []
    for (const name of services) {
      const s = store.sources[name] || {},
        active = options.active[name]
      sources[name] = {
        active,
        busy: active && pending.has(name),
        lastGood: s.lastGood || 0,
        lastAttempt: s.lastAttempt || 0,
        limited: !!s.limited,
        commentIssue: !!s.commentIssue,
        error: active ? s.error || '' : '',
        count: 0,
      }
      if (name === 'calendar' && active && hours) sources[name].hasHours = true
      if (active) rows.push(...(s.entries || []))
    }
    const items = summarize(rows, options.adjust)
    for (const item of items) if (sources[item.source]) sources[item.source].count++
    return {
      enabled: true,
      busy: !!refreshing,
      interval: options.interval,
      problem: failure,
      sources,
      items,
    }
  }
  function busyOn(day) {
    if (closed || !options.active.calendar || !hours || !validDay(day)) return null
    const a = Date.parse(day + 'T00:00:00+09:00')
    if (a < hours.first || a >= hours.until) return null
    const b = a + 1440 * minute
    return hours.periods
      .filter(([start, end]) => start < b && end > a)
      .map(([start, end]) => [
        Math.max(0, Math.floor((start - a) / minute)),
        Math.min(1440, Math.ceil((end - a) / minute)),
      ])
  }
  function valid(name, n) {
    return !closed && options.active[name] && generations.get(name) === n
  }
  function persist() {
    try {
      write(file, store)
      failure = ''
    } catch {
      failure = 'disk'
    }
  }
  // At most one network pass, including when several windows regain focus.
  function refresh(manual = false) {
    if (closed || refreshing) return refreshing || Promise.resolve()
    const now = clock()
    const work = services.filter((name) => {
      const last = store.sources[name]
      if (!options.active[name]) return false
      if (manual) return !last?.lastAttempt || now - last.lastAttempt >= 15000
      const backoff = retry.get(name) || 0
      if (now < backoff) return false
      return (
        !last?.lastGood ||
        last.lastGood > now + minute ||
        now - last.lastGood >= minute * options.interval ||
        last.error ||
        (last.waiting && now - last.lastAttempt >= minute)
      )
    })
    if (!work.length) return Promise.resolve()
    const tickets = new Map()
    for (const name of work) {
      pending.add(name)
      generations.set(name, (generations.get(name) || 0) + 1)
      tickets.set(name, generations.get(name))
    }
    refreshing = Promise.resolve()
      .then(async () => {
        if (closed) return
        let startError
        const limit = setTimeout(() => session?.close(), 180000)
        try {
          try {
            session = factory(dirname(root))
            await session.open()
          } catch (e) {
            startError = e
          }
          // Reuse a completed snapshot. Drive never classifies a file against
          // its own older name. Switching Drive off removes this extra index.
          const files = options.active.drive && store.sources.drive?.entries
          const incoming = files?.length ? router.withDrive(files) : router
          await Promise.all(
            work.map(async (name) => {
              const n = tickets.get(name)
              const previous = store.sources[name]
              const guarded = {
                read(...args) {
                  if (!valid(name, n)) throw new ServiceError('closed')
                  return session.read(...args)
                },
              }
              try {
                if (!valid(name, n)) return
                if (startError) throw startError
                const result = await load(
                  name,
                  guarded,
                  options,
                  name === 'drive' ? router : incoming,
                  previous,
                  now,
                )
                if (!valid(name, n)) return
                // Non-research availability never goes into the persistent snapshot.
                const { hours: primary, ...cache } = result
                if (name === 'calendar') hours = primary || null
                store.sources[name] = { ...cache, lastGood: clock(), lastAttempt: now }
                retry.delete(name)
              } catch (e) {
                if (!valid(name, n)) return
                const error = errorCode(e)
                if (name === 'calendar' && ['account', 'auth'].includes(error)) hours = null
                store.sources[name] = { entries: [], ...previous, error, lastAttempt: now }
                retry.set(
                  name,
                  clock() +
                    minute * (['account', 'rate', 'auth'].includes(error) ? options.interval : 5),
                )
              } finally {
                pending.delete(name)
                if (valid(name, n)) persist()
              }
            }),
          )
        } finally {
          clearTimeout(limit)
          session?.close()
          session = null
        }
      })
      .catch(() => {
        failure = 'service'
      })
      .finally(() => {
        refreshing = null
        pending.clear()
        if (
          !closed &&
          services.some(
            (x) =>
              options.active[x] && !retry.has(x) && !store.sources[x]?.lastGood && !work.includes(x),
          )
        )
          refresh()
      })
    return refreshing
  }
  function control(body) {
    if (closed || !body || typeof body !== 'object') return false
    if (body.action === 'refresh' && Object.keys(body).length === 1) {
      refresh(true)
      return true
    }
    const { source: name, enabled } = body
    if (
      body.action !== 'toggle' ||
      Object.keys(body).length !== 3 ||
      !services.includes(name) ||
      typeof enabled !== 'boolean'
    )
      return false
    if (enabled === options.active[name]) return true
    const next = { ...options, active: { ...options.active, [name]: enabled } }
    write(setup, next)
    options = next
    generations.set(name, (generations.get(name) || 0) + 1)
    pending.delete(name)
    retry.delete(name)
    if (!enabled) {
      if (name === 'calendar') hours = null
      delete store.sources[name]
      persist()
      if (!pending.size) session?.close()
    } else refresh()
    return true
  }
  return {
    enabled: true,
    view,
    busyOn,
    control,
    refresh,
    start() {
      if (timer || closed) return
      refresh()
      timer = setInterval(() => refresh(), minute)
      timer.unref()
    },
    stop() {
      closed = true
      hours = null
      clearInterval(timer)
      session?.close()
    },
  }
}
