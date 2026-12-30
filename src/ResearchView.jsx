import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDeskTime } from './useDeskTime.js'
import { stillAhead } from './planner.js'
import {
  directoryActivity,
  directoryIndex,
  directoryMatch,
  nextMeeting,
  meetingKit,
  inOrder,
  presentationMaterial,
  nextPresentation,
  resumeReading,
} from './preparation'
import {
  ChevronRight,
  CalendarDays,
  BookOpen,
  FileText,
  Folder,
  Layers3,
  Pin,
  Play,
  Pencil,
  Plus,
  Trash2,
  Check,
  ArrowUpRight,
  Files,
  Link2,
  NotebookPen,
} from 'lucide-react'
import { Btn, Dialog, Field, Link, ToolLink, SearchBox, Switches } from './ui'
import { clock, dateText, daysLeft, replaceBy } from './data'
import { meetingKey } from './writing.js'
import { suggestionKey } from './intake'
import { current } from './library'
import {
  connectionsOf,
  groupOf,
  groups,
  keyOf,
  matchesQuery,
  recordKey,
  resolveRef,
  scheduleOf,
  shelfOf,
} from './research'
import { MaterialShelf } from './Materials'
import { shelfRecords } from './live'
import { UpdatesBrief } from './Updates'
import { conferenceLabel } from './venues'
import { VenueLabel } from './VenueLabel'
import './research.css'

export function Ref({ s, item, large = false }) {
  const target = resolveRef(s.records, item)
  if (!target) return null
  const { r, v, page, external } = target
  const title = item.label || r.tag || r.name
  const pages = item.page && v.pages.length > 1
  const cover = large && v.cover
  const body = (
    <>
      {cover ? (
        <img src={cover} alt="" />
      ) : external ? (
        <Link2 size={15} />
      ) : (
        <FileText strokeWidth={1.65} size={large ? 17 : 14} />
      )}
      <span>
        <b>{title}</b>
        {large && <small>{r.name}</small>}
      </span>
      {pages && <em>p. {page}</em>}
      {external ? <ArrowUpRight className="to-link" size={14} /> : large && <ChevronRight size={15} />}
    </>
  )
  const cls = large ? 'paper-ref paper-pick' : 'paper-ref'
  const desc = r.name + (pages ? '　p. ' + page : '') + (external ? '（別タブ）' : '')
  return external ? (
    <a
      className={cls}
      href={external}
      title={desc}
      target="_blank"
      rel="noopener noreferrer"
      aria-description="別タブで開く"
    >
      {body}
    </a>
  ) : (
    <button
      className={cls}
      aria-description="資料を開く"
      title={desc}
      onClick={() => s.view(r.id, page, v.id)}
    >
      {body}
    </button>
  )
}
function References({ s, refs }) {
  const list = refs?.filter((item) => resolveRef(s.records, item))
  return list?.length ? (
    <div className="paper-refs">
      {list.map((item, i) => (
        <Ref key={i} s={s} item={item} />
      ))}
    </div>
  ) : null
}
function RowTitle({ children, extra, count }) {
  return (
    <header className="paper-heading">
      <h2>
        {children}
        {count > 0 && <small>{count}</small>}
      </h2>
      {extra}
    </header>
  )
}
function NotebookIcon({ color, size = 25 }) {
  return (
    <svg
      aria-hidden="true"
      height={size}
      viewBox="0 0 30 26"
      width={size + 4}
      className="folio-mini"
      style={{ '--ink': color }}
    >
      <path d="M1 4Q1 2 3 2H11Q12 2 13 3L15 5H26Q28 5 28 8V22H1Z" fill="currentColor" />
      <path d="M4 7.7 25 6.4 26 19H4Z" fill="var(--paper)" stroke="currentColor" strokeWidth=".5" />
      <path
        d="M3 8.5H27Q29 8.5 29 10.5L28 21.3Q27.7 23.5 25.5 23.5H4Q1.8 23.5 1.6 21.3L1 10.5Q1 8.5 3 8.5Z"
        className="folio-face"
        stroke="currentColor"
        strokeWidth=".72"
      />
    </svg>
  )
}
function Tags({ s, p, paint, activity, match }) {
  const venue = conferenceLabel(p.venue)
  const count = s.records.filter((r) => r.pid === p.id).length + s.live.filesFor(p.id).length
  const { tasks, checks, next } = activity
  const color = paint(p, s.d.projects.indexOf(p))[1]
  return (
    <button
      className="index-line"
      data-destination={p.id}
      onClick={() => s.visit(p.id)}
      aria-description="研究フォルダを開く"
      style={{ '--ink': color }}
    >
      <NotebookIcon color={color} />
      <span className="index-core">
        <span className="index-label">
          <strong>
            {p.title}
            {p.pin && <Pin size={13} />}
          </strong>
          <VenueLabel venue={p.venue} caption={venue} />
        </span>
        <small>{match || p.summary || p.question || p.goal || (!venue && p.venue) || p.phase}</small>
      </span>
      <span className="index-role">
        {p.role || p.phase}
        {p.period && <small>{p.period}</small>}
      </span>
      <span className="index-size">
        <span>資料 {count}</span>
        {(!!tasks || !!checks) && (
          <small className="index-work">
            {[tasks && '作業 ' + tasks, checks && '候補 ' + checks].filter(Boolean).join(' ・ ')}
          </small>
        )}
        {next && (
          <small title={next.title}>{next.day < s.b.today ? '期間中' : dateText(next.day)}</small>
        )}
      </span>
      <ChevronRight size={15} />
    </button>
  )
}
export function GroupStrip({ s }) {
  const all = groups(
    s.d.projects.filter((p) => p.phase !== '完了'),
    groupOf,
  )
  if (all.length < 2) return null
  return (
    <nav className="desk-topics" aria-label="研究分野を開く">
      {all.map(([name, rows]) => (
        <button key={name} onClick={() => s.browse(name)}>
          <Folder size={15} />
          {name}
          <small>{rows.length}</small>
        </button>
      ))}
    </nav>
  )
}
export function Directory({ s, rows, paint, grid }) {
  const { role, layout, order } = s.directory
  const change = (patch) => s.setDirectory((prev) => ({ ...prev, ...patch }))
  const root = useRef(null)
  const { folderReturn } = s
  useLayoutEffect(() => {
    const place = folderReturn.current
    if (!place) return
    folderReturn.current = null
    const row = Array.from(root.current.querySelectorAll('[data-destination]')).find(
      (x) => x.dataset.destination === place.id,
    )
    if (!row) return
    const topics = root.current.querySelector('.atlas-sections')
    if (topics) topics.scrollLeft = place.left
    row.focus({ preventScroll: true })
    const target = Math.min(Math.max(66, place.top), Math.max(66, window.innerHeight - 135))
    window.scrollBy({ top: row.getBoundingClientRect().top - target, behavior: 'instant' })
  }, [folderReturn])
  function remember(e) {
    const row = e.target.closest('[data-destination]')
    if (row)
      folderReturn.current = {
        id: row.dataset.destination,
        top: row.getBoundingClientRect().top,
        left: root.current.querySelector('.atlas-sections')?.scrollLeft || 0,
      }
  }
  const [q, type] = [s.query, s.search]
  const [section, set] = [s.section, s.group]
  const now = useDeskTime()
  const indexed = useMemo(
    () => directoryIndex(s.d, s.live, s.dates, s.b.today, now),
    [s.d, s.live, s.dates, s.b.today, now],
  )
  const sets = groups(rows, groupOf)
  const currentGroup = sets.find((x) => x[0] === section)?.[0] || ''
  const roleNames = Array.from(new Set(rows.map((p) => p.role).filter(Boolean)))
  const scope = roleNames.includes(role) ? role : ''
  const activity = directoryActivity(s, now)
  const matches = new Map()
  const counts = new Map()
  for (const p of rows) {
    if (scope && p.role !== scope) continue
    const match = directoryMatch(indexed.get(p.id), q)
    if (match === null) continue
    matches.set(p.id, match)
    const name = groupOf(p)
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  const visible = inOrder(
    rows.filter((p) => matches.has(p.id) && (!currentGroup || groupOf(p) === currentGroup)),
    activity,
    order,
  )
  const grouped =
    order === 'group'
      ? groups(visible, groupOf)
      : [[currentGroup || (order === 'date' ? '次の予定が近い順' : '作業・候補が多い順'), visible]]
  function clear() {
    set('')
    change({ role: '' })
    type('')
  }
  return (
    <div className="atlas" ref={root} onClickCapture={remember}>
      <div className="atlas-options">
        <SearchBox value={q} set={type} placeholder="研究・資料・著者・学会・連絡・作業を検索" />
        {!!roleNames.length && (
          <select
            aria-label="研究の関わり方"
            value={scope}
            onChange={(e) => change({ role: e.target.value })}
          >
            <option value="">全役割</option>
            {roleNames.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <select
          aria-label="研究の並び順"
          value={order}
          onChange={(e) => change({ order: e.target.value })}
        >
          <option value="group">分野別</option>
          <option value="date">予定順</option>
          <option value="work">作業数順</option>
        </select>
        <Switches
          label="フォルダ表示の切替"
          items={[
            ['list', 'リスト'],
            ['grid', 'フォルダ'],
          ]}
          value={layout}
          set={(layout) => change({ layout })}
        />
      </div>
      {!!(scope || currentGroup || q.trim()) && !!visible.length && (
        <div className="atlas-filter">
          <span role="status">
            {[scope, currentGroup, q.trim() && '「' + q.trim() + '」'].filter(Boolean).join(' ・ ')}
            {'　'}
            {visible.length}件
          </span>
          <button className="text-skip" onClick={clear}>
            条件を解除
          </button>
        </div>
      )}
      <div className={'atlas-layout' + (sets.length < 2 ? ' one' : '')}>
        {sets.length > 1 && (
          <nav className="atlas-sections" aria-label="研究分野で絞り込み">
            <button aria-pressed={!currentGroup} onClick={() => set('')}>
              <Layers3 size={16} />
              全分野<small>{matches.size}</small>
            </button>
            {sets.map(([name, r]) => (
              <button key={name} aria-pressed={name === currentGroup} onClick={() => set(name)}>
                <span className="section-dot" style={{ background: paint(r[0])[1] }} />
                {name}
                <small>{counts.get(name) || 0}</small>
              </button>
            ))}
          </nav>
        )}
        <div className="atlas-results">
          {visible.length ? (
            grouped.map(([name, members]) => (
              <section key={name} className="topic-section">
                <RowTitle
                  count={members.length}
                  extra={
                    (order === 'group' || currentGroup) && (
                      <button
                        className="text-skip"
                        onClick={() => s.open('projects', { group: name === '未分類' ? '' : name })}
                        aria-label={'新規　' + name + ' にフォルダを作る'}
                      >
                        <Plus size={15} />
                        新規
                      </button>
                    )
                  }
                >
                  {name}
                </RowTitle>
                {layout === 'grid'
                  ? grid(members, activity)
                  : members.map((p) => (
                      <Tags
                        key={p.id}
                        p={p}
                        paint={paint}
                        s={s}
                        activity={activity.get(p.id)}
                        match={matches.get(p.id)}
                      />
                    ))}
              </section>
            ))
          ) : (
            <div className="soft-empty">
              {rows.length ? (
                <>
                  <p>指定した条件に一致するフォルダがありません。</p>
                  <Btn onClick={clear}>条件を解除</Btn>
                </>
              ) : (
                <p>ここに表示するフォルダはありません。</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function Chronology({ s, p }) {
  if (!p.events?.length) return null
  const calendar = [...p.events].sort((a, b) => a.date.localeCompare(b.date))
  const future = calendar.filter((x) => x.scheduled && (x.endDay || x.date) >= s.b.today)
  const past = calendar.filter((x) => !future.includes(x)).reverse()
  return (
    <section className="chronology">
      {[
        ['予定', future],
        ['これまでの記録', past],
      ].map(([title, list]) =>
        list.length ? (
          <div key={title}>
            <RowTitle count={list.length}>{title}</RowTitle>
            {list.map((x, i) => (
              <div key={i} className="chrono-item">
                <time dateTime={x.date}>
                  {x.date.replaceAll('-', '.')}
                  {x.scheduled && (x.endDay || x.date) < s.b.today && <small>当時の予定</small>}
                </time>
                <div>
                  <strong>{x.label}</strong>
                  {x.detail && <p>{x.detail}</p>}
                  {x.liveURL && <Link href={x.liveURL}>{x.liveSource}で開く</Link>}
                  <References s={s} refs={x.refs} />
                </div>
              </div>
            ))}
          </div>
        ) : null,
      )}
    </section>
  )
}
function Neighbours({ s, p, paint }) {
  const connections = connectionsOf(s.d.projects, p)
  if (!connections.length) return null
  return (
    <section>
      <RowTitle count={connections.length}>関連する研究</RowTitle>
      {connections.map((x) => (
        <button className="neighbour" key={x.id} onClick={() => s.visit(x.id)}>
          <NotebookIcon color={paint(x)[1]} size={18} />
          <span>
            {x.title}
            <VenueLabel venue={x.venue} fallback={<small>{x.role || x.phase}</small>} />
          </span>
          <ChevronRight size={14} />
        </button>
      ))}
    </section>
  )
}
export function Subfolders({ s, p, short = false }) {
  const docs = s.records.filter((r) => r.pid === p.id)
  const count = docs.length + s.live.filesFor(p.id).length
  const parts = groups(docs, shelfOf)
  if (!parts.length) return null
  const reset = () => s.visit(p.id, 'files')
  return (
    <section className="paper-directories">
      {short && (
        <RowTitle
          extra={
            <button className="text-skip" onClick={reset}>
              全{count}件 <ChevronRight size={15} />
            </button>
          }
        >
          資料フォルダ
        </RowTitle>
      )}
      <div className={'shelf-parts' + (short ? ' aside-parts' : '')}>
        {!short && (
          <button onClick={reset} aria-pressed={!s.collection}>
            <Files size={16} />
            すべて<small>{count}</small>
          </button>
        )}
        {parts.map(([name, rows]) => (
          <button
            key={name}
            data-destination={p.id}
            data-collection={name}
            onClick={() => s.visit(p.id, 'files', '', name)}
            aria-pressed={s.collection === name}
          >
            <Folder size={16} />
            <span>{name}</span>
            <small>{rows.length}</small>
          </button>
        ))}
      </div>
    </section>
  )
}
export function ResearchFiles({ s, p, docs }) {
  const shelf = s.collection && docs.some((x) => shelfOf(x) === s.collection) ? s.collection : ''
  const pick = docs.filter((x) => !shelf || shelfOf(x) === shelf)
  return (
    <div className="files-area">
      {!!docs.length && <Subfolders s={s} p={p} />}

      {shelf && <small className="shelf-target">ここで追加する資料は「{shelf}」に入ります。</small>}
      <MaterialShelf
        key={s.catalog + '/' + shelf}
        records={shelf ? pick : shelfRecords(pick, s.live, p.id)}
        initial={s.catalog}
        view={s.view}
        onAdd={() => s.capture('link')}
      />
    </div>
  )
}
function Followup({ p, s }) {
  const proposal = p.followup
  if (!proposal?.title) return null
  const key = suggestionKey('proposal', p.id, proposal.title)
  const task = s.d.tasks.find((x) => x.sourceKey === key)
  const ref = resolveRef(s.records, proposal.refs?.[0])
  const action = {
    key,
    pid: p.id,
    title: proposal.title,
    evidence: proposal.text,
    kind: 'proposal',
    record: ref?.r?.id,
    page: ref?.page,
    url: ref?.external || '',
    minutes: 25,
  }
  return (
    <section className="followup">
      <RowTitle
        extra={
          task ? (
            <span className="in-plan">
              <Check size={14} />
              {task.done ? '完了' : '作業に追加済み'}
            </span>
          ) : (
            <button className="text-skip" onClick={() => s.act(action, 'keep')}>
              <Plus size={15} />
              タスクにする
            </button>
          )
        }
      >
        次に検討すること
      </RowTitle>
      <strong>{proposal.title}</strong>
      <p>{proposal.text}</p>
      <div className="followup-start">
        <References s={s} refs={proposal.refs} />
        {!s.d.timer && !task?.done && (
          <Btn
            variant="small begin"
            icon={Play}
            aria-label={proposal.title + ' を始める'}
            onClick={() => s.act(action, 'start')}
          >
            始める
          </Btn>
        )}
      </div>
    </section>
  )
}
export function rehearsalLabel(p) {
  return p?.events?.find((e) => e.talk && e.practice)?.practice || '発表を練習'
}
export function RehearsalLink({ s, p, className = 'link' }) {
  const apps = document.querySelector('meta[name="research-apps"]')?.content?.split(' ') || []
  if (!s.b.local || !p?.coach || !apps.includes('presentation-coach')) return null
  return (
    <ToolLink
      className={className}
      href={location.origin + '/presentation-coach/#deck=' + encodeURIComponent(p.coach)}
    >
      {rehearsalLabel(p)} <Play size={14} />
    </ToolLink>
  )
}
function Pocket({ s, p, pick }) {
  const practice =
    p.coach &&
    p.events?.some((x) => x.talk && x.practice) &&
    s.b.local &&
    document
      .querySelector('meta[name="research-apps"]')
      ?.content?.split(' ')
      .includes('presentation-coach')
  if (!pick.length && !practice) return null
  return (
    <nav className="pocket" aria-label="よく使う資料">
      {pick.slice(0, practice ? 1 : 2).map((item, i) => (
        <Ref key={i} s={s} item={item} />
      ))}
      {practice && <RehearsalLink s={s} p={p} className="btn primary small" />}
    </nav>
  )
}
function FolderMeeting({ s, p, event }) {
  const kit = meetingKit(s, event, { key: meetingKey(event), pid: p.id })
  if (!kit || kit.p.id !== p.id) return null
  return (
    <div className="in-folder-meeting">
      <button className="agenda-slip" onClick={() => s.calendar(event.day, p.id, event.id)}>
        <span>
          <CalendarDays size={15} />
          {dateText(event.day)}
          {event.time && '　' + event.time}
          <ChevronRight size={13} />
        </span>
        <b>{event.title}</b>
      </button>
      <Btn
        icon={NotebookPen}
        variant="small"
        onClick={() => s.bench(p.id, { ...kit.request, fromBrief: true })}
      >
        {kit.draft ? 'メモの続き' : '会議メモ'}
      </Btn>
    </div>
  )
}
export function Brief({ s, p, paint, tools, agenda, extra }) {
  const now = useDeskTime()
  const next = scheduleOf([s.live.forProject(p)], s.b.today).find(
    (x) =>
      !x.optional &&
      stillAhead({ day: x.date, endDay: x.endDay, time: x.liveTime, kind: 'event' }, s.b.today, now),
  )
  const meeting = nextMeeting(s.dates, s.b.today, now, p.id)
  const pins = s.records.filter((r) => r.pid === p.id && r.pin)
  const pick = [
    ...pins.map((r) => ({ id: recordKey(r), label: r.name, version: current(r).id })),
    ...(p.picks || []).filter((x) => !pins.some((r) => recordKey(r) === x.id)),
  ].filter((x) => resolveRef(s.records, x))
  return (
    <div className="desk-columns brief-columns">
      <div className="desk-stack">
        <Pocket s={s} p={p} pick={pick} />
        {meeting && <FolderMeeting s={s} p={p} event={meeting} />}
        <section className="volume">
          <div className="volume-top">
            <span>
              <BookOpen size={16} />
              研究ノート
            </span>
            <button className="text-skip" onClick={() => s.show({ type: 'brief', pid: p.id })}>
              <Pencil size={14} />
              ノートを編集
            </button>
          </div>
          <h2>{p.question || p.title}</h2>
          {p.goal && <p className="purpose">{p.goal}</p>}
          {(p.points || []).map((x, i) => (
            <div className="paper-finding" key={i}>
              <h3>{x.label}</h3>
              <p>{x.text}</p>
              <References s={s} refs={x.refs} />
            </div>
          ))}
        </section>
        {agenda}
        <Followup p={p} s={s} />
        {extra}
      </div>
      <aside className="desk-stack brief-shelf" aria-label="研究の資料と予定">
        {next && (!meeting || next.date < meeting.day) && (
          <button className="agenda-slip" onClick={() => s.visit(p.id, 'timeline')}>
            <span>
              <CalendarDays size={16} />
              {dateText(next.date)}
              {daysLeft(next.date) === 0 ? '　今日' : ''}
              <ChevronRight size={14} />
            </span>
            <b>{next.label}</b>
            <small>{next.detail}</small>
          </button>
        )}
        <UpdatesBrief s={s} p={p} />
        {pick.length > 0 && (
          <section>
            <RowTitle>すぐ開く</RowTitle>
            <div className="paper-picks">
              {pick.slice(0, 7).map((x, i) => (
                <Ref key={i} s={s} item={x} large />
              ))}
            </div>
            {tools}
          </section>
        )}
        {!pick.length && tools}
        <Subfolders s={s} p={p} short />
        <Neighbours s={s} p={p} paint={paint} />
      </aside>
    </div>
  )
}

export function EditBrief({ s, p, close }) {
  const initial = (p.points || []).map((row, i) => ({ ...row, index: i }))
  const [rows, change] = useState(initial)
  const docs = s.records.filter((r) => r.pid === p.id)
  const [selection, choose] = useState((p.related || []).slice())
  const [q, search] = useState('')
  const options = s.d.projects.filter(
    (x) => x.id !== p.id && (!q.trim() || matchesQuery((x.title + ' ' + groupOf(x)).toLowerCase(), q)),
  )
  const [added, setAdded] = useState(0)
  const setRow = (i, patch) => change(rows.map((row, k) => (k === i ? { ...row, ...patch } : row)))
  return (
    <Dialog
      title="研究ノートを編集"
      dirty={
        JSON.stringify(rows) !== JSON.stringify(initial) ||
        JSON.stringify(selection) !== JSON.stringify(p.related || [])
      }
      close={close}
      wide
      submit={(fd) => {
        const points = rows
          .filter((x) => x.text?.trim() || x.label?.trim())
          .map((x) => {
            if (!x.text.trim() || !x.label.trim()) throw Error('見出しと内容を両方入力してください。')
            return { label: x.label.trim(), text: x.text.trim(), refs: x.refs || [] }
          })
        const title = fd.get('proposal').trim()
        const patch = {
          ...p,
          question: fd.get('question').trim(),
          summary: fd.get('summary').trim(),
          points,
          related: selection,
          briefEdited: true,
        }
        if (title) patch.followup = { ...p.followup, title, text: fd.get('next').trim() }
        else delete patch.followup
        s.set((prev) => ({ ...prev, projects: replaceBy(prev.projects, patch) }))
        close()
        s.notify('研究ノートを保存しました')
      }}
    >
      <Field label="研究の問い">
        <textarea data-focus name="question" defaultValue={p.question || ''} rows={2} maxLength={760} />
      </Field>
      <Field label="フォルダ一覧に表示する要点">
        <input name="summary" maxLength={200} defaultValue={p.summary || ''} />
      </Field>
      <div className="brief-edit">
        {rows.map((r, i) => (
          <section key={r.index}>
            <div className="between">
              <b>項目 {i + 1}</b>
              <Btn
                icon={Trash2}
                variant="small ghost"
                type="button"
                onClick={() => change(rows.filter((x) => x !== r))}
              >
                項目を外す
              </Btn>
            </div>
            <input
              aria-label={'項目' + (i + 1) + 'の見出し'}
              placeholder="方法・結果・課題など"
              value={r.label}
              maxLength={80}
              onChange={(e) => setRow(i, { label: e.target.value })}
            />
            <textarea
              aria-label={'項目' + (i + 1) + 'の内容'}
              placeholder="わかったことや、確認したいこと"
              rows={3}
              value={r.text}
              onChange={(e) => setRow(i, { text: e.target.value })}
            />
            <div className="ref-editor">
              {(r.refs || []).map((ref, j) => {
                // Keep the page control mounted even while a field is blank
                // or outside the valid range. Native form validation handles it.
                const found = resolveRef(s.records, { ...ref, page: 1 })
                const pages = found?.v.pages.length || 0
                return (
                  <div key={j}>
                    <span title={found?.r.name}>{ref.label || found?.r.name || '参照先なし'}</span>
                    {pages > 1 && (
                      <label>
                        p.{' '}
                        <input
                          aria-label={'項目' + (i + 1) + ' 資料' + (j + 1) + 'のページ'}
                          type="number"
                          min="1"
                          max={pages}
                          value={ref.page ?? 1}
                          onChange={(e) => {
                            const page =
                              e.currentTarget.value === '' ? '' : e.currentTarget.valueAsNumber
                            setRow(i, {
                              refs: r.refs.map((item, k) => (j === k ? { ...item, page } : item)),
                            })
                          }}
                          required
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      className="link"
                      onClick={() => setRow(i, { refs: r.refs.filter((_, k) => k !== j) })}
                    >
                      外す
                    </button>
                  </div>
                )
              })}
            </div>
            {!!docs.length && (
              <select
                aria-label={'項目' + (i + 1) + 'に資料を添付'}
                value=""
                onChange={(e) => {
                  const found = docs.find((x) => x.id === e.target.value)
                  if (!found) return
                  const v = current(found)
                  setRow(i, {
                    refs: [
                      ...(r.refs || []),
                      {
                        id: recordKey(found),
                        version: v.id,
                        ...(v.pages.length > 1 ? { page: 1 } : {}),
                      },
                    ],
                  })
                }}
              >
                <option value="">資料を紐付ける…</option>
                {docs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
          </section>
        ))}
        <Btn
          type="button"
          icon={Plus}
          variant="ghost"
          onClick={() => {
            setAdded(added + 1)
            change([...rows, { index: 'new' + added, label: '', text: '', refs: [] }])
          }}
        >
          項目を追加
        </Btn>
      </div>
      <Field label="次に検討すること">
        <input name="proposal" defaultValue={p.followup?.title || ''} maxLength={175} />
      </Field>
      <Field label="検討メモ">
        <textarea name="next" rows={2} defaultValue={p.followup?.text || ''} />
      </Field>
      {s.d.projects.length > 1 && (
        <details className="related-pick">
          <summary>関連する研究を選ぶ（{selection.length}）</summary>
          <SearchBox placeholder="研究を絞り込む" value={q} set={search} />
          {options.map((x) => (
            <label className="check" key={x.id}>
              <input
                type="checkbox"
                checked={selection.includes(keyOf(x))}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...selection, keyOf(x)]
                      : selection.filter((k) => k !== keyOf(x)),
                  )
                }
              />
              {x.title}
            </label>
          ))}
          <small>ほかの研究から設定された関連も、概要に表示されます。</small>
        </details>
      )}
    </Dialog>
  )
}

export function Reopen({ s }) {
  const list = resumeReading(s.records, s.d.reading)
  if (!list.length) return null
  return (
    <section className="continue-reading">
      <RowTitle
        extra={
          <button className="text-skip" onClick={() => s.set((prev) => ({ ...prev, reading: [] }))}>
            履歴を消す
          </button>
        }
      >
        続きから開く
      </RowTitle>
      {list.slice(0, 4).map(({ r, v, item }) => (
        <Ref
          key={r.id}
          s={s}
          large
          item={{
            id: recordKey(r),
            version: v.id,
            page: item.page,
            label: r.tag || s.d.projects.find((x) => x.id === r.pid)?.short || r.name,
          }}
        />
      ))}
    </section>
  )
}
export function NextTalk({ s, meeting }) {
  const ready = nextPresentation(s)
  if (!ready) return null
  if (meeting?.projects.some((p) => p.id === ready.p.id)) return null
  const { p, slides, v } = ready
  const last = s.d.notes.find((n) => n.pid === p.id && n.rehearsal?.deck === p.coach)?.rehearsal
  return (
    <section className="next-talk">
      {v.cover && (
        <button
          onClick={() => s.view(slides.id, 1, v.id)}
          className="talk-cover"
          title={slides.name + 'を開く'}
        >
          <img alt={slides.name} src={v.cover} />
        </button>
      )}
      <div className="talk-body">
        <button onClick={() => s.visit(p.id, 'timeline')}>
          <span>
            {dateText(ready.date)}　{ready.label}
          </span>{' '}
          <ChevronRight size={14} />
        </button>
        <b>{p.title}</b>
        <small>{ready.detail}</small>
        {last && (
          <button className="talk-last" onClick={() => s.visit(p.id, 'log')}>
            前回　{clock(last.seconds)} ・ {last.spoken}/{last.slides}枚 <ChevronRight size={13} />
          </button>
        )}
      </div>
      <PresentationActions s={s} p={p} material={ready} practice={ready.practice} />
    </section>
  )
}

export function PresentationActions({
  s,
  p,
  material = presentationMaterial(s, p),
  practice,
  className = 'talk-tools',
}) {
  if (!material) return null
  const { slides, v } = material
  const coach = s.rehearsalFor({ kind: 'coach', pid: p.id })
  return (
    <div className={className}>
      <Btn variant="small" icon={FileText} onClick={() => s.view(slides.id, 1, v.id)}>
        スライド
      </Btn>
      {coach ? (
        <ToolLink className="btn small" href={coach + '&script=1'}>
          <Pencil size={15} />
          発表台本
        </ToolLink>
      ) : (
        <Btn
          variant="small"
          icon={Pencil}
          onClick={() => s.bench(p.id, { ref: { id: slides.id, page: 1, version: v.id } })}
        >
          原稿を書く
        </Btn>
      )}
      {coach && (
        <ToolLink className="btn primary small" href={coach}>
          {practice || rehearsalLabel(p)} <Play size={14} />
        </ToolLink>
      )}
    </div>
  )
}
