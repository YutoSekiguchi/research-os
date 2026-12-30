import { extract, relativeDay, validDay } from '../src/intake.js'
import { clean, link, compact, dayInJapan, itemKey, datesOf, suspicious } from './route.js'
import { ServiceError } from './connector.js'
const research =
  /投稿|研究|発表|採択|著者|確認依頼|査読|原稿|論文|抄録|スライド|図表|締め?切|予稿|校正|実験|題目|修正|打ち合わせ|発表練習|最終版|カメラレディ|参考文献|レビュー|進捗|執筆|修論|講演|査読|TAPS|ACM|proof|publication|paper|submission|manuscript|rebuttal|registration|camera.ready|supplement|conference|workshop|revision|handwriting|presentation|article|deadline/i
const material =
  /発表練習(?:資料|.*スライド)|発表資料|スライド|論文|原稿|校正|タイトルとアブスト|査読|打ち合わせ資料|議事録|資料|台本|修正版|提出版|論文誌|執筆|予稿|付録|実験計画|paper|manuscript|proof|submission|\.pdf|\.pptx|\.docx/i
const skipBody =
  /out of (?:the )?office|automatic reply|automatische antwort|自動返信|不在通知|delivery status notification|undeliverable|newsletter|call for (?:papers|participation)|special offer|転送メール|^\s*(?:Fwd|転送):|アンケート.{0,12}回答依頼/i
const inform =
  /^\s*(?:共有(?:です|します)|参考まで|お知らせ|報告です|ありがとうございました)|(?:登録|提出|送信|確認|対応|支払い|承認|入稿|送付|アップロード|チェック)(?:は|が|を)?(?:済|完了|しまし|できまし)|no action (?:is )?(?:necessary|required)|has been submitted|submission made to|submission received|you have made submission|thank you for submitting/i
const request =
  /お願い(?:致|いた|し)|して(?:ください|下さい|いただ|下さいませんか|ほしい|頂)|もらえますか|までに|please (?:upload|review|check|confirm|submit|respond|revise|provide|complete|register)|you (?:must|need to)|action required|\[ \]|要対応/i
const fileType =
  /\.pptx?$|\.key$|\.pdf$|\.docx?$|\.xlsx?$|発表|著者|スライド|執筆|論文|原稿|会議|実験|読書|資料|関連研究|調査|分析|予稿|議事録|企画|\.md$|MTG|^proj[_-]|^slides/i
const original = (x) =>
  String(x || '')
    .replace(/\r/g, '')
    .split(/\n(?:On .+wrote:|> |---+(?:\s*(?:Original|Forwarded)|\s*転送)|差出人[:：]|From:\s*\S+@)/i)[0]
const normalizeSubject = (s) =>
  clean(s, 142).replace(/^(?:(?:Re|Fwd?|転送|返信)(?:\[\d+\])?\s*[:：]\s*)+/i, '')
const dayPlus = (base, n) => dayInJapan(base + 'T00:00:00+09:00', n)
const mailKind = (source) => (source === 'gmail' ? 'mail' : source)
const monthList = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
export function deadlineClock(text, base) {
  const value = String(text)
    .normalize('NFKC')
    .replace(/(?:正午|\bnoon\b)/gi, '12:00')
    .replace(/(午前|午後)?(\d{1,2})時(?:([0-5]?\d)分|(半))?(?!間)/g, (s, ampm, h, m, half) => {
      const hour = ampm ? (Number(h) % 12) + (ampm === '午後' ? 12 : 0) : Number(h)
      return hour + ':' + (half ? '30' : String(m || '0').padStart(2, '0'))
    })
  const english = value.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?\b/i,
  )
  const day = english
    ? relativeDay(
        (english[3] ? english[3] + '/' : '') +
          (monthList.indexOf(english[1].slice(0, 3).toLowerCase()) + 1) +
          '/' +
          Number(english[2]),
        base,
      )
    : relativeDay(value, base)
  if (!validDay(day)) return null
  const numeric = value.match(/(?:^|[^\d])([01]?\d|2[0-3])\s*[:時]\s*([0-5]\d)\s*(a\.?m\.?|p\.?m\.?)?/i)
  const aoe = /(?:\bAoE\b|anywhere on earth)/i.test(value)
  const zone = aoe
    ? 'AoE'
    : value.match(/\b(JST|UTC|GMT|PDT|PST|EDT|EST|CET|CEST|ET|PT)\b/i)?.[1]?.toUpperCase() || ''
  let time = ''
  if (numeric) {
    let h = Number(numeric[1])
    if (numeric[3]) h = (h % 12) + (/^p/i.test(numeric[3]) ? 12 : 0)
    time = String(h).padStart(2, '0') + ':' + numeric[2]
  }
  const offset = {
    AoE: -12,
    JST: 9,
    UTC: 0,
    GMT: 0,
    PDT: -7,
    PST: -8,
    EDT: -4,
    EST: -5,
    CET: 1,
    CEST: 2,
  }[zone]
  if (!time || offset === undefined) {
    return { day, time: [time, zone].filter(Boolean).join(' '), originalDate: day }
  }
  const utc = Date.parse(day + 'T' + time + ':00Z') - offset * 3600000
  const jst = new Date(utc + 9 * 3600000).toISOString()
  return {
    day: jst.slice(0, 10),
    time: jst.slice(11, 16),
    originalDate: day,
    originClock: zone === 'JST' ? '' : day.slice(5).replace('-', '/') + ' ' + time + ' ' + zone,
  }
}
const dueLabels = [
  ['rights', /erights|copyright form|publication rights/i, '著作権手続き'],
  ['proof', /publication.ready|taps.approved|camera.ready|最終(?:原稿|版)/i, '最終原稿の提出'],
  ['source', /\btaps\b|source file upload/i, '組版用ファイルの提出'],
  ['video', /video|動画/i, '発表動画の提出'],
  ['registration', /registration|register |参加登録/i, '参加登録'],
  ['slides', /slides|スライド/i, '発表スライドの提出'],
  ['review', /review|査読/i, '査読回答'],
  ['paper', /submission|manuscript|原稿|論文/i, '原稿の提出'],
]
const stepOf = (text) => dueLabels.find(([, test]) => test.test(text))
const fullClock = (body) =>
  body.match(
    /(?:all (?:times?|dates?) (?:are |at )?|deadlines? (?:are |at )?)(\d{1,2}:\d{2}\s*(?:Anywhere on Earth|AoE|UTC|JST|GMT))/i,
  )?.[1] || ''
export function milestones(body, anchor, context) {
  const results = []
  const all = fullClock(body)
  for (const line of body
    .normalize('NFKC')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (
      !/(?:deadline|due (?:on|by|at)|締[め切]|〆切|必着|提出期限|登録期限|締め切り|締切日|までに(?:提出|アップロード|修正|提出|送付))/i.test(
        line,
      ) ||
      /already|old deadline|従来|変更前|no longer|postponed from|^>|不要/i.test(line)
    )
      continue
    const section = line.replace(/^.*(?:変更後|延長後|extended to|new deadline(?: is)?)[:： ]*/i, '')
    const date = deadlineClock(section + (!/\d{1,2}:\d\d/.test(section) && all ? ' ' + all : ''), anchor)
    if (!date || date.day < dayPlus(anchor, -3) || date.day > dayPlus(anchor, 365)) continue
    const label =
      stepOf(section.split(/(?:deadline|締[め切]|〆切)/i)[0]) ||
      stepOf(section) ||
      stepOf(line) ||
      stepOf(context)
    if (!label) continue
    const [step, , title] = label
    if (results.find((x) => x.step === step && x.day === date.day)) continue
    results.push({
      ...date,
      title,
      step,
      optional: /optional|任意|希望者/i.test(
        section.split(/including|(?:含む|含めて).*(?:オプション|任意)/i)[0],
      ),
      detail: clean(section.split(' (The corresponding')[0], 143),
    })
    if (results.length >= 12) break
  }
  return results
}
export function mailBody(payload) {
  const parts = []
  function walk(p) {
    if (!p || p.filename || parts.length > 16) return
    if (p.mime_type === 'text/plain' || p.mime_type === 'text/html') {
      const data =
        p.body?.content ??
        (p.body?.base64_url_content
          ? Buffer.from(p.body.base64_url_content, 'base64url').toString('utf8')
          : '')
      parts.push({ html: p.mime_type === 'text/html', text: String(data).slice(0, 55000) })
    } else for (const child of p.parts || []) walk(child)
  }
  walk(payload)
  const one = parts.find((x) => !x.html && x.text.trim()) || parts[0]
  if (!one) return ''
  if (!one.html) return original(one.text)
  return original(
    one.text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/?(?:p|li|br|div|h[1-6]|tr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&(?:nbsp|#160);/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"'),
  )
}
function signals(body, source, at, key, scope, knownDocument = false) {
  if (!scope || skipBody.test(body.slice(0, 150))) return []
  const rows = body
    .split('\n')
    .filter(
      (r) =>
        !suspicious(r) &&
        !inform.test(r) &&
        !/^>/.test(r) &&
        request.test(r) &&
        (research.test(r) || (knownDocument && /確認|修正|チェック|review|check|revise/i.test(r))) &&
        !/(?:必要ありません|不要|対応済|既に提出|中止|キャンセル|no action|if (?:you wish|applicable)|optional|ignore (?:this|if))/i.test(
          r,
        ),
    )
  const output = []
  for (const line of rows) {
    const anchor = dayInJapan(at)
    const found = extract(line, { kind: mailKind(source), anchor, limit: 3 })
    if (
      !found.length &&
      line.length < 180 &&
      /(?:原稿|発表|資料|論文|実験|ポスター|修正|スライド|提出|著者|manuscript|slides|paper|review)/i.test(
        line,
      ) &&
      /(?:確認|修正|送付|作成|共有|回答|提出|対応|コメント|チェック).{0,10}お願い|please (?:upload|review|check|confirm|submit|revise|complete|send)/i.test(
        line,
      )
    )
      found.push({ title: line })
    for (const row of found) {
      const title = clean(row.title, 126)
      if (
        !title ||
        title.length < 5 ||
        !/資料|投稿|論文|発表|スライド|回答|実験|提出|確認|作成|原稿|校正|公開|修正|締切|査読|チェック|review|paper|manuscript|submit|camera.ready|presentation|deadline|upload|slides|register/i.test(
          title,
        ) ||
        /^(?:ご?確認|お願いします|よろしく|ありがとう|承知し|失礼します)[.。!！\s]*$/.test(title) ||
        suspicious(title)
      )
        continue
      const dueClock = /(?:まで|中に|期限|締め?切|必着|\bby\b|deadline|\bdue\b)/i.test(line)
        ? deadlineClock(line, anchor)
        : null
      const due = dueClock?.day || row.due || ''
      if (due && (due < dayPlus(anchor, -1) || due > dayPlus(anchor, 365))) continue
      const id = itemKey('ask', key, compact(title))
      if (output.some((x) => x.key === id)) continue
      output.push({
        key: id,
        title,
        due,
        time: dueClock?.time || '',
        originClock: dueClock?.originClock || '',
        until: due || dayPlus(anchor, 21),
        evidence: clean(row.evidence || row.title, 155),
      })
      if (output.length >= 3) return output
    }
  }
  return output
}
function taskDeadlines(entry) {
  const { id, source, targets, at, url, actions } = entry
  return actions
    .filter((task) => task.due)
    .map((task) => ({
      id: itemKey('due', task.key),
      parent: id,
      source,
      targets,
      kind: 'deadline',
      title: task.title,
      at,
      url,
      day: task.due,
      time: task.time,
      originClock: task.originClock,
      tag: '依頼の期限',
      why: '自分宛ての依頼',
    }))
}

export function mailHead(row, router, me) {
  const title = normalizeSubject(row.subject)
  const snippet = clean(row.snippet, 340)
  const at = datesOf(row.email_ts),
    url = link(row.display_url, ['mail.google.com'])
  if (
    !title ||
    !url ||
    !at ||
    /学生採点が完了|採点結果のお知らせ|課題提出のお知らせ|提出者一覧|採点待ち一覧|投票のお願い|投票締切|会場アンケート|参加者向けアンケート|懇親会|食事会|忘年会|旅費精算|メルマガ|メールマガジン|自動転送|参加者アンケート|宿泊|ホテル|\bnewsletter\b/i.test(
      title,
    ) ||
    skipBody.test(title) ||
    suspicious(title) ||
    !row.id
  )
    return null
  const dest = router.match(title + ' ' + snippet, { url, references: row.snippet })
  if (!dest) return null
  const labels = Array.isArray(row.labels) ? row.labels : []
  const matchesAddress = (t) =>
    String(t || '')
      .toLowerCase()
      .split(/[\s<>,;"()]+/)
      .includes(me.toLowerCase())
  const self = labels.includes('SENT') || matchesAddress(row.from_)
  const to = (row.to || []).some(matchesAddress)
  const attachments = (row.attachments || [])
    .map((x) => clean(x.filename || x.name, 104))
    .filter((x) => fileType.test(x) && !suspicious(x) && router.allowed(x))
    .slice(0, 3)
  const id = itemKey('gmail', row.id)
  return {
    id,
    ...dest,
    source: 'gmail',
    kind: attachments.length ? 'material' : 'message',
    at,
    url,
    title,
    ...(attachments.length ? { detail: attachments.join('、') } : {}),
    thread: itemKey('thread', row.thread_id || row.id),
    self,
    to,
  }
}
export function mailItems(head, row, text, router) {
  const { self, to, ...entry } = head
  const { id, at, title } = entry
  const body = original(text || row.snippet || '').slice(0, 42000)
  if (!router.allowed(body)) return []
  const source = 'gmail',
    anchor = dayInJapan(at)
  if (entry.targets.length > 1) {
    const precise = router.match(title + ' ' + body.slice(0, 900))
    if (
      precise?.targets.length === 1 &&
      entry.targets.includes(precise.targets[0]) &&
      precise.why === '発表先と投稿番号'
    ) {
      delete entry.shared
      Object.assign(entry, precise)
    }
  }

  const received = inform.test(title + ' ' + body.slice(0, 270))
  const one = entry.targets.length === 1
  const assigned =
    one &&
    !self &&
    to &&
    (router.roles.get(entry.targets[0]) !== '共著' ||
      (row.to?.length === 1 &&
        (row.cc || []).length === 0 &&
        request.test(body) &&
        !/(?:dear (?:author|all)|著者各位|皆さま|皆様|一斉送信|no-?reply|notification)/i.test(
          String(row.from_) + ' ' + body.slice(0, 140),
        )))
  const steps = self ? [] : milestones(body, anchor, title)
  const approvals = []
  if (
    received &&
    /submitted|submission|Thank you for submitting|提出完了|提出しました/i.test(
      title + ' ' + body.slice(0, 260),
    )
  )
    approvals.push('submission')
  if (
    /proofs.*available|proofs?.*ready|TAPS.*(?:received|success)|paper.*processed|Confirmation of your paper.s submission to the ACM Pub Mgt Sys/i.test(
      title,
    )
  )
    approvals.push('source', 'rights')
  if (
    /eRights|copyright|rights form/i.test(title) &&
    /completed|received|thank you/i.test(title + ' ' + body.slice(0, 130))
  )
    approvals.push('rights')
  if (/registration (?:confirmation|receipt)|参加登録完了|successfully registered/i.test(title))
    approvals.push('registration')
  if (/final version|publication.ready|camera.ready/i.test(title) && received) approvals.push('proof')
  const actions =
    assigned &&
    !received &&
    !steps.length &&
    !/confirmation|registration|eRights|copyright|paper processing|proofs|TAPS/i.test(title)
      ? signals(body, source, at, id, true, entry.why === '資料のリンク')
      : []
  const result = [
    {
      ...entry,
      actions,
      approval: approvals,
      tag: self
        ? '送信済み'
        : received
          ? '受領通知'
          : approvals.length
            ? '手続きの更新'
            : entry.kind === 'material'
              ? '添付資料'
              : '連絡',
    },
  ]
  result.push(...taskDeadlines(result[0]))
  for (const m of steps) {
    const { step, optional, ...fields } = m
    const mid = itemKey('due', entry.targets, step)
    const create = assigned && !optional && !received
    result.push({
      id: mid,
      parent: entry.id,
      source,
      kind: 'deadline',
      ...fields,
      at,
      targets: entry.targets,
      shared: entry.shared,
      url: entry.url,
      why: 'メールに記載された期限',
      step,
      optional,
      tag: optional ? '任意' : '締切',
      actions: create
        ? [
            {
              title: m.title + 'を確認する',
              due: m.day,
              until: m.day,
              key: mid,
              evidence: m.detail,
            },
          ]
        : [],
    })
  }
  return result
}
export function driveItem(file, router, context) {
  const title = clean(file.title || file.name, 164)
  const url = link(file.url || file.display_url, ['docs.google.com', 'drive.google.com'])
  const at = datesOf(file.updated_at || file.modified_time || file.created_at)
  if (
    !file.id ||
    !title ||
    !url ||
    !at ||
    /写真$|参加登録と支払い|参加のしおり|nametag.template|^名札|ダウンロード一覧/i.test(title) ||
    suspicious(title) ||
    /(?:File responses|アンケート.{0,15}回答|回答一覧|回答データ|被験者|参加者リスト|名簿|成績表|出席簿|同意書|謝金|個票)|\.(?:keychain|env|pem|zip|csv|tsv|mp4|wav|mov)$/i.test(
      title,
    ) ||
    /\.form$/.test(file.mime_type)
  )
    return null
  const dest = router.match(title, { url, context })
  if (!dest) return null
  const mime = file.mime_type || ''
  const tag =
    file.file_or_folder === 'folder'
      ? 'フォルダ'
      : /presentation|powerpoint/.test(mime) || /\.pptx?$/i.test(title)
        ? 'スライド'
        : /pdf/.test(mime)
          ? 'PDF'
          : /spreadsheet/.test(mime)
            ? 'スプレッドシート'
            : /document/.test(mime)
              ? '文書'
              : '資料'
  return {
    id: itemKey('drive', file.id),
    ...dest,
    source: 'drive',
    kind: 'material',
    title,
    url,
    at,
    tag,
  }
}
export function calendarItem(row, router, shared = false) {
  const title = clean(row.summary, 128)
  const url = link(row.url || row.display_url, ['calendar.google.com', 'www.google.com'])
  if (
    !row.id ||
    !title ||
    !url ||
    row.status === 'cancelled' ||
    row.my_response_status === 'declined' ||
    suspicious(title) ||
    (row.visibility === 'private' && shared)
  )
    return null
  const dateOnly = validDay(row.start)
  const eventTime = (date) => datesOf(validDay(date) ? date + 'T00:00:00+09:00' : date)
  const start = eventTime(row.start)
  if (!start) return null
  const context = title + ' ' + clean(row.description, 290)
  const dest =
    router.match(title, { url }) ||
    router.match(context, { url, references: research.test(context) ? row.description : '' })
  if (!dest) return null
  const day = dayInJapan(start)
  const timeAt = (x) => new Date(Date.parse(x) + 9 * 3600000).toISOString().slice(11, 16)
  const time = timeAt(start)
  const end = eventTime(row.end)
  const allDay = dateOnly || ((!end || timeAt(end) === '00:00') && time === '00:00')
  const endDay = end && end > start ? dayInJapan(end, allDay ? -1 : 0) : day
  const deadline = /〆切|締[め切]|提出日|提出期限|締日|deadline|due by|submission date/i.test(title)
  const display = allDay
    ? '終日'
    : time +
      (end ? (endDay === day ? '–' : '–' + endDay.slice(5).replace('-', '/') + ' ') + timeAt(end) : '')
  const id = itemKey(
    'calendar',
    row.i_cal_uid || row.id,
    row.original_start_time || (row.recurring_event_id && row.id) || '',
  )
  const personal = !shared && dest.targets.length === 1 && router.roles.get(dest.targets[0]) !== '共著'
  const actions =
    personal && deadline
      ? [
          {
            title: '期限を確認　' + title,
            due: day,
            until: day,
            key: id,
            evidence: clean(title + ' ' + display),
          },
        ]
      : []
  return {
    id,
    ...dest,
    source: 'calendar',
    kind: deadline ? 'deadline' : 'event',
    title,
    url,
    at: datesOf(row.updated) || start,
    day,
    endDay,
    time: display,
    tag: deadline ? '締切' : shared ? '共有予定' : '予定',
    actions,
  }
}
export function slackRows(data) {
  if (typeof data?.results !== 'string') throw new ServiceError('format')
  let results = data.results.split(/(?:^|\n)### Result \d+ of \d+\s*\n/).slice(1)
  if (!results.length && /(?:^|\n)### Result|Messages \([1-9]/.test(data.results))
    throw new ServiceError('format')
  return results
    .map((block) => {
      const channel = block.match(/^Channel: (.+?) \(ID: ([A-Z0-9]+)\)/m)
      const who = block.match(/^From: [^\n]*\(ID: ([A-Z0-9]+)\)/m)
      const stamp = block.match(/^Message_ts: ([0-9.]+)/m)?.[1]
      const raw = block.split(/\nText:\s*\n/)[1] || ''
      const text = raw
        .split(/\r?\n/)
        .filter((s) => /^>/.test(s))
        .map((s) => s.slice(1).trim())
        .join('\n')
      const url = link(block.match(/^Permalink: \[link\]\((https:\/\/[^)]+)\)/m)?.[1], ['slack.com'])
      if (!channel || !who || !url || !stamp || !text || !Number.isFinite(+stamp)) return null
      return {
        channel: channel[2],
        direct: channel[1] === 'DM',
        who: who[1],
        stamp,
        text,
        url,
        at: new Date(Number(stamp) * 1000).toISOString(),
      }
    })
    .filter(Boolean)
}
export function slackItems(row, router, settings) {
  const { text, url, who, channel, stamp, at } = row
  const assigned = settings.slack.routes?.[channel]
  let context = assigned?.targets || []
  const visible = text
    .replace(/<https?:\/\/[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .trim()
  if (
    !url ||
    !at ||
    !router.allowed(visible) ||
    suspicious(visible) ||
    /新年会|打ち上げ|忘年会|出欠調整|領収書|払い戻し|パーティ|航空券|予約サイト|飲み会|二次会|飲食店|ホテル|立替|精算|領収証|集合場所|バイト代|交通費|レンタカー|後泊|前泊/.test(
      visible,
    )
  )
    return []
  const hasDocument =
    /https:\/\/(?:docs|drive)\.google\.com\/|https:\/\/[^/ >]+\/[^> ]*\.(?:pdf|pptx|docx)\b/i.test(text)
  if (!research.test(visible) && !hasDocument && !material.test(visible)) return []
  if (
    context.length &&
    !hasDocument &&
    !/論文|原稿|発表練習|投稿|校正|スライド|査読|執筆|予稿|タイトル|図表|提出|締[切め]|研究会|原案|実験計画|資料|発表資料/.test(
      visible,
    ) &&
    !router.match(visible)
  )
    return []
  if (
    !hasDocument &&
    /castです|練習のリンクです|予定ですが|のみで参加|受け付け|ご飯|懇親会|欠席|変更点なし|参加は難し|遅れ(?:ます|そう)|遅刻|欠席|オンラインで参加|キャンセルしました|聞けなくて|聞くだけ|参加できません|すみません.{0,14}参加|@channel.{0,20}出欠|^.{0,15}お疲れ様でした[。！!]*$/i.test(
      visible,
    )
  )
    return []
  if (context.length > 1 && !/発表練習|開催日|プログラム|参加登録|予稿集|提出期限/.test(visible))
    context = []
  const dest = router.match(visible || '資料', {
    url,
    context,
    label: assigned?.label,
    references: text,
  })
  if (!dest) return []
  const self = who === settings.slack.user
  const mentions = Array.from(text.matchAll(/<@([A-Z0-9]+)(?:\|[^>]+)?>/g), (m) => m[1])
  const mine = !self && (mentions.includes(settings.slack.user) || (!mentions.length && row.direct))
  const one = dest.targets.length === 1
  const specific = mine && one && !mentions.some((x) => x !== settings.slack.user)
  const id = itemKey('slack', channel, stamp)
  const page = visible.match(/:page_facing_up:\s*(.+)/)?.[1]
  const pieces = visible
    .split('\n')
    .map((s) => clean(s, 158))
    .filter(
      (s) =>
        s.length > 5 &&
        !/^(?:お疲れ|いつも|すみません|こんばんは|ご確認ありがとうございます|お世話|よろしくお願い)/.test(
          s,
        ),
    )
  const detail = clean(
    page || pieces.find((s) => research.test(s) || material.test(s)) || pieces[0] || '',
  )
  if (!detail && !hasDocument) return []
  const isFile =
    hasDocument ||
    !!page ||
    (/https:\/\//.test(text) && !!material.test(visible) && !/cast\.|zoom\.us/i.test(text))
  const title = detail.replace(/^\x60+/, '').trim() || '共有された研究資料'
  const actions = signals(visible, 'slack', at, id, specific && !page, dest.why === '資料のリンク')
  const out = [
    {
      id,
      source: 'slack',
      ...dest,
      kind: isFile ? 'material' : 'message',
      title,
      at,
      url,
      actions,
      tag: page ? '共有原稿' : isFile ? '共有資料' : mine ? '自分宛て' : self ? '自分の投稿' : '連絡',
    },
  ]
  out.push(...taskDeadlines(out[0]))
  if (!actions.length && !self && !inform.test(visible)) {
    for (const milestone of milestones(visible, dayInJapan(at), title)) {
      if (!/締.?切|期限|必着|deadline/i.test(milestone.detail)) continue
      out.push({
        id: itemKey('due', id, milestone.step),
        parent: id,
        source: 'slack',
        ...dest,
        ...milestone,
        kind: 'deadline',
        at,
        url,
        tag: milestone.optional ? '任意' : '共有締切',
      })
    }
  }
  return out
}

export function commentItems(comment, doc, router) {
  if (!comment?.id || comment.deleted || comment.resolved || doc.targets.length !== 1) return []
  const replies = (comment.replies || []).filter((x) => !x.deleted)
  const status = replies.filter((x) => x.action === 'resolve' || x.action === 'reopen').at(-1)
  if (status?.action === 'resolve') return []
  // A later assignment wins. A mention alone is never treated as assignment.
  const parts = [comment, ...replies]
  const latest = parts.filter((x) => x.assignedToMe != null || x.assigneeEmailAddress).at(-1)
  const assigned = latest?.assignedToMe === true
  const message = assigned ? latest : parts.filter((x) => x.mentionsMe && x.author?.me !== true).at(-1)
  if (!message) return []
  const text = String(message.content || comment.content || '')
  if (suspicious(text) || !router.allowed(text)) return []
  const detail = clean(text, 142)
  const at = datesOf(message.createdTime || message.modifiedTime || comment.createdTime)
  if (!at || !detail) return []
  const id = itemKey('drive', doc.id, comment.id)
  let deadline = null
  if (assigned && /まで|期限|必着|締め?切|deadline|\bby\b/i.test(text)) {
    const d = deadlineClock(text, dayInJapan(at))
    if (d && d.day >= dayInJapan(at, -1) && d.day <= dayInJapan(at, 365)) deadline = d
  }
  const row = {
    id,
    source: 'drive',
    targets: doc.targets,
    kind: 'message',
    at,
    url: doc.url,
    title: doc.title + '　' + detail.slice(0, 68),
    tag: assigned ? '自分に割り当て' : '自分への言及',
    why: 'Driveの未解決コメント',
    detail,
    actions: assigned
      ? [
          {
            key: id,
            title: 'コメントに対応　' + detail.slice(0, 82),
            due: deadline?.day || '',
            time: deadline?.time || '',
            originClock: deadline?.originClock || '',
            until: '',
            evidence: doc.title,
          },
        ]
      : [],
  }
  return [row, ...taskDeadlines(row)]
}
