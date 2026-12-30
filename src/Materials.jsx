import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Btn,
  Field,
  FileBtn,
  Dialog,
  Link,
  SearchBox,
  Switches,
  required,
  useApp,
  useEditing,
} from './ui'
import { uid, localDay, dateText, safeURL, clock, download } from './data.js'
import { guessProject, norm, tidy, extract } from './intake.js'
import {
  allowed,
  current,
  addVersions,
  processFile,
  noteVersion,
  linkVersion,
  bytesFor,
  fileKinds,
  formatBytes,
  librarySize,
} from './library.js'
import { autoReference } from './live'
import { materialText, shelfOf } from './research'
import { SendMaterial } from './SendMaterial'
import { importFiles } from './folders'
import { FolderChoice } from './Connections'
import {
  FileText,
  Presentation,
  ExternalLink,
  Paperclip,
  NotebookPen,
  MessagesSquare,
  Mail,
  FileCode,
  Table,
  CalendarDays,
  Pin,
  PinOff,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Plus,
  FileUp,
  Trash2,
  Minus,
  Maximize,
  Minimize,
  Download,
  Timer,
  Square,
  MessageSquarePlus,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react'
const icons = {
  paper: FileText,
  slides: Presentation,
  link: ExternalLink,
  slip: NotebookPen,
  file: Paperclip,
  slack: MessagesSquare,
  mail: Mail,
  code: FileCode,
  data: Table,
  calendar: CalendarDays,
}
const dayLabel = (at) => (localDay(0, at) === localDay() ? '今日' : dateText(localDay(0, at)))
export function sortedRecords(list, by = 'recent') {
  return [...list].sort(
    (a, b) =>
      Number(!!b.pin) - Number(!!a.pin) ||
      (by === 'name'
        ? a.name.localeCompare(b.name, 'ja')
        : Date.parse(current(b).at) - Date.parse(current(a).at)),
  )
}
export function pageFor(record, q) {
  const v = current(record),
    match = norm(q)
  if (!match) return 0
  return v.pages.findIndex((s, i) => norm(s + ' ' + (v.notes?.[i] || '')).includes(match)) + 1
}
export function FileMark({ item: r, compact }) {
  const Icon = icons[r.kind] || FileText
  const v = current(r)
  return (
    <span
      className={'file-mark mk-' + r.kind + (v.cover ? ' cover' : '') + (compact ? ' compact' : '')}
      aria-hidden="true"
    >
      {v.cover ? <img alt="" src={v.cover} /> : <Icon size={19} strokeWidth={1.65} />}
    </span>
  )
}
export function MaterialList({ records, view, showFolder = false, compact = false, q = '' }) {
  const { data: d } = useApp()
  return (
    <div className={'material-list' + (compact ? ' dense' : '')}>
      {records.map((r) => {
        const v = current(r),
          page = pageFor(r, q)
        const project = showFolder && d.projects.find((p) => p.id === r.pid)
        const detail = [
          r.tag || fileKinds[r.kind],
          !compact && r.collection,
          v.ext && v.ext.toUpperCase(),
          page
            ? 'p. ' + page
            : v.pages.length > 1 && ['slides', 'paper', 'file'].includes(r.kind)
              ? v.pages.length + 'ページ'
              : '',
          r.versions.length > 1 && r.versions.length + '版',
          !compact && dayLabel(v.at),
        ].filter(Boolean)
        if (r[autoReference] && safeURL(v.url))
          return (
            <div className="material-line source-file" key={r.id}>
              <a
                className="material-file"
                href={safeURL(v.url)}
                target="_blank"
                rel="noopener noreferrer"
                title={r.name}
              >
                <FileMark item={r} compact={compact} />
                <span className="grow">
                  <strong>{r.name}</strong>
                  <small>{detail.join('　')}</small>
                  {project && <small>{project.title}</small>}
                  {r.caption && <span className="record-caption">{r.caption}</span>}
                </span>
                <ArrowUpRight size={17} />
              </a>
            </div>
          )
        return (
          <div className="material-line" key={r.id}>
            <button className="material-file" onClick={() => view(r.id, page || 1)} title={r.name}>
              <FileMark item={r} compact={compact} />
              <span className="grow">
                <strong>
                  {!!r.pin && <Pin size={13} />} {r.name}
                </strong>
                <small>{detail.join('　')}</small>
                {project && <small>{project.title}</small>}
                {!compact && r.caption && <span className="record-caption">{r.caption}</span>}
              </span>
            </button>
            {v.url ? (
              <a
                className="direct-link"
                href={safeURL(v.url) || undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={r.name + ' のリンクを開く'}
                title="元のリンクを開く"
              >
                <ArrowUpRight size={17} />
              </a>
            ) : (
              <button
                className="direct-link"
                aria-label={r.name + ' を表示'}
                onClick={() => view(r.id, page || 1)}
              >
                <ChevronRight size={17} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function MaterialShelf({ records, view, showFolder = false, initial = '', onAdd }) {
  const [q, type] = useState('')
  const [kind, only] = useState(initial)
  const [order, sort] = useState('recent')
  const [limit, more] = useState(20)
  const { data: d } = useApp()
  const auto = records.filter((r) => r[autoReference]).length
  const counts = records.reduce((o, r) => ({ ...o, [r.kind]: (o[r.kind] || 0) + 1 }), {})
  const rows = useMemo(
    () =>
      sortedRecords(
        records.filter((r) => {
          if (kind === 'connected' ? !r[autoReference] : kind && kind !== r.kind) return false
          if (!q.trim()) return true
          return (
            norm(
              [materialText(r), fileKinds[r.kind], current(r).name, current(r).url].join(' '),
            ).includes(norm(q)) || pageFor(r, q)
          )
        }),
        order,
      ),
    [records, q, kind, order],
  )
  return (
    <div className="stack compact">
      {records.length > 0 && (
        <>
          <div className="shelf-search">
            <SearchBox
              value={q}
              set={(x) => {
                type(x)
                more(20)
              }}
              placeholder="資料名・本文・発表ノートを検索"
            />
            <select aria-label="資料の並び順" value={order} onChange={(e) => sort(e.target.value)}>
              <option value="recent">新しい順</option>
              <option value="name">名前順</option>
            </select>
          </div>
          <div className="kind-filter">
            {[
              ['', 'すべて'],
              ...(auto ? [['connected', '連携先']] : []),
              ...Object.entries(fileKinds).filter(([k]) => counts[k]),
            ].map(([k, text]) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  only(k)
                  more(20)
                }}
              >
                {text}
                <small>{k === 'connected' ? auto : k ? counts[k] : records.length}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {rows.length ? (
        <>
          <MaterialList records={rows.slice(0, limit)} view={view} showFolder={showFolder} q={q} />
          {rows.length > limit && <Btn onClick={() => more(limit + 30)}>さらに表示</Btn>}
        </>
      ) : records.length ? (
        <div className="soft-empty">
          該当する資料がありません。
          <Btn
            variant="ghost"
            onClick={() => {
              type('')
              only('')
            }}
          >
            条件をクリア
          </Btn>
        </div>
      ) : (
        <div className="soft-empty">
          <FileUp size={24} />
          <p>スライドや原稿をここにドロップできます。</p>
          {onAdd && <Btn onClick={onAdd}>リンクを登録</Btn>}
        </div>
      )}
      <small>
        追加したファイル　{formatBytes(librarySize(d, false)) || '0 MB'} / 96 MB
        {librarySize(d) > librarySize(d, false)
          ? '　復元した原本 ' +
            formatBytes(librarySize(d) - librarySize(d, false)) +
            ' は別に保存しています。'
          : records.some((r) => current(r).localId)
            ? '　Mac内の原本は含みません。'
            : ''}
      </small>
    </div>
  )
}
export function Upload({
  pid = '',
  collection = '',
  recordId = '',
  after,
  children,
  variant = '',
  icon = FileUp,
  dropOnly = false,
  override = '',
}) {
  const { insert, notify } = useApp()
  const [progress, progressSet] = useState('')
  return (
    <>
      <FileBtn
        multiple={!recordId}
        accept={allowed}
        icon={icon}
        variant={variant}
        dropOnly={dropOnly}
        onFile={async (files, destination, shelf) => {
          const versions = [],
            fs = Array.isArray(files) ? files : [files]
          if (fs.length > 48) throw Error('48ファイルずつ分けてください。')
          if (fs.reduce((n, f) => n + f.size, 0) > 96 * 1048576)
            throw Error('一度に登録できる合計サイズは96 MBまでです。')
          try {
            for (const file of fs) {
              const name =
                (fs.length > 1 ? versions.length + 1 + ' / ' + fs.length + '　' : '') + file.name
              progressSet(name)
              try {
                versions.push(
                  await processFile(file, (a, b) => progressSet(name + '　' + a + ' / ' + b), override),
                )
              } catch (e) {
                throw Error(name + '　' + e.message)
              }
            }
            const result = await insert((prev) => {
              const target = destination || pid
              if (target && !prev.projects.some((p) => p.id === target))
                throw Error('追加先が削除されました。フォルダを選び直してください。')
              return importFiles(prev, versions, {
                pid: target,
                recordId,
                collection: shelf || (pid === target ? collection : ''),
              })
            })
            if (!result) return
            const { data, added, updated, duplicates } = result
            const folder = data.projects.find((p) => p.id === result.pid)
            notify(
              [
                folder?.title || result.folders?.length + 'フォルダ',
                added && added + '件を登録',
                updated && updated + '件の新版',
                duplicates && duplicates + '件は登録済み',
              ]
                .filter(Boolean)
                .join('　'),
            )
            if (added || updated) after?.(result, versions)
          } finally {
            progressSet('')
          }
        }}
      >
        {children || (recordId ? '新版を追加' : '資料を追加')}
      </FileBtn>
      {progress && (
        <small role="status" className="reading-progress">
          {progress}
        </small>
      )}
    </>
  )
}
export function Capture({ initial, close, after }) {
  const { data: d, insert, notify } = useApp()
  const initialText = initial.text || ''
  const [text, type] = useState(initialText)
  const [selected, pick] = useState(initial.pid || '')
  const [shelf, fileUnder] = useState(initial.collection || '')
  const [kind, choose] = useState(initial.kind || 'slip')
  const [title, name] = useState('')
  const [url, link] = useState(initial.url || '')
  const [category, categorize] = useState('link')
  const direct = kind === 'link'
  const [anchor, date] = useState(localDay)
  const [tasks, allow] = useState(true)
  const [folder, create] = useState('')
  const manual = selected === '@new'
  const inferred = guessProject(d.projects, [text, title, url].join(' '))
  const target = selected || inferred
  const guess = d.projects.find((p) => p.id === target)
  const candidates = useMemo(
    () => (direct || !tasks ? [] : extract(text, { kind, anchor })),
    [text, kind, anchor, tasks, direct],
  )
  const kinds = [
    ['slip', 'メモ'],
    ['file', '議事録'],
    ['mail', 'メール'],
    ['slack', 'Slack'],
    ['link', 'リンク'],
  ]
  useEditing(!!(text.trim() || url || title || folder), '入力中のメモがあります。')
  return (
    <Dialog
      title={direct ? 'リンクを登録' : 'メモを残す'}
      dirty={!!(text.trim() || url || title || folder)}
      close={close}
      save={direct ? '登録' : '保存'}
      submit={async () => {
        const v = direct
          ? linkVersion(url, title, category)
          : noteVersion(required(text), kind, anchor, title)
        if (!tasks) v.signals = []
        if (!direct && url.trim()) {
          const u = safeURL(url.trim())
          if (!u) throw Error('元のリンクは http または https のURLで入力してください。')
          v.url = u
        }
        const result = await insert((latest) => {
          if (!manual && target && !latest.projects.some((p) => p.id === target))
            throw Error('追加先のフォルダが削除されました。フォルダを選び直してください。')
          return addVersions(latest, [v], {
            pid: manual ? '' : target,
            folder: manual ? required(folder) : '',
            collection: shelf,
          })
        })
        close()
        notify(
          result.duplicates
            ? '同じ資料が登録されています'
            : (result.data.projects.find((p) => p.id === result.pid)?.title || '未整理') +
                ' に保存しました' +
                (v.signals.length ? '　候補 ' + v.signals.length + '件' : ''),
        )
        if (!result.duplicates) after?.(result, v)
      }}
    >
      <Switches items={kinds} value={kind} set={choose} label="入力の種類" />
      {direct ? (
        <>
          <Field label="資料のリンク">
            <input
              type="url"
              name="url"
              placeholder="https://"
              required
              data-focus
              value={url}
              onChange={(e) => link(e.target.value)}
            />
          </Field>
          <Field label="種類">
            <select value={category} onChange={(e) => categorize(e.target.value)}>
              {Object.entries(fileKinds).map(([id, c]) => (
                <option key={id} value={id}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </>
      ) : (
        <>
          <Field
            label={kind === 'slip' ? '思いついたこと' : kinds.find((x) => x[0] === kind)[1] + 'の本文'}
            hint={
              kind === 'slip'
                ? '短いメモもそのまま保存できます。キーボードの音声入力も使えます。'
                : '依頼や「次は」「TODO」などの表現から候補を拾います。'
            }
          >
            <textarea
              name="body"
              rows={5}
              maxLength={180000}
              value={text}
              onChange={(e) => type(e.target.value)}
              data-focus
              required
              placeholder={kind === 'slip' ? '今考えていることを1行から' : 'このまま貼り付けてください'}
            />
          </Field>
          <label className="check">
            <input type="checkbox" checked={tasks} onChange={(e) => allow(e.target.checked)} />
            作業の候補にする{candidates.length ? '（' + candidates.length + '件）' : ''}
          </label>
          {candidates.length > 0 && (
            <div className="capture-list">
              {candidates.slice(0, 5).map((x) => (
                <div key={x.title}>
                  <span>{x.title}</span>
                  {x.due && <small>{dateText(x.due)}</small>}
                </div>
              ))}
              {candidates.length > 5 && <small>ほか{candidates.length - 5}件</small>}
            </div>
          )}
        </>
      )}
      <Field label="保存先">
        <select
          value={selected}
          onChange={(e) => {
            pick(e.target.value)
            fileUnder('')
          }}
        >
          <option value="">自動　{guess && !selected ? guess.title : '未整理'}</option>
          <option value="@new">＋ 新しいフォルダ</option>
          {d.projects
            .filter((p) => p.phase !== '完了' || p.id === initial.pid)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
        </select>
      </Field>
      {target && !manual && (
        <Field label="資料フォルダ">
          <input
            value={shelf}
            onChange={(e) => fileUnder(e.target.value)}
            maxLength={80}
            list="save-shelves"
            placeholder="種類に合わせて振り分ける"
          />
          <datalist id="save-shelves">
            {[...new Set((d.library || []).filter((r) => r.pid === target).map(shelfOf))].map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
      )}
      {manual && (
        <Field label="フォルダ名">
          <input
            name="folder"
            value={folder}
            onChange={(e) => create(e.target.value)}
            maxLength={180}
            required
          />
        </Field>
      )}
      {direct ? (
        <Field label="資料名（任意）">
          <input name="title" value={title} onChange={(e) => name(e.target.value)} maxLength={180} />
        </Field>
      ) : (
        <details>
          <summary>タイトル・元のリンク・記録日</summary>
          <div className="stack compact">
            <Field label="タイトル">
              <input name="title" value={title} onChange={(e) => name(e.target.value)} maxLength={180} />
            </Field>
            <Field label="元のリンク">
              <input
                name="url"
                type="url"
                placeholder="https://"
                value={url}
                onChange={(e) => link(e.target.value)}
              />
            </Field>
            <Field label="記録日" hint="「明日」「来週」の基準にします。">
              <input
                type="date"
                name="date"
                required
                value={anchor}
                onChange={(e) => date(e.target.value)}
              />
            </Field>
          </div>
        </details>
      )}
    </Dialog>
  )
}

export function comparedPages(a, b) {
  if (!b) return []
  return Array.from({ length: Math.max(a.pages.length, b.pages.length) }, (_, i) => i).filter(
    (i) => tidy(a.pages[i]) !== tidy(b.pages[i]) || tidy(a.notes?.[i]) !== tidy(b.notes?.[i]),
  )
}
export function DocPage({ v, page, scale }) {
  const ref = useRef(),
    [pdf, show] = useState(null),
    [issue, report] = useState(''),
    [busy, wait] = useState(true)
  useEffect(() => {
    let active = true,
      opened
    const launch = async () => {
      try {
        const { pdfSource } = await import('./reader.js')
        const file = await bytesFor(v)
        if (!active) return
        const doc = await pdfSource(file)
        if (!active) {
          doc.loadingTask.destroy().catch(() => {})
          return
        }
        opened = doc
        show(doc)
      } catch (e) {
        if (active) {
          report(e.message)
          wait(false)
        }
      }
    }
    launch()
    return () => {
      active = false
      opened?.loadingTask.destroy().catch(() => {})
    }
  }, [v])
  useEffect(() => {
    if (!pdf) return
    let active = true,
      render
    const canvas = ref.current
    const draw = async () => {
      report('')
      wait(true)
      try {
        const src = await pdf.getPage(page)
        if (!active) return
        const view = src.getViewport({ scale: 1 })
        const factor = Math.min(2.5, Math.max(1.3, window.devicePixelRatio || 1))
        const px = Math.min(
          3000,
          (window.innerWidth > 860 ? 1100 : Math.max(620, window.innerWidth)) *
            factor *
            Math.max(scale, 1),
        )
        const viewport = src.getViewport({ scale: Math.min(px / view.width, 3400 / view.height) })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        render = src.render({ canvas, viewport })
        await render.promise
      } catch (e) {
        if (active) report('プレビューを開けません。原本をダウンロードして確認できます。')
      } finally {
        if (active) wait(false)
      }
    }
    draw()
    return () => {
      active = false
      render?.cancel()
    }
  }, [pdf, page, scale])
  return (
    <div className={'doc-paper' + (scale === 1 ? ' fit' : '')} aria-busy={busy}>
      {busy && (
        <div className="rendering" role="status">
          ページを開いています…
        </div>
      )}
      <canvas
        role="img"
        aria-label={v.name + '　' + page + 'ページ'}
        ref={ref}
        style={{ width: scale * 100 + '%', visibility: busy || issue ? 'hidden' : 'visible' }}
      />
      {issue && <div className="notice red">{issue}</div>}
    </div>
  )
}
function Picture({ v }) {
  const [src, change] = useState(''),
    [err, error] = useState('')
  useEffect(() => {
    let live = true,
      url
    bytesFor(v)
      .then((blob) => {
        if (live) {
          url = URL.createObjectURL(blob)
          change(url)
        }
      })
      .catch((e) => {
        if (live) error(e.message)
      })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [v])
  return (
    <>
      {src && <img className="doc-image" src={src} alt={v.name} />}
      {err && <p className="notice">{err}</p>}
    </>
  )
}
const pageTime = (t) => Math.max(0, Math.round((Date.now() - t) / 1000))
function Watch({ start }) {
  const [now, tick] = useState(() => pageTime(start))
  useEffect(() => {
    const token = setInterval(() => tick(pageTime(start)), 400)
    return () => clearInterval(token)
  }, [start])
  return <b className="mono">{clock(now)}</b>
}
export function Viewer({ entry, close, jump, bench }) {
  const { data: d, set } = useApp()
  const r = (d.library || []).find((x) => x.id === entry.id)
  const [id, choose] = useState(entry.version || '')
  const [n, move] = useState(entry.page || 1),
    [q, type] = useState(''),
    [large, expand] = useState(false)
  const [editing, edit] = useState(false),
    [scale, resize] = useState(1)
  const [note, write] = useState(''),
    [saving, sending] = useState(false)
  const [error, report] = useState('')
  const [timer, time] = useState(null)
  const v = r && (r.versions.find((x) => x.id === id) || current(r))
  const last = r?.versions[r.versions.indexOf(v) + 1]
  const count = Math.max(1, v?.pages.length || 0)
  const page = Math.max(1, Math.min(n, count))
  const [target, position] = useState(String(page))
  useEffect(() => position(String(page)), [page])
  const changes = useMemo(() => comparedPages(v, last), [v, last])
  const matches = useMemo(() => {
    if (!v || !norm(q)) return []
    return v.pages
      .map((t, i) => (norm(t + ' ' + (v.notes?.[i] || '')).includes(norm(q)) ? i + 1 : 0))
      .filter(Boolean)
  }, [v, q])
  useEditing(!!note.trim() || !!timer, '資料のメモか発表練習が残っています。')
  const stage = useRef(null)
  useEffect(() => {
    if (!large) return
    stage.current?.focus({ preventScroll: true })
  }, [large])
  useEffect(() => {
    if (editing) return
    const key = (e) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
      )
        return
      const dir =
        e.key === 'ArrowLeft' || e.key === 'PageUp'
          ? -1
          : e.key === 'ArrowRight' ||
              e.key === 'PageDown' ||
              (large && e.key === ' ' && e.target === stage.current)
            ? 1
            : 0
      if (dir) {
        e.preventDefault()
        move(Math.max(1, Math.min(count, page + dir)))
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [page, count, large, editing])
  if (!r || !v) return null
  const project = d.projects.find((p) => p.id === r.pid)
  const direct = !!v.url,
    raw = !!(v.localId || v.body)
  const pdf = v.ext === 'pdf',
    picture = /^(?:png|jpg|jpeg|webp)$/.test(v.ext)
  const notes = d.notes.filter((x) => x.record === r.id && (!x.version || x.version === v.id))
  function markRead() {
    if (!v.pages?.length || !(raw || v.pages.length > 1)) return
    set((prev) => {
      const items = prev.reading || []
      if (items[0]?.record === r.id && items[0]?.version === v.id && items[0]?.page === page) return prev
      return {
        ...prev,
        reading: [
          { record: r.id, version: v.id, page },
          ...items.filter((x) => x.record !== r.id),
        ].slice(0, 8),
      }
    }, false)
  }
  function safeExit() {
    if (large) {
      expand(false)
      resize(1)
      return
    }
    if ((note.trim() || timer) && !confirm('入力途中のメモや練習記録を破棄して閉じますか？')) return
    markRead()
    close()
  }
  function update(changes) {
    set((prev) => ({
      ...prev,
      library: prev.library.map((x) => (x.id === r.id ? { ...x, ...changes } : x)),
    }))
  }
  function saveNote(session = false) {
    const seconds = session ? Math.max(1, pageTime(timer)) : 0
    const prefix = session ? '発表練習　' + r.name + '　' + clock(seconds) : ''
    const item = {
      id: uid(),
      pid: r.pid,
      record: r.id,
      version: v.id,
      page,
      at: new Date().toISOString(),
      title: [prefix, note.trim()].filter(Boolean).join('\n'),
      ...(session ? { seconds } : {}),
    }
    set((prev) => ({ ...prev, notes: [item, ...prev.notes] }))
    if (session) time(null)
    write('')
  }
  function version(id) {
    if ((timer || note.trim()) && !confirm('入力途中のメモや練習記録を破棄して別の版を開きますか？'))
      return
    time(null)
    write('')
    choose(id)
    move(1)
    type('')
    resize(1)
    report('')
  }
  const hasText = v.pages.length > 0
  const jumpPage = () => {
    const num = parseInt(target, 10)
    const k = Number.isNaN(num) ? page : Math.min(count, Math.max(1, num))
    move(k)
    position(String(k))
  }
  const end = () => {
    saveNote(true)
    expand(false)
  }
  return (
    <>
      <Dialog title={r.name} close={safeExit} wide>
        <div className={'viewer' + (large ? ' immersive' : '')} data-viewer={r.kind}>
          {!large && (
            <div className="between viewer-head">
              <div className="row">
                <FileMark item={r} compact />
                <div className="grow">
                  <button
                    className="link"
                    onClick={() => {
                      if (timer || note.trim())
                        return report('メモや発表練習を記録してから移動できます。')
                      markRead()
                      close()
                      jump(r.pid)
                    }}
                  >
                    {project?.title}
                  </button>
                  <small>
                    {[
                      fileKinds[r.kind],
                      v.ext?.toUpperCase(),
                      formatBytes(v.size),
                      dayLabel(v.at),
                      v.url && raw ? 'リンク先の保存版' : v.localId ? 'このMacの原本' : '',
                    ]
                      .filter(Boolean)
                      .join('　')}
                  </small>
                </div>
              </div>
              <div className="row">
                <Btn variant="small" icon={r.pin ? PinOff : Pin} onClick={() => update({ pin: !r.pin })}>
                  {r.pin ? '固定を解除' : '固定'}
                </Btn>
                <Btn
                  variant="small"
                  icon={Pencil}
                  disabled={!!timer || !!note.trim()}
                  onClick={() => edit(true)}
                >
                  編集・移動
                </Btn>
                {raw && (
                  <Btn
                    icon={Download}
                    variant="small"
                    disabled={saving}
                    onClick={async () => {
                      try {
                        report('')
                        sending(true)
                        download(
                          v.ext && !v.name.toLowerCase().endsWith('.' + v.ext)
                            ? v.name + '.' + v.ext
                            : v.name,
                          await bytesFor(v),
                        )
                      } catch (e) {
                        report(e.message)
                      } finally {
                        sending(false)
                      }
                    }}
                  >
                    {direct ? '保存版をダウンロード' : '原本を保存'}
                  </Btn>
                )}
                {bench && (
                  <Btn
                    variant="small"
                    onClick={() => {
                      if (timer || note.trim() || editing)
                        return report('資料のメモや変更、練習を記録してから移動できます。')
                      markRead()
                      close()
                      bench(r.pid, { ref: { id: r.id, version: v.id, page } })
                    }}
                  >
                    横に並べて書く
                  </Btn>
                )}
                <SendMaterial key={v.id} record={r} version={v} project={project} />
                {direct && (
                  <Link className="btn primary small" href={v.url}>
                    元のページを開く
                  </Link>
                )}
              </div>
            </div>
          )}
          {error && (
            <p className="notice red" role="alert">
              {error}
            </p>
          )}
          {!large && (r.caption || r.citation || r.report) && (
            <div className="record-info">
              {r.caption && <span>{r.caption}</span>}
              {r.citation && (
                <details>
                  <summary>書誌情報を表示</summary>
                  <p>{r.citation}</p>
                  <button
                    className="link"
                    onClick={async (e) => {
                      const a = e.currentTarget
                      try {
                        await navigator.clipboard.writeText(r.citation)
                        a.textContent = 'コピーしました'
                      } catch {
                        report('書誌情報を選択してコピーしてください。')
                      }
                    }}
                  >
                    書誌情報をコピー
                  </button>
                </details>
              )}
              {r.report && <Link href={r.report}>発表報告</Link>}
            </div>
          )}
          {!large && r.versions.length > 1 && (
            <div className="edition">
              <select aria-label="バージョン" value={v.id} onChange={(e) => version(e.target.value)}>
                {r.versions.map((x, i) => (
                  <option value={x.id} key={x.id}>
                    {!i ? '最新版' : '第' + (r.versions.length - i) + '版'}　
                    {new Date(x.at).toLocaleString('ja-JP')}　{x.name}
                  </option>
                ))}
              </select>
              {last && hasText && (
                <details>
                  <summary>
                    {changes.length
                      ? '前の版から本文が変わった箇所　' + changes.length + '件'
                      : '抽出した本文に変更はありません'}
                  </summary>
                  <small>同じ位置の本文と発表ノートを照合します。図版だけの変更は含みません。</small>
                  {changes.slice(0, 60).map((i) => (
                    <div key={i} className="edition-row">
                      <button className="link" onClick={() => move(Math.min(i + 1, count))}>
                        p. {i + 1}
                      </button>
                      <div className="grow">
                        <small>前の版</small>
                        <p>
                          {tidy((last.pages[i] || '') + ' ' + (last.notes?.[i] || '')).slice(0, 370) ||
                            '－'}
                        </p>
                      </div>
                      <div className="grow">
                        <small>この版</small>
                        <p>
                          {tidy((v.pages[i] || '') + ' ' + (v.notes?.[i] || '')).slice(0, 370) || '－'}
                        </p>
                      </div>
                    </div>
                  ))}
                </details>
              )}
            </div>
          )}
          {(pdf || hasText) && (
            <div className="page-tools">
              <div className="page-flip">
                <Btn
                  aria-label="前のページ"
                  icon={ChevronLeft}
                  variant="small icon"
                  disabled={page <= 1}
                  onClick={() => move(page - 1)}
                />
                <input
                  aria-label="ページ番号"
                  type="text"
                  inputMode="numeric"
                  value={target}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => position(e.target.value)}
                  onBlur={jumpPage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      e.target.blur()
                    }
                  }}
                />
                <span>/ {count}</span>
                <Btn
                  aria-label="次のページ"
                  icon={ChevronRight}
                  variant="small icon"
                  disabled={page >= count}
                  onClick={() => move(page + 1)}
                />
              </div>
              <div className="row view-controls">
                {!large && pdf && (
                  <>
                    <Btn
                      aria-label="縮小"
                      icon={Minus}
                      variant="small icon ghost"
                      disabled={scale <= 1}
                      onClick={() => resize(Math.max(1, scale - 0.5))}
                    />
                    <button className="mono" title="等倍に戻す" onClick={() => resize(1)}>
                      {scale * 100}%
                    </button>
                    <Btn
                      aria-label="拡大"
                      icon={Plus}
                      variant="small icon ghost"
                      disabled={scale >= 3}
                      onClick={() => resize(Math.min(3, scale + 0.5))}
                    />
                  </>
                )}
                {r.kind === 'slides' &&
                  (timer ? (
                    <>
                      <Watch start={timer} />
                      <Btn variant="small primary" icon={Square} onClick={end}>
                        練習を記録
                      </Btn>
                    </>
                  ) : (
                    <Btn icon={Timer} variant="small" onClick={() => time(Date.now())}>
                      練習開始
                    </Btn>
                  ))}
                <Btn
                  icon={large ? Minimize : Maximize}
                  variant="small icon ghost"
                  aria-label={large ? '通常表示' : '発表表示'}
                  title={large ? '通常表示' : '発表表示'}
                  onClick={() => {
                    resize(1)
                    expand(!large)
                  }}
                />
              </div>
            </div>
          )}
          <div className="doc-stage" ref={stage} tabIndex={-1} data-focus key={v.id}>
            {pdf ? (
              <DocPage v={v} page={page} scale={scale} />
            ) : picture ? (
              <Picture v={v} />
            ) : hasText ? (
              <div className="doc-body">
                {v.ext === 'pptx' && !large && <small>PowerPointから抽出した本文</small>}
                <p className="pre">
                  {v.pages[page - 1] || 'このページには抽出できる本文がありません。'}
                </p>
                {!!v.notes?.[page - 1] && (
                  <div className="speaking">
                    <small>発表ノート</small>
                    <p className="pre">{v.notes[page - 1]}</p>
                  </div>
                )}
              </div>
            ) : direct ? (
              <div className="doc-body">
                <Link href={v.url}>{r.name}</Link>
                <small>{new URL(safeURL(v.url) || 'https://invalid.local').hostname}</small>
                {v.signals.map((item, i) => (
                  <div key={i} className="source-quote">
                    <b>{item.why || '確認候補'}</b>
                    <p>{item.evidence || item.title}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="doc-body">
                <p>
                  「原本を保存」でファイルを開けます。
                  {r.kind === 'slides' && 'PDF版を追加すると、ここでスライドを表示できます。'}
                </p>
              </div>
            )}
          </div>
          {!large && (
            <>
              {hasText && (
                <div className="doc-find">
                  <div className="row">
                    <SearchBox value={q} set={type} placeholder="この資料の中を検索" />
                    {pdf && v.notes?.[page - 1] && (
                      <details className="notes-sheet" key={v.id}>
                        <summary>
                          発表台本
                          {Number.isFinite(v.seconds?.[page - 1])
                            ? '　' + v.seconds[page - 1] + '秒'
                            : ''}
                        </summary>
                        <p className="pre">{v.notes[page - 1]}</p>
                      </details>
                    )}
                    {pdf && (
                      <details>
                        <summary>本文を読む</summary>
                        <p className="pre">{v.pages[page - 1] || '読み取れる文字がありません。'}</p>
                      </details>
                    )}
                  </div>
                  {norm(q) && (
                    <div className="matches">
                      <small>{matches.length}件</small>
                      {matches.map((i) => (
                        <button
                          className="link"
                          key={i}
                          aria-pressed={page === i}
                          onClick={() => move(i)}
                        >
                          p. {i}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="doc-note">
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (note.trim()) saveNote()
                  }}
                >
                  <input
                    name="note"
                    aria-label="資料のメモ"
                    maxLength={3000}
                    value={note}
                    onChange={(e) => write(e.target.value)}
                    className="grow"
                    placeholder={(count > 1 ? 'p. ' + page + '　' : '') + 'この資料についてメモする'}
                  />
                  <Btn variant="small" type="submit" disabled={!note.trim()} icon={MessageSquarePlus}>
                    記録
                  </Btn>
                </form>
                {notes.map((x) => (
                  <div key={x.id} className="row">
                    {count > 1 && (
                      <button className="link" onClick={() => move(x.page)}>
                        p. {x.page}
                      </button>
                    )}
                    <span className="grow">{x.title}</span>
                    <small>{dayLabel(x.at)}</small>
                  </div>
                ))}
              </div>
              <div className="between">
                <small>{r.versions.length}版を保存中　過去の版は残ります。</small>
                {!timer && !note.trim() && (
                  <Upload recordId={r.id} icon={RefreshCw} variant="small" after={() => version('')} />
                )}
              </div>
            </>
          )}
        </div>
      </Dialog>
      {editing && <EditMaterial r={r} close={() => edit(false)} exit={close} />}
    </>
  )
}
function EditMaterial({ r, close, exit }) {
  const { data: d, set, notify } = useApp()
  const [pid, move] = useState(r.pid)
  const v = current(r)
  const editable = !v.body && !v.localId && !!v.pages?.length
  return (
    <Dialog
      title="資料を編集"
      close={close}
      submit={(fd) => {
        const name = required(fd.get('name'))
        const kind = fd.get('kind')
        let doc = { ...v }
        if (v.url) {
          doc.url = safeURL(fd.get('url'))
          if (!doc.url) throw Error('有効なリンクを入力してください。')
        }
        const changed = editable && fd.get('body').trim() !== v.pages[0]
        if (changed) {
          doc = { ...doc, ...noteVersion(required(fd.get('body')), kind, localDay(), name) }
          if (!fd.has('extract')) doc.signals = []
        }
        let data = d
        let dest = pid
        if (!pid) {
          const p = {
            id: uid(),
            title: required(fd.get('folder')),
            links: [],
            phase: '資料整理',
            goal: '',
            due: '',
            venue: '',
          }
          data = { ...d, projects: [p, ...d.projects] }
          dest = p.id
        }
        const record = {
          ...r,
          name,
          kind,
          pid: dest,
          collection: fd.get('collection').trim(),
          caption: fd.get('caption').trim(),
          versions: changed ? [doc, ...r.versions] : [doc, ...r.versions.slice(1)],
        }
        set({
          ...data,
          library: data.library.map((x) => (x.id === r.id ? record : x)),
          notes: data.notes.map((x) => (x.record === r.id ? { ...x, pid: dest } : x)),
          tasks: data.tasks.map((x) => (x.fromRecord === r.id ? { ...x, pid: dest } : x)),
        })
        close()
        notify('資料を保存しました')
      }}
      extra={
        <Btn
          variant="ghost warning"
          icon={Trash2}
          onClick={() => {
            if (
              !confirm(
                '資料の登録と保存したすべての版を削除しますか？ 元のファイルやリンク先、作業記録は残ります。',
              )
            )
              return
            set({ ...d, library: d.library.filter((x) => x.id !== r.id) })
            exit()
            notify('登録を削除しました。上部の矢印から元に戻せます')
          }}
        >
          削除
        </Btn>
      }
    >
      <Field label="資料名">
        <input name="name" required maxLength={240} defaultValue={r.name} />
      </Field>
      <FolderChoice projects={d.projects} value={pid} onChange={move} none="＋ 新しいフォルダ" />
      {!pid && (
        <Field label="フォルダ名">
          <input name="folder" required maxLength={180} />
        </Field>
      )}
      <Field
        label="資料のサブフォルダ"
        hint="既存の名前を選ぶか、新しい名前を入力できます。空欄にすると種類で分類します。"
      >
        <input name="collection" list="shelf-names" maxLength={80} defaultValue={r.collection || ''} />
        <datalist id="shelf-names">
          {[...new Set((d.library || []).filter((x) => x.pid === pid).map(shelfOf))].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </Field>
      <Field label="資料の説明">
        <textarea rows={2} name="caption" defaultValue={r.caption || ''} maxLength={1200} />
      </Field>
      <Field label="種類">
        <select name="kind" defaultValue={r.kind}>
          {Object.entries(fileKinds).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {!!v.url && (
        <Field label="元のリンク">
          <input name="url" type="url" required defaultValue={v.url} />
        </Field>
      )}
      {editable && (
        <>
          <Field label="本文" hint="本文の変更は新しい版になります。">
            <textarea rows={5} required name="body" defaultValue={v.pages[0]} />
          </Field>
          <label className="check">
            <input name="extract" type="checkbox" defaultChecked={!!v.signals.length} />
            本文の変更時に候補を拾う
          </label>
        </>
      )}
    </Dialog>
  )
}
