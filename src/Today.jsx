import { useMemo, useState } from 'react'
import { useDeskTime } from './useDeskTime.js'
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  NotebookPen,
  Pencil,
  Play,
  Plus,
} from 'lucide-react'
import { Btn, Switches, Link } from './ui'
import { upcoming } from './model.js'
import { recentWriting } from './writing.js'
import { SessionEditor } from './Planner.jsx'
import { WorkPlanner } from './WorkPlanner.jsx'
import { availableWork, filterPlan, homeWork, stillAhead } from './planner.js'
import { nextMeeting } from './preparation.js'
import { Preparation, ContinueHere } from './Preparation.jsx'
import { NextTalk } from './ResearchView'
import { DeferButton } from './Defer'
import { dateText, daysLeft, safeURL } from './data.js'
import { sourceLabel } from './intake.js'
import { stamp } from './live.js'
import { VenueLabel } from './VenueLabel'
import './today.css'

const keyOf = (x) => x.key || x.id
const dateShort = (day) => Number(day.slice(5, 7)) + '/' + Number(day.slice(8))
const when = (day) =>
  !day ? '' : daysLeft(day) === 0 ? '今日' : daysLeft(day) === 1 ? '明日' : dateShort(day)
function NextAction({ s, item: x, edit, paint, slot }) {
  const [expanded, reveal] = useState(false)
  const p = s.d.projects.find((p) => p.id === x.pid)
  const record = s.records.find((r) => r.id === (x.record || x.fromRecord))
  const url = safeURL(x.url || x.link)
  const openDesk = () =>
    s.bench(p.id, {
      docId: x.draftId || x.fromDraft,
      record: record?.id,
      context: !!(x.draftId || x.fromDraft) ? false : !!url && !record,
    })
  const start = () => {
    if (x.key) {
      if (s.act(x, 'start')) return
    } else s.startTime(x)
    if (p) openDesk()
  }
  const active = s.d.timer && s.d.timer.task === x.id
  const source = x.key ? sourceLabel[x.kind] || '資料' : x.source || 'タスク'
  return (
    <article className="now-action">
      <div className="now-meta">
        {p && (
          <button className="project-path" title={p.title} onClick={() => s.visit(p.id)}>
            <span style={{ background: paint(p, s.d.projects.indexOf(p))[1] }} />
            {p.short || p.title}
          </button>
        )}
        <span>
          {x.key ? '確認候補' : 'タスク'}　{source !== 'タスク' && source}
        </span>
        {x.due && (
          <time className={daysLeft(x.due) < 0 ? 'red' : ''} dateTime={x.due}>
            {dateText(x.due)}
            {x.liveTime ? '　' + x.liveTime : ''}
          </time>
        )}
      </div>
      <h3>
        <button onClick={() => reveal(!expanded)} aria-expanded={expanded}>
          {x.title}
          <ChevronDown size={15} />
        </button>
      </h3>
      {expanded && (
        <div className="now-evidence">
          {(x.evidence || x.why) && <p>{x.evidence || x.why}</p>}
          <div className="row">
            <button
              className="text-skip"
              onClick={() => (x.key ? s.act(x, 'edit') : s.open('tasks', x))}
            >
              <Pencil size={14} />
              内容を編集
            </button>
            {x.key && (
              <button className="text-skip" onClick={() => s.act(x, 'keep')}>
                <Plus size={14} />
                タスクに残す
              </button>
            )}
            {!!record && (
              <button className="text-skip" onClick={() => s.view(record.id, x.page || 1)}>
                <FileText size={14} />
                登録資料
              </button>
            )}
          </div>
        </div>
      )}
      <div className="now-options">
        {!s.d.timer && (
          <Btn icon={Play} variant="small begin" onClick={start} aria-description={x.title}>
            {s.rehearsalFor(x) ? '練習へ' : '始める'}
            <span>{x.minutes}分</span>
          </Btn>
        )}
        {p && (
          <Btn variant="small" icon={NotebookPen} onClick={openDesk}>
            作業机
          </Btn>
        )}
        {url ? (
          <Link href={url}>元を開く</Link>
        ) : (
          record && (
            <button className="text-skip" onClick={() => s.view(record.id, x.page || 1)}>
              資料を開く
            </button>
          )
        )}
        {!active && (
          <button
            className="text-skip"
            onClick={() =>
              edit(slot ? { row: slot } : { work: x.key ? { suggestion: x } : { task: x } })
            }
            title={slot ? '作業枠を編集' : undefined}
          >
            <Clock3 size={14} />
            {slot ? when(slot.day) + ' ' + slot.time : '時間を確保'}
            {slot && <Pencil size={13} />}
          </button>
        )}
      </div>
      <div className="now-outcome">
        <small title={x.why}>{x.why || x.source || ''}</small>
        {!active && (
          <div className="signal-decisions">
            <button onClick={() => (x.key ? s.act(x, 'finish') : s.done(x))}>
              <Check size={13} />
              済み
            </button>
            {x.key && (
              <>
                <DeferButton s={s} item={x} />
                <button onClick={() => s.act(x, 'hide')}>不要</button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function SlotChanges({ issues, edit }) {
  if (!issues.size) return null
  const actions = [...issues].map(([row, reason]) => (
    <button key={row.id} onClick={() => edit({ row })}>
      <span>
        <small>
          {dateShort(row.day)} {row.slot.start}　{reason}
        </small>
        <b>{row.title}</b>
      </span>
      <span>
        時間を調整 <ChevronRight size={14} />
      </span>
    </button>
  ))
  return (
    <div className="slot-changes">
      {issues.size > 1 ? (
        <details>
          <summary>見直す作業枠　{issues.size}件</summary>
          {actions}
        </details>
      ) : (
        actions
      )}
    </div>
  )
}

function TopWork({ s, budget, setBudget, paint, decisions }) {
  const [selected, pick] = useState('')
  const [work, edit] = useState(null)
  const [all, expand] = useState(false)
  const [showFuture, includeFuture] = useState(false)
  const plain = upcoming(s.d)
  const tasks = [...plain, ...s.items]
  const queue = homeWork(
    tasks.filter((x) => !budget || x.minutes <= budget),
    s.dates,
    s.b.today,
    s.d.timer?.task,
  )
  const visible = showFuture ? [...queue.current, ...queue.future] : queue.current
  const slotFor = (x) => queue.reserved.get(keyOf(x))
  const unscheduled = availableWork(s.d, s.items, s.dates, s.b.today, { budget })
  const current = visible.find((x) => keyOf(x) === selected) || visible[0]
  const choices = visible.filter((x) => x !== current)
  return (
    <section className="top-work">
      <header className="today-heading">
        <h2>
          今日の作業 <small>{visible.length}</small>
        </h2>
        <div className="row">
          {!!tasks.length && (
            <select
              aria-label="作業時間の目安"
              className="time-choice"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            >
              {[
                [0, '時間で絞る'],
                [10, '10分以内'],
                [25, '25分以内'],
                [45, '45分以内'],
                [60, '1時間以内'],
              ].map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <button onClick={() => s.go('tasks')} className="text-skip">
            一覧
            <ChevronRight size={14} />
          </button>
        </div>
      </header>
      <SlotChanges issues={queue.issues} edit={edit} />
      {current ? (
        <NextAction
          key={keyOf(current)}
          item={current}
          paint={paint}
          s={s}
          edit={edit}
          slot={slotFor(current)}
        />
      ) : (
        <div className="now-empty">
          <p>
            {queue.future.length
              ? '残りの作業は明日以降に予定されています。'
              : budget
                ? 'この時間に収まる作業はありません。'
                : '今のところ、未完了の作業はありません。'}
          </p>
          {queue.future.length ? (
            <Btn
              variant="small"
              icon={CalendarDays}
              onClick={() => {
                const next = slotFor(queue.future[0])
                s.calendar(next.day, '', next.id)
              }}
            >
              次の作業枠を開く
            </Btn>
          ) : budget ? (
            <Btn variant="small" onClick={() => setBudget(0)}>
              すべての時間を表示
            </Btn>
          ) : (
            <div className="row">
              <Btn icon={NotebookPen} variant="small" onClick={() => s.capture()}>
                メモを残す
              </Btn>
              <Btn icon={Plus} variant="small" onClick={() => s.open('tasks')}>
                タスクを追加
              </Btn>
            </div>
          )}
        </div>
      )}
      <div className="next-picks">
        {choices.slice(0, all ? choices.length : 2).map((x) => {
          const p = s.d.projects.find((p) => p.id === x.pid)
          const slot = slotFor(x)
          return (
            <button key={keyOf(x)} onClick={() => pick(keyOf(x))} title={x.title}>
              <i style={{ background: p ? paint(p, s.d.projects.indexOf(p))[1] : 'var(--line)' }} />
              <span>{x.title}</span>
              <small className={x.due && daysLeft(x.due) < 0 ? 'red' : ''}>
                {slot && (!x.due || slot.day <= x.due)
                  ? (slot.day === s.b.today ? '' : when(slot.day) + ' ') + slot.slot.start
                  : when(x.due)}
              </small>
              <small>{x.minutes}分</small>
              <ChevronRight size={14} />
            </button>
          )
        })}
      </div>
      <div className="today-queue-bottom">
        {choices.length > 2 && (
          <button className="text-skip" aria-expanded={all} onClick={() => expand(!all)}>
            {all ? '折りたたむ' : 'ほか' + (choices.length - 2) + '件も見る'}
            <ChevronDown size={14} />
          </button>
        )}
        {!!queue.future.length && (
          <button
            className="text-skip"
            aria-pressed={showFuture}
            onClick={() => {
              includeFuture(!showFuture)
              expand(!showFuture)
            }}
          >
            <CalendarDays size={14} />
            {showFuture ? '予定済みを隠す' : '明日以降に予定済み ' + queue.future.length + '件'}
          </button>
        )}
        {unscheduled.length > 1 && (
          <button className="text-skip" onClick={() => edit({ batch: true })}>
            <CalendarClock size={15} />
            予定を組む
          </button>
        )}
        {!!tasks.length && (
          <button className="text-skip" onClick={() => s.open('tasks')}>
            <Plus size={14} />
            タスク
          </button>
        )}
      </div>
      {decisions}
      {work?.batch ? (
        <WorkPlanner
          s={s}
          day={s.b.today}
          work={unscheduled}
          close={() => edit(null)}
          saved={(day, id) => s.calendar(day, '', id)}
        />
      ) : (
        work && <SessionEditor s={s} request={{ ...work, day: s.b.today }} close={() => edit(null)} />
      )}
    </section>
  )
}

function groupedDates(dates) {
  const out = []
  for (const r of dates) {
    const last = out.at(-1)
    const series =
      r.source === 'calendar' && !r.slot && !r.work.length && r.projects.length > 1
        ? JSON.stringify([r.title, r.projects.map((p) => p.id).sort()])
        : ''
    if (series && last?.series === series && last.first.day !== r.day) {
      last.following.push(r)
    } else if (last?.first.day === r.day) last.sameDay.push(r)
    else out.push({ first: r, series, following: [], sameDay: [] })
  }
  return out
}

function Soon({ s, now }) {
  const [scope, select] = useState('all')
  const future = s.dates.filter((x) => stillAhead(x, s.b.today, now))
  const filtered = filterPlan(future, {
    role: scope === 'coauthor' ? scope : 'all',
    group: scope === 'deadline' ? scope : '',
  })
  const items = groupedDates(filtered)
  const first = items[0]?.first
  const jump = (row) =>
    s.calendar(row && row.day > s.b.today ? row.day : s.b.today, '', row?.id || '', scope)
  const tabs = [
    ['all', '直近'],
    ['deadline', '締切'],
  ]
  if (s.d.projects.some((p) => p.role === '共著')) tabs.push(['coauthor', '共著'])
  return (
    <section className="soon">
      <header className="today-heading">
        <h2>
          <button onClick={() => jump(first)}>
            予定
            <ChevronRight size={15} />
          </button>
        </h2>
        <Switches items={tabs} label="予定の絞り込み" value={scope} set={select} />
      </header>
      {!!items.length ? (
        <div className="soon-list">
          {items.slice(0, 4).map(({ first: x, sameDay, following }) => {
            const p = x.projects[0]
            const day = x.day
            const time = x.time || (x.endDay > x.day ? '〜' + dateShort(x.endDay) : '')
            const caption = x.projects.length > 1 ? x.projects.length + '研究' : p?.short || p?.title
            return (
              <div key={x.id} className="soon-day" data-tone={x.optional ? 'optional' : x.kind}>
                <button className="soon-open" onClick={() => jump(x)}>
                  <time dateTime={day}>
                    <b>{when(day)}</b>
                    <small>
                      {daysLeft(day) < 0
                        ? '期間中'
                        : new Date(day + 'T12:00').toLocaleDateString('ja-JP', { weekday: 'short' }) +
                          '曜'}
                    </small>
                  </time>
                  <span className="soon-label">
                    <b>
                      {x.title}
                      {sameDay.length > 0 && <em>ほか{sameDay.length}件</em>}
                    </b>
                    <small>{[time, caption].filter(Boolean).join('　')}</small>
                  </span>
                  <ChevronRight size={14} />
                </button>
                {!!following.length && (
                  <div className="soon-series">
                    <small>以降</small>
                    {following.slice(0, 5).map((y) => (
                      <button className="text-skip" key={y.id} title={y.time} onClick={() => jump(y)}>
                        {dateShort(y.day)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="no-day">該当する予定はありません。</p>
      )}
      <button className="text-skip open-calendar" onClick={() => jump(first)}>
        <CalendarDays size={15} />
        カレンダーを開く
        <ArrowRight size={14} />
      </button>
    </section>
  )
}
export function Resumes({ s, projects }) {
  const docs = useMemo(() => recentWriting(s.d.projects), [s.d.projects])
  const list = docs.length ? docs.slice(0, 4) : projects.slice(0, 3).map((p) => ({ p }))
  if (!list.length) return null
  return (
    <section className="active-writing">
      <header className="today-heading">
        <h2>{docs.length ? '執筆の続き' : '作業机を開く'}</h2>
        <button className="text-skip" onClick={() => s.show({ type: 'report' })}>
          進捗報告
          <ChevronRight size={14} />
        </button>
      </header>
      {list.map(({ p, doc }) => (
        <button key={doc?.id || p.id} onClick={() => s.bench(p.id, { docId: doc?.id })}>
          <NotebookPen size={19} />
          <span>
            <b>{doc?.title || p.short || p.title}</b>
            {doc ? (
              <small>
                {p.short || p.title} ・ {stamp(doc.updated)}
              </small>
            ) : (
              <VenueLabel venue={p.venue} />
            )}
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
    </section>
  )
}
export function Today({ s, budget, setBudget, paint, decisions }) {
  const now = useDeskTime()
  const meeting = nextMeeting(s.dates, s.b.today, now)
  return (
    <>
      <ContinueHere s={s} />
      <Preparation s={s} first={meeting} now={now} paint={paint} />
      <div className="today-grid">
        <TopWork {...{ s, budget, setBudget, paint, decisions }} />
        <Soon s={s} now={now} />
      </div>
      <NextTalk s={s} meeting={meeting} />
    </>
  )
}
