import { ServiceError } from './connector.js'
import { digest, dayInJapan, clean, itemKey } from './route.js'
import {
  mailBody,
  mailHead,
  mailItems,
  calendarItem,
  slackItems,
  slackRows,
  driveItem,
  commentItems,
} from './normalize.js'

const day = 86400000
const verify = (test, code = 'format') => {
  if (!test) throw new ServiceError(code)
}
const array = (v) => {
  verify(Array.isArray(v))
  return v
}
const lists = (v) =>
  [...new Set(array(v).filter((s) => typeof s === 'string' && s.trim() && s.length <= 90))].slice(0, 75)
export const services = ['gmail', 'slack', 'drive', 'calendar']
const unique = (rows) => [
  ...rows
    .sort((a, b) => b.at.localeCompare(a.at))
    .reduce((m, x) => (m.has(x.id) ? m : m.set(x.id, x)), new Map())
    .values(),
]
export function checkSettings(settings, catalog) {
  verify(
    settings?.version === 1 && Array.isArray(catalog?.folders) && catalog.folders.length > 0,
    'settings',
  )
  verify(
    services.every((k) => typeof settings.active?.[k] === 'boolean'),
    'settings',
  )
  verify(/^[a-f0-9]{64}$/.test(settings?.google?.account), 'settings')
  verify(
    /^T[A-Z0-9]{6,20}$/.test(settings.slack?.workspace) &&
      /^U[A-Z0-9]{6,20}$/.test(settings.slack?.user),
    'settings',
  )
  verify(lists(settings.driveTerms).length > 0 && lists(settings.mailTerms).length > 0, 'settings')
  verify(
    Number.isInteger(settings.interval) && settings.interval >= 15 && settings.interval <= 360,
    'settings',
  )
  return settings
}
const gmailEscape = (s) => '"' + s.replace(/["\r\n\\{}:]/g, ' ').trim() + '"'
const driveEscape = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const providers = { gmail: 'gmail', drive: 'google_drive', calendar: 'google_calendar' }
export async function checkAccount(name, client, config) {
  if (name === 'slack') {
    const a = await client.read('slack.slack_list_workspaces', { limit: 50 })
    verify(
      array(a.teams).some((t) => t.id === config.slack.workspace),
      'account',
    )
    const b = await client.read('slack.slack_read_user_profile', { response_format: 'detailed' })
    const id = b?.result?.match(/^User ID:\s*(U[A-Z0-9]+)/im)?.[1]
    verify(id && id === config.slack.user, 'account')
    return id
  }
  const { email } = await client.read(providers[name] + '.get_profile', {})
  const me = String(email || '')
    .trim()
    .toLowerCase()
  verify(me && digest(me) === config.google.account, 'account')
  return me
}
async function googlePages(client, tool, base, field, count = 2) {
  const all = []
  let token = ''
  for (let i = 0; i < count; i++) {
    const reply = await client.read(tool, {
      ...base,
      ...(token ? { [field === 'results' ? 'page_token' : 'next_page_token']: token } : {}),
    })
    all.push(...array(reply[field]))
    token = reply.next_page_token || ''
    if (!token) break
  }
  return { all, more: !!token }
}
const sinceDays = (at, last, large) =>
  last ? Math.min(large, Math.max(2, Math.ceil((at - last) / day) + 1)) : large
export async function mail({ client, config, router, previous, at, account }) {
  const wide = !previous?.wide || at - previous.wide >= day || !!previous?.limited
  const age = wide ? 120 : sinceDays(at, previous.lastGood, 120)
  const terms = [
    ...lists(config.mailTerms).map((k) => 'subject:' + gmailEscape(k)),
    ...lists(config.bodyTerms || []).map(gmailEscape),
  ].join(' ')
  const query =
    'newer_than:' +
    age +
    'd {' +
    terms +
    '} -in:spam -in:trash -category:promotions -subject:"学生採点が完了しました" -subject:"採点結果のお知らせ" -subject:"投票締切"'
  const { all, more } = await googlePages(
    client,
    'gmail.search_emails',
    { query, max_results: 75 },
    'emails',
    wide ? 5 : 2,
  )
  const retained = previous?.entries || []
  const prior = new Map(retained.filter((r) => r.kind !== 'deadline').map((x) => [x.id, x]))
  const entries = [],
    checked = new Set(),
    known = new Set(previous?.processed || [])
  const limited = more
  let expanded = 0,
    waiting = false
  for (const row of all) {
    const head = mailHead(row, router, account)
    if (!head || checked.has(head.id)) continue
    checked.add(head.id)
    if (known.has(head.id) && prior.has(head.id)) continue
    const needsBody =
      Date.parse(head.at) > at - 48 * day &&
      !head.self &&
      /締[切め]|期限|共有|確認|依頼|お願い|提出|発表練習|要返信|校正|review|publication|registration|decision|proof|deadline|action required|instructions|camera.ready|notification to|author kit/i.test(
        head.title,
      )
    let body = ''
    if (needsBody && expanded < 22) {
      expanded++
      const full = await client.read('gmail.read_email', { message_id: row.id, format: 'full' })
      verify(full.id === row.id)
      body = mailBody(full.payload)
    }
    if (needsBody && !body && expanded >= 22) waiting = true
    else known.add(head.id)
    entries.push(...mailItems(head, row, body, router))
  }
  const touched = new Set(entries.filter((x) => x.kind !== 'deadline').map((x) => x.id))
  // When the whole search window was scanned, removed mail no longer supplies work.
  const next = unique([
    ...entries,
    ...retained.filter((x) => {
      if (x.kind === 'deadline' && !x.parent) return false
      const id = x.parent || x.id
      if (touched.has(id)) return false
      return (
        !wide ||
        more ||
        checked.has(id) ||
        (Date.parse(x.at) < at - 120 * day && x.day >= dayInJapan(at))
      )
    }),
  ])
    .filter((x) => Date.parse(x.at) >= at - 125 * day || x.day >= dayInJapan(at, -30))
    .slice(0, 540)
  return {
    entries: next,
    wide: wide ? at : previous.wide,
    processed: next.filter((x) => known.has(x.id)).map((x) => x.id),
    limited: limited || waiting,
    waiting,
  }
}
export async function drive({ client, config, router, previous, at }) {
  const terms = lists(config.driveTerms)

  const all = []
  const add = async (query, context) => {
    const response = await googlePages(
      client,
      'google_drive.search',
      {
        special_filter_query_str: 'trashed = false and (' + query + ')',
        best_effort_fetch: false,
        topn: 100,
      },
      'results',
      3,
    )
    for (const raw of response.all) all.push({ raw, context })
    if (response.more) limited = true
  }
  let limited = false
  for (let i = 0; i < terms.length; i += 32) {
    await add(
      terms
        .slice(i, i + 32)
        .map((k) => "name contains '" + driveEscape(k) + "'")
        .join(' or '),
    )
  }
  for (const folder of (config.driveFolders || []).slice(0, 8)) {
    if (!/^[a-zA-Z0-9_-]{10,150}$/.test(folder.id) || !folder.targets?.length) continue
    await add("'" + folder.id + "' in parents", folder.targets)
  }
  const entries = [],
    documents = new Map()
  for (const { raw, context } of all) {
    const doc = driveItem(raw, router, context)
    if (!doc) continue
    if (
      context &&
      doc.why === '対象の研究グループ' &&
      !/スライド|論文|議事録|予稿|提出|発表|原稿|実験計画|論文誌|打ち合わせ|資料|修正|manuscript|slides|\.pptx?$|\.pdf$/i.test(
        doc.title,
      )
    )
      continue
    entries.push(doc)
    if (
      doc.targets.length === 1 &&
      /^application\/vnd\.google-apps\.(?:document|presentation|spreadsheet)$/.test(raw.mime_type) &&
      /^[\w-]+$/.test(raw.id)
    ) {
      documents.set(doc.id, { raw, doc })
    }
  }
  if (limited) entries.push(...(previous?.entries || []).filter((x) => x.kind === 'material'))
  const scanned = {},
    old = previous?.commentChecks || {}
  const active = (previous?.entries || []).filter((x) => x.document)
  const pending = [...documents.values()].filter(
    ({ doc }) => Date.parse(doc.at) > at - 90 * day || active.some((x) => x.document === doc.id),
  )
  pending.sort((a, b) => (old[a.doc.id] || 0) - (old[b.doc.id] || 0) || b.doc.at.localeCompare(a.doc.at))
  let partial = false,
    checked = 0
  if (config.driveComments === true)
    for (const { doc, raw } of pending) {
      const earlier = active.filter((x) => x.document === doc.id)
      if (checked >= 10) {
        entries.push(...earlier)
        scanned[doc.id] = old[doc.id] || 0
        partial = true
        continue
      }
      checked++
      try {
        let page = ''
        for (let i = 0; i < 3; i++) {
          const result = await client.read('google_drive.get_file_comments', {
            id: raw.id,
            include_deleted: false,
            page_size: 50,
            ...(page ? { page_token: page } : {}),
          })
          verify(result.fileId === raw.id)
          for (const comment of array(result.comments)) {
            for (const row of commentItems(comment, doc, router))
              entries.push({ ...row, document: doc.id })
          }
          page = result.nextPageToken || ''
          if (!page) break
        }
        if (page) {
          partial = true
          entries.push(...earlier)
        }
        scanned[doc.id] = at
      } catch (e) {
        if (e.code === 'closed') throw e
        partial = true
        entries.push(...earlier)
      }
    }
  return {
    entries: unique(entries).slice(0, 450),
    limited: limited || partial,
    commentChecks: scanned,
    commentIssue: partial,
  }
}
// Use only the existing primary-calendar response. Keep an anonymous, merged
// set of time ranges in memory, separate from the saved research events.
export function primaryHours(rows, at) {
  const first = Date.parse(dayInJapan(at) + 'T00:00:00+09:00')
  const until = first + 185 * day
  const moment = (x) =>
    typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x)
      ? Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(x) ? x : x + '+09:00')
      : NaN
  const intervals = []
  for (const row of rows) {
    if (
      row.status === 'cancelled' ||
      row.my_response_status === 'declined' ||
      row.transparency === 'transparent' ||
      row.show_as === 'free' ||
      (row.event_type || row.eventType) === 'workingLocation' ||
      row.all_day ||
      row.is_all_day
    )
      continue
    const a = moment(row.start),
      b = moment(row.end)
    if (!(b > a) || b <= first || a >= until) continue
    const jstTime = (t) => (t - first) % day
    if (jstTime(a) === 0 && jstTime(b) === 0) continue
    intervals.push([Math.max(first, a), Math.min(until, b)])
  }
  const periods = []
  for (const [a, b] of intervals.sort((a, b) => a[0] - b[0])) {
    const last = periods.at(-1)
    if (last && last[1] >= a) last[1] = Math.max(last[1], b)
    else periods.push([a, b])
  }
  return { first, until, periods }
}

export async function calendar({ client, config, router, at, account, previous }) {
  const calendars = [
    'primary',
    ...new Set(
      (config.google.calendars || []).filter(
        (x) => x !== 'primary' && x !== account && typeof x === 'string' && x.length < 240,
      ),
    ),
  ].slice(0, 8)
  const entries = []
  const busyRows = []
  let limited = false
  for (const id of calendars) {
    const { all, more } = await googlePages(
      client,
      'google_calendar.search_events',
      {
        calendar_id: id,
        time_min: dayInJapan(at, -30) + 'T00:00:00+09:00',
        time_max: dayInJapan(at, 185) + 'T00:00:00+09:00',
        timezone_str: 'Asia/Tokyo',
        max_results: 180,
      },
      'events',
      4,
    )
    if (more) limited = true
    for (const row of all) {
      const item = calendarItem(row, router, id !== 'primary')
      if (id === 'primary' && item?.kind !== 'deadline') busyRows.push(row)
      if (item) entries.push(item)
    }
  }
  if (limited)
    entries.push(...(previous?.entries || []).filter((x) => (x.endDay || x.day) >= dayInJapan(at, -30)))
  // A complete calendar read replaces the window, including removed dates.
  return { entries: unique(entries), limited, hours: primaryHours(busyRows, at) }
}
export async function slack({ client, config, router, previous, at }) {
  const s = config.slack
  const wide = !previous?.wide || at - previous.wide >= day
  const baseline = !previous?.lastGood
  const recent = dayInJapan(at, -sinceDays(at, previous?.lastGood, 90))
  const limit = baseline ? 2 : 1
  const groups = array(s.groups)
    .slice(0, 8)
    .map((group) =>
      lists(group)
        .filter((n) => /^[CG][A-Z0-9]+$/.test(n))
        .map((n) => 'in:<#' + n + '>')
        .join(' '),
    )
    .filter(Boolean)
  const searches = [
    { scope: 'to:me', depth: limit },
    { scope: '<@' + s.user + '>', depth: limit },
    ...groups.map((scope) => ({ scope, depth: limit })),
  ]
  if (wide) {
    const days = baseline ? 120 : sinceDays(at, previous?.wide, 120)
    for (const word of lists(s.terms).slice(0, 20))
      searches.push({
        scope: '',
        keywords: [/\s/.test(word) ? gmailEscape(word) : word],
        depth: 1,
        after: dayInJapan(at, -days),
      })
  }
  const messages = new Map()
  let limited = false
  for (const job of searches) {
    let cursor = ''
    const seen = new Set()
    const checkpoint = job.after ? previous?.wide : previous?.lastGood
    // Twenty is the connector's per-page maximum. Follow a burst of fresh
    // posts until we encounter the previous window, with a hard per-query cap.
    const pages = checkpoint ? 6 : job.depth
    for (let i = 0; i < pages; i++) {
      const after = job.after || recent
      const args = {
        filters: (job.scope + ' after:' + after).trim(),
        keywords: job.keywords || [],
        natural_language_query: '',
        sort: 'timestamp',
        sort_dir: 'desc',
        limit: 20,
        only_my_channels: true,
        include_context: false,
        include_bots: false,
        response_format: 'detailed',
        ...(cursor ? { cursor } : {}),
      }
      const data = await client.read('slack.slack_search_public_and_private', args)
      const parsed = slackRows(data)
      for (const m of parsed) {
        if (dayInJapan(m.at) < after || Date.parse(m.at) > at + 120000) continue
        if (s.domain && new URL(m.url).hostname !== s.domain) continue
        messages.set(itemKey('slack', m.channel, m.stamp), m)
      }
      cursor = data.pagination_info?.match(/cursor\s+\x60([^\x60]+)\x60/i)?.[1] || ''
      if (!cursor) break
      if (!checkpoint) continue
      if (parsed.some((x) => Date.parse(x.at) < checkpoint - 120000)) break
      if (seen.has(cursor) || i + 1 === pages) {
        limited = true
        break
      }
      seen.add(cursor)
    }
  }
  const entries = [...messages.values()].flatMap((m) => slackItems(m, router, config))
  const old = (previous?.entries || []).filter(
    (x) => Date.parse(x.at) > at - 125 * day && !messages.has(x.parent || x.id),
  )
  return {
    entries: unique([...entries, ...old]).slice(0, 600),
    limited,
    wide: wide ? at : previous.wide,
  }
}
export async function retrieve(name, client, config, router, previous, at) {
  if (!services.includes(name)) throw new ServiceError('blocked')
  const account = await checkAccount(name, client, config)
  const result = await { gmail: mail, calendar, slack, drive }[name]({
    client,
    config,
    router,
    account,
    previous,
    at,
  })
  const cleaned = result.entries.filter((x) => x.url && x.at && x.targets?.length && clean(x.title))
  return { ...result, entries: cleaned, lastGood: at }
}
