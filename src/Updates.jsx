import { useEffect, useEffectEvent, useRef, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  Check,
  FileText,
  Folder,
  FolderOpen,
  MessageSquare,
  MoreHorizontal,
  Play,
  Users,
  Clock3,
} from 'lucide-react'
import { Btn, Link, SearchBox } from './ui'
import { StreamControls } from './Cloud'
import { dateText } from './data.js'
import { keyOf } from './research.js'
import { conferenceLabel } from './venues'
import { VenueLabel } from './VenueLabel'
import { changeRule, compactDates, labels, overviewOf, roles, stamp, withLocal } from './live.js'

function SourceLink({ s, row, children }) {
  if (row.record)
    return (
      <button className="stream-title" onClick={() => s.view(row.record)}>
        {children}
        <ArrowUpRight size={14} />
      </button>
    )
  if (!row.url)
    return (
      <button className="stream-title" onClick={() => s.visit(row.projects[0].id, 'timeline')}>
        {children}
        <ChevronRight size={14} />
      </button>
    )
  return (
    <Link className="stream-title" href={row.url}>
      {children}
    </Link>
  )
}
function Entry({ s, row: r, pid, remember }) {
  const item = useRef(null)
  const read = useEffectEvent(() => {
    if (!r.fresh || r.hidden) return
    remember?.(r)
    s.b.cloud.markRead(r)
  })
  useEffect(() => {
    if (!r.fresh || r.hidden || !item.current || typeof IntersectionObserver === 'undefined') return
    let timer
    const observer = new IntersectionObserver(
      ([v]) => {
        clearTimeout(timer)
        if (v.isIntersecting && v.intersectionRatio >= 0.4)
          timer = setTimeout(() => {
            if (!document.hidden && !document.querySelector('dialog[open]')) read()
          }, 1100)
      },
      { threshold: [0, 0.4] },
    )
    observer.observe(item.current)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [r.id, r.fresh, r.hidden])
  const [more, expand] = useState(false)
  const shared = r.projects.length > 1
  const source = labels[r.source]
  const day = r.day
  const icon =
    r.kind === 'deadline'
      ? Clock3
      : r.kind === 'event'
        ? CalendarDays
        : r.kind === 'material'
          ? FileText
          : MessageSquare
  const Icon = icon
  const apply = (value) => {
    s.set((d) => changeRule(d, r.id, value))
    if (value === '!') s.notify('非表示にしました。「非表示」から元に戻せます')
    else s.notify(value ? 'この更新の表示先を変更しました' : '自動の振り分けに戻しました')
    expand(false)
  }
  const assigned = s.items.find((x) => x.liveId === r.id)
  const same = pid && r.projects.length === 1
  const dateTextOf = day && dateText(day)
  return (
    <li ref={item} className={'stream-row ' + r.kind + (r.superseded || r.optional ? ' inactive' : '')}>
      <div className="stream-when">
        {day ? (
          <>
            <time dateTime={day} title={day}>
              {dateTextOf}
            </time>
            {r.time && <span>{r.time}</span>}
          </>
        ) : (
          <>
            <span className="stream-provider">
              <Icon size={15} />
              {r.tag || source}
            </span>
            <time dateTime={r.at}>
              {new Date(r.at).toLocaleDateString('ja-JP', {
                timeZone: 'Asia/Tokyo',
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
              })}
            </time>
          </>
        )}
      </div>
      <div className="stream-entry">
        <div className="stream-caption">
          {day && (
            <span className="stream-provider">
              <Icon size={14} />
              {r.tag}
            </span>
          )}
          {r.fresh && !r.hidden && <span className="stream-new">新着</span>}
          <span>{source}</span>
          {r.originClock && <span>原文 {r.originClock}</span>}
          {!!r.earlier && <span>同じ件名でほか{r.earlier}件</span>}
          {r.kind === 'material' && !!r.previous?.length && <span>登録済み</span>}
          {r.assigned && <span>指定した研究</span>}
          {r.hidden && <span>非表示</span>}
        </div>
        <SourceLink s={s} row={r}>
          {r.title}
        </SourceLink>
        {!!r.following?.length && (
          <div className="stream-following">
            {r.following.map((x) => (
              <Link href={x.url} key={x.id}>
                {dateText(x.day)}　{x.time}
              </Link>
            ))}
          </div>
        )}
        {r.detail && r.source === 'folder' && day && <div className="stream-detail">{r.detail}</div>}
        {r.kind === 'material' && r.detail && <div className="stream-detail">{r.detail}</div>}
        {!same && (
          <div className="stream-topics">
            {shared && (
              <span>
                <Users size={13} />
                {r.shared || '共有'}
              </span>
            )}
            {r.projects.map((p) => (
              <button key={p.id} onClick={() => s.visit(p.id)} title={p.title}>
                <Folder size={13} />
                {p.short || p.title}
              </button>
            ))}
          </div>
        )}
        {r.followup && (
          <div className="stream-detail">
            <Link href={r.followup}>後から届いた手続きの通知</Link>
          </div>
        )}
        {assigned && (
          <button className="text-skip stream-assigned" onClick={() => s.visit(assigned.pid, 'goals')}>
            <Check size={14} />
            自分の作業に表示中
            <ChevronRight size={12} />
          </button>
        )}
        {more && (
          <div className="stream-more">
            <div>
              <b>{r.why}</b>
              {shared ? '　複数の研究に共通する情報です。担当者の指定はありません。' : ''}
            </div>
            {r.detail && r.source !== 'folder' && r.kind !== 'material' && <p>{r.detail}</p>}
            {r.source !== 'folder' && (
              <span>
                {stamp(r.at)}　{source}の記録
              </span>
            )}
            {r.previous?.map((x) => (
              <button className="link" key={x.id} onClick={() => s.view(x.id)}>
                登録した版を開く
              </button>
            ))}
            {r.source !== 'folder' && (
              <div className="stream-filing">
                <label>
                  表示先
                  <select
                    aria-label="表示先の研究"
                    value={r.assigned ? keyOf(r.projects[0]) : ''}
                    onChange={(e) => apply(e.target.value)}
                  >
                    <option value="">自動で振り分ける</option>
                    {s.d.projects.map((p) => (
                      <option key={p.id} value={keyOf(p)}>
                        {p.short || p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <Btn variant="small ghost" onClick={() => apply(r.hidden ? '' : '!')}>
                  {r.hidden ? '元に戻す' : '非表示にする'}
                </Btn>
              </div>
            )}
          </div>
        )}
      </div>
      {r.source !== 'folder' && (
        <button
          title="詳細と表示先"
          aria-label={r.title + ' の詳細と表示先'}
          aria-expanded={more}
          className="stream-more-toggle"
          onClick={() => expand(!more)}
        >
          {more ? <ChevronDown size={17} /> : <MoreHorizontal size={17} />}
        </button>
      )}
    </li>
  )
}
function Entries({ rows, s, pid, limit = 15, remember }) {
  const [shown, take] = useState(limit)
  if (!rows.length) return <p className="stream-empty">この条件に合う記録はありません。</p>
  return (
    <>
      <ul className="stream-list">
        {rows.slice(0, shown).map((r) => (
          <Entry key={r.id} row={r} s={s} pid={pid} remember={remember} />
        ))}
      </ul>
      {rows.length > shown && (
        <button className="stream-next" onClick={() => take(shown + 20)}>
          さらに{Math.min(20, rows.length - shown)}件を表示
          <ChevronDown size={14} />
        </button>
      )}
    </>
  )
}

function Actions({ s, work }) {
  if (!work.length)
    return (
      <div className="stream-empty">
        自分宛ての未完了の作業はありません。共有の予定や連絡はそれぞれの欄に残ります。
      </div>
    )
  return (
    <ul className="stream-tasks">
      {work.map((x) => {
        const p = s.d.projects.find((p) => p.id === x.pid)
        return (
          <li key={x.key || x.id}>
            <div>
              <small>
                {[p?.short || p?.title, x.due && dateText(x.due), x.liveTime].filter(Boolean).join('　')}
              </small>
              <button onClick={() => (x.key ? s.act(x, 'edit') : s.open('tasks', x))}>{x.title}</button>
              {x.url && <Link href={x.url}>元を開く</Link>}
            </div>
            {x.key ? (
              <Btn variant="small" icon={Play} onClick={() => s.act(x, s.d.timer ? 'keep' : 'start')}>
                {s.d.timer ? '残す' : '始める'}
              </Btn>
            ) : (
              <Btn variant="small" onClick={() => s.visit(x.pid, 'goals')}>
                作業へ
              </Btn>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function TopicIndex({ s, ctx, change, rows, projects, pid }) {
  const pick = (p = '') => change({ ...ctx, pid: p, section: 'overview' })
  const selected = s.d.projects.find((p) => p.id === pid)
  return (
    <aside className="stream-index" aria-label="研究別に絞り込む">
      <div className="stream-select-compact">
        <select aria-label="研究フォルダで絞り込む" value={pid} onChange={(e) => pick(e.target.value)}>
          <option value="">すべての研究（{projects.length}）</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.short || p.title}
            </option>
          ))}
        </select>
        {selected && (
          <Btn icon={FolderOpen} variant="small ghost" onClick={() => s.visit(pid)}>
            開く
          </Btn>
        )}
      </div>
      <div className="stream-folders">
        <button aria-pressed={!pid} onClick={() => pick()}>
          <span>すべての研究</span>
          <small>{projects.length}</small>
        </button>
        {projects.map((p) => {
          const dates = rows.dates.filter((r) => r.projects.some((x) => x.id === p.id))
          return (
            <button
              key={p.id}
              title={[p.title, conferenceLabel(p.venue)].filter(Boolean).join('　')}
              aria-pressed={p.id === pid}
              onClick={() => pick(p.id)}
            >
              <Folder size={15} />
              <span>{p.short || p.title}</span>
              {!!dates.length && (
                <small>
                  {Number(dates[0].day.slice(5, 7))}/{Number(dates[0].day.slice(8))}
                </small>
              )}
            </button>
          )
        })}
      </div>
    </aside>
  )
}
function blockTitle(text, n) {
  return (
    <h2 className="stream-h2">
      {text}
      <span>{n}</span>
    </h2>
  )
}
const names = {
  overview: '概要',
  changes: '新着',
  work: '自分の作業',
  dates: '予定・締切',
  files: '資料',
  messages: '連絡',
  history: '過去の予定',
  hidden: '非表示',
}
export function Updates({ s, folder }) {
  const c = s.b.cloud
  const [inner, setInner] = useState({ section: 'overview' })
  const [observed, remember] = useState({})
  const ctx = folder ? inner : s.stream
  const change = folder ? setInner : s.setStream
  const { scope = 'all', section = 'overview', source = '', query = '' } = ctx
  const pid = folder?.id || ctx.pid || ''
  const p = folder || s.d.projects.find((p) => p.id === pid)
  const fields = useMemo(() => withLocal(s.live, s.d), [s.live, s.d])
  const all = useMemo(
    () => overviewOf(fields, s.d.projects, scope, '', '', '', s.b.today),
    [fields, s.d.projects, scope, s.b.today],
  )
  const group = overviewOf(fields, s.d.projects, scope, pid, source, query, s.b.today)
  const work = [...s.d.tasks.filter((t) => !t.done), ...s.items].filter(
    (x) =>
      group.allowed.has(x.pid) &&
      (!source || (x.liveId ? group.rows.some((r) => r.id === x.liveId) : source === 'folder')) &&
      (!query.trim() ||
        x.title.toLowerCase().includes(query.trim().toLowerCase()) ||
        group.rows.some((r) => r.id === x.liveId)),
  )
  const choose = (section) => {
    remember({})
    change({ ...ctx, section })
  }
  const arrivals = group.rows.filter((x) => x.fresh || (section === 'changes' && observed[x.id]))
  const counts = {
    work,
    changes: arrivals,
    dates: group.dates,
    files: group.files,
    messages: group.messages,
    history: group.history,
    hidden: group.hidden,
  }
  const selected = section === 'hidden' && !counts.hidden.length ? 'overview' : section
  const cloudCount = group.rows.filter((x) => x.source !== 'folder').length
  const groups = all.list
  const content = (
    <div className="stream-body">
      {p && !folder && (
        <div className="stream-heading">
          <div>
            <small className="folder-meta">
              {p.role && <span>{p.role}</span>}
              <VenueLabel venue={p.venue} fallback={p.venue} />
            </small>
            <h2>{p.short || p.title}</h2>
          </div>
          <Btn icon={FolderOpen} variant="small ghost" onClick={() => s.visit(pid)}>
            フォルダを開く
          </Btn>
        </div>
      )}
      <div className="stream-tools">
        <SearchBox
          value={query}
          set={(query) => change({ ...ctx, query })}
          placeholder="研究名・件名・資料を検索"
        />
        <select
          aria-label="連携先で絞り込む"
          value={source}
          onChange={(e) => change({ ...ctx, source: e.target.value })}
        >
          <option value="">すべての取得先</option>
          {Object.entries(labels).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <nav className="stream-tabs" aria-label="更新の種類">
        {Object.entries(names)
          .filter(([k]) =>
            k === 'changes'
              ? arrivals.length || selected === 'changes'
              : k !== 'hidden' || counts.hidden.length,
          )
          .map(([k, label]) => (
            <button key={k} aria-current={selected === k ? 'page' : undefined} onClick={() => choose(k)}>
              {label}
              {counts[k]?.length > 0 && <small>{counts[k].length}</small>}
            </button>
          ))}
      </nav>
      {(c.problem || c.partial > 0) && (
        <div className="stream-note issue">
          {c.problem || '一部の連携で、最新の記録をすべて取得できていません。'}{' '}
          <button className="link" onClick={s.connect}>
            連携を確認
          </button>
        </div>
      )}
      <div className="stream-content" key={[pid, scope, query, source, selected].join('/')}>
        {c.waiting && <p role="status">このMacの記録を確認中…</p>}
        {!c.waiting && !!pid && !cloudCount && !source && !query && (
          <p className="stream-note">
            連携先に一致する記録はまだありません。フォルダの予定や登録資料を表示しています。
          </p>
        )}
        {selected === 'overview' ? (
          <>
            {work.length > 0 && (
              <section>
                <div className="stream-heading">
                  {blockTitle('自分の作業', work.length)}
                  {work.length > 2 && (
                    <button className="text-skip" onClick={() => choose('work')}>
                      すべて
                      <ChevronRight size={13} />
                    </button>
                  )}
                </div>
                <Actions s={s} work={work.slice(0, 2)} />
              </section>
            )}
            {!work.length && (scope === 'coauthor' || p?.role === '共著') && !query && !source && (
              <div className="stream-note">自分宛ての未完了の作業はありません。</div>
            )}
            {!!group.dates.length && (
              <section>
                <div className="stream-heading">
                  {blockTitle('これからの予定・締切', group.dates.length)}
                  <small>日本時間</small>
                </div>
                <Entries rows={compactDates(group.dates)} s={s} pid={pid} limit={4} />
              </section>
            )}
            {!!group.recent.length && (
              <section>
                <div className="stream-heading">
                  {blockTitle('最近の資料と連絡', group.recent.length)}
                </div>
                <Entries rows={group.recent} s={s} pid={pid} limit={10} />
              </section>
            )}
            {!group.recent.length && !work.length && !group.dates.length && (
              <div className="stream-empty">
                {group.history.length ? (
                  <button className="link" onClick={() => choose('history')}>
                    過去の予定を確認する
                  </button>
                ) : (
                  'この条件に合う予定や資料はありません。'
                )}
              </div>
            )}
          </>
        ) : selected === 'work' ? (
          <Actions s={s} work={work} />
        ) : (
          <>
            {(selected === 'dates' || selected === 'history') && (
              <small className="stream-zone">
                日本時間で表示しています。時刻がないものは日付のみの記録です。
              </small>
            )}
            {selected === 'changes' && (
              <small className="stream-zone">
                前回から追加・変更された記録です。画面で確認した項目は、次から通常の一覧に残ります。
              </small>
            )}
            <Entries
              rows={counts[selected] || []}
              s={s}
              pid={pid}
              remember={
                selected === 'changes'
                  ? (r) => remember((prev) => ({ ...prev, [r.id]: true }))
                  : undefined
              }
            />
          </>
        )}
      </div>
    </div>
  )
  if (folder)
    return (
      <section className="stream-page inside">
        <StreamControls s={s} />
        {content}
      </section>
    )
  return (
    <div className="desk-page stream-page">
      <button className="text-skip stream-back" onClick={() => s.browse()}>
        <ArrowLeft size={15} />
        研究フォルダ
      </button>
      <header className="desk-intro">
        <div>
          <h1>研究の更新</h1>
        </div>
        <StreamControls s={s} />
      </header>
      <div className="stream-roles" role="group" aria-label="著者区分">
        {roles.map(([key, name]) => (
          <button
            key={key}
            aria-pressed={key === scope}
            onClick={() => change({ scope: key, section: 'overview' })}
          >
            {name}
            <small>{s.d.projects.filter((p) => key === 'all' || p.role === name).length}</small>
          </button>
        ))}
      </div>
      <div className="stream-layout">
        <TopicIndex s={s} ctx={ctx} change={change} rows={all} projects={groups} pid={pid} />
        {content}
      </div>
    </div>
  )
}
export function UpdatesBrief({ s, p }) {
  const rows = s.live.inFolder.get(p.id)?.filter((x) => !x.day) || []
  if (!s.b.cloud.linked || !rows.length) return null
  return (
    <section className="stream-brief">
      <div className="stream-heading">
        <h2>届いた資料と連絡</h2>
        <button className="text-skip" onClick={() => s.tab('updates')}>
          すべて
          <ChevronRight size={14} />
        </button>
      </div>
      {rows.slice(0, 3).map((r) => (
        <div key={r.id}>
          <small>
            {labels[r.source]}　{stamp(r.at)}
          </small>
          <SourceLink s={s} row={r}>
            {r.title}
          </SourceLink>
        </div>
      ))}
    </section>
  )
}
