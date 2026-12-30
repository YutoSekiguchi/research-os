import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Heading2,
  History,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react'
import { Btn, Dialog, Switches, useApp, useEditing } from './ui'
import { dateText, download } from './data.js'
import { resolveRef } from './research.js'
import { stamp } from './live.js'
import { addVersions, processFile } from './library.js'
import {
  attachReference,
  citePage,
  draftMarkdown,
  draftName,
  freezeDraft,
  insertAt,
  meetingBody,
  meetingDraft,
  meetingFields,
  meetingKey,
  meetingSheet,
  newDraft,
  nextSteps,
  outlines,
  previousDecisions,
  putDraft,
  removeDraft,
  restoreDraft,
  reportText,
} from './writing.js'
import { BenchSources, initialDocument } from './BenchSources'
import { SessionEditor } from './Planner.jsx'
import './workbench.css'

function Editions({ doc, restore, checkpoint, close }) {
  const [which, open] = useState(doc.editions[0]?.id || '')
  const selected = doc.editions.find((e) => e.id === which)
  return (
    <Dialog title="版の履歴" wide close={close}>
      <div className="between">
        <p>いまの状態を残すと、後からこの版に戻せます。</p>
        <Btn icon={Archive} variant="primary" onClick={checkpoint}>
          いまの版を残す
        </Btn>
      </div>
      {selected ? (
        <div className="draft-revisions">
          <div className="revision-list">
            {doc.editions.map((e, i) => (
              <button key={e.id} aria-pressed={e.id === which} onClick={() => open(e.id)}>
                <b>第{doc.editions.length - i}版</b>{' '}
                <small>
                  {stamp(e.updated)}　{e.body.length}字
                </small>
              </button>
            ))}
          </div>
          <div>
            <div className="edition-preview" role="region" aria-label="選択した版の本文" tabIndex={0}>
              {draftMarkdown(selected)}
            </div>
            <div className="between">
              <small>現在の内容も一つの版として残ります。</small>
              <Btn icon={RotateCcw} onClick={() => restore(which)}>
                この版に戻す
              </Btn>
            </div>
          </div>
        </div>
      ) : (
        <div className="soft-empty">版はまだありません。通常の編集は自動保存されます。</div>
      )}
    </Dialog>
  )
}
function WriteOut({ s, p, doc, save, close, remove }) {
  const [issue, report] = useState('')
  const [busy, working] = useState(false)
  const { insert } = useApp()
  const md = draftMarkdown(doc)
  const name = draftName(doc)
  async function perform(fn) {
    if (busy) return
    report('')
    working(true)
    try {
      await fn()
    } catch (e) {
      report(e.message || '書き出しに失敗しました。')
    } finally {
      working(false)
    }
  }
  async function file() {
    const file = new File([md], name, { type: 'text/markdown' })
    const raw = await processFile(file, () => {}, doc.type === 'talk' ? 'slides' : 'paper')
    // Explicit tasks already come from the editable draft.
    const v = { ...raw, signals: [] }
    const { record } = await insert((prev) => {
      const target = prev.projects.find((x) => x.id === p.id)
      if (!target) throw Error('研究フォルダが見つかりません。')
      const prior = target.writing?.find((x) => x.id === doc.id)
      if (prior && (prior.body !== doc.body || prior.title !== doc.title))
        throw Error('別の画面で文書が更新されました。内容を確認してください。')
      const original = prev.library?.find((x) => x.pid === p.id && x.id === doc.record)
      const result = addVersions(prev, [v], {
        pid: p.id,
        recordId: original?.id || '',
        existingOnly: true,
        collection: '作業机',
      })
      const saved = result.data.library.find(
        (x) =>
          x.pid === p.id &&
          x.versions.some((ver) => ver.id === v.id || (ver.body && ver.body === v.body)),
      )
      if (!saved) throw Error('保存した資料を確認できません。')
      return { data: putDraft(result.data, p.id, { ...doc, record: saved.id }), record: saved.id }
    }, 'writing')
    close()
    s.view(record)
  }
  return (
    <Dialog title="下書きの保存・書き出し" close={() => !busy && close()}>
      <div className="draft-actions">
        <button onClick={() => perform(file)} disabled={busy}>
          <Archive />
          <span>
            <b>この研究の資料に保存</b>
            <small>資料ビューアーで開き、原稿チェックや発表練習へ渡せます。</small>
          </span>
          <ArrowRight />
        </button>
        <button
          disabled={busy}
          onClick={() =>
            perform(async () => {
              const { wordDocument } = await import('./wordExport.js')
              download(
                name.slice(0, -3) + '.docx',
                wordDocument(doc),
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              )
              close()
            })
          }
        >
          <FileText />
          <span>
            <b>Word 文書を保存</b>
            <small>見出し・本文・出典を保存します。</small>
          </span>
          <Download />
        </button>
        <button
          disabled={busy}
          onClick={() => {
            download(name, md, 'text/markdown;charset=utf-8')
            close()
          }}
        >
          <FileText />
          <span>
            <b>Markdown で保存</b>
            <small>{name}</small>
          </span>
          <Download />
        </button>
        <button
          disabled={busy}
          onClick={() =>
            perform(async () => {
              await navigator.clipboard.writeText(md)
              close()
              s.notify('出典を含めてコピーしました')
            })
          }
        >
          <Copy />
          <span>
            <b>全文をコピー</b>
            <small>タイトルと出典を含みます。</small>
          </span>
        </button>
      </div>
      {issue && (
        <div className="notice red" role="alert">
          {issue}
        </div>
      )}
      {busy && <small role="status">保存しています…</small>}
      <div className="between">
        {remove && (
          <Btn icon={Trash2} variant="ghost" disabled={busy} onClick={remove}>
            下書きを削除
          </Btn>
        )}
        <Btn
          icon={Save}
          variant="small"
          disabled={busy}
          onClick={() => {
            save(doc)
            close()
          }}
        >
          下書きに保存
        </Btn>
      </div>
    </Dialog>
  )
}
function DraftList({ p, active, make, select, close }) {
  return (
    <Dialog title="作業机の文書" close={close}>
      <div className="draft-kinds">
        {outlines.map(([k, label]) => (
          <Btn key={k} icon={Plus} variant="small" onClick={() => make(k)}>
            {label}
          </Btn>
        ))}
      </div>
      <small>進捗メモと打ち合わせは、今の予定や作業を反映した新しい下書きです。</small>
      {!!p.writing?.length && (
        <div className="draft-actions">
          {p.writing.map((doc) => (
            <button key={doc.id} onClick={() => select(doc)}>
              <FileText />
              <span>
                <b>{doc.title || '無題'}</b>
                <small>
                  {stamp(doc.updated)}　{doc.body.length}字　{doc.editions.length}版
                </small>
              </span>
              {active === doc.id ? <Check /> : <ArrowRight />}
            </button>
          ))}
        </div>
      )}
    </Dialog>
  )
}
function Formatted({ text, label = '文書のプレビュー' }) {
  return (
    <div className="draft-readable" tabIndex={0} role="region" aria-label={label}>
      {text.split('\n').map((line, i) => {
        if (/^#{1,3}\s/.test(line)) return <h3 key={i}>{line.replace(/^#+\s*/, '')}</h3>
        if (/^- \[ \]/.test(line)) return <p key={i}>{'☐ ' + line.slice(5)}</p>
        if (/^- \[x\]/i.test(line)) return <p key={i}>{'☑ ' + line.slice(5)}</p>
        if (/^- /.test(line)) return <p key={i}>{'•　' + line.slice(2)}</p>
        return <p key={i}>{line || <br />}</p>
      })}
    </div>
  )
}

const hasSheet = (doc) => doc.type === 'meeting' && !!meetingSheet(doc.body)
function MeetingNotes({ sheet, change, flush, previous }) {
  return (
    <div className="meeting-notes">
      {previous && (
        <details className="meeting-previous" key={previous.row.id}>
          <summary>{dateText(previous.row.day)}に決まったこと</summary>
          <p>{previous.decisions}</p>
        </details>
      )}
      {meetingFields.map(([key, label]) => (
        <label key={key}>
          <span>
            {label}
            {key === 'actions' && <small>1行ずつ作業候補に追加</small>}
          </span>
          <textarea
            aria-label={label}
            rows={Math.min(6, sheet[key].split('\n').length)}
            value={sheet[key]}
            onChange={(e) => change({ ...sheet, [key]: e.target.value })}
            onBlur={flush}
            data-part={key}
          />
        </label>
      ))}
      {sheet.context && <Formatted label="研究の情報" text={sheet.context} />}
    </div>
  )
}

export function Workbench({ s, p, request, tools }) {
  const { status, mode } = useApp()
  const records = useMemo(() => s.records.filter((r) => r.pid === p.id), [s.records, p.id])
  const [initial] = useState(() =>
    request.event
      ? meetingDraft(p, request.event) || newDraft(s, p, 'meeting', request)
      : p.writing?.find((x) => x.id === request.docId) || p.writing?.[0] || newDraft(s, p),
  )
  const [active, pick] = useState(initial.id)
  const [preview, show] = useState(() =>
    hasSheet(initial) ? 'notes' : !p.writing?.some((x) => x.id === initial.id),
  )
  const [dirty, stage] = useState(null)
  const stored = p.writing?.find((x) => x.id === active)
  // A fresh preview can open before local connections finish loading. Keep its
  // ID stable and reflect late arrivals only until the user starts editing.
  const doc =
    dirty ||
    stored ||
    (['brief', 'meeting'].includes(initial.type)
      ? { ...initial, body: reportText(s, p, initial.type, request) }
      : initial)
  const [book, open] = useState(() => initialDocument(records, p, s.d.reading, request, initial))
  const sheet = useMemo(
    () => (doc.type === 'meeting' ? meetingSheet(doc.body) : null),
    [doc.type, doc.body],
  )
  const modeView = preview === 'notes' && !sheet ? false : preview
  const [pane, select] = useState(request.context ? 'context' : 'book')
  const [focus, expand] = useState(false)
  const [mobile, side] = useState(request.side || (request.ref ? 'book' : 'editor'))
  const [modal, display] = useState(null)
  const area = useRef(null)
  const pending = useRef(null)
  const timer = useRef(null)
  const pendingCount = useMemo(
    () => nextSteps(doc.body, doc.next, s.b.today).length,
    [doc.body, doc.next, s.b.today],
  )
  useEditing(!!dirty, '自動保存前の下書きがあります。')
  useEffect(() => {
    if (!stored) return
    const remember = () => {
      try {
        // Remember only identifiers for a reload of the same tab, never the document text.
        const ref = book ? { id: book.r.id, version: book.v.id, page: book.page } : undefined
        sessionStorage.setItem(
          'research-os:active-draft',
          JSON.stringify({
            mode,
            pid: p.id,
            docId: stored.id,
            ref,
            side: mobile,
            context: pane === 'context',
          }),
        )
      } catch {
        /* Optional session pointer. */
      }
    }
    window.addEventListener('pagehide', remember)
    return () => window.removeEventListener('pagehide', remember)
  }, [mode, stored, p.id, book, mobile, pane])
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') pending.current?.()
    }
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      pending.current?.()
      clearTimeout(timer.current)
    }
  }, [])
  function apply(value, immediate = false) {
    clearTimeout(timer.current)
    const next = book ? { ...value, anchor: citePage(book) } : value
    stage(next)
    pick(next.id)
    const flush = () => {
      pending.current = null
      clearTimeout(timer.current)
      s.set((prev) => putDraft(prev, p.id, next), 'writing')
      stage(null)
    }
    pending.current = flush
    if (immediate) flush()
    else timer.current = setTimeout(flush, 480)
  }
  const flush = () => pending.current?.()
  const save = (value) => apply(value, true)
  const close = () => display(null)
  function load(value, create = false) {
    flush()
    stage(null)
    pick(value.id)
    if (create) save(value)
    else if (value.anchor) {
      const target = resolveRef(records, value.anchor)
      if (target) open(target)
    }
    close()
    side('editor')
    show(hasSheet(value) ? 'notes' : false)
  }
  const fresh = (kind) => load(newDraft(s, p, kind), true)
  const move = (cursor) =>
    requestAnimationFrame(() => {
      const el = area.current
      if (el) {
        el.focus()
        el.setSelectionRange(cursor, cursor)
      }
    })
  function splice(prefix) {
    const start = area.current?.selectionStart ?? doc.body.length
    const br = start && doc.body[start - 1] !== '\n' ? '\n' : ''
    const value = br + prefix
    apply({ ...doc, body: insertAt(doc.body, start, start, value) })
    show(false)
    move(start + value.length)
  }
  function cite(ref) {
    const { draft, cursor } = attachReference(doc, ref, area.current?.selectionEnd ?? doc.body.length)
    save(draft)
    side('editor')
    show(false)
    move(cursor)
  }
  function change(value) {
    open(value)
    select('book')
    side('book')
    expand(false)
  }
  function refer(ref) {
    const target = resolveRef(records, ref)
    if (!target) return s.notify('参照先の版が見つかりません。出典名とページ情報は残っています。', true)
    change(target)
  }
  function remove() {
    if (!confirm('この下書きと保存した版を削除しますか？ 資料に保存済みのファイルは残ります。')) return
    flush()
    const next = p.writing.find((x) => x.id !== active)
    s.set((prev) => removeDraft(prev, p.id, active))
    close()
    s.bench(p.id, { docId: next?.id })
    s.notify('下書きを削除しました')
  }
  const dialog = (type) => {
    flush()
    display({ type })
  }
  function checkpoint() {
    save(freezeDraft(doc))
    close()
    s.notify('第' + (doc.editions.length + 1) + '版を残しました')
  }
  function shortKey(e) {
    if (e.nativeEvent.isComposing || (!e.metaKey && !e.ctrlKey)) return
    if (e.key.toLowerCase() === 's') {
      e.preventDefault()
      save(doc)
      s.notify('下書きの保存を開始しました')
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (modeView === 'notes') {
        const input = e.currentTarget.querySelector('[data-part="actions"]')
        const value = sheet.actions
        if (value && !value.endsWith('\n')) {
          apply({ ...doc, body: meetingBody({ ...sheet, actions: value + '\n' }) })
        }
        input.focus()
        requestAnimationFrame(() => {
          if (document.activeElement === input) {
            input.setSelectionRange(input.value.length, input.value.length)
            input.scrollTop = input.scrollHeight
          }
        })
        return
      }
      splice('- [ ] ')
    }
  }
  const statusText = dirty
    ? '編集中'
    : status === '未保存' || mode === 'memory'
      ? '未保存'
      : !stored
        ? '自動で整理 ・ 編集すると保存'
        : status === '保存中'
          ? '保存中'
          : '保存済み'
  const wordCount = doc.body.replace(/\s/g, '').length
  const linked =
    doc.meeting &&
    s.dates.find((row) => row.projects.some((x) => x.id === p.id) && meetingKey(row) === doc.meeting)
  return (
    <div className={'workbench' + (focus ? ' single-editor' : '')} data-side={mobile}>
      <div className="bench-mobile">
        <Switches
          label="作業机の表示"
          value={mobile}
          set={(v) => {
            expand(false)
            side(v)
          }}
          items={[
            ['editor', '書く'],
            ['book', '資料・作業'],
          ]}
        />
      </div>
      <div className="bench-grid">
        {!focus && (
          <BenchSources
            s={s}
            p={p}
            records={records}
            book={book}
            change={change}
            cite={cite}
            mode={pane}
            select={select}
            tools={tools}
            reserve={(work) => display({ type: 'time', work })}
          />
        )}
        <section className="writing" aria-label="文書を編集" onKeyDown={shortKey}>
          <div className="writing-top">
            <Btn
              icon={focus ? PanelLeftOpen : PanelLeftClose}
              className="desk-width"
              variant="icon ghost"
              aria-label={focus ? '資料を並べる' : '執筆に集中'}
              onClick={() => expand(!focus)}
            />
            <button className="text-skip switch-draft" onClick={() => dialog('list')}>
              <FileText size={15} />
              文書{p.writing?.length ? ' ' + p.writing.length : ''}
              <ChevronDown size={13} />
            </button>
            <Btn
              icon={FilePlus2}
              variant="icon ghost"
              aria-label="新しい文書"
              onClick={() => dialog('list')}
            />
            <span className="grow" />
            <Btn icon={History} variant="small ghost" onClick={() => dialog('history')}>
              版の履歴
            </Btn>
            <Btn icon={Download} variant="small" onClick={() => dialog('out')}>
              書き出す
            </Btn>
          </div>
          <div className="writing-paper">
            {linked && (
              <button
                type="button"
                className="draft-event"
                onClick={() => s.calendar(linked.day, p.id, linked.id)}
                title="予定で確認"
              >
                <CalendarDays size={14} />
                <time dateTime={linked.day}>
                  {[dateText(linked.day), linked.time].filter(Boolean).join('　')}
                </time>
                <span>{linked.title}</span>
                <ArrowRight size={13} />
              </button>
            )}
            <input
              className="draft-name"
              aria-label="文書タイトル"
              value={doc.title}
              maxLength={200}
              placeholder="無題"
              onBlur={flush}
              onChange={(e) => apply({ ...doc, title: e.target.value })}
            />
            <div className="writing-controls">
              <Switches
                label="執筆モード"
                items={[...(sheet ? [['notes', '記入']] : []), [false, '編集'], [true, 'プレビュー']]}
                value={modeView}
                set={show}
              />
              <span className="grow" />
              {modeView ? (
                !stored && (
                  <Btn icon={Save} variant="small ghost" onClick={() => save(doc)}>
                    下書きに残す
                  </Btn>
                )
              ) : (
                <>
                  <Btn
                    icon={Heading2}
                    variant="icon ghost"
                    onClick={() => splice('## ')}
                    title="見出しを挿入"
                    aria-label="見出しを挿入"
                  />
                  <Btn
                    icon={ListChecks}
                    variant="small ghost"
                    title="チェック項目を挿入　⌘ + Enter"
                    onClick={() => splice('- [ ] ')}
                  >
                    次の作業
                  </Btn>
                </>
              )}
            </div>
            <div className="writing-body">
              {modeView === 'notes' ? (
                <MeetingNotes
                  sheet={sheet}
                  previous={previousDecisions(p, linked, s.dates)}
                  change={(data) => apply({ ...doc, body: meetingBody(data) })}
                  flush={flush}
                />
              ) : modeView ? (
                <Formatted text={doc.body} />
              ) : (
                <textarea
                  ref={area}
                  value={doc.body}
                  aria-label="文書の本文"
                  placeholder="ここに書き始めます。次の作業は ⌘ + Enter で追加できます。"
                  onBlur={flush}
                  onChange={(e) => apply({ ...doc, body: e.target.value })}
                />
              )}
            </div>
            {!!doc.refs.length && (
              <div className="footnotes">
                {doc.refs.map((r, i) => (
                  <button key={i} title={r.label} onClick={() => refer(r)}>
                    <b>[{i + 1}]</b>
                    <span>{r.label}</span>
                    <BookOpen size={14} />
                  </button>
                ))}
              </div>
            )}
            <footer>
              <small>
                {stored && !dirty && statusText === '保存済み' && <CircleCheck size={13} />} {statusText}
              </small>
              <span>
                {!!pendingCount && (
                  <button
                    className="text-skip"
                    onClick={() => {
                      change(book)
                      select('context')
                    }}
                  >
                    {pendingCount}項目
                  </button>
                )}
                <small>{wordCount.toLocaleString()}字</small>
              </span>
            </footer>
          </div>
        </section>
      </div>
      {modal?.type === 'list' && (
        <DraftList p={p} active={active} make={fresh} select={(value) => load(value)} close={close} />
      )}
      {modal?.type === 'history' && (
        <Editions
          doc={doc}
          checkpoint={checkpoint}
          close={close}
          restore={(id) => {
            const restored = restoreDraft(doc, id)
            save(restored)
            show(hasSheet(restored) ? 'notes' : false)
            close()
          }}
        />
      )}
      {modal?.type === 'out' && (
        <WriteOut s={s} p={p} doc={doc} save={save} close={close} remove={stored ? remove : null} />
      )}
      {modal?.type === 'time' && (
        <SessionEditor s={s} request={{ work: modal.work, day: s.b.today, pid: p.id }} close={close} />
      )}
    </div>
  )
}
