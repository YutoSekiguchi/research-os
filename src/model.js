import { localDay, daysLeft, uid } from './data.js'
import { chapterMarkdown, shelfOf } from './research.js'
import { validLibrary } from './library.js'
import { validSessions } from './planner.js'
import { draftMarkdown, validWriting } from './writing.js'
export const phases = [
  '着想',
  '資料整理',
  '実験設計',
  '実験・収集',
  '分析',
  '執筆',
  '査読対応',
  '発表準備',
  '校正',
  '運用',
  '発表済み',
  '掲載済み',
  '関連資料',
  '完了',
]
export const empty = { projects: [], tasks: [], reviews: [], notes: [] }
export const validate = (d) =>
  !!d &&
  (!d.timer ||
    (Number.isFinite(d.timer.elapsed) &&
      d.timer.elapsed >= 0 &&
      (d.timer.start === null || Number.isFinite(d.timer.start)) &&
      Array.isArray(d.tasks) &&
      d.tasks.some((x) => x?.id === d.timer.task))) &&
  Object.keys(empty).every(
    (k) =>
      Array.isArray(d[k]) &&
      d[k].every(
        (x) =>
          x &&
          typeof x.id === 'string' &&
          typeof x.title === 'string' &&
          (k === 'projects'
            ? validSessions(x.sessions) &&
              validWriting(x.writing) &&
              Array.isArray(x.links) &&
              x.links.every((l) => l && typeof l.label === 'string' && typeof l.url === 'string') &&
              phases.includes(x.phase)
            : d.projects.some((p) => p.id === x.pid)) &&
          (k !== 'tasks' ||
            (Number.isFinite(x.minutes) && x.minutes > 0 && typeof x.done === 'boolean')) &&
          (k !== 'notes' || (typeof x.at === 'string' && Number.isFinite(Date.parse(x.at)))) &&
          (!x.due || (typeof x.due === 'string' && Number.isFinite(Date.parse(x.due)))),
      ),
  ) &&
  (!d.updateRules ||
    (typeof d.updateRules === 'object' &&
      !Array.isArray(d.updateRules) &&
      Object.entries(d.updateRules).every(
        ([k, v]) =>
          /^(?:gmail|drive|slack|calendar|due)-[a-f0-9]{32}$/.test(k) &&
          typeof v === 'string' &&
          v.length <= 130,
      ))) &&
  validLibrary(d)
export const demo = {
  projects: [
    {
      id: 'a',
      title: 'ペンの重心と軌跡の精度',
      venue: 'HCI 研究会',
      phase: '発表準備',
      due: localDay(8),
      goal: '重心位置と、曲線をなぞる精度の関係を発表する。',
      links: [],
    },
    {
      id: 'b',
      title: '学習者の再提出プロセス',
      venue: 'IUI',
      phase: '査読対応',
      due: localDay(21),
      goal: '採点コメントと、次の提出で変わった動作を対応付ける。',
      links: [],
    },
    {
      id: 'c',
      title: 'スケッチによるテスト設計',
      venue: 'UIST',
      phase: '実験設計',
      due: localDay(49),
      goal: '意図した軌道を手描きで伝える手法を比較する。',
      links: [],
    },
  ],
  tasks: [
    ['a', '発表の導入を3分で通す', 0, 25, 1],
    ['a', '精度のグラフに単位を追記', 1, 20, 0],
    ['b', '提出例を独立に分類する', 2, 45, 1],
    ['b', '分析手順を図にまとめる', 6, 60, 0],
    ['c', '予備実験の課題を2つ用意', 9, 45, 0],
    ['a', '発表の流れを確定する', -2, 35, 0, true],
    ['b', '分析対象の基準を決める', -1, 30, 0, true],
  ].map(([pid, title, day, minutes, star, done], i) => ({
    id: 't' + i,
    pid,
    title,
    due: localDay(day),
    minutes,
    star: !!star,
    done: !!done,
  })),
  notes: [
    {
      id: 'n',
      pid: 'a',
      title: '結果のグラフを統一した。次は、経路の話からペンの話へ自然につなぐ練習をする。',
      at: new Date().toISOString(),
    },
    ...[
      ['b', -1, 30, '分析対象に含める提出の条件を整理した。'],
      ['a', -2, 35, '導入、実験、結果の順にスライドを並べた。'],
      ['b', -2, 15, '分類の判断が分かれた例を集めた。'],
      ['c', -4, 20, '軌道を比較する2つの方法をスケッチした。'],
      ['a', -5, 30, '発表用のグラフを作成した。'],
    ].map(([pid, days, minutes, title], i) => ({
      id: 'example-' + i,
      pid,
      title,
      seconds: minutes * 60,
      at: new Date(localDay(days) + (i === 2 ? 'T10:30' : 'T13:00')).toISOString(),
    })),
  ],
  reviews: [
    {
      id: 'r',
      pid: 'b',
      title: '再提出の定義と除外基準を明示してください。',
      reviewer: 'R1',
      answer: '同じ課題でコードに変更がある提出を対象とした。',
      location: '3.2 分析対象',
      state: '修正中',
    },
  ],
}
export function upcoming(d) {
  const open = new Set(d.projects.filter((p) => p.phase !== '完了').map((p) => p.id))
  return d.tasks
    .filter((x) => !x.done && open.has(x.pid))
    .sort(
      (a, b) =>
        daysLeft(a.due) - daysLeft(b.due) ||
        Number(!!b.star) - Number(!!a.star) ||
        a.minutes - b.minutes,
    )
}
export function schedule(due, phase) {
  const n = daysLeft(due)
  if (!Number.isFinite(n) || n < 0) return []
  const plan =
    phase === '発表準備'
      ? ['構成を決める', '図表を仕上げる', '通し練習と時間調整', '予備スライドと提出を確認']
      : phase === '査読対応'
        ? ['コメントを論点ごとに整理', '回答と修正を作成', '変更箇所と回答を照合', '共著者確認と再提出']
        : [
            '分析と主要図表の確定',
            '原稿を通して書く',
            '共著者に確認を依頼',
            '体裁・数値・提出物を確認',
            '提出と受領確認',
          ]
  return plan.map((title, i) => ({
    title,
    due: localDay(Math.floor((n * (i + 1)) / plan.length)),
    minutes: [60, 90, 45, 30, 15][i],
    star: false,
    done: false,
    id: uid(),
  }))
}
export function asCalendar(tasks) {
  const esc = (s) =>
    s.replaceAll('\\', '\\\\').replaceAll(',', '\\,').replaceAll(';', '\\;').replaceAll('\n', '\\n')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Research OS//Planner//JA',
    ...tasks
      .filter((t) => t.due && !t.done)
      .flatMap((t) => [
        'BEGIN:VEVENT',
        'UID:' + esc(t.id) + '@research-os',
        'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''),
        'DTSTART;VALUE=DATE:' + t.due.replaceAll('-', ''),
        'SUMMARY:' + esc(t.title),
        'END:VEVENT',
      ]),
    'END:VCALENDAR',
  ]
  return (
    lines
      .map((line) => {
        let out = '',
          n = 0
        for (const c of line) {
          let k = new TextEncoder().encode(c).length
          if (n + k > 74) {
            out += '\r\n '
            n = 1
          }
          out += c
          n += k
        }
        return out
      })
      .join('\r\n') + '\r\n'
  )
}

export function dossier(data, project) {
  const belongs = (x) => x.pid === project.id
  return [
    '# ' + project.title,
    project.phase + ' ・ ' + (project.venue || '投稿先未定') + ' ・ ' + (project.due || '締切未定'),
    project.goal,
    chapterMarkdown(data, project),
    ...(project.sessions?.length
      ? [
          '## 作業枠',
          ...project.sessions
            .slice()
            .sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start))
            .map(
              (x) =>
                '- ' +
                x.day +
                ' ' +
                x.start +
                '–' +
                x.end +
                ' ' +
                x.title +
                (x.detail ? '　' + x.detail : ''),
            ),
        ]
      : []),
    '## 作業',
    ...data.tasks
      .filter(belongs)
      .map((t) => '- [' + (t.done ? 'x' : ' ') + '] ' + t.title + '（' + (t.due || '未定') + '）'),
    '## 直近の作業ログ',
    ...data.notes
      .filter(belongs)
      .slice(0, 10)
      .map((t) => '- ' + localDay(0, t.at) + '　' + t.title),
    '## 査読対応',
    ...data.reviews
      .filter(belongs)
      .map((t) => [t.reviewer + ' ・ ' + t.state, t.title, t.answer, t.location].join('\n')),
    '## 目標',
    ...(project.milestones || []).map(
      (x) =>
        '- [' +
        ((data.tasks.find((t) => t.checkpoint === x.id)?.done ?? x.done) ? 'x' : ' ') +
        '] ' +
        x.title +
        (x.due ? '　' + x.due : ''),
    ),
    '## 資料',
    ...(data.library || [])
      .filter(belongs)
      .map(
        (x) =>
          '- ［' +
          shelfOf(x) +
          '］' +
          x.name +
          (x.caption ? '　' + x.caption : '') +
          '　' +
          (x.versions[0].url || '第' + x.versions.length + '版'),
      ),
    ...project.links.map((l) => '- ' + l.label + ' ' + l.url),
    ...(project.writing?.length ? ['## 作業机', ...project.writing.map(draftMarkdown)] : []),
  ].join('\n\n')
}

export function elapsed(timer, now = Date.now()) {
  if (!timer) return 0
  return timer.elapsed + (timer.start === null ? 0 : Math.max(0, (now - timer.start) / 1000))
}
export function flipTimer(timer, now = Date.now()) {
  return { task: timer.task, elapsed: elapsed(timer, now), start: timer.start === null ? now : null }
}
export function writeSession(d, text, seconds, finish, date = new Date().toISOString()) {
  const task = d.tasks.find((x) => x.id === d.timer?.task)
  if (!task || !Number.isFinite(seconds) || seconds < 0) throw Error('記録する時間を確認してください。')
  const t = Math.round(seconds)
  const display =
    (Math.floor(t / 60) ? Math.floor(t / 60) + '分' : '') + (t % 60 || !t ? (t % 60) + '秒' : '')
  const note = {
    id: uid(),
    pid: task.pid,
    at: date,
    title:
      (finish ? '完了' : '作業') +
      '　' +
      task.title +
      '（' +
      display +
      '）' +
      (text.trim() ? '\n' + text.trim() : ''),
    seconds: t,
    taskId: task.id,
  }
  return {
    ...d,
    timer: null,
    tasks: finish ? d.tasks.map((x) => (x.id === task.id ? { ...x, done: true } : x)) : d.tasks,
    notes: [note, ...d.notes],
  }
}

// Prefer Markdown checklist entries to avoid turning headings and prose in
// an exported research summary into tasks.
export function planImport(text, tasks, pid, defaultDue = '') {
  const lines = text
    .split(/\r\n?|\n/)
    .map((v) => v.trim())
    .filter((v) => v && !/^#+\s/.test(v))
  const check = /^(?:[-*+]\s+)?\[([ xX])\]\s*/
  const bullet = /^(?:[-*+・•]\s*|\d+[.)、]\s+)/
  const mode = lines.some((v) => check.test(v))
    ? 'チェックリスト'
    : lines.some((v) => bullet.test(v))
      ? '箇条書き'
      : '1行1件'
  const key = (title, due) =>
    JSON.stringify([title.trim().normalize('NFKC').replace(/\s+/g, ' '), due || ''])
  const used = new Set(tasks.filter((t) => t.pid === pid && !t.done).map((t) => key(t.title, t.due)))
  const rows = []
  let duplicate = 0,
    completed = 0
  for (let value of lines) {
    if (mode === 'チェックリスト') {
      const hit = value.match(check)
      if (!hit) continue
      if (hit[1] !== ' ') {
        completed++
        continue
      }
      value = value.slice(hit[0].length)
    } else if (mode === '箇条書き') {
      if (!bullet.test(value)) continue
      value = value.replace(bullet, '')
    }
    const suffix = value.match(/[（(](\d{4}-\d\d-\d\d|未定)[）)]$/)
    let due = defaultDue
    if (suffix) {
      due = suffix[1] === '未定' ? '' : suffix[1]
      if (due && (!Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due))
        throw Error('日付を確認してください。 ' + due)
      value = value.slice(0, suffix.index)
    }
    const title = value.trim()
    if (!title) continue
    if (title.length > 500) throw Error('タスク名は1件500文字以内にしてください。')
    const k = key(title, due)
    if (used.has(k)) {
      duplicate++
      continue
    }
    used.add(k)
    rows.push({ title, pid, due })
    if (rows.length > 200) throw Error('一度に追加できるタスクは200件までです。')
  }
  return { rows, mode, duplicate, completed }
}

// Use calendar dates in the current time zone, even when notes are saved as UTC timestamps.
export function logWeek(notes, offset = 0, now = new Date()) {
  const days = Array.from({ length: 7 }, (_, i) => ({
    day: localDay(offset * 7 + i - 6, now),
    count: 0,
    seconds: 0,
  }))
  const daily = new Map(days.map((row) => [row.day, row]))
  let timed = 0
  for (const note of notes) {
    const row = daily.get(localDay(0, new Date(note.at)))
    if (!row) continue
    row.count += 1
    if (Number.isFinite(note.seconds) && note.seconds >= 0) {
      timed++
      row.seconds += note.seconds
    }
  }
  return {
    days,
    timed,
    seconds: days.reduce((sum, row) => sum + row.seconds, 0),
    total: days.reduce((sum, row) => sum + row.count, 0),
  }
}
export function duration(seconds) {
  const t = Math.max(0, Math.round(seconds))
  const hours = Math.floor(t / 3600),
    minutes = Math.floor(t / 60) % 60
  return [hours && hours + '時間', minutes && minutes + '分', (t % 60 || !t) && (t % 60) + '秒']
    .filter(Boolean)
    .join('')
}
