import { useState, useEffect, useEffectEvent, useMemo, useRef, useId } from 'react'
import { Btn, Dialog, Field, Link, ToolLink, useApp, required } from './ui'
import { uid, dateText, daysLeft, download, safeURL, countdown, replaceBy } from './data'
import { liveDesk, shelfRecords, reconcileDueDates } from './live'
import { StreamStrip } from './Cloud'
import { Updates } from './Updates'
import { takeAction, sourceLabel, milestoneDone } from './intake'
import { DeferButton, DeferDialog } from './Defer'

import { dossier, upcoming, duration } from './model'
import { useConnections, Connections, FolderChoice } from './Connections'
import { Upload, Viewer, Capture, sortedRecords, MaterialList, MaterialShelf } from './Materials'
import {
  ArrowLeft,
  ChevronRight,
  Check,
  Plus,
  CalendarDays,
  Link2,
  NotebookPen,
  FolderPlus,
  FolderOpen,
  Play,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Settings2,
  RotateCcw,
  Trash2,
  Download,
  Paperclip,
  ChevronDown,
  FolderInput,
  Ellipsis,
} from 'lucide-react'
import { FolderImport } from './FolderImport'
import { FinderNews } from './FinderInbox'
import { droppedTree } from './folders'
import './studio.css'
import {
  Brief,
  Chronology,
  Directory,
  EditBrief,
  GroupStrip,
  ResearchFiles,
  Reopen,
  RehearsalLink,
  rehearsalLabel,
} from './ResearchView'
import { groupOf, highlightProjects, keyOf, resolveRef, shelfOf } from './research'
import { isLocal } from './library'
import { conferenceLabel } from './venues'
import { VenueLabel } from './VenueLabel'
import { calendarView, planningRows } from './planner'
import { Today, Resumes } from './Today'
import { Workbench } from './Workbench'
import { recentWriting } from './writing.js'
import { Roundup } from './Roundup.jsx'
import { validDay } from './intake'

export const palette = {
  copper: ['朱色', '#c3653d', '#e69871'],
  sage: ['青磁', '#4a866e', '#8ab19c'],
  blue: ['藍色', '#4f75a1', '#8faad1'],
  ochre: ['黄土', '#bb8a32', '#dfbc71'],
  mauve: ['藤色', '#877399', '#b1a1c8'],
  gray: ['鉛色', '#6c7984', '#a0afb6'],
}
export function shade(p, index = 0) {
  return Object.hasOwn(palette, p?.color)
    ? palette[p.color]
    : Object.values(palette)[index % Object.keys(palette).length]
}
export function useDesk({ jump, open, selected, task, done, notes, reviews, startTime }) {
  const { page, go, data: d, set, notify, mode, openTool } = useApp()
  const b = useConnections()
  const [dialog, show] = useState(null)
  const [startTab, tab] = useState('overview')
  const [catalog, filter] = useState('')
  const [overview, viewAll] = useState('folders')
  const [section, group] = useState('')
  const [query, search] = useState('')
  const [directory, setDirectory] = useState({ layout: 'list', role: '', order: 'group' })
  const folderReturn = useRef(null)
  const [preparation, setPreparation] = useState(null)
  const [collection, setCollection] = useState('')
  const pid = selected?.id || ''
  const records = d.library || []
  const shelf =
    pid &&
    startTab === 'files' &&
    collection &&
    records.some((r) => r.pid === pid && shelfOf(r) === collection)
      ? collection
      : ''
  const [stream, setStream] = useState({ scope: 'all' })
  const live = useMemo(
    () => liveDesk(d, b.cloud.data, b.state.actions, b.today),
    [d, b.cloud.data, b.state.actions, b.today],
  )
  const applyChangedDates = useEffectEvent(() => {
    if (b.cloud.linked && b.personal) set((prev) => reconcileDueDates(prev, live.rows), false)
  })
  useEffect(() => {
    if (live.rows.length) applyChangedDates()
  }, [live.rows])
  const items = live.items
  const dates = useMemo(() => planningRows(d, live), [d, live])
  const [plan, setPlan] = useState(null)
  const [deskRequest, requestDesk] = useState(null)
  const calendar = (day = b.today, pid = '', id = '', scope = 'all', reveal = !!id) => {
    setPlan({
      day,
      pid,
      id,
      jump: reveal ? uid() : '',
      role: ['lead', 'coauthor'].includes(scope) ? scope : 'all',
      group: scope === 'deadline' ? 'deadline' : '',
    })
    go('calendar')
  }
  const updates = (scope = 'all', section = 'overview', search = {}) => {
    setStream({ scope, section, ...search })
    viewAll('updates')
    jump('')
  }
  const visit = (id = '', which = 'overview', kind = '', shelf = '') => {
    if (which !== 'work') requestDesk(null)
    setCollection(shelf)
    tab(which)
    filter(kind)
    if (!id) viewAll(['files', 'updates', 'closed'].includes(which) ? which : 'folders')
    jump(id)
  }
  const bench = (id, request = {}) => {
    requestDesk({ ...request, pid: id, key: uid() })
    visit(id, 'work')
  }
  const continueWriting = () => {
    const last = recentWriting(d.projects)[0]
    const project = last?.p || highlightProjects(d, items, b.today, 1)[0] || d.projects[0]
    if (project) bench(project.id, { docId: last?.doc.id })
    else browse()
  }
  const checkedResume = useRef(false)
  useEffect(() => {
    if (page !== 'calendar' || mode !== 'personal') return
    const remember = () => {
      try {
        const view = calendarView(plan, d.projects, b.today)
        if (view) sessionStorage.setItem('research-os:active-calendar', JSON.stringify(view))
      } catch {
        /* The calendar remains usable with storage disabled. */
      }
    }
    window.addEventListener('pagehide', remember)
    return () => window.removeEventListener('pagehide', remember)
  }, [page, mode, plan, d.projects, b.today])
  const resume = useEffectEvent(() => {
    if (checkedResume.current) return
    checkedResume.current = true
    try {
      const raw = sessionStorage.getItem('research-os:active-draft')
      const schedule = sessionStorage.getItem('research-os:active-calendar')
      sessionStorage.removeItem('research-os:active-draft')
      sessionStorage.removeItem('research-os:active-calendar')
      if (location.hash || performance.getEntriesByType('navigation')[0]?.type !== 'reload') return
      if (schedule && mode === 'personal') {
        const view = calendarView(JSON.parse(schedule), d.projects)
        if (view) {
          setPlan({ ...view, jump: uid() })
          go('calendar')
          return
        }
      }
      if (!raw) return
      const saved = JSON.parse(raw)
      const project = d.projects.find((p) => p.id === saved.pid)
      if (saved.mode === mode && project?.writing?.some((x) => x.id === saved.docId)) {
        const ref = resolveRef(
          records.filter((r) => r.pid === project.id),
          saved.ref,
        )
        bench(project.id, {
          docId: saved.docId,
          side: saved.side === 'book' ? 'book' : 'editor',
          context: saved.context === true,
          ref: ref && Number.isSafeInteger(ref.page) && ref.page > 0 ? saved.ref : undefined,
        })
      }
    } catch {
      /* Session storage can be disabled. Drafts remain in the vault. */
    }
  })
  useEffect(() => {
    resume()
  }, [])
  const browse = (name = '') => {
    search('')
    group(name)
    folderReturn.current = null
    setDirectory((prev) => ({ ...prev, role: '' }))
    visit('')
  }
  const directoryDrop = useEffectEvent(async (e) => {
    if (dialog || document.querySelector('dialog[open]') || !['today', 'projects'].includes(page)) return
    const entries = [...(e.dataTransfer?.items || [])]
      .map((item) => item.webkitGetAsEntry?.())
      .filter(Boolean)
    if (!entries.some((x) => x.isDirectory)) return
    const location = e.target?.closest?.('[data-destination]')?.dataset
    const dest = location?.destination || pid
    e.preventDefault()
    e.researchHandled = true
    try {
      const files = await droppedTree(entries)
      show({
        type: 'tree',
        pid: dest,
        collection: location?.collection || (dest === pid ? shelf : ''),
        files,
        problem: files.length ? '' : '対象のファイルがありません。',
      })
    } catch (e) {
      notify(e.message || 'このフォルダを開けません。', true)
    }
  })
  const paste = useEffectEvent((e) => {
    if (
      document.querySelector('dialog[open]') ||
      e.defaultPrevented ||
      e.target?.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) ||
      e.clipboardData?.files?.length
    )
      return
    const raw = e.clipboardData?.getData('text/plain')?.trim()
    if (!raw || raw.length > 180000 || !['today', 'projects'].includes(page)) return
    e.preventDefault()
    if (safeURL(raw) && !/\s/.test(raw)) show({ type: 'capture', kind: 'link', url: raw, pid })
    else
      show({
        type: 'capture',
        kind: /^(?:Subject|差出人|件名|From)[:：]/im.test(raw)
          ? 'mail'
          : /^- \[ |^#+\s|次にやること|会議メモ|議事録/im.test(raw)
            ? 'file'
            : 'slip',
        text: raw,
        pid,
      })
  })
  useEffect(() => {
    const fn = (e) => paste(e)
    document.addEventListener('paste', fn)
    const incoming = (e) => directoryDrop(e)
    document.addEventListener('drop', incoming)
    return () => {
      document.removeEventListener('paste', fn)
      document.removeEventListener('drop', incoming)
    }
  }, [])
  const capture = (kind = 'slip', folder = pid) => show({ type: 'capture', pid: folder, kind })
  const view = (id, page = 1, version = '') => show({ type: 'document', id, page, version })
  const upToProjects = useEffectEvent((e) => {
    if (e.detail === 'projects' && page === 'projects') visit('')
  })
  useEffect(() => {
    const reselect = (e) => upToProjects(e)
    window.addEventListener('workspace-reselect', reselect)
    return () => window.removeEventListener('workspace-reselect', reselect)
  }, [])
  const deepLink = useEffectEvent(() => {
    if (!b.local || b.device.loading || !b.personal) return
    const route = location.hash.slice(1)
    if (route === 'calendar' || route.startsWith('calendar=')) {
      const day = new URLSearchParams(route).get('calendar')
      calendar(validDay(day) ? day : b.today, '', '', 'all', validDay(day))
      history.replaceState(null, '', location.pathname + location.search)
      return
    }
    if (route === 'updates' || route.startsWith('updates=')) {
      const role = new URLSearchParams(route).get('updates')
      if (b.cloud.linked) updates(['coauthor', 'lead'].includes(role) ? role : 'all')
      else browse()
      history.replaceState(null, '', location.pathname + location.search)
      return
    }
    if (['folders', 'memo', 'sources', 'report', 'work'].includes(route)) {
      if (['report', 'work'].includes(route) && !d.localImport && b.device.count) return
      if (route === 'report') show({ type: 'report' })
      if (route === 'work') continueWriting()
      if (route === 'folders') browse()
      if (route === 'memo') capture()
      if (route === 'sources') show({ type: 'connections', pid: '' })
      history.replaceState(null, '', location.pathname + location.search)
      return
    }
    const params = new URLSearchParams(route)
    const missing = (message) => {
      // Wait for the first catalog import so a valid deep link is retained.
      if (!d.localImport && b.device.count) return
      history.replaceState(null, '', location.pathname + location.search)
      notify(message, true)
    }
    const dest = params.get('project')
    if (dest) {
      const project = d.projects.find((p) => keyOf(p) === dest)
      if (!project) return missing('このブラウザにリンク先の研究フォルダがありません。')
      const which = params.get('tab')
      const tool = params.get('tool')
      if (tool === 'script' || tool === 'rehearse') {
        const link = rehearsalFor({ kind: 'coach', pid: project.id })
        history.replaceState(null, '', location.pathname + location.search)
        if (document.querySelector('dialog[open]'))
          return notify('編集中の画面を閉じてから、もう一度開いてください。', true)
        visit(project.id)
        if (!link || !openTool(link + (tool === 'script' ? '&script=1' : '')))
          notify('この研究に対応する発表練習が見つかりません。', true)
        return
      }
      if (which === 'work') {
        bench(project.id)
        history.replaceState(null, '', location.pathname + location.search)
        return
      }
      visit(
        project.id,
        ['goals', 'files', 'review', 'log', 'timeline', ...(b.cloud.linked ? ['updates'] : [])].includes(
          which,
        )
          ? which
          : 'overview',
        '',
        params.get('shelf') || '',
      )
      history.replaceState(null, '', location.pathname + location.search)
      return
    }
    const id = params.get('material')
    if (!id) return
    const r = records.find((x) => x.localSeed === id)
    if (!r) return missing('このブラウザにリンク先の資料がありません。')
    const requested = Number(params.get('page'))
    const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1
    visit(r.pid, 'files')
    const target = resolveRef(records, { id, page })
    if (!target) return missing('指定された版またはページが見つかりません。資料の一覧をご確認ください。')
    view(r.id, target.page, target.v.id)
    history.replaceState(null, '', location.pathname + location.search)
  })
  useEffect(() => {
    const open = () => deepLink()
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [b.device.loading, b.local, b.personal, d.localImport])
  const connect = () => show({ type: 'connections', pid })
  const rehearsalFor = (item) => {
    if (!b.local || item.kind !== 'coach') return ''
    const p = d.projects.find((p) => p.id === item.pid)
    if (
      !p?.coach ||
      !document
        .querySelector('meta[name="research-apps"]')
        ?.content.split(' ')
        .includes('presentation-coach')
    )
      return ''
    return '/presentation-coach/#deck=' + encodeURIComponent(p.coach)
  }
  const act = (item, action, showOn = '') => {
    if (action === 'edit') return show({ type: 'edit', item })
    if (action === 'start' && rehearsalFor(item) && openTool(rehearsalFor(item))) return true
    if (action === 'start' && d.timer)
      return notify('計測中の作業をいったん止めるか、候補をタスクに残せます。')
    const now = Date.now()
    set((prev) => takeAction(prev, item, action, now, showOn))
    if (action === 'start') window.scrollTo(0, 0)
    else
      notify(
        {
          hide: '候補から外しました',
          later: (showOn ? dateText(showOn) : '明日') + 'にもう一度表示します',
          keep: 'タスクに残しました',
          finish: '完了にしてログに残しました',
          restore: '表示設定を戻しました',
        }[action],
      )
  }
  const after = (result) => {
    if (!selected && result.folders?.length > 1) return visit('')
    if (!selected && result.pid && (!d.projects.length || !d.projects.some((p) => p.id === result.pid)))
      visit(result.pid)
  }
  return {
    page,
    go,
    b,
    d,
    task,
    done,
    notes,
    reviews,
    set,
    notify,
    open,
    visit,
    pid,
    selected,
    records,
    items,
    live,
    dates,
    bench,
    continueWriting,
    rehearsalFor,
    deskRequest,
    calendar,
    plan,
    setPlan,
    startTime,
    stream,
    setStream,
    updates,
    dialog,
    show,
    connect,
    capture,
    view,
    act,
    after,
    startTab,
    tab,
    catalog,
    filter,
    overview,
    viewAll,
    browse,
    directory,
    setDirectory,
    folderReturn,
    preparation,
    setPreparation,
    section,
    group,
    query,
    search,
    collection: shelf,
    setCollection,
  }
}
export function DeskModals({ s }) {
  const { dialog: x, show, visit, after, act, capture, b } = s
  const close = () => show(null)
  if (!x) return null
  if (x.type === 'report') return <Roundup s={s} close={close} pid={x.pid} />
  if (x.type === 'brief') {
    const p = s.d.projects.find((t) => t.id === x.pid)
    return p ? <EditBrief s={s} p={p} close={close} /> : null
  }
  if (x.type === 'tree') return <FolderImport s={s} entry={x} close={close} />
  if (x.type === 'connections')
    return <Connections bridge={b} close={close} pid={x.pid} onDrop={() => capture()} />
  if (x.type === 'capture')
    return (
      <Capture
        initial={{ ...x, collection: x.pid === s.pid ? s.collection : '' }}
        close={close}
        after={after}
      />
    )
  if (x.type === 'document')
    return (
      <Viewer
        entry={x}
        close={close}
        jump={visit}
        bench={s.startTab === 'work' && s.pid ? null : s.bench}
      />
    )
  if (x.type === 'edit') return <EditSuggestion item={x.item} act={act} close={close} />
  if (x.type === 'defer') return <DeferDialog s={s} item={x.item} close={close} />
  if (x.type === 'milestone') return <MilestoneBox entry={x} close={close} />
  return null
}
function EditSuggestion({ item, act, close }) {
  const { data: d } = useApp()
  const [pid, move] = useState(item.pid || '')
  return (
    <Dialog
      title="候補を調整"
      close={close}
      save="タスクに残す"
      submit={(fd) => {
        const title = required(fd.get('title'))
        act(
          {
            ...item,
            pid,
            title,
            pinDue: fd.get('due') !== (item.due || '') || pid !== item.pid,
            due: fd.get('due'),
            minutes: Number(fd.get('minutes')),
          },
          'keep',
        )
        close()
      }}
    >
      <Field label="内容">
        <textarea name="title" defaultValue={item.title} required maxLength={210} />
      </Field>
      <FolderChoice projects={d.projects} value={pid} onChange={move} none="未整理" />
      <div className="grid2">
        <Field label="期限">
          <input name="due" type="date" defaultValue={item.due} />
        </Field>
        <Field label="作業時間の目安（分）">
          <input
            name="minutes"
            min="1"
            max="10080"
            type="number"
            step="1"
            required
            defaultValue={item.minutes}
          />
        </Field>
      </div>
      {item.liveId && (
        <small>
          連携元の締切が変わると期限も変わります。自分で期限を変更するとその日付を優先します。
        </small>
      )}
      {item.evidence && (
        <div className="source-quote">
          <small>手がかり</small>
          <p>{item.evidence}</p>
        </div>
      )}
    </Dialog>
  )
}
export function Extras({ row }) {
  const { data: d } = useApp()
  return (
    <>
      <div className="grid2">
        <Field label="研究分野">
          <input
            name="group"
            list="topic-names"
            maxLength={72}
            defaultValue={row.group || ''}
            placeholder="分野を選択または入力"
          />
          <datalist id="topic-names">
            {[...new Set(d.projects.map((p) => p.group).filter(Boolean))].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
        <Field label="役割・区分">
          <input
            name="role"
            list="research-roles"
            maxLength={40}
            defaultValue={row.role || ''}
            placeholder="筆頭・共著・開発など"
          />
          <datalist id="research-roles">
            {[
              ...new Set([
                '筆頭',
                '共著',
                '開発',
                '実験案',
                '関連研究',
                ...d.projects.map((p) => p.role).filter(Boolean),
              ]),
            ].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
      </div>
      <div className="grid2">
        <Field label="フォルダの色">
          <select name="color" defaultValue={row.color || ''}>
            <option value="">自動</option>
            {Object.entries(palette).map(([k, x]) => (
              <option key={k} value={k}>
                {x[0]}
              </option>
            ))}
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" name="pin" defaultChecked={!!row.pin} />
          先頭に固定
        </label>
      </div>
      <Field
        label="振り分け用のキーワード"
        hint="略称、ファイル名の一部、論文名などを「、」で区切ると自動で振り分けます。"
      >
        <input name="aliases" maxLength={1200} defaultValue={row.aliases?.join('、') || ''} />
      </Field>
      <details className="strong-keywords">
        <summary>優先して振り分ける語句</summary>
        <Field
          label="この研究に固有の名前や番号"
          hint="通常のキーワードより優先します。複数の研究が同じ強さで一致した場合は自動で決めません。"
        >
          <input name="anchors" maxLength={1300} defaultValue={row.anchors?.join('、') || ''} />
        </Field>
      </details>
    </>
  )
}
function ActionGroup({ children, label, icon, more = false, className = '' }) {
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const root = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    function outside(e) {
      if (!root.current?.contains(e.target)) setOpen(false)
    }
    function escape(e) {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className={'action-group ' + className} ref={root}>
      <Btn
        variant={more ? 'ghost icon' : 'primary'}
        className="action-trigger"
        ref={button}
        icon={icon}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {!more && label}
      </Btn>
      <div
        className="row action-list"
        role="group"
        aria-label={label}
        id={id}
        onClickCapture={(e) => {
          if (open && e.target.closest('button')) {
            button.current?.focus({ preventScroll: true })
            setOpen(false)
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
function IntakeActions({ s, add = false }) {
  return (
    <ActionGroup className="intake-buttons" label="追加" icon={Plus}>
      {add && (
        <Btn variant="ghost" icon={FolderPlus} onClick={() => s.open('projects')}>
          フォルダを作る
        </Btn>
      )}
      <Btn icon={Link2} onClick={() => s.capture('link')}>
        リンク
      </Btn>
      <Btn icon={NotebookPen} onClick={() => s.capture()}>
        メモ
      </Btn>
      <div className="upload-group">
        <Upload pid={s.pid} collection={s.collection} after={s.after} variant="primary" />
        <Btn
          icon={FolderInput}
          variant="primary icon"
          title="フォルダごと取り込む"
          aria-label="フォルダごと取り込む"
          onClick={() => s.show({ type: 'tree', pid: s.pid })}
        >
          <span className="intake-label">フォルダごと取り込む</span>
        </Btn>
      </div>
    </ActionGroup>
  )
}
function ConnectBtn({ s, small = false }) {
  const { state } = s.b
  const withIssue =
    s.b.cloud.problem || s.b.cloud.partial || state.pending || state.list.some((x) => x.error)
  const count = state.list.length + s.b.cloud.active.length
  return (
    <button
      className={'bridge-btn' + (withIssue ? ' issue' : '')}
      onClick={s.connect}
      title="連携先と読み込み状況"
    >
      {state.busy ? <RefreshCw className="spin" size={15} /> : <Settings2 size={15} />}
      {state.busy
        ? '確認中'
        : withIssue
          ? '連携を確認'
          : small || !count
            ? '取り込み設定'
            : '連携先 ' + count + '件'}
    </button>
  )
}
function HeadingRow({ title, children, count, extra }) {
  return (
    <div className="desk-heading">
      <h2>
        {title}
        {count !== undefined && <span className="desk-count">{count}</span>}
      </h2>
      {extra}
      {children}
    </div>
  )
}
function Tabs({ value, set, items, label }) {
  return (
    <nav className="desk-tabs" aria-label={label}>
      {items.map(([k, name, n]) => (
        <button key={k} aria-current={value === k ? 'page' : undefined} onClick={() => set(k)}>
          {name}
          {!!n && <small>{n}</small>}
        </button>
      ))}
    </nav>
  )
}
function Folders({ s, rows, list = false, activity }) {
  return (
    <div className={list ? 'file-table' : 'folders-shelf'}>
      {rows.map((p) => {
        const venue = conferenceLabel(p.venue)
        const files = s.records.filter((r) => r.pid === p.id)
        const linked = s.live.filesFor(p.id).length
        const checks = s.items.filter((x) => x.pid === p.id).length
        const active = s.d.tasks.filter((t) => t.pid === p.id && !t.done).length
        const next = activity?.get(p.id)?.next
        const color = shade(p, s.d.projects.indexOf(p))
        const info = [
          files.length + linked ? files.length + linked + '件の資料' : '',
          active ? '作業 ' + active + '件' : '',
          checks ? '候補 ' + checks + '件' : '',
        ].filter(Boolean)
        return (
          <button
            type="button"
            key={p.id}
            className="shelf-folder"
            data-destination={p.id}
            onDragOver={(e) => {
              if (e.dataTransfer?.types.includes('Files')) e.currentTarget.classList.add('is-drop')
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('is-drop')
            }}
            onDrop={(e) => e.currentTarget.classList.remove('is-drop')}
            onClick={() => s.visit(p.id)}
            style={{ '--ink': color[1], '--fold': color[2] }}
            aria-description={p.title + ' を開く'}
          >
            <span className="folder-shadow" aria-hidden="true"></span>
            <span className="folder-tab" aria-hidden="true"></span>
            <span className="folder-front">
              <strong>
                {p.short || p.title}
                {p.pin && <Pin size={13} />}
              </strong>
              {(venue || list) && (
                <span className="folder-code">
                  {list && <FolderOpen size={20} />}
                  <VenueLabel venue={p.venue} caption={venue} />
                </span>
              )}
              <span className="folder-stats">
                {next && s.directory.order === 'date' && (
                  <time dateTime={next.day}>
                    {next.day < s.b.today ? '期間中' : dateText(next.day)}　
                  </time>
                )}
                {info.length
                  ? info.join('　')
                  : p.due
                    ? dateText(p.due)
                    : p.phase === p.venue
                      ? ''
                      : p.phase}
              </span>
              {list && <ChevronRight size={17} />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
const sortedFolders = (rows) => [...rows].sort((a, b) => Number(!!b.pin) - Number(!!a.pin))
function FirstUse({ s }) {
  return (
    <div className="new-desk">
      <div className="new-sheet">
        <div className="paper-symbol" aria-hidden="true">
          <i />
          <i />
          <FolderInput size={34} strokeWidth={1.55} />
        </div>
        <h2>今使っている資料をここにドロップ</h2>
        <p>
          スライドや原稿からフォルダを作ります。議事録やメールを貼り付けると、次にやることを拾えます。
        </p>
        <IntakeActions s={s} />
        <small>PDF・PowerPoint・Word・メモ・コード・予定など　1ファイル60 MBまで</small>
        <button className="text-skip" onClick={() => s.show({ type: 'tree' })}>
          <FolderInput size={15} />
          フォルダごと選ぶ
        </button>
      </div>
      <div className="first-paths">
        <button onClick={s.connect}>
          <Settings2 />
          <span>
            <strong>いつもの作業場所とつなぐ</strong>
            <small>
              {s.b.local
                ? 'メール・カレンダー・GitHub・Slack・ローカルフォルダ'
                : 'GitHub・ローカルフォルダ・ほかの研究アプリ'}
            </small>
          </span>
          <ChevronRight />
        </button>
        <button onClick={() => s.open('projects')}>
          <FolderPlus />
          <span>
            <strong>研究フォルダを作る</strong>
            <small>名前だけで始め、あとから目標や締切を足せます。</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}
function Source({ item: x, s }) {
  const record = s.records.find((r) => r.id === x.record)
  const review = s.d.reviews.find((t) => t.id === x.reviewId)
  return (
    <div className="signal-source">
      <span className={'origin origin-' + x.kind}>{sourceLabel[x.kind] || '資料'}</span>
      {x.why && <small>{x.why}</small>}
      {x.draftId && (
        <button className="link" onClick={() => s.bench(x.pid, { docId: x.draftId })}>
          原文を開く
        </button>
      )}
      {x.url ? (
        <Link href={x.url}>元を開く</Link>
      ) : record ? (
        <button className="link" onClick={() => s.view(record.id, x.page || 1)}>
          {x.page && record.versions[0].pages.length > 1 ? 'p. ' + x.page + ' を開く' : '元を開く'}
        </button>
      ) : (
        review && (
          <button className="link" onClick={() => s.open('reviews', review)}>
            指摘を開く
          </button>
        )
      )}
    </div>
  )
}
function Suggestion({ s, item: x, folder }) {
  const [expanded, toggle] = useState(false)
  const p = s.d.projects.find((p) => p.id === x.pid)
  return (
    <article className="signal">
      <div className="between">
        <Source item={x} s={s} />
        {x.due && (
          <span className={'due-note' + (daysLeft(x.due) < 0 ? ' red' : '')}>{dateText(x.due)}</span>
        )}
      </div>
      <div className="signal-main">
        <button className="signal-title" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          {x.title}
          <ChevronDown size={14} />
        </button>
        <Btn
          icon={s.d.timer ? Plus : Play}
          variant="small begin"
          aria-label={x.title + (s.d.timer ? ' をタスクに残す' : ' を始める')}
          onClick={() => s.act(x, s.d.timer ? 'keep' : 'start')}
        >
          {s.d.timer ? '残す' : '始める'}
        </Btn>
      </div>
      {expanded && (
        <div className="signal-more">
          {x.evidence && <p>{x.evidence}</p>}
          {x.kind === 'coach' && <RehearsalLink s={s} p={p} />}
          {x.url && x.record && (
            <button className="link" onClick={() => s.view(x.record)}>
              登録した資料を見る
            </button>
          )}
          <div className="row">
            <Btn variant="small" icon={Pencil} onClick={() => s.act(x, 'edit')}>
              内容を調整
            </Btn>
            {!s.d.timer && (
              <Btn variant="small" icon={Plus} onClick={() => s.act(x, 'keep')}>
                タスクに残す
              </Btn>
            )}
            <small>目安 {x.minutes}分</small>
          </div>
        </div>
      )}
      <div className="signal-bottom">
        {p && !folder ? (
          <button className="project-path" onClick={() => s.visit(p.id)}>
            <span style={{ backgroundColor: shade(p, s.d.projects.indexOf(p))[1] }} />
            {p.title}
          </button>
        ) : (
          <span className="grow" />
        )}
        <div className="signal-decisions">
          <button onClick={() => s.act(x, 'finish')} title="作業ログに残して完了にする">
            <Check size={14} />
            済み
          </button>
          <DeferButton s={s} item={x} />
          <button onClick={() => s.act(x, 'hide')} title="候補から外す">
            不要
          </button>
        </div>
      </div>
    </article>
  )
}
function Decisions({ s, pid }) {
  const rows = (s.d.rules || [])
    .filter(
      (x) =>
        (!pid || x.pid === pid) &&
        (!x.until || (x.until > s.b.today && !s.items.some((item) => item.key === x.key))),
    )
    .reverse()
  if (!rows.length) return null
  return (
    <details className="decisions">
      <summary>あとで確認・不要にした候補　{rows.length}件</summary>
      {rows.map((x) => (
        <div key={x.key} className="between">
          <span className="grow">
            {x.title}
            <small>{x.until ? dateText(x.until) + 'から再表示' : '不要'}</small>
          </span>
          <Btn icon={RotateCcw} variant="small" onClick={() => s.act(x, 'restore')}>
            戻す
          </Btn>
        </div>
      ))}
    </details>
  )
}

export function AutomaticTasks({ s, items, filter }) {
  const [limit, more] = useState(6)
  return (
    <div className="auto-tasks">
      {items.length > 0 && (
        <>
          <HeadingRow title="研究から拾った作業" count={items.length}>
            {s.b.cloud.linked && (
              <button className="text-skip" onClick={() => s.updates('all', 'dates', { pid: filter })}>
                予定と締切
                <ChevronRight size={14} />
              </button>
            )}
          </HeadingRow>
          <div className="auto-task-list">
            {items.slice(0, limit).map((x) => (
              <Suggestion key={x.key} s={s} item={x} folder={filter} />
            ))}
          </div>
          {items.length > limit && (
            <button className="text-skip" onClick={() => more(limit + 10)}>
              さらに表示
              <ChevronDown size={14} />
            </button>
          )}
        </>
      )}
      <Decisions s={s} pid={filter} />
    </div>
  )
}
function Agenda({ s, pid = '', details = false, budget = 0, setBudget }) {
  const [howMany, more] = useState(details ? 18 : 5)
  const items = s.items.filter((x) => !pid || x.pid === pid)
  const allTasks = pid
    ? s.d.tasks.filter((x) => x.pid === pid && !x.done).sort((a, b) => daysLeft(a.due) - daysLeft(b.due))
    : upcoming(s.d)
  const tasks = allTasks.filter((x) => !budget || x.minutes <= budget)
  const visible = items.filter((x) => !budget || x.minutes <= budget)
  const complete = pid ? s.d.tasks.filter((x) => x.pid === pid && x.done) : []
  return (
    <section className="desk-section agenda">
      <HeadingRow title={pid ? '次の作業' : '今日の作業'} count={tasks.length + visible.length}>
        <div className="row">
          {setBudget && tasks.length + items.length >= 3 && (
            <select
              className="time-choice"
              aria-label="作業時間の目安"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            >
              {[
                [0, '時間で絞る'],
                [10, '10分以内'],
                [25, '25分以内'],
                [45, '45分以内'],
                [60, '1時間以内'],
              ].map(([n, t]) => (
                <option key={n} value={n}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <Btn icon={Plus} variant="small ghost" onClick={() => s.open('tasks', {}, pid)}>
            タスク
          </Btn>
        </div>
      </HeadingRow>
      {tasks.length > 0 && (
        <div className="list my-work">
          {tasks.slice(0, howMany).map(s.task)}
          {tasks.length > howMany && (
            <Btn variant="ghost small" onClick={() => more(howMany + 15)}>
              ほか{tasks.length - howMany}件を表示
            </Btn>
          )}
        </div>
      )}
      {visible.length > 0 ? (
        <div>
          <div className="reading-label">
            <span>確認候補</span>
            <small>必要なものだけ始められます</small>
          </div>
          <div className="signal-list">
            {visible.slice(0, howMany).map((x) => (
              <Suggestion key={x.key} item={x} s={s} folder={pid} />
            ))}
          </div>
          {visible.length > howMany && (
            <Btn variant="ghost" onClick={() => more(howMany + 12)}>
              ほか{visible.length - howMany}件を表示
            </Btn>
          )}
        </div>
      ) : (
        !tasks.length && (
          <div className="soft-empty">
            {budget ? (
              <>
                <p>この時間に収まる作業はありません。</p>
                <Btn variant="ghost" onClick={() => setBudget(0)}>
                  すべての時間を表示
                </Btn>
              </>
            ) : (
              <>
                <p>
                  {s.b.state.busy
                    ? '選んだ場所を確認しています。'
                    : '今のところ、未完了の作業はありません。'}
                </p>
                <div className="row">
                  <Btn variant="small" icon={NotebookPen} onClick={() => s.capture()}>
                    メモを残す
                  </Btn>
                  <ConnectBtn s={s} />
                </div>
              </>
            )}
          </div>
        )
      )}
      <Decisions s={s} pid={pid} />
      {details && complete.length > 0 && (
        <details className="decisions">
          <summary>完了したタスク　{complete.length}件</summary>
          <div className="list">{complete.map(s.task)}</div>
        </details>
      )}
    </section>
  )
}
function Recent({ s, pid = '', limit = 5 }) {
  const files = sortedRecords(s.records.filter((x) => !pid || x.pid === pid))
  const relevant = files.filter((x) => !['slack', 'mail', 'calendar'].includes(x.kind) || x.pin)
  const recent = relevant.filter((r) => !r.localSeed || r.versions[0].localId || r.pin)
  const show = recent.length ? recent : relevant.length ? relevant : files
  return (
    <section className="desk-section">
      <HeadingRow title={pid ? '資料' : '最近の資料'} count={files.length}>
        <button className="text-skip" onClick={() => s.visit(pid, 'files')}>
          すべて
          <ChevronRight size={15} />
        </button>
      </HeadingRow>
      {show.length ? (
        <MaterialList records={show.slice(0, limit)} view={s.view} compact />
      ) : (
        <div className="soft-empty">
          <Paperclip size={20} />
          <p>ファイルをここにドロップ</p>
          <Btn variant="ghost small" icon={Link2} onClick={() => s.capture('link')}>
            リンクを登録
          </Btn>
        </div>
      )}
    </section>
  )
}
export function Home({ s, weekPanel, budget, setBudget }) {
  const projects = highlightProjects(s.d, s.items, s.b.today)
  const first = !s.d.projects.length && !s.items.length
  const dates = new Date(s.b.today + 'T12:00')
  const label = dates.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
  return (
    <div className="desk-page today-page">
      <header className="desk-intro">
        <div>
          <small className="desk-date">{label}</small>
          <h1>今日の研究</h1>
        </div>
        {first ? <ConnectBtn s={s} /> : <IntakeActions s={s} />}
      </header>
      <StreamStrip s={s} />
      <FinderNews s={s} />
      {s.b.device.error && (
        <div className="notice red" role="alert">
          {s.b.device.error}
        </div>
      )}
      {s.b.device.loading ? (
        <div className="soft-empty" role="status">
          このMacの資料を開いています…
        </div>
      ) : first ? (
        <FirstUse s={s} />
      ) : (
        <>
          <Today
            s={s}
            budget={budget}
            setBudget={setBudget}
            paint={shade}
            decisions={<Decisions s={s} />}
          />
          <section>
            <HeadingRow title="研究フォルダ" count={s.d.projects.length}>
              <div className="row">
                <button className="text-skip" onClick={() => s.open('projects')}>
                  <Plus size={15} />
                  新規
                </button>
                <button className="text-skip" onClick={() => s.browse()}>
                  すべて
                  <ChevronRight size={15} />
                </button>
              </div>
            </HeadingRow>
            {projects.length ? (
              <>
                <Folders rows={projects} s={s} />
                <GroupStrip s={s} />
              </>
            ) : (
              <div className="soft-empty">
                <p>進行中の研究フォルダはありません。</p>
                <button className="link" onClick={() => s.browse()}>
                  すべてのフォルダを見る
                </button>
              </div>
            )}
          </section>
          <div className="desk-columns">
            <div className="desk-stack">
              <Resumes s={s} projects={projects} />
              {!!s.d.tasks.length && (
                <details className="week-view">
                  <summary>
                    <CalendarDays size={16} />
                    週の予定とタスク
                    <ChevronDown size={16} />
                  </summary>
                  {weekPanel}
                </details>
              )}
            </div>
            <aside className="desk-stack" aria-label="資料と期限">
              {s.d.reading?.some((i) => s.records.some((r) => r.id === i.record)) ? (
                <Reopen s={s} />
              ) : (
                <Recent s={s} limit={3} />
              )}
              <div className="intake-foot">
                <p>ファイルはこの画面にドロップ。メモやURLはそのまま貼り付けできます。</p>
                <ConnectBtn s={s} />
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
function MilestoneBox({ entry, close }) {
  const { data: d, set, notify } = useApp()
  const p = d.projects.find((p) => p.id === entry.pid)
  const m = entry.item || {}
  const apply = (fn, next) => {
    const projects = d.projects.map((x) =>
      x.id === p.id ? { ...x, milestones: fn(x.milestones || []) } : x,
    )
    const tasks = d.tasks.map((t) =>
      m.id && t.checkpoint === m.id
        ? { ...t, ...(next ? { title: next.title, due: next.due } : { checkpoint: '' }) }
        : t,
    )
    set({ ...d, projects, tasks })
    close()
    notify(next ? '目標を保存しました' : '目標を外しました。作業記録は残ります')
  }
  return (
    <Dialog
      title={m.id ? '目標を編集' : '目標を追加'}
      close={close}
      submit={(fd) => {
        const next = {
          ...m,
          id: m.id || uid(),
          title: required(fd.get('title')),
          due: fd.get('due'),
          done: m.done || false,
        }
        apply((list) => replaceBy(list, next), next)
      }}
      extra={
        m.id && (
          <Btn
            variant="ghost warning"
            icon={Trash2}
            onClick={() => {
              if (confirm('この目標を削除しますか？')) apply((list) => list.filter((x) => x.id !== m.id))
            }}
          >
            削除
          </Btn>
        )
      }
    >
      <Field label="達成したいこと">
        <input name="title" maxLength={180} defaultValue={m.title} required />
      </Field>
      <Field label="目標日（任意）">
        <input name="due" type="date" defaultValue={m.due} />
      </Field>
    </Dialog>
  )
}
function Goals({ s, p }) {
  const source = p.goalSource?.id && resolveRef(s.records, p.goalSource)

  const rows = p.milestones || []
  const n = rows.filter((m) => milestoneDone(s.d, m)).length
  const open = (item) => s.show({ type: 'milestone', pid: p.id, item })
  function flip(item) {
    const task = s.d.tasks.find((t) => t.checkpoint === item.id)
    if (task) return s.done(task)
    const updated = {
      ...p,
      milestones: rows.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)),
    }
    s.set({ ...s.d, projects: replaceBy(s.d.projects, updated) })
  }
  return (
    <section className="desk-section goals">
      <HeadingRow title="目標" count={rows.length ? n + ' / ' + rows.length : undefined}>
        <button className="text-skip" onClick={() => open()}>
          <Plus size={15} />
          目標を追加
        </button>
      </HeadingRow>
      <div className="goal-primary">
        <div className="between">
          <b>研究の目的</b>
          <Btn variant="small ghost" icon={Pencil} onClick={() => s.open('projects', p)}>
            編集
          </Btn>
        </div>
        {p.goal ? (
          <p className="pre">{p.goal}</p>
        ) : (
          <button className="link" onClick={() => s.open('projects', p)}>
            研究の目的を書き留める
          </button>
        )}
        {source?.external ? (
          <Link href={source.external}>{source.r.name}</Link>
        ) : (
          source && (
            <button
              className="source-page"
              onClick={() => s.view(source.r.id, source.page, source.v.id)}
            >
              {source.r.name}
              {source.v.pages.length > 1 ? '　p. ' + source.page : ''} を見る <ChevronRight size={14} />
            </button>
          )
        )}
      </div>
      {rows.length > 0 && (
        <div className="milestones">
          {rows.map((x) => {
            const done = milestoneDone(s.d, x)
            return (
              <div className="checkpoint" key={x.id}>
                <button
                  aria-label={x.title + (done ? ' を未達成に戻す' : ' を達成にする')}
                  className={'task-check ' + (done ? 'done' : '')}
                  onClick={() => flip(x)}
                >
                  {done && <Check size={14} />}
                </button>
                <button className={'grow' + (done ? ' crossed' : '')} onClick={() => open(x)}>
                  {x.title}
                </button>
                {x.due && <small>{dateText(x.due)}</small>}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
const toolNames = {
  'presentation-coach': '発表を練習',
  'paper-radar': '文献を確認',
  'paper-checker': '原稿と照合',
  'project-dock': '開発を管理',
  'pp-checker-replay': 'コード修正を比較',
}
function RelatedApps({ p }) {
  const installed = document.querySelector('meta[name="research-apps"]')?.content?.split(' ') || []
  const tools =
    Array.isArray(p.relatedApps) &&
    p.relatedApps.filter((k) => Object.hasOwn(toolNames, k) && installed.includes(k))
  if (!isLocal() || !tools?.length) return null
  const links = tools.flatMap((k) => {
    const listed = (p.destinations || []).filter((x) => x.app === k)
    const options = listed.length
      ? listed
      : [
          {
            label: k === 'presentation-coach' && p.coach ? rehearsalLabel(p) : toolNames[k],
            target: k === 'presentation-coach' ? p.coach : k === 'paper-checker' ? p.checker : '',
          },
        ]
    return options.map(({ target, label }) => {
      const param = k === 'presentation-coach' ? 'deck' : k === 'paper-checker' ? 'set' : 'topic'
      return {
        label,
        href: '/' + k + '/' + (target ? '#' + param + '=' + encodeURIComponent(target) : ''),
      }
    })
  })
  return (
    <div className="related-tools">
      {links.map(({ label, href }) => (
        <ToolLink key={href} href={href}>
          {label} <ChevronRight size={14} />
        </ToolLink>
      ))}
    </div>
  )
}
function Details({ s, p }) {
  const tasks = s.d.tasks.filter((x) => x.pid === p.id)
  const records = s.records.filter((x) => x.pid === p.id)
  const logs = s.d.notes.filter((x) => x.pid === p.id)
  const seconds = logs.reduce((n, x) => n + (x.seconds || 0), 0)
  const done = tasks.filter((x) => x.done).length
  const slides = records.filter((x) => x.kind === 'slides')
  const reviews = s.d.reviews.filter((x) => x.pid === p.id)
  return (
    <section className="desk-section">
      <HeadingRow title="フォルダの情報">
        <button className="text-skip" onClick={() => s.open('projects', p)}>
          編集
          <Pencil size={14} />
        </button>
      </HeadingRow>
      <div className="folder-data">
        {p.venue && (
          <div>
            <small>投稿・発表先</small>
            <strong>{p.venue}</strong>
          </div>
        )}
        <div>
          <small>段階</small>
          <span>{p.phase}</span>
        </div>
        {p.due && (
          <div>
            <small>締切</small>
            <span>
              {dateText(p.due)}　{countdown(p.due)}
            </span>
          </div>
        )}
        {tasks.length > 0 && (
          <div>
            <small>タスク</small>
            <span>
              {done} / {tasks.length} 完了
            </span>
          </div>
        )}
        {slides.length > 0 && (
          <button onClick={() => s.visit(p.id, 'files', 'slides')}>
            <small>スライド</small>
            <span>
              {slides.length}件 <ChevronRight size={14} />
            </span>
          </button>
        )}
        {reviews.length > 0 && (
          <button onClick={() => s.visit(p.id, 'review')}>
            <small>査読対応</small>
            <span>
              {reviews.filter((x) => x.state !== '完了').length}件 未完了 <ChevronRight size={14} />
            </span>
          </button>
        )}
        {seconds > 0 && (
          <button onClick={() => s.visit(p.id, 'log')}>
            <small>作業時間</small>
            <span>
              {duration(seconds)} <ChevronRight size={14} />
            </span>
          </button>
        )}
        <RelatedApps p={p} />
        {p.links.map((x, i) => (
          <Link key={i} href={x.url}>
            {x.label}
          </Link>
        ))}
      </div>
      <div className="folder-extras">
        <ConnectBtn s={s} small />
        <button
          className="text-skip"
          onClick={() => download(p.title + '.md', dossier(s.d, p), 'text/markdown;charset=utf-8')}
        >
          <Download size={14} />
          研究ノートを書き出す
        </button>
      </div>
    </section>
  )
}

function Folder({ s, p }) {
  const filter = (x) => x.pid === p.id
  const tab = s.startTab
  const origin = tab === 'work' && s.deskRequest
  const back = origin?.fromHome
    ? ['今日に戻る', () => s.go('today')]
    : origin?.fromBrief
      ? ['概要に戻る', () => s.visit(p.id)]
      : origin?.fromPlan
        ? ['予定に戻る', () => s.go('calendar')]
        : s.overview === 'updates'
          ? ['研究の更新', () => s.visit('', 'updates')]
          : ['研究フォルダ', () => s.visit('', s.overview === 'closed' ? 'closed' : 'folders')]
  const projected = s.live.forProject(p)
  const news = s.live.inFolder.get(p.id) || []
  const dossierCount = s.live.filesFor(p.id).length
  const docs = s.records.filter(filter)
  const reviews = s.d.reviews.filter(filter)
  const logs = s.d.notes.filter(filter)
  const tasks = s.d.tasks.filter((x) => filter(x) && !x.done)
  const color = shade(p, s.d.projects.indexOf(p))
  const hasBrief = !!(
    p.question ||
    p.points?.length ||
    p.followup ||
    p.summary ||
    p.events?.length ||
    p.related?.length
  )
  return (
    <div
      className={'desk-page folder-view' + (tab === 'work' ? ' at-bench' : '')}
      style={{ '--ink': color[1], '--fold': color[2] }}
    >
      <div className="between crumbs">
        <button className="text-skip" onClick={back[1]}>
          <ArrowLeft size={15} />
          {back[0]}
        </button>
        {!!p.group && (
          <button className="crumb-parent" onClick={() => s.browse(groupOf(p))}>
            <ChevronRight size={14} />
            <span>{p.group}</span>
          </button>
        )}
        <ActionGroup label="フォルダの操作" icon={Ellipsis} more>
          {s.b.finder.available && p.localId && s.b.finder.projects.includes(p.localId) && (
            <Btn
              variant="small ghost"
              icon={FolderOpen}
              onClick={() => s.b.finder.reveal(p.localId, s.collection)}
            >
              Finderで開く
            </Btn>
          )}
          <Btn
            variant="small ghost"
            icon={p.pin ? PinOff : Pin}
            onClick={() => s.set({ ...s.d, projects: replaceBy(s.d.projects, { ...p, pin: !p.pin }) })}
          >
            {p.pin ? '固定を解除' : '固定'}
          </Btn>
          <Btn variant="small ghost" icon={Pencil} onClick={() => s.open('projects', p)}>
            フォルダを編集
          </Btn>
        </ActionGroup>
      </div>
      <header className="desk-intro">
        <div className="folder-name">
          <FolderOpen size={33} strokeWidth={1.55} />
          <div>
            <h1>{p.title}</h1>
            <small className="folder-meta">
              {p.role && <span>{p.role}</span>}
              <VenueLabel venue={p.venue} fallback={p.venue} />
              {p.phase && <span>{p.phase}</span>}
              {p.due && <span>{dateText(p.due)}</span>}
            </small>
          </div>
        </div>
        <IntakeActions s={s} />
      </header>
      <Tabs
        label="フォルダ内の表示"
        value={tab}
        set={(k) => {
          if (k === 'work' && tab !== 'work') return s.bench(p.id)
          s.tab(k)
          s.filter('')
          s.setCollection('')
        }}
        items={[
          ['overview', '概要'],
          ['work', '作業机'],
          ['goals', '目標と作業', tasks.length + s.items.filter((x) => x.pid === p.id).length],
          ...(s.b.cloud.linked ? [['updates', '更新', news.length]] : []),
          ['files', '資料', docs.length + dossierCount],
          ...(projected.events?.length ? [['timeline', '経過・予定', projected.events.length]] : []),
          ['review', '査読', reviews.length],
          ['log', '履歴', logs.length],
        ]}
      />
      {tab === 'work' && (
        <Workbench
          key={s.deskRequest?.key || p.id}
          s={s}
          p={p}
          request={s.deskRequest?.pid === p.id ? s.deskRequest : {}}
          tools={<RelatedApps p={p} />}
        />
      )}
      {tab === 'overview' && hasBrief && (
        <Brief
          s={s}
          p={p}
          paint={shade}
          tools={<RelatedApps p={p} />}
          agenda={
            tasks.length > 0 || s.items.some((x) => x.pid === p.id) ? <Agenda s={s} pid={p.id} /> : null
          }
          extra={
            <details className="brief-more">
              <summary>
                フォルダの情報・書き出し
                <ChevronDown size={15} />
              </summary>
              <Details s={s} p={p} />
            </details>
          }
        />
      )}
      {tab === 'updates' && s.b.cloud.linked && <Updates s={s} folder={p} />}
      {tab === 'timeline' && <Chronology s={s} p={projected} />}
      {tab === 'overview' && !hasBrief && (
        <div className="desk-columns">
          <div className="desk-stack">
            <Goals s={s} p={p} />
            <Btn variant="ghost" icon={NotebookPen} onClick={() => s.show({ type: 'brief', pid: p.id })}>
              研究ノートを書く
            </Btn>
            <Agenda s={s} pid={p.id} />
            {logs.length > 0 && (
              <section>
                <HeadingRow title="最近の記録">
                  <button className="text-skip" onClick={() => s.tab('log')}>
                    履歴へ
                    <ChevronRight size={14} />
                  </button>
                </HeadingRow>
                {s.notes(logs.slice(0, 2))}
              </section>
            )}
          </div>
          <aside className="desk-stack" aria-label="関連資料">
            <Recent s={s} pid={p.id} />
            <Details s={s} p={p} />
          </aside>
        </div>
      )}
      {tab === 'goals' && (
        <div className="desk-columns">
          <div className="desk-stack">
            <Goals s={s} p={p} />
            <Agenda s={s} pid={p.id} details />
          </div>
          <Details s={s} p={p} />
        </div>
      )}
      {tab === 'files' && <ResearchFiles s={s} p={p} docs={docs} />}
      {tab === 'review' && (
        <section>
          <HeadingRow title="査読対応">
            <Btn icon={Plus} variant="small" onClick={() => s.open('reviews', {}, p.id)}>
              指摘を追加
            </Btn>
          </HeadingRow>
          {reviews.length ? (
            s.reviews(reviews)
          ) : (
            <div className="soft-empty">指摘と回答、原稿の修正箇所をまとめて残せます。</div>
          )}
        </section>
      )}
      {tab === 'log' && (
        <section>
          <HeadingRow title="作業ログ">
            <button className="text-skip" onClick={() => s.show({ type: 'report', pid: p.id })}>
              進捗報告
            </button>
            <Btn icon={Plus} variant="small" onClick={() => s.open('notes', {}, p.id)}>
              ログを残す
            </Btn>
          </HeadingRow>
          {logs.length ? (
            s.notes(logs)
          ) : (
            <div className="soft-empty">作業時間やページごとのメモ、完了した作業がここに残ります。</div>
          )}
        </section>
      )}
    </div>
  )
}
export function Projects({ s }) {
  const projects = s.d.projects
  const done = projects.filter((x) => x.phase === '完了')
  const active = projects.filter((x) => x.phase !== '完了')
  const rows = sortedFolders(s.overview === 'closed' ? done : active)
  if (s.selected) return <Folder key={s.pid} s={s} p={s.selected} />
  if (s.overview === 'updates' && s.b.cloud.linked) return <Updates s={s} />
  return (
    <div className="desk-page">
      <header className="desk-intro">
        <h1>研究フォルダ</h1>
        {projects.length > 0 && <IntakeActions s={s} add />}
      </header>
      {!projects.length ? (
        <FirstUse s={s} />
      ) : (
        <>
          <Tabs
            value={s.overview}
            label="研究の表示"
            set={(x) => {
              s.search('')
              s.group('')
              s.filter('')
              if (x === 'updates') return s.updates()
              s.viewAll(x)
            }}
            items={[
              ['folders', 'フォルダ', active.length],
              ...(s.b.cloud.linked ? [['updates', '研究の更新']] : []),
              ['files', 'すべての資料', s.records.length + s.live.filesFor().length],
              ['closed', '完了', done.length],
            ]}
          />
          {s.overview === 'files' ? (
            <>
              <MaterialShelf
                showFolder
                records={shelfRecords(s.records, s.live)}
                view={s.view}
                onAdd={() => s.capture('link')}
              />
            </>
          ) : (
            <Directory
              s={s}
              rows={rows}
              paint={shade}
              grid={(members, activity) => <Folders s={s} rows={members} activity={activity} />}
            />
          )}
          <div className="between">
            <small>資料やメモは開いているフォルダに登録されます。</small>
            <ConnectBtn s={s} />
          </div>
        </>
      )}
    </div>
  )
}
