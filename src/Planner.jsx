import { useEffect, useLayoutEffect, useState, useMemo, useRef } from 'react'
import {
  ArrowRight,
  ArrowUp,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  FileText,
  FolderOpen,
  NotebookPen,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { Btn, Dialog, Field, Link, Switches } from './ui'
import { countdown, dateText, download, safeURL } from './data'
import { labels, inRole, roles, sourceTime } from './live'
import { validDay } from './intake'
import { meetingDraft } from './writing.js'
import { PresentationActions } from './ResearchView'
import { WorkPlanner, useDaySchedule } from './WorkPlanner.jsx'
import {
  addDays,
  availableWork,
  calendarDays,
  offsetMonth,
  changeSession,
  conflict,
  exportSchedule,
  filterPlan,
  freeTime,
  selectedDate,
  slotIssue,
  workDueTime,
} from './planner'
import './planner.css'

const monthTitle = (day) => Number(day.slice(0, 4)) + '年' + Number(day.slice(5, 7)) + '月'
const dateShort = (day) => Number(day.slice(5, 7)) + '/' + Number(day.slice(8))
const weekdays = '月火水木金土日'.split('')
const tone = (r) => (r.optional ? 'optional' : r.kind)
const labelOf = (p) => p.short || p.title
const actionOf = (w) => w?.task || w?.suggestion
const formatDay = (day) => dateText(day).replace(/[(（].+$/, '')
const formats = [
  ['month', '月'],
  ['week', '週'],
  ['list', '一覧'],
]
const busyTitle = (row, day) =>
  (row.day < day ? '継続中　' : '') + (row.time ? row.time + '　' : '') + row.title
const compactTitle = (x) => {
  const parts = x.title.match(/^([A-Z][A-Za-z&-]{1,12}\s*['’]?\d{2,4})[\s　]+(.+)$/u)
  if (
    !parts ||
    !x.projects.some((p) =>
      p.venue?.toUpperCase().replace(/\s/g, '').includes(parts[1].toUpperCase().replace(/\s/g, '')),
    )
  )
    return x.title
  const acronym = parts[1].replace(/[\s'’\d]/g, '').toUpperCase()
  return (
    <>
      {parts[2]}
      {Array.from(parts[2]).length <= 5 && acronym.length <= 4 && (
        <span className="day-venue">{acronym}</span>
      )}
    </>
  )
}

export function SessionEditor({ s, request, close, saved }) {
  const { row, work, day: defaultDay, pid: defaultPid } = request
  const previous = row?.slot
  const linked = work || (row && s.dates.find((x) => x.id === row.id)?.work[0])
  const item = actionOf(linked)
  const before = workDueTime(s.dates, linked)
  const [day, setDay] = useState(previous?.day || defaultDay || s.b.today)
  const [pid, assign] = useState(
    item?.pid || row?.projects[0]?.id || defaultPid || s.d.projects[0]?.id || '',
  )
  const [title, rename] = useState(previous?.title || item?.title || '')
  const [detail, write] = useState(previous?.detail || '')
  const { rows, checking, message } = useDaySchedule(s, day)
  const [picked, adjust] = useState(previous || null)
  const [length, resize] = useState(item?.minutes)
  const time =
    picked ||
    freeTime(
      rows.filter((x) => !row?.id || x.id !== row.id),
      day,
      length,
      new Date(),
      day === item?.due ? before : '',
    )
  const [dirty, mark] = useState(false)
  const { start, end } = time
  const late = item?.due && (day > item.due || (day === item.due && before && end > before))
  const move = day > item?.due && item?.due >= s.b.today
  const conflicts = conflict(rows, day, start, end, row?.id)
  const hasProjects = !!s.d.projects.length
  const duration = () =>
    Math.round((Date.parse('2000-01-01T' + end) - Date.parse('2000-01-01T' + start)) / 60000)
  function propose() {
    const minutes = duration()
    resize(minutes > 0 ? minutes : item?.minutes)
    adjust(null)
  }
  function apply(remove) {
    const value = {
      ...previous,
      title: title.trim(),
      day,
      start,
      end,
      detail: detail.trim(),
      ...(work?.task
        ? { taskId: work.task.id }
        : work?.suggestion
          ? { sourceKey: work.suggestion.key }
          : {}),
    }
    if (!remove && !value.title) throw Error('作業名を入力してください。')
    if (!remove && checking) return
    if (!remove && end <= start) throw Error('終了を開始より後の時刻にしてください。')
    s.set((prev) => changeSession(prev, pid, value, remove))
    close()
    saved?.(day, remove)
    s.notify(remove ? '作業枠を削除しました' : dateText(day) + ' ' + start + ' に保存しました')
  }
  if (!hasProjects)
    return (
      <Dialog title="作業枠を作る" close={close}>
        <p>作業をまとめる研究フォルダを選んでから、予定を追加できます。</p>
        <Btn
          icon={Plus}
          variant="primary"
          onClick={() => {
            close()
            s.open('projects')
          }}
        >
          フォルダを作る
        </Btn>
      </Dialog>
    )
  return (
    <Dialog
      title={previous ? '作業枠を編集' : '作業時間を確保'}
      dirty={dirty}
      disabled={checking}
      close={close}
      submit={() => apply(false)}
      save={previous ? '更新する' : '予定に入れる'}
      extra={
        previous && (
          <Btn
            icon={Trash2}
            variant="ghost"
            onClick={() => {
              if (confirm('作業枠を削除しますか？ タスクと締切は残ります。')) apply(true)
            }}
          >
            削除
          </Btn>
        )
      }
    >
      <Field label="研究フォルダ">
        <select
          value={pid}
          onChange={(e) => {
            assign(e.target.value)
            mark(true)
          }}
          disabled={!!previous || !!item?.pid}
        >
          {s.d.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="作業名">
        <input
          data-focus
          name="slotTitle"
          value={title}
          maxLength={400}
          required
          onChange={(e) => {
            rename(e.target.value)
            mark(true)
          }}
        />
      </Field>
      {item?.due && (
        <small className={late ? 'red' : ''}>
          期限　{dateText(item.due)} {before}
          {late ? '　作業の終了が期限を過ぎています' : ''}
        </small>
      )}
      <Field label="作業日">
        <input
          type="date"
          name="day"
          required
          value={day}
          onChange={(e) => {
            const d = e.target.value
            setDay(d)
            mark(true)
            if (validDay(d) && !previous) propose()
          }}
        />
      </Field>
      <div className="slot-times">
        {[
          ['start', '開始'],
          ['end', '終了'],
        ].map(([k, label]) => (
          <Field key={k} label={label}>
            <input
              type="time"
              name={k}
              required
              value={time[k]}
              onChange={(e) => {
                adjust({ ...time, [k]: e.target.value })
                mark(true)
              }}
            />
          </Field>
        ))}
      </div>
      <div className="between">
        <button
          className="text-skip"
          type="button"
          disabled={!validDay(day) || checking}
          onClick={() => {
            if (move) setDay(item.due)
            propose()
            mark(true)
          }}
        >
          <Clock3 size={15} />
          {move
            ? '期限日の空きを探す'
            : before && day === item?.due
              ? '期限前の空きを探す'
              : '空き時間を探す'}
        </button>
        {duration() > 0 && <small>{duration()}分</small>}
      </div>
      {!!conflicts.length && (
        <div className="notice" role="status">
          時間が重なる予定　{[...new Set(conflicts.map((x) => x.title))].join('、')}
        </div>
      )}
      {(!start || !end) && <small>空きが見つからない場合は時刻か日付を変更してください。</small>}
      <Field label="メモ（任意）">
        <textarea
          value={detail}
          rows={2}
          onChange={(e) => {
            write(e.target.value)
            mark(true)
          }}
        />
      </Field>
      <small role="status">{message}日本時間・終日を除く。保存先はこのブラウザのみです。</small>
    </Dialog>
  )
}

function CalendarGrid({ s, rows, days, day, select, week, month }) {
  const ref = useRef(null)
  const keyboardDay = useRef('')
  useLayoutEffect(() => {
    if (keyboardDay.current !== day) return
    keyboardDay.current = ''
    ref.current?.querySelector('[data-day="' + day + '"]')?.focus()
  }, [day])
  const buttons = useMemo(
    () => days.map((d) => ({ d, entries: rows.filter((x) => selectedDate(x, d)) })),
    [days, rows],
  )
  function keyed(e, d) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const shift = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!shift) return
    e.preventDefault()
    const next = addDays(d, shift)
    keyboardDay.current = next
    select(next, '', false)
  }
  return (
    <div
      className={'month-view' + (week ? ' single-week' : '')}
      ref={ref}
      role="group"
      aria-label="日付を選択。矢印キーで移動"
    >
      {weekdays.map((label) => (
        <div className="weekday" key={label}>
          {label}
        </div>
      ))}
      {buttons.map(({ d, entries }) => {
        const other = !week && !d.startsWith(month)
        const today = d === s.b.today
        const count = week ? 8 : 2
        return (
          <button
            key={d}
            data-day={d}
            aria-description={
              dateText(d) +
              '　' +
              (entries.length
                ? entries.length + '件　' + entries.map((x) => x.title).join('、')
                : '予定なし')
            }
            aria-pressed={d === day}
            aria-current={today ? 'date' : undefined}
            className={'day-cell' + (other ? ' outside' : '')}
            onClick={() => select(d)}
            onKeyDown={(e) => keyed(e, d)}
            tabIndex={d === day ? 0 : -1}
          >
            <span className="day-no">
              {d.endsWith('-01') || week ? dateShort(d) : Number(d.slice(-2))}
            </span>
            {!!entries.length && (
              <span className="day-dots">
                {entries.slice(0, 3).map((x) => (
                  <i key={x.id} data-tone={tone(x)} />
                ))}
              </span>
            )}
            {entries.slice(0, count).map((x) => (
              <span className="day-line" key={x.id} data-tone={tone(x)} title={busyTitle(x, d)}>
                {week && x.time && <time>{x.time}</time>}
                {x.day < d ? '… ' : ''}
                {week ? x.title : compactTitle(x)}
              </span>
            ))}
            {entries.length > count && <span className="day-rest">ほか{entries.length - count}件</span>}
          </button>
        )
      })}
    </div>
  )
}
export function PlanWork({ s, work, reserve, showTitle = true }) {
  const w = actionOf(work)
  const active = !!s.d.timer && s.d.timer.task === work.task?.id
  const start = () => (work.task ? s.startTime(w) : s.act(w, 'start'))
  return (
    <div className="plan-action">
      {showTitle && <b>{w.title}</b>}
      <div className="row">
        {active ? (
          <small>計測中</small>
        ) : (
          !s.d.timer && (
            <Btn variant="small begin" icon={Play} onClick={start}>
              {s.rehearsalFor(w) ? '練習へ' : '始める'}
            </Btn>
          )
        )}
        {reserve && (
          <Btn variant="small" icon={Clock3} onClick={() => reserve(work)}>
            時間を確保
          </Btn>
        )}
        <button
          className="text-skip"
          onClick={() => (work.task ? s.open('tasks', w) : s.act(w, 'edit'))}
        >
          {work.task ? '編集' : '確認'}
        </button>
        <small>目安 {w.minutes}分</small>
      </div>
    </div>
  )
}
function DayRow({ s, row: x, edit, day, scope, pid, target }) {
  const [more, setMore] = useState(false)
  const issue = slotIssue(s.dates, x, s.b.today)
  const projects = x.projects.filter((p) => inRole(p, scope) && (!pid || p.id === pid))
  const current = projects[0]
  const all = more || projects.length < 2
  const record = x.record && s.records.find((r) => r.id === x.record)
  const deskLabel = (p) =>
    x.kind !== 'event' ? '作業机' : meetingDraft(p, x) ? 'メモの続き' : '会議メモ'
  const rehearsal =
    x.kind === 'event' && /発表\s*練習|リハーサル|リハ\b|rehearsal|practice\s+talk/i.test(x.title)
  return (
    <article className={'day-detail' + (target === x.id ? ' highlighted' : '')} data-tone={tone(x)}>
      <header>
        <small>
          {x.tag || '予定'}
          {x.done ? '・完了' : ''}
        </small>
        {x.time && <time>{sourceTime(x)}</time>}
        {x.slot && (
          <button
            aria-label={x.title + ' の作業枠を編集'}
            className="text-skip"
            onClick={() => edit({ row: x })}
          >
            <Pencil size={14} />
            編集
          </button>
        )}
      </header>
      <h3>{x.title}</h3>
      {issue && (
        <button className="text-skip slot-issue" onClick={() => edit({ row: x })}>
          <Clock3 size={14} />
          {issue}　時間を調整
        </button>
      )}
      {x.endDay > x.day && (
        <small>
          {dateShort(x.day)}〜{dateShort(x.endDay)}
        </small>
      )}
      {x.detail && <p>{x.detail}</p>}
      {x.kind !== 'slot' && (
        <div className="day-sources">
          {record && (
            <button className="text-skip" onClick={() => s.view(record.id)}>
              <FileText size={14} />
              登録資料
            </button>
          )}
          {!!safeURL(x.url) && (
            <Link href={x.url}>
              {labels[x.source] && x.source !== 'folder' ? labels[x.source] : '元を開く'}
            </Link>
          )}
        </div>
      )}
      <div className="day-folders">
        {(all ? projects : [current]).map((p) => (
          <div key={p.id}>
            <button className="text-skip" onClick={() => s.visit(p.id)}>
              <FolderOpen size={14} />
              {labelOf(p)}
            </button>
            <button
              className="text-skip"
              onClick={() => {
                const item = x.work.map(actionOf).find((w) => w.pid === p.id)
                const origin =
                  x.kind === 'event'
                    ? { event: x }
                    : {
                        docId: item?.draftId || item?.fromDraft,
                        record: x.record || item?.record || item?.fromRecord,
                      }
                s.bench(p.id, { ...origin, day, fromPlan: true })
              }}
              aria-label={labelOf(p) + 'の' + deskLabel(p)}
            >
              <NotebookPen size={14} />
              {deskLabel(p)}
            </button>
            {rehearsal && p.coach && <PresentationActions s={s} p={p} className="plan-deck" />}
          </div>
        ))}
        {projects.length > 1 && (
          <button className="text-skip" aria-expanded={more} onClick={() => setMore(!more)}>
            {all ? '閉じる' : 'ほか' + (projects.length - 1) + '研究'}
          </button>
        )}
      </div>
      {x.work
        .filter((w) => !actionOf(w).pid || projects.some((p) => p.id === actionOf(w).pid))
        .map((w) => (
          <PlanWork
            key={actionOf(w).key || actionOf(w).id}
            s={s}
            work={w}
            showTitle={actionOf(w).title !== x.title}
            reserve={!x.slot ? (w) => edit({ work: w, day: s.b.today }) : null}
          />
        ))}
      {x.kind === 'goal' && current && (
        <button className="text-skip" onClick={() => s.visit(current.id, 'goals')}>
          目標を見る
          <ArrowRight size={14} />
        </button>
      )}
    </article>
  )
}

function Listed({ rows, choose, day }) {
  const grouped = new Map()
  for (const x of rows) {
    const date = x.day < day ? day : x.day
    if (!grouped.has(date)) grouped.set(date, [])
    grouped.get(date).push(x)
  }
  return (
    <div className="list-days">
      {Array.from(grouped, ([date, entries]) => (
        <div key={date}>
          <strong>{dateText(date)}</strong>
          {entries.map((x) => (
            <button data-tone={tone(x)} key={x.id} onClick={() => choose(date, x.id)}>
              <span>{x.tag}</span>
              <time>{x.time || ''}</time>
              <b>{x.title}</b>
              <small>
                {x.projects.length > 1
                  ? x.projects.length + '研究'
                  : x.projects[0]?.short || x.projects[0]?.title}
              </small>
            </button>
          ))}
        </div>
      ))}
      {!rows.length && <div className="soft-empty">この期間の予定はありません。</div>}
    </div>
  )
}

export function Planner({ s }) {
  const today = s.b.today
  const { mode = 'month', role = 'all', group = '', text = '' } = s.plan || {}
  const update = (values) => s.setPlan((prev) => ({ ...prev, ...values }))
  const view = (mode) => update({ mode })
  const filter = (group) => update({ group, id: '' })
  const search = (text) => update({ text, id: '' })
  const [editing, edit] = useState(null)
  const detail = useRef(null)
  const grid = useRef(null)
  const revealDay = () => {
    if (detail.current?.parentElement?.clientWidth <= 845) {
      detail.current.scrollIntoView({ block: 'start' })
      detail.current.querySelector('h2')?.focus({ preventScroll: true })
    }
  }
  const jump = s.plan?.jump
  useEffect(() => {
    if (!jump) return
    const frame = requestAnimationFrame(revealDay)
    return () => cancelAnimationFrame(frame)
  }, [jump])
  const day = s.plan?.day || today
  const pid = s.plan?.pid || ''
  const target = s.plan?.id || ''
  const choose = (d, id = '', reveal = true) => {
    update({ day: d, pid, id, jump: '' })
    if (reveal) requestAnimationFrame(revealDay)
  }
  const shift = (n) => choose(mode === 'week' ? addDays(day, n * 7) : offsetMonth(day, n), '', false)
  const days = useMemo(() => calendarDays(day, mode === 'week'), [day, mode])
  const rows = useMemo(
    () => filterPlan(s.dates, { role, pid, group, text }),
    [s.dates, role, pid, group, text],
  )
  const visible = rows.filter(
    (x) =>
      (x.endDay || x.day) >= (mode === 'week' ? days[0] : day.slice(0, 7) + '-01') &&
      (mode === 'week' ? x.day <= days.at(-1) : x.day.slice(0, 7) <= day.slice(0, 7)),
  )
  const entries = rows
    .filter((x) => selectedDate(x, day))
    .sort((a, b) => Number(b.id === target) - Number(a.id === target))
  const next = rows.find((x) => x.day > day)
  const prev = rows.findLast((x) => (x.endDay || x.day) < day)
  const choices = s.d.projects.filter((p) => inRole(p, role))
  const tasks = availableWork(s.d, s.items, s.dates, today, { pid, role })
  const reserve = () => edit({ day, pid })
  const title = mode === 'week' ? formatDay(days[0]) + ' 〜 ' + formatDay(days.at(-1)) : monthTitle(day)
  return (
    <div className="desk-page planner">
      <header className="desk-intro">
        <div>
          <small className="desk-date">日本時間　{visible.length}件</small>
          <h1>研究の予定</h1>
        </div>
        <div className="row">
          <Btn
            variant="small ghost"
            icon={Download}
            disabled={!visible.length}
            title="表示期間の予定をカレンダー用ファイルに保存"
            onClick={async () => {
              try {
                download(
                  'Research-OS-' + (mode === 'week' ? days[0] : day.slice(0, 7)) + '.ics',
                  await exportSchedule(visible),
                  'text/calendar;charset=utf-8',
                )
              } catch {
                s.notify(
                  '予定を書き出せませんでした。ブラウザでダウンロードが許可されているか確認してください。',
                  true,
                )
              }
            }}
          >
            .ics
          </Btn>
          <Btn icon={Plus} variant="primary" onClick={reserve}>
            作業枠
          </Btn>
        </div>
      </header>
      <div className="plan-filters">
        <Switches
          label="著者の区分"
          value={role}
          set={(role) => update({ role, pid: '', id: '' })}
          items={roles}
        />
        <select
          aria-label="研究で絞り込む"
          value={pid}
          onChange={(e) => update({ pid: e.target.value, id: '' })}
        >
          <option value="">すべての研究</option>
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {labelOf(p)}
            </option>
          ))}
        </select>
        <select aria-label="種類で絞り込む" value={group} onChange={(e) => filter(e.target.value)}>
          <option value="">すべての種類</option>
          <option value="deadline">締切</option>
          <option value="event">予定・発表</option>
          <option value="work">作業・目標</option>
          <option value="slot">作業枠</option>
          <option value="optional">任意</option>
        </select>
        <label className="agenda-find">
          <Search size={15} />
          <input
            type="search"
            aria-label="予定を検索"
            placeholder="予定を検索"
            value={text}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <div className="plan-split">
        <section className="plan-main" aria-label="予定表" ref={grid}>
          <header className="plan-controls">
            <div className="row tight">
              <Btn
                variant="icon ghost"
                icon={ChevronLeft}
                aria-label={mode === 'week' ? '前週' : '前月'}
                onClick={() => shift(-1)}
              />
              <h2 aria-live="polite" tabIndex={-1}>
                {title}
              </h2>
              <Btn
                variant="icon ghost"
                icon={ChevronRight}
                aria-label={mode === 'week' ? '翌週' : '翌月'}
                onClick={() => shift(1)}
              />
            </div>
            <Btn variant="small" onClick={() => choose(today, '', false)}>
              今日
            </Btn>
            <Switches value={mode} set={view} items={formats} label="予定の表示" />
          </header>
          {mode === 'list' ? (
            <Listed rows={visible} choose={choose} day={day.slice(0, 7) + '-01'} />
          ) : (
            <CalendarGrid
              s={s}
              rows={rows}
              days={days}
              day={day}
              select={choose}
              week={mode === 'week'}
              month={day.slice(0, 7)}
            />
          )}
          <div className="plan-subrow">
            <div className="legend-row">
              {[
                ['event', '予定'],
                ['deadline', '締切'],
                ['slot', '作業枠'],
                ['task', '作業・目標'],
                ['optional', '任意'],
              ].map(([kind, label]) => (
                <span data-tone={kind} key={kind}>
                  {label}
                </span>
              ))}
            </div>
            {(text || role !== 'all' || group || pid) && (
              <button className="text-skip" onClick={() => s.setPlan({ day, mode })}>
                絞り込み解除
              </button>
            )}
          </div>
          {visible.length === 0 && rows.length > 0 && (
            <div className="calendar-jump">
              <small>この期間の予定はありません</small>
              {next ? (
                <button className="text-skip" onClick={() => choose(next.day, next.id, false)}>
                  {dateText(next.day)}の予定へ <ArrowRight size={15} />
                </button>
              ) : (
                prev && (
                  <button className="text-skip" onClick={() => choose(prev.day, prev.id, false)}>
                    前の予定へ
                  </button>
                )
              )}
            </div>
          )}
        </section>
        <aside ref={detail} className="plan-detail" aria-label="選択した日の予定">
          <div className="between">
            <div>
              <small>
                {day === today ? '今日' : day > today ? countdown(day) : day.slice(0, 4) + '年'}
              </small>
              <h2 tabIndex={-1}>{dateText(day)}</h2>
            </div>
            <div className="row">
              <button
                type="button"
                className="text-skip back-to-grid"
                onClick={() => {
                  grid.current.scrollIntoView({ block: 'start' })
                  const selected =
                    grid.current.querySelector('.day-cell[aria-pressed="true"]') ||
                    grid.current.querySelector('h2')
                  selected?.focus({ preventScroll: true })
                }}
              >
                <ArrowUp size={14} />
                {mode === 'list' ? '一覧へ' : '予定表へ'}
              </button>
              <Btn icon={Plus} variant="icon" aria-label="この日に作業枠を作る" onClick={reserve} />
            </div>
          </div>
          {entries.map((x) => (
            <DayRow
              key={x.id}
              s={s}
              row={x}
              edit={edit}
              day={day}
              scope={role}
              pid={pid}
              target={target}
            />
          ))}
          {!entries.length && (
            <p className="no-day">
              {!rows.length && (text || group || pid || role !== 'all')
                ? '条件に合う予定はありません。'
                : 'この日の研究予定はありません。'}
            </p>
          )}
          <div className="day-jumps">
            {prev && (
              <button className="text-skip" onClick={() => choose(prev.endDay || prev.day, prev.id)}>
                <ChevronLeft size={14} />
                {dateShort(prev.endDay || prev.day)} 前の予定
              </button>
            )}
            {next && (
              <button className="text-skip" onClick={() => choose(next.day, next.id)}>
                次の予定 {dateShort(next.day)}
                <ChevronRight size={14} />
              </button>
            )}
          </div>
          {day >= today && !!tasks.length && (
            <div className="to-schedule">
              <h3>この日に作業を入れる</h3>
              <small>締切を変えず、準備の時間を確保します。</small>
              {tasks.slice(0, 5).map((w) => {
                const x = actionOf(w)
                return (
                  <button key={x.key || x.id} onClick={() => edit({ work: w, day, pid })}>
                    <span>{x.title}</span>
                    <small>
                      {x.minutes}分<Plus size={14} />
                    </small>
                  </button>
                )
              })}
              {tasks.length > 1 && (
                <button className="text-skip arrange-open" onClick={() => edit({ batch: true })}>
                  <CalendarClock size={15} />
                  まとめて予定を組む
                </button>
              )}
              {tasks.length > 5 && (
                <button className="text-skip" onClick={() => s.go('tasks')}>
                  すべての作業を見る <ChevronRight size={14} />
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
      {editing?.batch ? (
        <WorkPlanner
          s={s}
          day={day}
          work={tasks}
          close={() => edit(null)}
          saved={(day, id) => {
            update({ day, id, group: '', text: '', jump: id })
          }}
        />
      ) : (
        editing && (
          <SessionEditor
            s={s}
            request={editing}
            close={() => edit(null)}
            saved={(d, remove) => choose(remove ? day : d, '', false)}
          />
        )
      )}
    </div>
  )
}
