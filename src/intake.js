// A suggestion describes work. It never sends, uploads or executes anything.
import { localDay, safeURL, uid } from './data.js'
export const sourceLabel = {
  slip: 'メモ',
  link: 'リンク',
  data: 'データ',
  paper: '原稿',
  slides: 'スライド',
  note: '作業ログ',
  writing: '作業机',
  review: '査読',
  file: '資料',
  checkpoint: '目標',
  plan: '作業の目安',
  proposal: '研究案',
  calendar: '予定',
  github: 'GitHub',
  code: 'コード',
  slack: 'Slack',
  mail: 'メール',
  task: 'タスク',
  drive: 'Drive',
  radar: 'Paper Radar',
  checker: 'Paper Checker',
  replay: 'Replay',
  coach: '発表練習',
  dock: 'Project Dock',
}
export const tidy = (s) =>
  String(s || '')
    .trim()
    .replace(/\s+/gu, ' ')
export const norm = (s) =>
  tidy(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s。、,.!！?？・「」"'【】［］\[\]]/g, '')
export const plain = (s) =>
  tidy(s)
    .replace(/^[-*•・]\s*/, '')
    .slice(0, 210)
export function validDay(s) {
  if (typeof s !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s)) return false
  const t = Date.parse(s + 'T12:00:00Z')
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s
}
const shift = (anchor, n) => localDay(n, new Date(anchor + 'T12:00:00'))
export function relativeDay(value, anchor = localDay()) {
  if (!validDay(anchor)) return ''
  const clean = String(value || '')
    .normalize('NFKC')
    .replace(/\b(20\d\d)\.(\d{1,2})\.(\d{1,2})\b/g, '$1/$2/$3')
    .replace(
      /(?:図|表|式|問|ページ|スライド|[Pp]p?\.|[Ff]ig\.?|[Tt]able)\s*\d{1,3}\s*[-/]\s*\d{1,3}(?!\d)/g,
      ' ',
    )
    .replace(
      /\d{1,3}\s*[-/]\s*\d{1,3}\s*(?:ページ|頁|試行|回|件|人|名|個|本|行|列|節|章|枚|問|点|%|分|秒|歳|px|mm|cm|ms|pt)/gi,
      ' ',
    )
  const matches = Array.from(
    clean.matchAll(
      /(?<![\d./-])(?:(20\d\d)\s*[年/.-]\s*)?(\d{1,2})\s*[月/-]\s*(\d{1,2})(?:日)?(?![\d/])/g,
    ),
  )
  const anchored = matches.find((m) =>
    /^\s*(?:[（(][^()（）]{1,4}[）)]\s*)?(?:まで|〆|締.?切|必着|中に|が期限|提出)/.test(
      clean.slice(m.index + m[0].length),
    ),
  )
  const t =
    anchored ||
    (!/(?:明後日|あさって|明日|あした|今日|本日|来週[月火水木金土日]曜?)\s*(?:まで|中に|が期限|提出)/.test(
      clean,
    ) &&
      matches[0])
  if (t) {
    let y = +(t[1] || anchor.slice(0, 4))
    const day = (yr) => [yr, String(+t[2]).padStart(2, '0'), String(+t[3]).padStart(2, '0')].join('-')
    if (!t[1] && Number(anchor.slice(5, 7)) >= 10 && Number(t[2]) <= 3) y++
    if (!t[1] && Number(anchor.slice(5, 7)) <= 2 && Number(t[2]) >= 11) y--
    return validDay(day(y)) ? day(y) : ''
  }
  for (const [token, n] of [
    ['明後日', 2],
    ['あさって', 2],
    ['明日', 1],
    ['あした', 1],
    ['今日', 0],
    ['本日', 0],
    ['今晩', 0],
    ['tomorrow', 1],
    ['today', 0],
  ]) {
    if (clean.toLowerCase().includes(token)) return shift(anchor, n)
  }
  const monthEnd = clean.match(/(?<!\d)(?:(20\d\d)年)?(\d{1,2})月末/)
  if (monthEnd) {
    const m = Number(monthEnd[2])
    if (m < 1 || m > 12) return ''
    const a = Number(anchor.slice(5, 7))
    const y = Number(monthEnd[1] || anchor.slice(0, 4)) + (!monthEnd[1] && a >= 10 && m <= 3 ? 1 : 0)
    return localDay(0, new Date(y, m, 0, 12))
  }
  const month = clean.match(/(再来月|来月|今月)(?:の)?\s*(末|\d{1,2}日)/)
  if (month || /(?:^|[、\sはがを])月末まで/u.test(clean)) {
    const date = new Date(anchor + 'T12:00')
    const offset = month?.[1] === '再来月' ? 2 : month?.[1] === '来月' ? 1 : 0
    const n = month?.[2] && month[2] !== '末' ? parseInt(month[2], 10) : 0
    if (!n && month && month[2] !== '末') return ''
    date.setMonth(date.getMonth() + offset + (!n ? 1 : 0), n)
    return !n || date.getDate() === n ? localDay(0, date) : ''
  }
  const wd =
    clean.match(
      /(再来週|来週|今週|次の)(?:の)?\s*([月火水木金土日])(?:曜日?|(?=まで|中に|に提出|の[朝昼夜]))/,
    ) ||
    clean.match(/()([月火水木金土日])曜日?/) ||
    clean.match(/(?:^|[、,\sはがを])()([月火水木金土])(?=まで|中に|に提出|の[朝昼夜])/)
  const dayMon = (new Date(anchor + 'T12:00').getDay() + 6) % 7
  if (wd) {
    const wanted = '月火水木金土日'.indexOf(wd[2])
    const n =
      wd[1] === '来週'
        ? 7
        : wd[1] === '再来週'
          ? 14
          : wd[1] === '今週'
            ? 0
            : wanted < dayMon || (wanted === dayMon && wd[1] === '次の')
              ? 7
              : 0
    return shift(anchor, n + wanted - dayMon)
  }
  return ''
}
const question =
  /[?？]|ですか[。！]?($|\s)|でしょうか|かどうか|未確定|未定|調整中|要相談|仮予定|締.?切候補/
const complete =
  /^(\s*(?:[-*+]\s*)?\[[xX✓]\]|(?:完了|対応済|済み|送付済|解決済|取消し|無効|キャンセル)[\s:：　]+)/u
const reported =
  /(?:終わりました|済ませた|済みです|完了しました|やらなくていい|対応不要|する必要はない|しなくてよい|しなくていい|は不要|対応しました|解決した|提出しました|に変更した|を反映した|付けた|提出済み?|実施済み?|確認済み?|修正済み?|が完了した|を送った|提出した|修正しました|を確認した|しました|いたしました|しないでください|しないこと|取り消し|作業不要|no action (?:is )?required|already (?:done|submitted)|has been submitted)[.!。！\s]*$/iu
const verbs =
  /確認|作成|送付|発送|共有|依頼|回答|返信|追加|修正|読む|読み|見直|反映|再計算|準備|分析|手直し|練習|実験|提出|連絡|比較|整理|照合|予約|登録|追記|更新|記入|アップロード|調べ|リハーサル|リハを|差し替|集計|考察|書き|書く|測定|報告|直す|揃え|そろえ|まとめ|検討|消す|探す|作る|直し|進める|見せる|試す|する|やる|締.?切|〆|\b(?:submit|review|write|replace|edit|share|prepare|email|reply|update|revise|fix|schedule|send|check|proofs?|add|read|complete|register|due|deadline)\b/iu
const ask =
  /(?:ください|欲しい|ほしい|頼む|お願いします|お願いできますか|お願いできる|必要がある|しておく|しなきゃ|やらなきゃ|してもらえ|していただ|して頂|要対応|要確認|を忘れずに|忘れない|\b(?:please|need to|must|could you|can you|action required|due by)\b)/i
const cue =
  /^(?:[▶→▷]\s*|(?:[-*+•・]\s*)?(?:\[\s?\]\s*|(?:\b(?:todo|fixme|xxx|action(?: item)?|next)\b|次にやること|次回の作業|次の作業|次は|次に|次回(?:は|(?!まで))|要修正|宿題|未対応|やること|課題|要確認|残り|要対応|追記予定|メモ)[\s:：、,。・→-]*))/i
const dueCue =
  /(締.?切|期限|まで(?:に|で)?|〆|必着|中に|当日|提出日|deadline|\bdue\b|\bby\b|に(?:提出|出す|共有|送る|報告))/iu
const minutesFor = (s) =>
  Math.min(
    360,
    Math.max(
      1,
      Number(s.match(/(\d{1,3})\s*(?:分間?|mins?\b)/i)?.[1]) ||
        (/確認|返信|連絡|共有|\bcheck\b/i.test(s)
          ? 10
          : /分析|執筆|再計算|検証|実験を|再現/.test(s)
            ? 45
            : 25),
    ),
  )
function makeTitle(s) {
  const cleaned = plain(s)
    .replace(/^(?:次は|続きは)[、, ]*/, '')
    .replace(/[。！!]+$/, '')
  return cleaned
    .replace(/してください$/, 'する')
    .replace(/してもらえますか[?？]?$/, 'する')
    .replace(/してほしい$/, 'する')
    .replace(/して下さい$/, 'する')
    .replace(/をお願いします$/, '')
    .replace(/お願い(?:します|致します)$/, '')
    .replace(/^[:：、・\s]+|[:：、・\s]+$/g, '')
    .trim()
}

export function extract(
  text,
  {
    kind = 'slip',
    anchor = localDay(),
    limit = 18,
    reference = ['paper', 'slides', 'data'].includes(kind),
  } = {},
) {
  const found = [],
    seen = new Set()
  if (!text) return found
  const takeAll = kind === 'slip'
  const source = String(text)
    .slice(0, 360000)
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/\u200b/g, '')
    .replace(/<@[^>]{1,90}>/g, '')
    .replace(/\b(?:https?:\/\/|www\.)\S+/g, '')
  const lines = source.split('\n')
  let section = false,
    quote = false
  for (let ln of lines) {
    ln = ln.trim()
    if (!ln) {
      section = false
      continue
    }
    if (kind === 'mail') {
      if (/^(?:On .{1,400} wrote:|----.*Original Message|_{5,}|-----.*Forwarded Message|>)/i.test(ln))
        break
      if (/^(?:From|差出人|送信者)[:：]/i.test(ln) && found.length) break
      if (/^(?:From|To|Date|Sent|Cc|Bcc|送信者|送信日時|差出人|宛先|日付)[:：]/i.test(ln)) continue
      ln = ln.replace(/^(?:Subject|件名)[:：]\s*/i, '')
    }
    if (/^\x60\x60\x60/.test(ln)) {
      quote = !quote
      continue
    }
    if (quote || /^>/.test(ln) || complete.test(ln)) continue
    if (
      /^(?:#+\s*)?(?:次にやること|To Do|todo|やること|アクション(?:アイテム)?|課題|未完了|次回まで(?:に)?|宿題|次の作業|修正事項)[:：]?$/i.test(
        ln,
      )
    ) {
      section = !/^(?:#+\s*)?課題[:：]?$/.test(ln)
      continue
    }
    if (
      /^(?:#+\s+|議題[:：]|完了[:：])/.test(ln) &&
      kind !== 'code' &&
      !/^#+\s*(?:todo|fixme)\b/i.test(ln)
    ) {
      section = false
      continue
    }
    if (kind === 'code') {
      const hit = ln.match(
        /(?:\/\/+|\/\*+|#|%|<!--|;{2,})\s*(TODO|FIXME)\b[:：\s-]*(.+?)(?:\*\/|-->)?$/i,
      )
      if (!hit) continue
      ln = hit[1] + ': ' + hit[2]
    }
    const missing = ln.match(/\\todo\s*\{([^}]+)\}/i)
    if (missing) ln = 'TODO: ' + missing[1]
    const before = ln.match(/^(\d{4}-\d\d-\d\d)[ T]\d\d:\d\d[^:]{0,65}:\s*/)
    if (before) ln = ln.slice(before[0].length)
    ln = ln
      .replace(/^(?:[-*>•・]\s*|\d+[)．.]\s+)(?=\S)/, '')
      .replace(/^(?:\/\/|#|%)\s*(?=TODO|FIXME)/i, '')
    const pieces = ln.split(
      /(?:[。；;\n]+|(?<=[!?！？])\s+|(?<=\.)\s+(?=[A-Z])|[、,]\s*(?=(?:次は|次に|次回|それから|その後|あとは|あと[、,]|TODO:|明日|明後日|来週|今週|今日|(?:\d{1,2}月|\d{1,2}\/))))\s*/u,
    )
    for (const part of pieces) {
      const row = part.trim()
      if (row.length < 2 || row.length > 420 || reported.test(row) || complete.test(row)) continue
      if (
        /^(?:お疲れ|お世話|こんにちは|ありがとう|よろしく|失礼します|了解|はい$|承知|おはよう|Dear |Hello |Hi |Thank you|Best regards|Copyright|完了$|なし$)/i.test(
          row,
        )
      )
        continue
      if (
        /^(?:変更不要|対応不要|作業不要|不要|中止|取りやめ|見送り|確認しました|済|以上|©)|未定です|タスクはない|何もしない|不要になり|不要です|配信停止|Unsubscribe|do not reply|automatic email/i.test(
          row,
        )
      )
        continue
      // Academic prose, quiz prompts and speaker notes often contain
      // words such as 「次に」 or 「課題」. Require an editorial marker.
      const flagged =
        /^(?:\[\s?\]|\b(?:todo|fixme|action item)\b|要修正|要対応|要確認|未対応|修正予定|次回までに|次にやること|やること[:：]|宿題[:：])/i.test(
          row,
        )
      if (
        reference &&
        !flagged &&
        !section &&
        !/(?:提出期[限日]|締め?切|修正期限|〆切|\bdeadline\b)/iu.test(row)
      )
        continue
      if (
        /(?:不要になった|の必要はありません|しないで|しなくて大丈夫|しなくてもよい|中止です|やめてください|キャンセル(?:しました|する)|no need to|do not (?:send|submit|revise|edit|upload)|was cancelled|is complete|has been completed)/i.test(
          row,
        )
      )
        continue
      const explicit = flagged || section || (cue.test(row) && !/^課題[^:：]/.test(row))
      const askDirect = ask.test(row)
      const isQuestion =
        question.test(row) || /分かりますか|わかりますか|いつですか|いつだっけ/.test(row)
      const value = makeTitle(row.replace(cue, ''))
      if (
        kind === 'file' &&
        !section &&
        !flagged &&
        !askDirect &&
        /^次(?:に|は)[、,]?(?:本|図|表|手法|実験|方法|結果|背景|この|私たち).*(?:ます|です)$/.test(row)
      )
        continue
      const date = relativeDay(row, before?.[1] || anchor)
      const firm =
        !isQuestion &&
        !!date &&
        (dueCue.test(row) ||
          /^(?:今|来|明|あした|本日|tomorrow|today)/i.test(value) ||
          (/^[\[(]?\d{1,4}[/-月年]/.test(value) &&
            /提出|発表|締切|打ち合わせ|送る|リハーサル/.test(value)))
      const action =
        verbs.test(value) ||
        /プレゼン|スライド|原稿|ゼミ|打ち合わせ|ミーティング|論文|資料|デモ|ポスター/.test(value)
      if (!explicit && !takeAll && !(askDirect && action) && !(firm && action)) continue
      if (!explicit && takeAll && !askDirect && !firm && pieces.length > 1 && !action) continue
      if (
        value.length < 2 ||
        (!explicit && !action && !takeAll) ||
        (!explicit && !askDirect && isQuestion && !takeAll)
      )
        continue
      if (
        !explicit &&
        ['slides', 'paper', 'file', 'note'].includes(kind) &&
        !askDirect &&
        !/締.?切|期限|必着|までに|〆|deadline/.test(row)
      )
        continue
      const key = norm(value)
      if (!key || seen.has(key)) continue
      found.push({
        title: value,
        kind,
        due: firm ? date : '',
        minutes: minutesFor(value),
        why: isQuestion
          ? '質問のため期限なし'
          : firm
            ? '文中の予定日'
            : explicit
              ? '未完了の記述'
              : askDirect
                ? '依頼の記述'
                : 'メモから',
        evidence: row.slice(0, 250),
      })
      seen.add(key)
      if (found.length >= limit) return found
    }
  }
  return found
}
export function guessProject(projects, hint = '') {
  // Treat typography variants alike while preventing a short venue name
  // from winning over a distinctive paper title or a project identifier.
  const fold = (t) => norm(t).replace(/[‐‑‒–—_./-]+/gu, '')
  const text = fold(hint)
  if (!text) return ''
  const weight = (s) => {
    const term = fold(s)
    if (term.length < 2 || !text.includes(term)) return 0
    if (/^[a-z]{2,5}$/.test(term)) {
      const clean = String(hint).normalize('NFKC').toLowerCase()
      if (!new RegExp('(?:^|[^a-z])' + term + '(?![a-z])').test(clean)) return 0
    }
    return term.length
  }
  const score = (p) => {
    const specific = Math.max(0, ...(p.anchors || []).map(weight))
    const plain = Math.max(0, ...[p.title, p.venue, ...(p.aliases || [])].map(weight))
    return specific ? 1000 + specific : plain
  }
  const found = projects
    .filter((p) => p.phase !== '完了')
    .map((p) => [p.id, score(p)])
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1])
  return found.length && found[0][1] !== found[1]?.[1] ? found[0][0] : ''
}
export function newFolder(title, phase = '着想') {
  return {
    id: uid(),
    title: plain(title) || '未整理',
    goal: '',
    venue: '',
    phase,
    due: '',
    links: [],
    created: new Date().toISOString(),
  }
}
export function matchOrCreate(d, pid = '', name = '') {
  const matched =
    d.projects.find((p) => p.id === pid) ||
    d.projects.find((p) => p.phase !== '完了' && p.title === (name || '未整理'))
  const p = matched || newFolder(name || '未整理', '資料整理')
  return { p, projects: matched ? d.projects : [p, ...d.projects] }
}
const fromItem = (item, pid) => ({
  id: uid(),
  pid,
  title: plain(item.title),
  minutes: item.minutes || 25,
  due: validDay(item.due) ? item.due : '',
  source: sourceLabel[item.kind] || '資料',
  sourceKey: item.key,
  ...(item.liveId
    ? {
        follow: item.pinDue
          ? false
          : { id: item.liveId, due: item.due || '', time: item.liveTime || '' },
      }
    : {}),
  fromRecord: item.record || '',
  ...(item.draftId ? { fromDraft: item.draftId } : {}),
  fromReview: item.reviewId || '',
  checkpoint: item.checkpoint || '',
  link: safeURL(item.url),
  star: false,
  done: false,
})
// A deferred suggestion must reappear by its first work slot or deadline.
// Use the current values on every refresh to catch an earlier date upstream.
export function deferLimit(data, item, today) {
  const slots = item.key && data.projects.find((p) => p.id === item.pid)?.sessions
  return (
    [
      item.due,
      item.until,
      ...(slots || []).filter((x) => x.sourceKey === item.key && x.day >= today).map((x) => x.day),
    ]
      .filter(validDay)
      .sort()[0] || ''
  )
}
export function deferOptions(data, item, today, dates = []) {
  const min = shift(today, 1)
  const max = deferLimit(data, item, today)
  const weekday = new Date(today + 'T12:00').getDay()
  const monday = shift(today, (8 - weekday) % 7 || 7)
  const meeting = dates
    .filter(
      (x) =>
        x.kind === 'event' &&
        !x.optional &&
        !x.hidden &&
        !x.superseded &&
        !x.done &&
        validDay(x.day) &&
        x.day > min &&
        x.projects.some((p) => p.id === item.pid),
    )
    .map((x) => x.day)
    .sort()[0]
  const choices = new Map()
  const add = (day, label) => {
    if (day >= min && (!max || day <= max) && !choices.has(day)) choices.set(day, label)
  }
  add(min, '明日')
  if (meeting && meeting <= shift(today, 14)) add(shift(meeting, -1), '次の予定の前日')
  add(monday, '次の月曜')
  if (max && max === item.due) add(shift(max, -1), '期限の前日')
  add(shift(today, 7), '1週間後')
  return { min, max, choices: [...choices].slice(0, 4).sort(([a], [b]) => a.localeCompare(b)) }
}
export function takeAction(data, item, action, now = Date.now(), showOn = '') {
  if (action === 'start' && data.timer) return data
  if (!item.key)
    item = {
      ...item,
      key: suggestionKey(item.kind || 'file', item.record || item.pid || '', item.title),
    }
  const date = localDay(0, new Date(now))
  if (action === 'later' || action === 'hide' || action === 'restore') {
    const until = action === 'later' ? showOn || shift(date, 1) : ''
    if (action === 'later') {
      const limit = deferLimit(data, item, date)
      if (!validDay(until) || until <= date || (limit && until > limit)) return data
    }
    const rules = (data.rules || []).filter((r) => r.key !== item.key)
    if (action !== 'restore')
      rules.push({
        key: item.key,
        until,
        title: item.title,
        pid: item.pid || '',
        kind: item.kind,
      })
    return { ...data, rules: rules.slice(-800) }
  }
  const { p, projects } = matchOrCreate(data, item.pid, item.folder)
  const t =
    data.tasks.find((t) => t.id === item.taskId || t.sourceKey === item.key) || fromItem(item, p.id)
  if (t.done) return data
  const added = !data.tasks.some((x) => x.id === t.id)
  const task = action === 'finish' ? { ...t, done: true } : t
  const tasks = added ? [task, ...data.tasks] : data.tasks.map((x) => (x.id === task.id ? task : x))
  const result = { ...data, projects, tasks }
  if (action === 'start') result.timer = { task: t.id, start: now, elapsed: 0 }
  if (action === 'finish' && !t.done)
    result.notes = [
      {
        id: uid(),
        pid: task.pid,
        at: new Date(now).toISOString(),
        title: '完了　' + t.title,
        fromTask: t.id,
      },
      ...data.notes,
    ]
  return result
}
export function suggestionKey(type, id, title = '') {
  return JSON.stringify([type, id, norm(title).slice(0, 180)])
}

export function suggestedWork(d, external = [], today = localDay()) {
  return workByStatus(d, external, today).items
}
export function workByStatus(d, external = [], today = localDay()) {
  const open = d.projects.filter((p) => p.phase !== '完了')
  const byId = new Map(d.projects.map((p) => [p.id, p]))
  const hidden = new Set((d.rules || []).filter((r) => !r.until).map((r) => r.key))
  const recordKey = (pid, title, day) => JSON.stringify([pid, norm(title), validDay(day) ? day : ''])
  const direct = new Set(d.tasks.flatMap((t) => [t.sourceKey || '', recordKey(t.pid, t.title, t.due)]))
  const deferred = new Map(
    (d.rules || []).filter((r) => r.until && r.until > today).map((r) => [r.key, r.until]),
  )
  const appointments = []
  const paused = []
  const rows = [],
    seen = new Set()
  const collect = (item) => {
    const pid = item.pid || guessProject(open, [item.folder, item.title].filter(Boolean).join(' '))
    if (!item.title || (pid && (!byId.has(pid) || byId.get(pid).phase === '完了'))) return false
    const kind = item.kind || 'file'
    const key = item.key || suggestionKey(kind, item.record || pid, item.title)
    // One upcoming instance of a series is enough. A completed session
    // covers only that date, so next week's preparation can still surface.
    const token = recordKey(pid, item.title, '')
    if (
      seen.has(token) ||
      seen.has(key) ||
      direct.has(key) ||
      direct.has(recordKey(pid, item.title, item.due)) ||
      hidden.has(key)
    )
      return false
    if (!validDay(item.due)) item = { ...item, due: '' }
    const suggestion = { ...item, kind, key, pid, minutes: item.minutes || 25 }
    if (deferred.has(key)) {
      const limit = deferLimit(d, suggestion, today)
      if (!limit || deferred.get(key) <= limit) {
        paused.push(suggestion)
        if (kind === 'calendar') seen.add(token)
        seen.add(key)
        return false
      }
    }
    rows.push(suggestion)
    seen.add(token)
    seen.add(key)
    return true
  }
  for (const x of d.reviews) {
    if (x.state === '完了') continue
    collect({
      title:
        (x.state === '未対応'
          ? '回答を用意　'
          : x.state === '確認待ち'
            ? '確認状況を確かめる　'
            : '修正を照合　') + plain(x.title),
      kind: 'review',
      reviewId: x.id,
      pid: x.pid,
      key: suggestionKey('review', x.id, x.title + x.state),
      why: x.reviewer || '査読コメント',
      evidence: x.title,
      minutes: 20,
    })
  }
  for (const n of d.notes) {
    if (n.fromTask) continue
    const memo =
      n.taskId || n.title.startsWith('完了　') ? n.title.split('\n').slice(1).join('\n') : n.title
    for (const s of extract(memo, { kind: 'note', anchor: localDay(0, n.at), limit: 3 }))
      collect({ ...s, pid: n.pid, key: suggestionKey('note', n.id, s.title) })
  }
  for (const p of open) {
    for (const doc of p.writing || []) {
      for (const t of doc.next)
        collect({
          title: t.title,
          kind: 'writing',
          due: t.due || '',
          pid: p.id,
          draftId: doc.id,
          key: suggestionKey('writing', doc.id, t.title),
          why: doc.title || '無題',
          evidence: t.line,
        })
    }
  }
  for (const r of d.library || []) {
    const v = r.versions[0]
    for (const it of v.signals || []) {
      if (it.until && it.until < today) continue
      const take = it.kind === 'calendar' ? (item) => appointments.push(item) : collect
      take({
        ...it,
        key: suggestionKey(it.kind, r.id, it.origin || it.title),
        pid: r.pid,
        why: it.why || r.name,
        record: r.id,
        url: it.url || v.url || '',
      })
    }
  }
  for (const it of external) {
    if (it.until && it.until < today) continue
    if (it.kind === 'calendar') appointments.push(it)
    else collect(it)
  }
  appointments.sort((a, b) => String(a.due).localeCompare(String(b.due)))
  for (const item of appointments) collect(item)
  for (const p of open) {
    for (const m of p.milestones || [])
      if (!milestoneDone(d, m))
        collect({
          title: m.title,
          kind: 'checkpoint',
          pid: p.id,
          due: m.due,
          why: '未達成の目標',
          checkpoint: m.id,
          key: suggestionKey('checkpoint', p.id, m.id),
        })
    if (
      p.due &&
      validDay(p.due) &&
      !d.tasks.some((t) => t.pid === p.id && !t.done) &&
      !rows.some((t) => t.pid === p.id) &&
      !paused.some((t) => t.pid === p.id)
    ) {
      const what =
        p.phase === '発表準備'
          ? '発表の通し練習をする'
          : p.phase === '査読対応'
            ? '修正内容と回答を照合する'
            : p.phase === '執筆'
              ? '提出用の原稿を通して読む'
              : '締切までの残り作業を確認する'
      collect({
        title: what,
        kind: 'plan',
        pid: p.id,
        key: suggestionKey('plan', p.id, p.due + p.phase),
        due: p.due,
        why: '研究の締切と段階から',
        minutes: 15,
      })
    }
  }
  const score = (x) => (x.due ? Math.round((Date.parse(x.due) - Date.parse(today)) / 86400000) * 2 : 12)
  const items = rows.sort(
    (a, b) => score(a) - score(b) || (b.priority || 0) - (a.priority || 0) || a.minutes - b.minutes,
  )
  return { items, paused }
}

export function milestoneDone(d, m) {
  const task = d.tasks.find((t) => t.checkpoint === m.id)
  return task ? task.done : m.done
}
