import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  NotebookPen,
  Quote,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Btn, Link, Switches } from './ui'
import { DocPage, Upload } from './Materials'
import { safeURL, dateText } from './data'
import { resolveRef } from './research'
import { norm } from './intake'
import { citePage } from './writing'
import { current, fileKinds } from './library'
import { PlanWork } from './Planner.jsx'

const readable = (r) => r && current(r).pages.length > 0
const firstPage = (r) => ({ r, v: current(r), page: 1 })
export function initialDocument(records, p, reading, request, doc) {
  const recent = (reading || []).find((x) => records.some((r) => r.id === x.record))
  const asked = resolveRef(records, request.ref) || resolveRef(records, { id: request.record })
  const refs = [
    doc?.anchor,
    recent && { id: recent.record, version: recent.version, page: recent.page },
    ...(p.picks || []),
    p.goalSource,
  ]
    .map((ref) => resolveRef(records, ref))
    .filter(Boolean)
  return (
    asked ||
    (doc?.anchor && resolveRef(records, doc.anchor)) ||
    (request.event?.record && resolveRef(records, { id: request.event.record })) ||
    refs.find((x) => x.v.pages.length) ||
    (records.find(readable) && firstPage(records.find(readable))) ||
    refs[0] ||
    (records[0] && firstPage(records[0])) ||
    null
  )
}
function Pages({ s, book, change, cite }) {
  const { r, v, page } = book
  const pdf = v.ext === 'pdf' && (v.localId || v.body)
  const [text, read] = useState(!pdf)
  const [zoom, setZoom] = useState(1)
  const [find, type] = useState('')
  const [findOpen, reveal] = useState(false)
  const max = Math.max(1, v.pages.length)
  const contents = v.pages[page - 1] || ''
  const notes = v.notes?.[page - 1] || ''
  const hits = useMemo(
    () =>
      !norm(find)
        ? []
        : v.pages.flatMap((t, i) =>
            norm(t + ' ' + (v.notes?.[i] || '')).includes(norm(find)) ? [i + 1] : [],
          ),
    [v, find],
  )
  const go = (n) => change({ ...book, page: Math.max(1, Math.min(max, n)) })
  const nextHit = () => go(hits.find((n) => n > page) || hits[0] || page)
  return (
    <>
      <div className="book-controls">
        {v.pages.length > 0 && (
          <div className="book-pager">
            <Btn
              variant="icon ghost"
              icon={ChevronLeft}
              aria-label="前のページ"
              disabled={page <= 1}
              onClick={() => go(page - 1)}
            />
            <select aria-label="参照ページ" value={page} onChange={(e) => go(Number(e.target.value))}>
              {v.pages.map((_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1} / {max}
                </option>
              ))}
            </select>
            <Btn
              variant="icon ghost"
              icon={ChevronRight}
              aria-label="次のページ"
              disabled={page >= max}
              onClick={() => go(page + 1)}
            />
          </div>
        )}
        {pdf && (
          <button className="text-skip" onClick={() => read(!text)}>
            {text ? '紙面' : 'テキスト'}
          </button>
        )}
        {pdf && !text && (
          <Btn
            variant="icon ghost"
            icon={zoom === 1 ? ZoomIn : ZoomOut}
            aria-label={zoom === 1 ? '紙面を拡大' : '幅に合わせる'}
            onClick={() => setZoom(zoom === 1 ? 1.6 : 1)}
          />
        )}
        {v.pages.length > 0 && (
          <Btn
            variant="icon ghost"
            icon={Search}
            aria-label="資料内を検索"
            aria-expanded={findOpen}
            onClick={() => reveal(!findOpen)}
          />
        )}
        <Btn
          icon={Maximize2}
          variant="icon ghost"
          aria-label="資料ビューアーで開く"
          onClick={() => s.view(r.id, page, v.id)}
        />
        <Btn icon={Quote} variant="small" onClick={() => cite(citePage(book))}>
          出典を挿入
        </Btn>
      </div>
      {findOpen && (
        <div className="book-query">
          <input
            type="search"
            autoFocus
            aria-label="資料の本文や発表ノートを検索"
            placeholder="本文・発表ノート"
            value={find}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) nextHit()
            }}
          />
          <small>{hits.length}件</small>
          <Btn variant="small" disabled={!hits.length} onClick={nextHit}>
            次へ
          </Btn>
        </div>
      )}
      <div className="paper-slot" role="region" aria-label="資料と発表ノート" tabIndex={0}>
        {pdf && !text ? (
          <DocPage key={v.id} v={v} page={page} scale={zoom} />
        ) : (
          <div className="book-text" key={page}>
            {contents ? (
              <p>{contents}</p>
            ) : (
              <>
                <FileText size={25} />
                <h3>{r.name}</h3>
                {(r.caption || r.citation) && <p>{r.caption || r.citation}</p>}
                {safeURL(v.url) ? (
                  <Link href={v.url}>元の資料を開く</Link>
                ) : (
                  <Btn variant="small" onClick={() => s.view(r.id, page, v.id)}>
                    原本を確認
                  </Btn>
                )}
                {pdf && <p>このページには抽出された本文がありません。</p>}
              </>
            )}
          </div>
        )}
        {!!notes && (
          <div className="page-notes">
            <b>発表ノート</b>
            <p>{notes}</p>
          </div>
        )}
      </div>
    </>
  )
}
function References({ s, p, records, book, change, cite }) {
  const doc = book && records.find((r) => r.id === book.r.id)
  const version = doc?.versions.find((v) => v.id === book.v.id)
  const cloud = s.live.filesFor(p.id)
  if (!records.length)
    return (
      <div className="bench-empty">
        <BookOpen size={28} />
        <p>この研究の原稿やスライドを横に並べて読めます。</p>
        <Upload pid={p.id} collection="" after={s.after} variant="small" />
        {cloud.slice(0, 4).map((x) => (
          <Link key={x.id} href={x.url}>
            {x.title}
          </Link>
        ))}
      </div>
    )
  return (
    <>
      <div className="source-choice">
        <select
          value={doc?.id || ''}
          aria-label="作業机で読む資料"
          onChange={(e) => change(firstPage(records.find((r) => r.id === e.target.value)))}
        >
          {!doc && (
            <option disabled value="">
              資料を選ぶ
            </option>
          )}
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              {r.tag || fileKinds[r.kind]}　{r.name}
            </option>
          ))}
        </select>
        {doc?.versions.length > 1 && (
          <select
            className="version-choice"
            value={version?.id || ''}
            aria-label="参照する版"
            onChange={(e) =>
              change({ r: doc, v: doc.versions.find((v) => v.id === e.target.value), page: 1 })
            }
          >
            {!version && (
              <option disabled value="">
                版
              </option>
            )}
            {doc.versions.map((v, i) => (
              <option key={v.id} value={v.id}>
                第{doc.versions.length - i}版
              </option>
            ))}
          </select>
        )}
      </div>
      {version ? (
        <Pages
          key={version.id}
          s={s}
          book={{ r: doc, v: version, page: book.page }}
          change={change}
          cite={cite}
        />
      ) : (
        <p>この資料の版が見つかりません。参照する版を選んでください。</p>
      )}
    </>
  )
}
function ContextNotes({ s, p, change, reserve, tools }) {
  const work = [
    ...s.d.tasks.filter((t) => t.pid === p.id && !t.done).map((task) => ({ task })),
    ...s.items.filter((x) => x.pid === p.id).map((suggestion) => ({ suggestion })),
  ]
  const upcoming = s.dates.filter(
    (x) => (x.endDay || x.day) >= s.b.today && x.projects.some((y) => p.id === y.id),
  )
  const notes = s.d.notes.filter((n) => n.pid === p.id)
  const messages = (s.live.inFolder.get(p.id) || []).filter((x) => x.kind === 'message')
  const links = s.live.filesFor(p.id)
  return (
    <div className="bench-context">
      {p.question && (
        <section>
          <h3>研究の問い</h3>
          <p>{p.question}</p>
        </section>
      )}
      {p.goal && (
        <section>
          <h3>目標</h3>
          <p>{p.goal}</p>
        </section>
      )}
      {!!work.length && (
        <section>
          <h3>未完了の作業・確認候補</h3>
          {work.map((w) => {
            const t = w.task || w.suggestion
            const source = s.records.find((r) => r.id === (t.fromRecord || t.record) && r.pid === p.id)
            return (
              <div key={t.key || t.id}>
                <PlanWork s={s} work={w} reserve={reserve} />
                {source && (
                  <button className="text-skip" onClick={() => change(firstPage(source))}>
                    <BookOpen size={15} />
                    関連資料を読む
                  </button>
                )}
                {safeURL(t.url || t.link) && <Link href={t.url || t.link}>元の依頼</Link>}
              </div>
            )
          })}
        </section>
      )}
      {!!upcoming.length && (
        <section>
          <h3>予定と締切</h3>
          {upcoming.slice(0, 6).map((x) => (
            <button key={x.id} className="text-skip" onClick={() => s.calendar(x.day, p.id, x.id)}>
              {dateText(x.day)}　{x.title}
              <ArrowRight size={14} />
            </button>
          ))}
        </section>
      )}
      {!!notes.length && (
        <section>
          <h3>最近の記録</h3>
          {notes.slice(0, 4).map((n) => (
            <button key={n.id} className="text-skip" onClick={() => s.open('notes', n)}>
              {n.title.slice(0, 150)}
            </button>
          ))}
        </section>
      )}
      {!!messages.length && (
        <section>
          <h3>関連する連絡</h3>
          {messages.slice(0, 5).map((x) => (
            <Link key={x.id} href={x.url}>
              {x.title}
            </Link>
          ))}
        </section>
      )}
      {!!links.length && (
        <section>
          <h3>共有資料</h3>
          {links.slice(0, 6).map((x) => (
            <Link href={x.url} key={x.id}>
              {x.title}
            </Link>
          ))}
        </section>
      )}
      {tools}
      <Btn icon={NotebookPen} variant="small" onClick={() => s.open('notes', {}, p.id)}>
        作業ログを残す
      </Btn>
    </div>
  )
}
export function BenchSources(props) {
  const { select, mode } = props
  return (
    <section className="bench-sources" aria-label="参照と作業">
      <div className="book-tabs">
        <Switches
          value={mode}
          set={select}
          items={[
            ['book', '資料を読む'],
            ['context', '作業と予定'],
          ]}
          label="左側の表示"
        />
        <button className="text-skip" onClick={() => props.s.visit(props.p.id, 'files')}>
          資料一覧
          <ChevronRight size={13} />
        </button>
      </div>
      {mode === 'book' ? <References {...props} /> : <ContextNotes {...props} />}
    </section>
  )
}
