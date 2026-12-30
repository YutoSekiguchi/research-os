import { localDay, safeURL, uid } from './data.js'
import { extract, validDay } from './intake.js'
import { resolveRef } from './research.js'

export const outlines = [
  ['brief', '進捗メモ'],
  ['meeting', '打ち合わせ'],
  ['paper', '論文の下書き'],
  ['talk', '発表原稿'],
  ['blank', '白紙'],
]

const text = (x) => typeof x === 'string'
const date = (x) => text(x) && Number.isFinite(Date.parse(x))
const pages = (refs) =>
  Array.isArray(refs) &&
  refs.every(
    (x) =>
      x &&
      text(x.id) &&
      text(x.version) &&
      text(x.label) &&
      Number.isSafeInteger(x.page) &&
      x.page > 0 &&
      (!x.url || !!safeURL(x.url)),
  )
const content = (x) => x && text(x.title) && text(x.body) && pages(x.refs) && date(x.updated)
export function validWriting(rows) {
  return (
    rows === undefined ||
    (Array.isArray(rows) &&
      new Set(rows.map((x) => x?.id)).size === rows.length &&
      rows.every(
        (x) =>
          content(x) &&
          text(x.id) &&
          x.id &&
          outlines.some(([k]) => k === x.type) &&
          Array.isArray(x.editions) &&
          x.editions.every((v) => content(v) && text(v.id)) &&
          Array.isArray(x.next) &&
          x.next.every((t) => t && text(t.title) && text(t.line) && (!t.due || validDay(t.due))) &&
          (!x.record || text(x.record)) &&
          (x.meeting === undefined ||
            (x.type === 'meeting' && text(x.meeting) && x.meeting.length > 0)) &&
          (!x.anchor || pages([x.anchor])),
      ))
  )
}
const bullet = (list, fn) => list.map((x) => '- ' + fn(x)).join('\n')
function section(name, lines) {
  return lines ? '## ' + name + '\n' + lines : ''
}
const plain = (text) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
export const meetingFields = [
  ['topics', '相談したいこと', '- '],
  ['decisions', '決まったこと', '- '],
  ['actions', '次にやること', '- [ ] '],
]
// Both editors use one body. Never replace a custom Markdown layout with a form.
export function meetingBody(sheet) {
  const sections = meetingFields.map(([key, label, mark]) => {
    const value = sheet[key]
    return ['## ' + label, ...(value ? value.split('\n').map((line) => mark + line) : [])].join('\n')
  })
  if (sheet.context) sections.push(sheet.context)
  return sections.join('\n\n')
}
export function meetingSheet(body) {
  const parts = body.split('\n\n')
  const sheet = {}
  for (const [key, label, mark] of meetingFields) {
    const [heading, ...lines] = (parts.shift() || '').split('\n')
    if (heading !== '## ' + label || !lines.every((line) => line.startsWith(mark))) return null
    sheet[key] = lines.map((line) => line.slice(mark.length)).join('\n')
  }
  sheet.context = parts.join('\n\n')
  return meetingBody(sheet) === body ? sheet : null
}
export function reportText({ d, dates, items, records, b }, p, kind = 'brief', request = {}) {
  const ofProject = (x) => x.pid === p.id
  const upcoming = dates.filter(
    (x) => x.projects.some((y) => y.id === p.id) && (x.endDay || x.day) >= b.today && !x.done,
  )
  const pending = d.tasks.filter((t) => ofProject(t) && !t.done)
  const notes = d.notes
    .filter(ofProject)
    .slice()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const reviews = d.reviews.filter((t) => ofProject(t) && t.state !== '完了')
  const event = request.event
  const scope = event ? [event.day, event.time, plain(event.title)].filter(Boolean).join('　') : p.title
  const question = section('研究の問い', plain(p.question))
  const goal = section('目標', plain(p.goal))
  const done = section(
    '最近の記録',
    bullet(notes.slice(0, 4), (n) => localDay(0, n.at) + '　' + plain(n.title).slice(0, 220)),
  )
  const due = section(
    'これからの予定',
    bullet(upcoming.filter((x) => (!event || x.id !== event.id) && x.kind !== 'task').slice(0, 6), (x) =>
      [x.day, x.time, x.optional ? '任意' : '', x.title].filter(Boolean).join('　'),
    ),
  )
  const tasks = section(
    '未完了の作業',
    bullet(pending.slice(0, 6), (t) => plain(t.title) + (t.due ? '（' + t.due + '）' : '')),
  )
  const checks = section(
    '確認候補',
    bullet(
      items.filter(ofProject).slice(0, 5),
      (t) => plain(t.title) + (t.due ? '（' + t.due + '）' : ''),
    ),
  )
  const review = section(
    '未解決の指摘',
    bullet(reviews.slice(0, 6), (r) => '【' + r.state + '】' + plain(r.title)),
  )
  const discussion = section('相談したいこと', plain(p.followup?.title))
  const picks = (p.picks || []).map((ref) => resolveRef(records, ref)).filter(Boolean)
  const refs = section(
    '参照資料',
    bullet(picks.slice(0, 4), (t) => t.r.name + (t.v.pages.length ? ' p. ' + t.page : '')),
  )
  if (kind === 'meeting') {
    const info = section('研究と日程', [plain(p.title), event && scope].filter(Boolean).join('\n'))
    return meetingBody({
      topics: plain(p.followup?.title),
      context: [info, goal, done, tasks, checks, review, due, refs].filter(Boolean).join('\n\n'),
    })
  }
  const layouts = {
    brief: [p.title, question, goal, done, tasks, checks, review, due, discussion, refs],
    paper: [
      p.title,
      '## 概要',
      '## 背景と目的',
      question,
      '## 関連研究',
      '## 方法',
      '## 結果',
      '## 考察',
      '## 結論',
    ],
    talk: [scope, '## 導入', question, '## アプローチ', '## 主な結果', '## まとめ', '## 質問への備え'],
    blank: [],
  }
  return (layouts[kind] || []).filter(Boolean).join('\n\n')
}

// Folder event IDs use array positions, which can shift after a catalog update.
// A calendar occurrence has its own stable ID, even when its start time moves.
export function meetingKey(event) {
  if (!event?.id || event.kind !== 'event') return ''
  return event.source === 'folder'
    ? JSON.stringify(['folder', event.day, event.time || '', event.title])
    : JSON.stringify([event.source, event.id])
}
export function meetingDraft(p, event) {
  const key = meetingKey(event)
  return key ? p.writing?.find((doc) => doc.type === 'meeting' && doc.meeting === key) : undefined
}
// The earlier decision is a reading aid. It never becomes part of the new file.
export function previousDecisions(p, event, dates) {
  if (!event?.title || !p.writing?.length) return null
  const start = (r) => r.day + 'T' + (r.time || '').slice(0, 5)
  let previous = null
  for (const row of dates) {
    if (
      row.kind !== 'event' ||
      row.source !== event.source ||
      row.id === event.id ||
      plain(row.title) !== plain(event.title) ||
      !row.projects.some((x) => x.id === p.id) ||
      start(row) >= start(event) ||
      (previous && start(row) <= start(previous.row))
    )
      continue
    const earlier = meetingDraft(p, row)
    const decisions = earlier && meetingSheet(earlier.body)?.decisions.trim()
    if (decisions) previous = { row, decisions }
  }
  return previous
}
export function newDraft(s, p, type = 'brief', request = {}) {
  const stamp = request.day || s.b.today
  const meeting = type === 'meeting' && meetingKey(request.event)
  const title =
    type === 'blank' ? '無題' : (outlines.find(([k]) => k === type)?.[1] || 'メモ') + '　' + stamp
  return {
    id: uid(),
    type,
    title,
    ...(meeting ? { meeting } : {}),
    body: reportText(s, p, type, request),
    updated: new Date().toISOString(),
    refs: [],
    editions: [],
    next: [],
  }
}
// Extract only explicit actions. A quoted passage, a generated status report,
// or a research question must not become a new assignment.
export function nextSteps(body, previous = [], day = localDay()) {
  const old = new Map(previous.map((x) => [x.line, x]))
  const result = new Map()
  let code = false
  // Quoted tasks in discussion or decision fields are not new assignments.
  const sheet = body.startsWith('## 相談したいこと') && meetingSheet(body)
  const source = sheet
    ? sheet.actions
        .split('\n')
        .map((line) => '- [ ] ' + line)
        .join('\n') +
      '\n' +
      sheet.context
    : body
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^(\x60{3}|~~~)/.test(line)) {
      code = !code
      continue
    }
    if (
      code ||
      /^- \[ \]\s*(?:[-*]\s*)?\[x\]/i.test(line) ||
      !/^(?:[-*]\s*)?(?:\[ \]\s*\S|(?:TODO|次にやること|宿題|次回までに)[:：]\s*\S)/i.test(line)
    )
      continue
    let step = old.get(line)
    if (!step) {
      const [entry] = extract(line, { kind: 'note', anchor: day, limit: 1 })
      if (entry) step = { title: entry.title, line, due: entry.due || '' }
    }
    if (step) result.set(line, step)
  }
  return [...result.values()]
}
export function putDraft(data, pid, draft, stamp = new Date()) {
  const project = data.projects.find((p) => p.id === pid)
  if (!project) return data
  const next = {
    ...draft,
    updated: stamp.toISOString(),
    next: nextSteps(draft.body, draft.next, localDay(0, stamp)),
  }
  const writing = [next, ...(project.writing || []).filter((x) => x.id !== next.id)]
  return { ...data, projects: data.projects.map((p) => (p.id === pid ? { ...p, writing } : p)) }
}
export function removeDraft(data, pid, id) {
  return {
    ...data,
    projects: data.projects.map((p) =>
      p.id === pid ? { ...p, writing: (p.writing || []).filter((x) => x.id !== id) } : p,
    ),
  }
}
export function freezeDraft(draft) {
  const { title, body, refs } = draft
  return {
    ...draft,
    editions: [{ id: uid(), updated: new Date().toISOString(), title, body, refs }, ...draft.editions],
  }
}
export function restoreDraft(draft, id) {
  const chosen = draft.editions.find((x) => x.id === id)
  if (!chosen) return draft
  const { title, body, refs } = chosen
  return { ...freezeDraft(draft), title, body, refs }
}
export function citePage({ r, v, page }) {
  const version = r.versions.length - r.versions.indexOf(v)
  return {
    id: r.id,
    version: v.id,
    page,
    label: [r.name, '第' + version + '版', v.pages.length ? 'p. ' + page : '']
      .filter(Boolean)
      .join('　'),
    url: safeURL(v.url),
  }
}
export function insertAt(body, start, end, value) {
  return body.slice(0, start) + value + body.slice(end)
}
export function attachReference(draft, ref, pos) {
  const found = draft.refs.findIndex(
    (r) => r.id === ref.id && r.version === ref.version && r.page === ref.page,
  )
  const number = found < 0 ? draft.refs.length + 1 : found + 1
  const mark = '[' + number + ']'
  return {
    draft: {
      ...draft,
      body: insertAt(draft.body, pos, pos, mark),
      refs: found < 0 ? [...draft.refs, ref] : draft.refs,
      anchor: ref,
    },
    cursor: pos + mark.length,
  }
}
export function draftMarkdown(x) {
  return [
    '# ' + (x.title.trim() || '無題'),
    x.body,
    x.refs.length
      ? '## 出典\n' +
        x.refs
          .map((r, i) => '[' + (i + 1) + '] ' + r.label + (safeURL(r.url) ? ' ' + r.url : ''))
          .join('  \n')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}
export const draftName = (x) =>
  (x.title.trim() || '無題').replace(/[\\/:*?"<>|\n\r]/g, '-').slice(0, 115) + '.md'
export function recentWriting(projects) {
  return projects
    .flatMap((p) => (p.writing || []).map((doc) => ({ p, doc })))
    .sort((a, b) => Date.parse(b.doc.updated) - Date.parse(a.doc.updated))
}
