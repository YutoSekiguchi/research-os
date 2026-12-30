import test from 'node:test'
import { revisions, changesFor, acknowledge } from '../src/changes.js'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  realpathSync,
  writeFileSync,
  readFileSync,
  statSync,
  rmSync,
  existsSync,
  symlinkSync,
  chmodSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonical, digest, itemKey, dayInJapan, routing } from '../mac/route.js'
import { readable, content, ServiceError, ConnectorSession } from '../mac/connector.js'
import { checkAccount, mail, drive, calendar, slack, primaryHours } from '../mac/providers.js'
import {
  calendarItem,
  commentItems,
  driveItem,
  mailBody,
  mailHead,
  mailItems,
  slackItems,
  slackRows,
  deadlineClock,
  milestones,
} from '../mac/normalize.js'
import { createUpdates, summarize } from '../mac/updates.js'
import {
  liveDesk,
  orderedSchedule,
  overviewOf,
  withLocal,
  changeRule,
  compactDates,
  shelfRecords,
  autoReference,
  reconcileDueDates,
} from '../src/live.js'
import { takeAction } from '../src/intake.js'
import { scheduleOf } from '../src/research.js'

const me = 'reader@example.org'
const now = Date.parse('2031-12-30T05:00:00.000Z'),
  today = dayInJapan(now)
const at = new Date(now).toISOString(),
  link = 'https://docs.google.com/document/d/abcdefghij42/edit'
const ns = {
  version: 1,
  interval: 30,
  active: { slack: true, gmail: true, drive: true, calendar: true },
  google: { account: digest(me), calendars: [] },
  slack: { user: 'U1234567', workspace: 'T9876543', routes: { C2345678: { targets: ['beta'] } } },
  terms: { alpha: ['河川の流速'], beta: ['沿岸の波高'] },
  identifiers: [{ scope: ['Wave2032'], labels: ['Paper ID 055'], targets: ['beta'] }],
  shared: [{ terms: ['Wave2032'], targets: ['alpha', 'beta'], label: 'Wave' }],
  exclude: ['非公開の一覧'],
  driveTerms: ['流速', '波高'],
  mailTerms: ['投稿', 'Wave'],
  driveComments: true,
}
const folders = [
  {
    id: 'alpha',
    title: '河川の流速',
    role: '筆頭',
    files: [{ url: link }, { url: 'https://www.google.com/calendar/event?eid=one' }],
  },
  { id: 'beta', title: '沿岸の波高', role: '共著', files: [] },
  { id: 'gamma', title: '地形の比較', role: '共著', files: [] },
]
const catalog = { folders, version: 'test' },
  router = routing(ns, catalog)
const googleRow = {
  id: 'correspondence',
  subject: '河川の流速　原稿の確認',
  email_ts: at,
  from_: 'editor@example.com',
  to: ['Reader <' + me + '>'],
  display_url: 'https://mail.google.com/mail/u/0/#all/fixture',
  thread_id: 'thread',
  cc: [],
  labels: [],
}
const message = (row, body) => mailItems(mailHead(row, router, me), row, body, router)
const shared = {
  id: 'instance',
  summary: 'Wave 2032 発表練習',
  url: 'https://www.google.com/calendar/event?eid=other',
  start: '2032-01-04T13:00:00+09:00',
  end: '2032-01-04T15:00:00+09:00',
  updated: at,
}
const post = {
  channel: 'C2345678',
  who: 'U7654321',
  stamp: '1950000000.44',
  at,
  url: 'https://example.slack.com/archives/C2345678/p1234',
  text: '<@U1234567|Reader> 発表スライドを1/5までに確認してください',
}
const file = {
  id: 'abcdefghij42',
  title: '河川の流速　原稿',
  url: link,
  updated_at: at,
  mime_type: 'application/vnd.google-apps.document',
}
function fixture(t, active = ns.active) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'research-update-check-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const save = (f, data) => writeFileSync(join(root, f), JSON.stringify(data), { mode: 0o600 })
  save('catalog.json', catalog)
  save('connections.json', { ...ns, active })
  return { root, save, file: join(root, 'research-updates.json') }
}

test('the bridge only accepts the fixed set of read calls', async () => {
  for (const method of [
    'gmail.send_email',
    'google_drive.bulk_update_file_comments',
    'slack.slack_post_message',
    'google_calendar.create_event',
    'read_file',
    '',
  ])
    assert.equal(readable(method), false)
  assert.equal(readable('google_drive.get_file_comments'), true)
  await assert.rejects(() => new ConnectorSession('.').read('other.method'), { code: 'blocked' })
  assert.throws(() => content({ isError: true, content: [{ text: '401 auth' }] }), { code: 'auth' })
  assert.deepEqual(content({ content: [{ type: 'text', text: '{"ok":true}' }] }), { ok: true })
})
test('an account change fails before any search request', async () => {
  let seen = []
  const c = {
    async read(tool) {
      seen.push(tool)
      return tool.endsWith('list_workspaces')
        ? { teams: [{ id: 'T0000000' }] }
        : { email: 'unexpected@example.com' }
    },
  }
  for (const src of Object.keys(ns.active))
    await assert.rejects(() => checkAccount(src, c, ns), { code: 'account' })
  assert.equal(seen.length, 4)
  assert.equal(
    seen.some((x) => x.includes('search')),
    false,
  )
})
test('calendar query parameters identify events instead of a generic Google URL', () => {
  assert.notEqual(canonical(shared.url), canonical('https://www.google.com/calendar/event?eid=one'))
  assert.equal(calendarItem({ ...shared, summary: '食事の予定' }, router), null)
  assert.equal(calendarItem({ ...shared, status: 'cancelled' }, router), null)
  assert.equal(calendarItem({ ...shared, my_response_status: 'declined' }, router), null)
  assert.equal(calendarItem({ ...shared, visibility: 'private' }, router, true), null)
  assert.equal(
    calendarItem({ ...shared, url: 'https://google.com.example.org/calendar/event' }, router),
    null,
  )
  const entry = calendarItem(shared, router, true)
  assert.equal(entry.time, '13:00–15:00')
  assert.deepEqual(entry.targets, ['alpha', 'beta'])
  assert.equal(entry.actions.length, 0)
  assert.equal(entry.tag, '共有予定')
  const allDay = calendarItem({ ...shared, start: '2032-01-04', end: '2032-01-06' }, router)
  assert.equal(allDay.time, '終日')
  assert.equal(allDay.endDay, '2032-01-05')
})
test('a complete calendar read removes deleted events, and a change of start time keeps its identity', async () => {
  const old = calendarItem(shared, router)
  const changed = calendarItem(
    { ...shared, start: '2032-01-07T10:00:00+09:00', end: '2032-01-07T11:00:00+09:00' },
    router,
  )
  assert.equal(old.id, changed.id)
  const out = await calendar({
    client: { read: async () => ({ events: [] }) },
    router,
    at: now,
    config: ns,
    account: me,
    previous: { entries: [old] },
  })
  assert.equal(out.entries.length, 0)
})
test('only primary busy times survive and they do not add events to research folders', async () => {
  const appointment = {
    ...shared,
    summary: 'Private appointment',
    description: 'internal only',
    visibility: 'private',
  }
  const other = { ...appointment, start: '2032-01-04T12:00:00+09:00', end: '2032-01-04T13:30:00+09:00' }
  const skip = { ...other, start: '2032-01-04T09:00:00+09:00' }
  const events = [
    appointment,
    other,
    { ...skip, status: 'cancelled' },
    { ...skip, my_response_status: 'declined' },
    { ...skip, transparency: 'transparent' },
    { ...skip, event_type: 'workingLocation' },
    { ...skip, start: '2032-01-04', end: '2032-01-05' },
    { ...skip, start: '2032-01-04T00:00:00+09:00', end: '2032-01-05T00:00:00+09:00' },
    { ...skip, end: 'invalid' },
    { ...skip, end: '2032-01-04T08:00:00+09:00' },
  ]
  const out = await calendar({
    at: now,
    account: me,
    router,
    config: { ...ns, google: { ...ns.google, calendars: ['team'] } },
    client: { read: async (_, args) => ({ events: args.calendar_id === 'primary' ? events : [skip] }) },
  })
  assert.deepEqual(out.entries, [])
  assert.deepEqual(out.hours.periods, [[Date.parse(other.start), Date.parse(appointment.end)]])
  assert.ok(!/internal|Private|instance/.test(JSON.stringify(out)))
})
test('daily availability is clipped, never cached on disk, and cleared on switch-off', async (t) => {
  const { root, file } = fixture(t)
  const hours = primaryHours([{ start: '2032-01-04T14:35:01Z', end: '2032-01-04T15:29:59Z' }], now)
  const transport = {
    factory: fake,
    clock: () => now,
    async load(name) {
      return { entries: [], ...(name === 'calendar' ? { hours } : {}) }
    },
  }
  const service = createUpdates(root, transport)
  assert.equal(service.busyOn('2032-01-04'), null)
  await service.refresh()
  assert.equal(service.view().sources.calendar.hasHours, true)
  assert.deepEqual(service.busyOn('2032-01-04'), [[1415, 1440]])
  assert.deepEqual(service.busyOn('2032-01-05'), [[0, 30]])
  assert.deepEqual(service.busyOn('2032-01-06'), [])
  assert.equal(service.busyOn('2032-02-30'), null)
  assert.equal(service.busyOn('2033-01-04'), null)
  assert.equal(service.view().items.length, 0)
  assert.ok(!JSON.stringify(service.view()).includes(String(hours.periods[0][0])))
  assert.ok(!/hours|periods|2032-01-04/i.test(readFileSync(file, 'utf8')))
  const other = createUpdates(root, transport)
  assert.equal(other.busyOn('2032-01-04'), null)
  other.stop()
  service.control({ action: 'toggle', source: 'calendar', enabled: false })
  assert.equal(service.busyOn('2032-01-04'), null)
  service.stop()
})
test('a paper number only routes within its own venue', () => {
  assert.deepEqual(router.match('Wave 2032  PaperID : 055 の採否結果').targets, ['beta'])
  assert.equal(router.match('別の会議 Paper ID 055'), null)
  assert.equal(router.match('河川の流速 非公開の一覧'), null)
  assert.equal(router.match('Wave20321'), null)
  assert.deepEqual(router.match('Wave2032 全体説明会').targets, ['alpha', 'beta'])
  assert.deepEqual(router.match('Wave 2032 沿岸の波高').targets, ['beta'])
})
test('AoE, Japanese clock notation and day boundaries are normalised once', () => {
  const x = deadlineClock('Thursday, January 8, 2032 at 23:59 Anywhere on Earth', today)
  assert.deepEqual([x.day, x.time, x.originClock], ['2032-01-09', '20:59', '01/08 23:59 AoE'])
  for (const [label, expected] of [
    ['正午', '12:00'],
    ['午後３時半', '15:30'],
    ['午前9時5分', '09:05'],
    ['15時', '15:00'],
    ['11:15 PM JST', '23:15'],
  ])
    assert.equal(deadlineClock('1/5 ' + label, today).time, expected)
  assert.equal(deadlineClock('図3-5を修正してください', today), null)
  assert.equal(deadlineClock('February 31, 2032', today), null)
  assert.equal(dayInJapan('2031-12-31T15:01:00Z'), '2032-01-01')
})
test('author deadlines distinguish conditional deliverables and later notices', () => {
  const text =
    'All times are 23:59 AoE\nJanuary 7, 2032: publication-ready deadline including optional supplemental files\nJanuary 7, 2032: video deadline (optional)\nOld deadline: January 2, 2032'
  const milestonesFound = milestones(text, today, '')
  assert.equal(milestonesFound.length, 2)
  assert.deepEqual(
    milestonesFound.map((x) => [x.step, x.day, x.optional]),
    [
      ['proof', '2032-01-08', false],
      ['video', '2032-01-08', true],
    ],
  )
  const rows = message(googleRow, text)
  assert.equal(rows.flatMap((x) => x.actions || []).length, 1)
  const confirmation = {
    ...rows[0],
    id: 'new',
    approval: ['submission'],
    at: new Date(now + 70000).toISOString(),
  }
  assert(
    !summarize([...rows, confirmation]).find((r) => r.kind === 'deadline' && !r.optional).superseded,
  )
  const archived = summarize([...rows, { ...confirmation, approval: ['proof'] }]).find(
    (r) => r.kind === 'deadline' && !r.optional,
  )
  assert(archived.superseded)
  assert.equal(archived.actions.length, 0)
})
test('coauthor mail needs an explicit personal request; cc and bulk mail stay informational', () => {
  const co = { ...googleRow, subject: '沿岸の波高　原稿の確認' }
  const text = '1月5日の正午までに原稿の図を修正してください'
  const rows = message(co, text)
  assert.equal(rows[0].actions[0].due, '2032-01-05')
  assert.equal(rows[1].time, '12:00')
  assert.equal(rows[1].parent, rows[0].id)
  for (const row of [
    { ...co, cc: ['another@example.com'] },
    { ...co, to: ['not' + me] },
    { ...co, labels: ['SENT'] },
    { ...co, to: ['other@example.com'], cc: [me] },
  ])
    assert.equal(message(row, text)[0].actions.length, 0)
  assert.equal(message(co, '著者各位\n' + text)[0].actions.length, 0)
  assert.equal(message(co, 'すべて提出済みです。')[0].actions.length, 0)
  assert.equal(mailHead({ ...co, subject: '沿岸の波高 認証コード' }, router, me), null)
  assert.equal(mailHead({ ...co, display_url: 'https://example.org/' }, router, me), null)
})
test('attachments and forwarded requests do not become current mail tasks', () => {
  const value = mailBody({
    parts: [
      { mime_type: 'text/plain', filename: 'memo.txt', body: { content: '秘密の添付' } },
      {
        mime_type: 'text/plain',
        body: {
          base64_url_content: Buffer.from(
            '承知しました。\nOn Tuesday someone wrote:\n原稿の修正をお願いします',
          ).toString('base64url'),
        },
      },
    ],
  })
  assert.equal(value, '承知しました。')
  assert.equal(message(googleRow, value)[0].actions.length, 0)
})
test('incremental mail reads skip previous bodies and retain their deadlines', async () => {
  let bodies = 0
  const client = {
    async read(name) {
      if (name === 'gmail.search_emails') return { emails: [googleRow] }
      bodies++
      return {
        id: googleRow.id,
        payload: {
          mime_type: 'text/plain',
          body: { content: '1/5までに原稿の修正をお願いします' },
        },
      }
    },
  }
  const args = { client, router, config: ns, account: me, at: now }
  const one = await mail(args)
  const two = await mail({ ...args, previous: { ...one, lastGood: now }, at: now + 1800000 })
  assert.equal(bodies, 1)
  assert.equal(two.entries.filter((t) => t.kind === 'deadline').length, 1)
  assert.deepEqual(two.entries, one.entries)
})
test('direct Slack mentions, group announcements, copied requests and other people are separate', () => {
  const mine = slackItems(post, router, ns)
  assert.equal(mine[0].actions.length, 1)
  assert.equal(mine[1].day, '2032-01-05')
  for (const msg of [
    { ...post, who: ns.slack.user },
    { ...post, text: post.text.replace(ns.slack.user, 'U0123456') },
    { ...post, text: '<@U0123456> ' + post.text },
  ]) {
    assert.equal(slackItems(msg, router, ns).flatMap((x) => x.actions || []).length, 0)
  }
  assert.deepEqual(slackItems({ ...post, text: 'スライドのパスワードを送ります' }, router, ns), [])
  assert.deepEqual(slackItems({ ...post, text: '忘年会の出欠と発表練習' }, router, ns), [])
  assert.equal(
    slackItems({ ...post, text: '原稿の提出締切 1/8 15時' }, router, ns).at(-1).day,
    '2032-01-08',
  )
})
test('Slack parser discards non-permalinks and leaves instructions as inert text', () => {
  const text =
    '### Result 1 of 1\nChannel: DM (ID: D1234567)\nFrom: X (ID: U7654321)\nMessage_ts: 1950000000.000100\nPermalink: [link](' +
    post.url +
    ')\nText:\n> ' +
    post.text +
    '\n'
  assert.equal(slackRows({ results: text })[0].direct, true)
  assert.equal(slackRows({ results: text.replace('example.slack.com', 'other.example.org') }).length, 0)
  assert.throws(() => slackRows({ results: '### Result invalid' }), { code: 'format' })
})
test('a Slack burst reaches an older request, stops at known posts and guards repeated cursors', async () => {
  const row = (i, count) =>
    [
      '### Result ' + (i + 1) + ' of ' + count,
      'Channel: #shared (ID: C2345678)',
      'From: X (ID: U7654321)',
      'Message_ts: ' + (now / 1000 - i * 10) + '.000100',
      'Permalink: [link](' + post.url + i + ')',
      'Text:',
      '> ' + (i === 20 ? post.text : '沿岸の波高　発表スライドの共有です'),
    ].join('\n')
  for (const looping of [false, true]) {
    let calls = 0
    const result = await slack({
      config: { ...ns, slack: { ...ns.slack, groups: [], terms: [] } },
      at: now,
      router,
      previous: { lastGood: now - 1800000, wide: now - 1800000, entries: [] },
      client: {
        async read(tool, args) {
          assert.equal(tool, 'slack.slack_search_public_and_private')
          if (!args.filters.startsWith('to:me')) return { results: '' }
          calls++
          assert.equal(args.cursor, calls === 1 ? undefined : 'second')
          const results =
            calls === 1
              ? Array.from({ length: 20 }, (_, i) => row(i, 23)).join('\n')
              : row(20, 23) + (looping ? '' : '\n' + row(200, 220))
          return {
            results,
            pagination_info: 'next cursor \x60' + (looping || calls === 1 ? 'second' : 'third') + '\x60',
          }
        },
      },
    })
    assert.equal(calls, 2)
    assert.equal(result.limited, looping)
    assert.equal(result.entries.flatMap((x) => x.actions || []).length, 1)
  }
})
test('Drive reads link metadata, screens private exports, and removes resolved assignments', async () => {
  const doc = driveItem(file, router)
  assert.equal(doc.url, link)
  assert.equal(driveItem({ ...file, title: '河川の流速 参加者リスト.xlsx' }, router), null)
  assert.equal(driveItem({ ...file, title: '河川の流速 回答データ.csv' }, router), null)
  const one = {
    id: 'task',
    createdTime: at,
    content: '1/5までに図を確認してください',
    assignedToMe: true,
    resolved: false,
  }
  assert.equal(commentItems(one, doc, router)[0].actions.length, 1)
  assert.equal(
    commentItems({ ...one, assignedToMe: false, mentionsMe: true }, doc, router)[0].actions.length,
    0,
  )
  assert.equal(commentItems({ ...one, resolved: true }, doc, router).length, 0)
  assert.equal(
    commentItems(
      { ...one, replies: [{ assignedToMe: false, assigneeEmailAddress: 'other@example.org' }] },
      doc,
      router,
    ).length,
    0,
  )
  const c = {
    async read(tool) {
      return tool === 'google_drive.search' ? { results: [file] } : { fileId: file.id, comments: [one] }
    },
  }
  const initial = await drive({ client: c, config: ns, router, at: now })
  assert.equal(initial.entries.length, 3)
  one.resolved = true
  const next = await drive({ client: c, config: ns, router, previous: initial, at: now + 1800000 })
  assert.deepEqual(next.entries, [doc])
})

function bureau() {
  const projects = folders.map((p) => ({
    ...p,
    localId: p.id,
    id: 'my-' + p.id,
    phase: '執筆',
    links: [],
    events: [],
  }))
  const library = [
    {
      id: 'local-note',
      pid: projects[0].id,
      localSeed: 'notice',
      name: '原稿',
      kind: 'mail',
      versions: [
        {
          id: 'version',
          at,
          url: googleRow.display_url,
          seedId: 'notice',
          signals: [{ kind: 'mail', title: '組版を確認する', due: '2032-01-07', until: '2032-01-08' }],
        },
      ],
    },
  ]
  projects[0].events = [{ label: '最終稿', scheduled: true, date: '2032-01-07' }]
  return { projects, library, tasks: [], notes: [], reviews: [] }
}
test('a live deadline displaces a curated date, never the source data or the user’s action history', () => {
  const data = bureau()
  const original = JSON.stringify(data)
  const received = message(
    googleRow,
    'All deadlines are 23:59 AoE\nJanuary 7, 2032: publication-ready deadline',
  )
  const items = summarize(received, [
    { folder: 'alpha', source: 'notice', date: '2032-01-07', step: 'proof' },
  ])
  const live = liveDesk(data, { items }, [], today)
  assert.equal(live.items.length, 1)
  assert.equal(live.items[0].due, '2032-01-08')
  assert.equal(live.items[0].liveTime, '20:59')
  assert.equal(live.projects[0].events.length, 1)
  assert.equal(live.projects[0].events[0].date, '2032-01-08')
  assert.equal(JSON.stringify(data), original)
  const done = takeAction(data, live.items[0], 'finish')
  const next = liveDesk(
    done,
    { items: items.map((x) => (x.day ? { ...x, day: '2032-01-10' } : x)) },
    [],
    today,
  )
  assert.equal(next.items.length, 0)
  assert.equal(done.tasks[0].due, '2032-01-08')
  assert.equal(done.tasks[0].done, true)
  assert.equal(next.projects[0].events[0].date, '2032-01-10')
  assert.equal(liveDesk(data, null, [], today).items[0].due, '2032-01-07')
})
test('shared rehearsal appears in each affected folder and only once in the joint schedule', () => {
  const data = bureau()
  const items = [
    calendarItem(shared, router, true),
    calendarItem({ ...shared, id: 'another', start: '2032-01-06', end: '2032-01-07' }, router, true),
  ]
  const live = liveDesk(data, { items }, [], today)
  assert.equal(live.inFolder.get('my-alpha').length, 2)
  assert.equal(live.inFolder.get('my-beta').length, 2)
  assert.equal(live.inFolder.get('my-gamma').length, 0)
  const schedule = orderedSchedule(scheduleOf(live.projects, today))
  assert.equal(schedule.length, 3)
  assert.equal(compactDates(schedule)[0].following.length, 1)
  const co = overviewOf(withLocal(live, data), data.projects, 'coauthor', '', '', '', today)
  assert.equal(co.dates.length, 2)
  assert.equal(co.list.length, 2)
  const lead = overviewOf(live.all, data.projects, 'lead', '', 'calendar', 'Wave', today)
  assert.equal(lead.dates.length, 2)
})
test('file URL variants are one record and new links are searchable but stay out of backups', () => {
  const d = bureau(),
    item = driveItem(file, router)
  const different = {
    ...item,
    id: itemKey('drive', 'other'),
    url: 'https://drive.google.com/file/d/zzzzzzzzzz99/view',
    title: '発表スライド.pptx',
  }
  d.library.push({
    id: 'existing',
    pid: d.projects[0].id,
    kind: 'paper',
    name: '原稿',
    versions: [{ at, url: 'https://drive.google.com/open?id=' + file.id }],
  })
  const live = liveDesk(d, { items: [item, different] }, [], today)
  const rows = shelfRecords(d.library, live, 'my-alpha')
  assert.equal(rows.length, d.library.length + 1)
  assert.equal(rows.at(-1)[autoReference], true)
  assert.equal(rows.at(-1).kind, 'slides')
  assert(!JSON.stringify(d).includes('zzzzzzzzzz99'))
})
test('moving or hiding one item does not change a cloud document', () => {
  const d = bureau(),
    item = driveItem(file, router)
  const original = JSON.stringify(item)
  const moved = changeRule(d, item.id, 'beta')
  assert.equal(liveDesk(moved, { items: [item] }, [], today).inFolder.get('my-beta').length, 1)
  const hidden = changeRule(moved, item.id, '!')
  const live = liveDesk(hidden, { items: [item] }, [], today)
  assert.equal(live.rows.length, 0)
  assert.equal(live.all.length, 1)
  assert.equal(
    liveDesk(changeRule(hidden, item.id, ''), { items: [item] }, [], today).inFolder.get('my-alpha')
      .length,
    1,
  )
  assert.equal(JSON.stringify(item), original)
})
const fake = () => ({
  async open() {},
  close() {},
  async read() {
    throw Error('No network expected')
  },
})
const testRows = {
  gmail: [message(googleRow, 'ご連絡ありがとうございます')[0]],
  drive: [driveItem(file, router)],
  calendar: [calendarItem(shared, router, true)],
  slack: slackItems(post, router, ns),
}
const coFile = {
  ...file,
  id: 'cofile123456',
  title: '沿岸の波高　共著原稿',
  url: 'https://docs.google.com/document/d/cofile123456/edit',
}
const requestWithLink = {
  ...post,
  channel: 'D1111111',
  direct: true,
  text: '1/6までに確認してください <https://drive.google.com/open?id=cofile123456&resourcekey=dropme|原稿>',
}
test('a direct review request can be routed by a known document without the paper title', () => {
  const incoming = router.withDrive([driveItem(coFile, router)])
  assert.deepEqual(slackItems(requestWithLink, router, ns), [])
  const rows = slackItems(requestWithLink, incoming, ns)
  assert.deepEqual(rows[0].targets, ['beta'])
  assert.equal(rows[0].why, '資料のリンク')
  assert.equal(rows[0].url, requestWithLink.url)
  assert.equal(rows[0].actions.length, 1)
  assert.equal(rows[1].day, '2032-01-06')
  assert(!JSON.stringify(rows).includes('dropme'))
  const team = slackItems({ ...requestWithLink, direct: false }, incoming, ns)
  assert.equal(team[0].kind, 'material')
  assert.equal(team[0].actions.length, 0)
  const snippet = '原稿を確認してください ' + coFile.url
  const mailRow = { ...googleRow, subject: '原稿のお願い', snippet }
  const head = mailHead(mailRow, incoming, me)
  assert.deepEqual(head.targets, ['beta'])
  assert.equal(mailItems(head, mailRow, snippet, incoming)[0].actions.length, 1)
  const item = calendarItem(
    { ...shared, summary: '発表前の打ち合わせ', description: coFile.url },
    incoming,
    true,
  )
  assert.deepEqual(item.targets, ['beta'])
  assert.equal(item.actions.length, 0)
  assert(!JSON.stringify(item).includes(coFile.id))
})
test('conflicting files, unknown links and unrelated domains cannot identify one author', () => {
  const incoming = router.withDrive([driveItem(coFile, router)])
  const one = (text, fields = {}) => slackItems({ ...requestWithLink, text, ...fields }, incoming, ns)
  const body = '1/6までに原稿を確認してください '
  for (const url of [
    link + ' ' + coFile.url,
    coFile.url.replace('docs.google.com', 'docs.google.com.invalid'),
    coFile.url.replace('https:', 'http:'),
    coFile.url.replace(coFile.id, coFile.id + 'a'),
    'https://example.org/?continue=' + coFile.url,
    'https://drive.google.com/drive/folders/' + coFile.id,
  ])
    assert.deepEqual(one(body + url), [])
  assert.deepEqual(one(body + link, { channel: post.channel }), [])
  assert.deepEqual(one(body + link)[0].targets, ['alpha'])
  assert.deepEqual(one('Wave2032 発表練習の資料 ' + coFile.url)[0].targets, ['alpha', 'beta'])
  assert.deepEqual(one(body + '非公開の一覧 ' + coFile.url), [])
  assert.deepEqual(one(body + '認証コード ' + coFile.url), [])
  assert.equal(
    calendarItem({ ...shared, summary: '食事の予定', description: coFile.url }, incoming),
    null,
  )
})
test('a completed Drive refresh informs the other providers and stopping it drops that index', async (t) => {
  let time = now
  const { root } = fixture(t)
  const study = createUpdates(root, {
    factory: fake,
    clock: () => time,
    async load(name, _client, config, matcher) {
      if (name === 'drive') {
        const prior = matcher.match('資料', { references: coFile.url })
        if (prior) throw Error('A renamed file would keep its previous topic')
        return { entries: [driveItem(coFile, matcher)] }
      }
      return { entries: name === 'slack' ? slackItems(requestWithLink, matcher, config) : [] }
    },
  })
  await study.refresh()
  assert.equal(study.view().sources.slack.count, 0)
  time += 1800000
  await study.refresh()
  assert.equal(study.view().sources.drive.error, '')
  assert.equal(study.view().sources.slack.count, 2)
  assert(study.control({ action: 'toggle', source: 'drive', enabled: false }))
  time += 1800000
  await study.refresh()
  assert.equal(study.view().sources.slack.count, 0)
  study.stop()
})
test('application-scoped polling respects the interval, combines simultaneous reads and recovers per service', async (t) => {
  const { root, file } = fixture(t)
  let time = now,
    opens = 0,
    calls = 0,
    failed = false
  const transport = {
    factory: () => {
      opens++
      return fake()
    },
    clock: () => time,
    async load(name) {
      calls++
      if (failed && name === 'slack') throw new ServiceError('auth')
      return { entries: testRows[name] }
    },
  }
  const study = createUpdates(root, transport)
  await Promise.all([study.refresh(), study.refresh(), study.refresh(true)])
  assert.equal(opens, 1)
  assert.equal(calls, 4)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  const before = study.view()
  assert.equal(before.busy, false)
  assert.equal(before.sources.slack.lastGood, now)
  assert.equal(JSON.stringify(before).includes('workspace'), false)
  assert.equal(JSON.stringify(before).includes(ns.google.account), false)
  time += 29 * 60000
  await study.refresh()
  assert.equal(opens, 1)
  time += 60000
  failed = true
  await study.refresh()
  const partial = study.view()
  assert.equal(opens, 2)
  assert.equal(partial.sources.slack.error, 'auth')
  assert.equal(partial.sources.slack.lastGood, now)
  assert.equal(partial.sources.gmail.lastGood, time)
  assert.equal(partial.items.length, before.items.length)
  await study.refresh()
  assert.equal(opens, 2)
  failed = false
  time += 30000
  await study.refresh(true)
  assert.equal(study.view().sources.slack.error, '')
  assert.equal(study.view().sources.slack.lastGood, time)
  study.stop()
  time += 2000000
  await study.refresh(true)
  assert.equal(opens, 3)
  const restored = createUpdates(root, transport)
  assert.deepEqual(restored.view().items, before.items)
  restored.stop()
})
test('disabling a provider erases its cache, cancels late writes and cannot call a new tool', async (t) => {
  const { root, file } = fixture(t)
  let time = now,
    finish
  const study = createUpdates(root, {
    factory: fake,
    clock: () => time,
    async load(name) {
      if (name === 'drive' && time !== now)
        await new Promise((resolve) => {
          finish = resolve
        })
      return { entries: testRows[name] }
    },
  })
  await study.refresh()
  assert.equal(study.control({ action: 'read', tool: 'other', args: {} }), false)
  assert.equal(study.control({ action: 'refresh', args: {} }), false)
  assert.equal(study.control({ action: 'toggle', source: '__proto__', enabled: false }), false)
  time += 1900000
  const pending = study.refresh()
  await new Promise((resolve) => setImmediate(resolve))
  assert(study.control({ action: 'toggle', source: 'drive', enabled: false }))
  assert.equal(study.view().sources.drive.active, false)
  assert.equal(
    study.view().items.some((r) => r.source === 'drive'),
    false,
  )
  finish()
  await pending
  assert(!JSON.parse(readFileSync(file, 'utf8')).sources.drive)
  assert(!JSON.parse(readFileSync(join(root, 'connections.json'), 'utf8')).active.drive)
  study.stop()
})
test('no setup, a foreign or insecure settings file and linked caches cannot initiate reads', async (t) => {
  const { root, file, save } = fixture(t)
  const setup = join(root, 'connections.json')
  const dangerous = () => {
    throw Error('A connector was opened')
  }
  chmodSync(setup, 0o644)
  const blocked = createUpdates(root, { factory: dangerous })
  assert.equal(blocked.view().problem, 'settings')
  chmodSync(setup, 0o600)
  symlinkSync(join(root, 'catalog.json'), file)
  assert.equal(createUpdates(root).view().problem, 'settings')
  const catalogOnDisk = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'))
  assert.deepEqual(catalogOnDisk, catalog)
  rmSync(setup)
  assert.equal(createUpdates(root).enabled, false)
  rmSync(file)
  save('connections.json', {
    ...ns,
    active: { gmail: false, drive: false, slack: false, calendar: false },
  })
  const off = createUpdates(root, { factory: dangerous })
  await off.refresh()
  assert.equal(off.view().items.length, 0)
  assert.equal(existsSync(file), false)
  off.stop()
})
test('query or account changes invalidate cached responses before any new reads', async (t) => {
  const { root, save } = fixture(t)
  const a = createUpdates(root, {
    factory: fake,
    load: async (name) => ({ entries: testRows[name] }),
  })
  await a.refresh()
  assert(a.view().items.length > 0)
  a.stop()
  save('connections.json', { ...ns, google: { account: digest('other@example.org') } })
  assert.equal(createUpdates(root).view().items.length, 0)
})

test('accepted tasks track later dates until manually changed, closed, moved or disconnected', () => {
  const data = bureau()
  const rows = message(
    googleRow,
    'All deadlines are 23:59 AoE\nJanuary 7, 2032: publication-ready deadline',
  )
  const items = summarize(rows, [
    { folder: 'alpha', source: 'notice', date: '2032-01-07', step: 'proof' },
  ])
  const first = liveDesk(data, { items }, [], today)
  const kept = takeAction(data, first.items[0], 'keep')
  assert.equal(kept.tasks[0].follow.due, '2032-01-08')
  const nextItems = items.map((r) =>
    r.day ? { ...r, day: '2032-01-15', time: '15:00', url: 'https://mail.google.com/#later' } : r,
  )
  const changed = liveDesk(kept, { items: nextItems }, [], today)
  const next = reconcileDueDates(kept, changed.rows)
  assert.equal(next.tasks[0].due, '2032-01-15')
  assert.equal(next.tasks[0].follow.time, '15:00')
  assert.equal(next.tasks[0].link, 'https://mail.google.com/#later')
  assert.equal(reconcileDueDates(next, changed.rows), next)
  for (const updates of [{ due: '2032-01-03' }, { done: true }, { pid: 'my-beta' }, { follow: false }]) {
    const revised = { ...kept, tasks: [{ ...kept.tasks[0], ...updates }] }
    assert.equal(reconcileDueDates(revised, changed.rows), revised)
  }
  assert.equal(reconcileDueDates(kept, []), kept)
  const edited = takeAction(data, { ...first.items[0], due: '2032-01-04', pinDue: true }, 'keep')
  assert.equal(reconcileDueDates(edited, changed.rows), edited)
})
test('automatic class activity and quoted older deadlines are not open work', () => {
  assert.equal(
    mailHead({ ...googleRow, subject: '河川の流速　学生採点が完了しました' }, router, me),
    null,
  )
  assert.equal(milestones('Old deadline: January 2, 2032', today, '原稿').length, 0)
})
test('a confirmed milestone no longer reserves a slot in the active calendar', () => {
  const d = bureau()
  const items = summarize(message(googleRow, 'January 7, 2032: publication-ready deadline'), [
    { folder: 'alpha', source: 'notice', date: '2032-01-07', step: 'proof' },
  ])
  const live = liveDesk(d, { items: items.map((v) => ({ ...v, superseded: true })) }, [], today)
  assert.equal(live.items.length, 0)
  assert.equal(scheduleOf(live.projects, today).length, 0)
  assert.equal(d.projects[0].events.length, 1)
  assert.equal(d.projects[0].events[0].scheduled, true)
})

test('initial history is quiet, later arrivals or rescheduled events stay new until viewed', async () => {
  const rehearsal = calendarItem(shared, router, true)
  const base = { sources: { calendar: { lastGood: 10, active: true } }, items: [rehearsal] }
  const first = changesFor(base, await revisions(base.items), {})
  assert(!first.data.items[0].fresh)
  assert(!JSON.stringify(first.seen).includes('Wave'))
  assert(!JSON.stringify(first.seen).includes('https:'))
  const next = {
    ...base,
    items: [
      { ...rehearsal, time: '16:00–17:00' },
      calendarItem({ ...shared, id: 'next' }, router, true),
    ],
  }
  const hashes = await revisions(next.items)
  const changed = changesFor(next, hashes, first.seen)
  assert.equal(changed.data.items.filter((x) => x.fresh).length, 2)
  const after = acknowledge(changed.seen, changed.data.items[0])
  const again = changesFor(next, hashes, after)
  assert.equal(again.data.items.filter((x) => x.fresh).length, 1)
  assert.equal(again.data.items[1].id, next.items[1].id)
  const off = changesFor({ sources: { calendar: { active: false } }, items: [] }, {}, again.seen)
  assert.deepEqual(off.seen, {})
})
test('a provider that is still seeding does not flag its own archive', async () => {
  const items = [driveItem(file, router)]
  const first = changesFor(
    { items, sources: { drive: { active: true, busy: true } } },
    await revisions(items),
    {},
  )
  assert.deepEqual(first.seen, {})
  assert(!first.data.items[0].fresh)
  const started = changesFor(
    { items, sources: { drive: { active: true, lastGood: 1 } } },
    await revisions(items),
    first.seen,
  )
  assert(!started.data.items[0].fresh)
})
