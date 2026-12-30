import React, { useEffectEvent, useState, useEffect, useRef, useContext, createContext } from 'react'
import { createPortal } from 'react-dom'
import {
  PanelLeftClose,
  PanelLeftOpen,
  ChevronsUpDown,
  Sun,
  Moon,
  CircleHelp,
  ArrowUp,
  ChevronDown,
  CheckCircle2,
  SearchX,
  Database,
  ArrowUpRight,
  Check,
  Undo2,
  X,
  Download,
  Upload,
  Search,
  BookOpen,
  Lock,
  ArrowRight,
  AlertCircle,
  FolderOpen,
  LayoutGrid,
  RotateCcw,
  ChevronRight,
} from 'lucide-react'
import cfg from './config'
import { resolveTool } from './toolRoutes.js'
import { ToolHost } from './ToolHost'
import { targetFor, addRehearsal } from './rehearsals.js'
import { quickFind, sections } from './quickFind.js'
import { textOf, localDay, uid, download, parseRecord, formatError, safeURL } from './data'
import { readSlot, writeSlot, pack, derive, unlock, protectedFile, openProtected } from './vault'
import { OfflineSettings, NetworkNote } from './offline'
import FileLanding, { receivers } from './drop'
import './style.css'
import './shell.css'
const Context = createContext()
const tooltip = (label) => ({ title: label, 'aria-label': label })
const sideKey = cfg.name + ':rail'
const preferredSide = () => {
  try {
    return localStorage.getItem(sideKey) === 'closed'
  } catch {
    return false
  }
}
const platformKey =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl'
function Appearance({ theme, setTheme }) {
  const [night, setNight] = useState(() => matchMedia('(prefers-color-scheme:dark)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme:dark)')
    const change = (e) => setNight(e.matches)
    mq.addEventListener('change', change)
    return () => mq.removeEventListener('change', change)
  }, [])
  const dark = theme === 'dark' || (theme === 'auto' && night)
  return (
    <Btn
      variant="ghost icon appearance"
      icon={dark ? Sun : Moon}
      {...tooltip(dark ? 'ライト表示に切り替え' : 'ダーク表示に切り替え')}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    />
  )
}
function ScrollTop() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const toggle = () => setShow(window.scrollY > Math.max(460, innerHeight * 0.78))
    toggle()
    window.addEventListener('scroll', toggle, { passive: true })
    return () => window.removeEventListener('scroll', toggle)
  }, [])
  return (
    show && (
      <Btn
        icon={ArrowUp}
        variant="icon return-top"
        {...tooltip('ページの先頭へ')}
        onClick={() => {
          window.scrollTo({
            top: 0,
            behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
          })
          document.getElementById('content')?.focus({ preventScroll: true })
        }}
      />
    )
  )
}
export function Shortcuts({ title, items, icon: Icon, more }) {
  const host = useContext(Context).host
  if (!host || !items.length) return null
  return createPortal(
    <section className="rail-links">
      <div className="between">
        <h2>{title}</h2>
        {more && (
          <button className="see-all" {...tooltip(title + 'の一覧へ')} onClick={more}>
            <ArrowRight size={15} />
          </button>
        )}
      </div>
      {items.slice(0, 4).map(({ label, action, selected, color, img, detail }, i) => (
        <button
          key={i}
          className={'shortcut' + (selected ? ' current' : '')}
          title={[label, detail].filter(Boolean).join(' ・ ')}
          aria-description={title + 'から開く'}
          onClick={action}
        >
          {img ? (
            <img src={img} alt="" width={19} height={19} />
          ) : Icon ? (
            <Icon size={15} style={color ? { color } : undefined} />
          ) : (
            <i style={{ '--mark': color || 'var(--accent)' }} />
          )}
          <span>{label}</span>
          {detail && <small>{detail}</small>}
        </button>
      ))}
    </section>,
    host,
  )
}

const names = [
  '研究フォルダ・作業・発表資料',
  '文献検索と原稿の照合',
  '再提出と動作の比較',
  '発表と質疑の練習',
  '数値・引用のチェック',
  '開発と利用料金の管理',
]
export function useEditing(active, reason, onNavigation = false) {
  const { drafts } = useApp()
  const id = React.useId()
  useEffect(() => {
    if (!active) return
    const map = drafts.current
    map.set(id, { reason, onNavigation })
    return () => {
      map.delete(id)
      queueMicrotask(() => window.dispatchEvent(new Event('workspace-edit-ended')))
    }
  }, [active, reason, onNavigation, drafts, id])
}
export function useFinder(factory) {
  const { registry } = useApp()
  React.useLayoutEffect(() => {
    registry.current = factory
    return () => {
      registry.current = null
    }
  })
}
function Finder({ nav, go, close, registry, apps }) {
  const [q, setQ] = useState(''),
    [idx, setIdx] = useState(0)
  const [group, scope] = useState('')
  const [limit, show] = useState(32)
  const hits = useRef(null)
  const reset = () => {
    setIdx(0)
    show(32)
    if (hits.current) hits.current.scrollTop = 0
  }
  const options = [
    ...nav.map(([key, label, icon]) => ({
      label,
      icon,
      type: '画面',
      action: () => go(key),
    })),
    ...(registry.current?.(q) || []),
    {
      label: 'アプリ一覧',
      icon: LayoutGrid,
      type: '切り替え',
      action: apps,
    },
  ]
  const result = quickFind(options, q, group)
  const list = result.list.slice(0, limit)
  const choose = (i) => {
    if (list[i]) {
      close()
      if (list[i].version) list[i].action(list[i].page)
      else list[i].action()
    }
  }
  return (
    <Dialog title="クイック移動" close={close}>
      <div className="search command-input">
        <Search size={17} />
        <input
          data-focus
          type="search"
          aria-label="画面・記録を探す"
          value={q}
          placeholder="研究名、資料の本文、予定など"
          onChange={(e) => {
            setQ(e.target.value)
            reset()
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(idx)
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key) && result.list.length) {
              e.preventDefault()
              const n = result.list.length
              const j = (idx + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
              if (j >= limit) show(Math.max(j + 1, limit + 32))
              setIdx(j)
              requestAnimationFrame(() =>
                document.getElementById('hit-' + j)?.scrollIntoView({
                  block: 'nearest',
                }),
              )
            }
          }}
        />
      </div>
      <div className="find-scope" role="group" aria-label="検索対象">
        {['', ...sections].map((g) => (
          <button
            key={g}
            type="button"
            aria-label={g || 'すべて'}
            aria-pressed={group === g}
            onClick={() => {
              scope(g)
              reset()
              hits.current
                ?.closest('dialog')
                ?.querySelector('input[type=search]')
                ?.focus({ preventScroll: true })
            }}
          >
            {g || 'すべて'}
            {q.trim() && <span>{g ? result.counts[g] : result.total}</span>}
          </button>
        ))}
      </div>
      <div className="hitlist find-results" ref={hits}>
        {list.map(({ label, icon: Icon, type, detail }, i) => (
          <button
            type="button"
            className={'choice ' + (i === idx ? 'current' : '')}
            key={i}
            id={'hit-' + i}
            aria-current={i === idx ? 'true' : undefined}
            onClick={() => choose(i)}
          >
            {Icon ? <Icon size={17} /> : <ChevronRight size={16} />}
            <span className="grow">
              {label}
              {detail && <span className="find-detail">{detail}</span>}
            </span>
            <small>{type}</small>
          </button>
        ))}
        {result.list.length > limit && (
          <button type="button" className="find-more" onClick={() => show(limit + 32)}>
            さらに表示　残り{result.list.length - limit}件
          </button>
        )}
        {!list.length && (
          <div className="blank" role="status">
            <SearchX size={26} />
            <b>見つかりませんでした</b>
            {group && result.total > 0 ? (
              <button
                className="text-skip"
                onClick={() => {
                  scope('')
                  reset()
                }}
              >
                すべての対象で探す
              </button>
            ) : (
              <p className="muted">語句を短くしてみてください。</p>
            )}
          </div>
        )}
      </div>
      <small className="desktop">↑ ↓ で移動 ・ Enter で開く ・ Esc で閉じる</small>
    </Dialog>
  )
}
export const useApp = () => useContext(Context)
export function ToolLink({ href, children, ...props }) {
  const { openTool } = useApp()
  return (
    <a
      {...props}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return
        if (openTool(href)) e.preventDefault()
      }}
    >
      {children}
    </a>
  )
}
export function Btn({ children, icon: Icon, variant = '', className = '', ...props }) {
  return (
    <button type="button" className={'btn ' + variant + ' ' + className} {...props}>
      {Icon && <Icon size={17} aria-hidden />}
      {children}
    </button>
  )
}
export function Tag({ children, tone = '', className = '' }) {
  return <span className={'tag ' + tone + ' ' + className}>{children}</span>
}
export function Heading({ eyebrow, title, note, children }) {
  return (
    <header className="heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {note && <p className="muted sub">{note}</p>}
      </div>
      <div className="row actions">{children}</div>
    </header>
  )
}
export function Section({ title, children, actions, className = '', id }) {
  return (
    <section id={id} className={'panel ' + className}>
      {(title || actions) && (
        <div className="between section-title">
          <h2>{title}</h2>
          <div className="row">{actions}</div>
        </div>
      )}
      {children}
    </section>
  )
}
export function Blank({
  welcome = false,
  icon: Icon = FolderOpen,
  title = 'まだデータがありません',
  note,
  children,
}) {
  return (
    <div className={welcome ? 'blank welcome' : 'blank'}>
      {welcome ? (
        <img width="240" height="128" alt="" src={'./suite/art-' + cfg.name + '.svg'} />
      ) : (
        <Icon size={32} strokeWidth={1.6} />
      )}
      <h3>{title}</h3>
      {note && <p className="muted">{note}</p>}
      {children}
    </div>
  )
}
export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={'field ' + className}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}
export function SearchBox({ value, set, placeholder = 'キーワードで検索' }) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
}
export function Switches({ value, set, items, label = '表示切替' }) {
  return (
    <div role="group" aria-label={label} className="switches">
      {items.map(([id, t]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => set(id)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function Link({ href, children, className = 'link' }) {
  const u = safeURL(href)
  return u ? (
    <ToolLink className={className} href={u}>
      {children}
      <ArrowUpRight size={15} />
    </ToolLink>
  ) : (
    <span className="muted">{children}</span>
  )
}
export function Meter({ value = 0, max = 100, label = '進捗' }) {
  return <progress aria-label={label} value={Math.min(max || 1, Math.max(0, value))} max={max || 1} />
}
export function FileBtn({
  onFile,
  dropOnly = false,
  accept,
  multiple = false,
  children,
  icon = Upload,
  disabled,
  ...props
}) {
  const ref = useRef()
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  useEditing(busy, 'ファイルを読み込んでいます。')
  const receive = async (fs, destination, collection) => {
    if (!fs.length || busy || disabled) return
    setBusy(true)
    setIssue('')
    try {
      await onFile(multiple ? fs : fs[0], destination, collection)
    } catch (err) {
      setIssue(formatError(err))
    } finally {
      setBusy(false)
    }
  }
  React.useLayoutEffect(() => {
    const el = ref.current
    receivers.set(el, receive)
    return () => receivers.delete(el)
  })
  return (
    <>
      <input
        ref={ref}
        type="file"
        hidden
        multiple={multiple}
        accept={accept}
        data-receive={typeof children === 'string' ? children : 'ファイルの読み込み'}
        disabled={busy || disabled}
        onChange={(e) => {
          const fs = Array.from(e.currentTarget.files)
          e.currentTarget.value = ''
          receive(fs)
        }}
      />
      {!dropOnly && (
        <Btn
          icon={icon}
          disabled={busy || disabled}
          title="この画面にファイルをドロップすることもできます"
          onClick={() => ref.current.click()}
          {...props}
        >
          {busy ? '読込中…' : children}
        </Btn>
      )}
      {dropOnly && busy && (
        <p className="notice" role="status">
          読み込み中…
        </p>
      )}
      {issue && (
        <div className="notice red between import-error" role="alert">
          <span className="grow">{issue}</span>
          <Btn icon={X} variant="icon ghost" aria-label="エラーを閉じる" onClick={() => setIssue('')} />
        </div>
      )}
    </>
  )
}
export function Dialog({
  title,
  close,
  children,
  wide = false,
  submit,
  save = '保存',
  danger = false,
  dirty = false,
  disabled = false,
  extra,
}) {
  const r = useRef(),
    id = React.useId(),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    const el = r.current
    el.showModal()
    ;(
      el.querySelector('[data-focus]') ||
      el.querySelector('input:not([hidden]):not([type=hidden]):not([type=file]),textarea')
    )?.focus()
    return () => {
      el.close()
      queueMicrotask(() => window.dispatchEvent(new Event('workspace-edit-ended')))
    }
  }, [])
  useEffect(() => {
    if (err)
      r.current?.querySelector('[role="alert"]')?.scrollIntoView({
        block: 'nearest',
      })
  }, [err])
  function edited() {
    if (dirty) return true
    if (!submit || !r.current) return false
    return Array.from(r.current.querySelectorAll('textarea[name],input[name]')).some(
      (x) =>
        !x.hidden &&
        !['password', 'file', 'hidden', 'search', 'checkbox', 'radio'].includes(x.type) &&
        x.value !== x.defaultValue,
    )
  }
  useEffect(() => {
    if (!submit) return
    const warn = (e) => {
      if (edited()) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  })
  function dismiss() {
    if (!busy && (!edited() || confirm('入力した変更を破棄して閉じますか？'))) close()
  }
  const inside = (
    <>
      <div className="between dialog-title">
        <h2 id={id}>{title}</h2>
        <Btn icon={X} aria-label="閉じる" variant="icon ghost" disabled={busy} onClick={dismiss} />
      </div>
      <div className="dialog-body stack">
        {children}
        {err && (
          <div role="alert" className="notice red">
            {err}
          </div>
        )}
      </div>
      {submit && (
        <div className="dialog-actions row">
          {extra}
          <div className="grow" />
          <Btn onClick={dismiss} disabled={busy}>
            キャンセル
          </Btn>
          <Btn variant={danger ? 'danger' : 'primary'} type="submit" disabled={busy || disabled}>
            {busy ? '処理中…' : save}
          </Btn>
        </div>
      )}
    </>
  )
  return (
    <dialog
      ref={r}
      aria-labelledby={id}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
    >
      {submit ? (
        <form
          onKeyDown={(e) => {
            if (
              (e.metaKey || e.ctrlKey) &&
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing &&
              !disabled &&
              !busy &&
              !danger
            ) {
              e.preventDefault()
              e.currentTarget.requestSubmit()
            }
          }}
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy || disabled) return
            setBusy(true)
            setErr('')
            try {
              await submit(new FormData(e.currentTarget))
            } catch (e) {
              setErr(formatError(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {inside}
        </form>
      ) : (
        inside
      )}
    </dialog>
  )
}
export const form = (f) =>
  Object.fromEntries([...f].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
export function required(s) {
  if (!s?.trim()) throw Error('必須項目に文字を入力してください。')
  return s.trim()
}
export function useKeys(fn) {
  useEffect(() => {
    const h = (e) => {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        e.target.closest?.('input,textarea,select,[contenteditable=true]') ||
        (e.target.closest?.('button') && !['ArrowLeft', 'ArrowRight'].includes(e.key)) ||
        document.querySelector('dialog[open]')
      )
        return
      fn(e)
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [fn])
}
export function PageHelp({ items }) {
  return (
    <div className="stack guide">
      {items.map(([a, b], i) => (
        <div className="row top" key={i}>
          <b className="num">{i + 1}</b>
          <div className="grow">
            <h3>{a}</h3>
            <p className="muted">{b}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
const localSession =
  location.hostname === '127.0.0.1' && document.querySelector('meta[name="research-session"]')?.content
const localApps = new Set(
  ((localSession && document.querySelector('meta[name="research-apps"]')?.content) || '').split(' '),
)
function appAddress(name) {
  if (localApps.has(name)) return name === 'research-os' ? '/' : '/' + name + '/'
  return 'https://yutosekiguchi.github.io/' + name + '/'
}
async function startingData(validate) {
  if (!localSession || cfg.name === 'research-os' || !localApps.has(cfg.name)) return null
  const r = await fetch('/private/apps/' + cfg.name, {
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'X-Research-Session': localSession },
  })
  if (!r.ok) throw Error('このMacの資料にアクセスできません。')
  const obj = await r.json()
  if (obj.app !== cfg.name || obj.version !== 1 || (obj.data && !validate(obj.data)))
    throw Error('初期資料の形式を確認してください。')
  return obj.data
}
export function Workspace({ App, demo, empty, nav, validate, guide, privacy, portable }) {
  const [store, setStore] = useState(null),
    [compact, setCompact] = useState(preferredSide),
    [host, setHost] = useState(null),
    [page, setPage] = useState(nav[0][0]),
    [modal, setModal] = useState(''),
    [note, setNote] = useState(null),
    [theme, setTheme] = useState(() => {
      try {
        return localStorage.getItem(cfg.name + ':theme') || 'auto'
      } catch {
        return 'auto'
      }
    }),
    [status, setStatus] = useState(''),
    [locked, setLocked] = useState(false),
    [fatal, setFatal] = useState(''),
    [lastUndo, setLastUndo] = useState(null),
    [importing, setImporting] = useState(null),
    [protectedInput, setProtectedInput] = useState(null)
  const current = useRef(null),
    timer = useRef(),
    serial = useRef(Promise.resolve()),
    pending = useRef(0),
    old = useRef(''),
    lockedRevision = useRef(''),
    main = useRef(),
    dead = useRef(false)
  const fail = (e) => notify(formatError(e), true)
  function notify(text, alert = false) {
    clearTimeout(timer.current)
    setNote({
      text,
      alert,
    })
    timer.current = setTimeout(() => setNote(null), alert ? 8500 : 3200)
  }
  const [peer, peerSet] = useState('')
  const [tool, displayTool] = useState(null)
  function openTool(href) {
    const target = resolveTool(href, location.href, localSession ? localApps : null)
    if (!target || window.parent !== window || !store || locked || tool) return false
    if (modal === 'apps') setModal('')
    const project = localSession && store.slot === 'personal' ? targetFor(store.data, target) : null
    displayTool({ ...target, pid: project?.id })
    return true
  }
  function closeTool() {
    const name = tool?.slug
    displayTool(null)
    queueMicrotask(() => window.dispatchEvent(new CustomEvent('research-tool-closed', { detail: name })))
  }
  const drafts = useRef(new Map())
  const reflectUpdate = useEffectEvent(async () => {
    const prior = current.current
    if (!prior || locked || prior.slot === 'memory' || !peer || dead.current) return
    const pause = () =>
      pending.current > 0 ||
      drafts.current.size > 0 ||
      document.querySelector('dialog[open]') ||
      document.activeElement?.matches('input,textarea,[contenteditable=true]')
    if (pause() || prior.secret) return
    try {
      const latest = await readSlot(prior.slot)
      if (prior !== current.current || pause() || !latest || latest.cipher || dead.current) return
      if (latest.id !== old.current) {
        if (!validate(latest.data)) return
        // Keep the visible view, including the project and selected tab.
        old.current = latest.id
        current.current = { ...prior, data: latest.data }
        setStore(current.current)
        setLastUndo(null)
        setStatus('保存済み')
        notify('別のタブで保存した変更を反映しました')
      }
      peerSet((v) => (v === peer ? '' : v))
    } catch {
      /* Keep the reload link visible. */
    }
  })
  useEffect(() => {
    const updated = (e) => {
      if (
        current.current &&
        e.key === cfg.name + ':revision:' + current.current.slot &&
        e.newValue &&
        e.newValue !== old.current
      )
        peerSet(e.newValue)
    }
    window.addEventListener('storage', updated)
    return () => window.removeEventListener('storage', updated)
  }, [])
  useEffect(() => {
    if (!peer || locked) return
    const tryUpdate = () => reflectUpdate()
    tryUpdate()
    window.addEventListener('focus', tryUpdate)
    document.addEventListener('focusout', tryUpdate)
    window.addEventListener('workspace-edit-ended', tryUpdate)
    return () => {
      window.removeEventListener('focus', tryUpdate)
      document.removeEventListener('focusout', tryUpdate)
      window.removeEventListener('workspace-edit-ended', tryUpdate)
    }
  }, [peer, locked, modal])

  const allowLoss = (navOnly = false) => {
    const reasons = [...drafts.current.values()]
      .filter((x) => !navOnly || x.onNavigation)
      .map((x) => x.reason)
    return !reasons.length || confirm(reasons.join('\n') + '\n内容を破棄して続けますか？')
  }
  const registry = useRef(null),
    [generation, setGeneration] = useState(0)
  useEffect(() => {
    const onKey = (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !e.isComposing &&
        !modal &&
        store &&
        !locked &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        setModal('find')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store, modal, locked])
  const personal = store?.slot === 'personal',
    mem = store?.slot === 'memory'
  const go = (id) => {
    if (id !== page && !allowLoss(true)) return false
    setNote((note) => (note?.alert ? note : null))
    setPage(id)
    window.scrollTo({
      top: 0,
    })
    requestAnimationFrame(() =>
      main.current?.focus({
        preventScroll: true,
      }),
    )
  }
  function install(slot, data, rev = '', secret = null, first = false) {
    setImporting(null)
    setProtectedInput(null)
    old.current = rev
    lockedRevision.current = ''
    dead.current = false
    const obj = {
      slot,
      data,
      secret,
      session: uid(),
    }
    current.current = obj
    setStore(obj)
    peerSet('')
    setLastUndo(null)
    setLocked(false)
    setModal('')
    setFatal('')
    setNote(null)
    setStatus('')
    try {
      localStorage.setItem(cfg.name + ':active', slot === 'memory' ? 'personal' : slot)
    } catch {}
    drafts.current.clear()
    if (!first) go(nav[0][0])
  }
  async function load(slot, pass = '', first = false) {
    await serial.current
    const entry = await readSlot(slot)
    if (entry?.cipher && !pass) {
      lockedRevision.current = entry.id
      setLocked(true)
      setModal('unlock')
      return
    }
    if (!entry && slot === 'personal') {
      if (first) {
        const data = await startingData(validate)
        if (data) {
          const snapshot = await pack(data, null)
          try {
            await writeSlot(slot, snapshot, '')
          } catch (e) {
            if (await readSlot(slot)) return load(slot, pass, first)
            throw e
          }
          install(slot, data, snapshot.id, null, true)
        } else install(slot, structuredClone(empty), '', null, true)
        return
      }
      setModal('create')
      return
    }
    let result
    try {
      result = await unlock(entry, pass)
    } catch {
      throw Error('パスフレーズを確認してください。')
    }
    if (result.data && !validate(result.data)) throw Error('データ形式を確認してください。')
    install(slot, result.data ?? structuredClone(demo), entry?.id, result.secret, first)
  }
  const initialize = useEffectEvent(() => {
    document.documentElement.style.setProperty('--brand', cfg.color)
    document.documentElement.dataset.product = cfg.name
    let slot = 'personal'
    try {
      // Legacy first visits defaulted to the example space. Switch the default
      // once without changing either store, then respect explicit choices.
      const initialized = cfg.name + ':personal-start'
      if (localStorage.getItem(initialized) && localStorage.getItem(cfg.name + ':active') === 'demo')
        slot = 'demo'
      localStorage.setItem(initialized, '1')
    } catch {}
    load(slot, '', true).catch(() => {
      install('memory', structuredClone(empty), '', null, true)
      setFatal('このブラウザでは保存データを開けません。一時モードで表示しています。')
    })
  })
  useEffect(() => {
    initialize()
    const warn = (e) => {
      if (pending.current || dead.current || drafts.current.size) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(cfg.name + ':theme', theme)
    } catch {}
  }, [theme])
  // An insert is computed against the latest committed copy. The original
  // draft stays open on error. Edits and deletes still use the revision guard.
  async function insert(make, undo = true) {
    await serial.current
    const active = current.current
    if (!active || active.session !== store?.session || locked)
      throw Error('保存先が変わりました。入力内容を控え、保存先を確認してください。')
    let base = active.data
    let revision = old.current
    if (active.slot !== 'memory') {
      if (dead.current || pending.current) throw Error('前の記録の保存状態を確認してください。')
      let check = Boolean(peer)
      try {
        const other = localStorage.getItem(cfg.name + ':revision:' + active.slot)
        check = check || !!(other && other !== revision)
      } catch {
        check = true
      }
      if (check) {
        const row = await readSlot(active.slot)
        if ((row?.id || '') !== revision) {
          if (!row?.data || row.cipher || active.secret || !validate(row.data))
            throw Error(
              '別のタブで保存先が削除またはロックされました。入力内容を控え、開き直してください。',
            )
          base = row.data
          revision = row.id
        }
      }
    }
    if (current.current !== active || pending.current)
      throw Error('保存中の変更があります。もう一度お試しください。')
    const result = make(base)
    if (!result?.data || !validate(result.data)) throw Error('追加する内容を確認してください。')
    if (active.data !== base) {
      old.current = revision
      current.current = { ...active, data: base }
      setStore(current.current)
      setLastUndo(null)
      peerSet('')
    }
    set(result.data, undo)
    return result
  }
  function set(next, undo = true, committed) {
    const prev = current.current
    if (!prev || store?.session !== prev.session) return
    const data = typeof next === 'function' ? next(prev.data) : next
    if (data === prev.data) return
    const obj = {
      ...prev,
      data,
    }
    current.current = obj
    setStore(obj)
    // Autosaving text must not let an unrelated whole-workspace undo roll back a draft.
    if (undo === 'writing') setLastUndo(null)
    else if (undo) setLastUndo(prev.data)
    if (prev.slot === 'memory') {
      dead.current = true
      return
    }
    pending.current++
    setStatus('保存中')
    serial.current = serial.current
      .then(async () => {
        if (dead.current) return
        // A previous operation in this queue may just have enabled encryption.
        const val = await pack(data, current.current.secret)
        await writeSlot(prev.slot, val, old.current)
        old.current = val.id
        committed?.()
      })
      .catch((err) => {
        dead.current = true
        setFatal(
          (err?.message || '変更を保存できませんでした。') +
            (err?.message?.includes('バックアップ')
              ? ''
              : ' 「データ管理」から現在の内容を書き出してください。'),
        )
      })
      .finally(() => {
        pending.current--
        if (!pending.current) setStatus(dead.current ? '未保存' : '保存済み')
      })
  }
  async function changeProtection(fd) {
    const pass = fd.get('password')
    if (!pass || pass.length < 8 || pass !== fd.get('verify'))
      throw Error('8文字以上の同じパスフレーズを2回入力してください。')
    const active = current.current
    if (active?.slot !== 'personal' || active.session !== store?.session || dead.current)
      throw Error('保存状態を確認してください。')
    if (active.secret && pass === fd.get('current'))
      throw Error('現在と異なるパスフレーズを入力してください。')
    // Save the new key and the matching data revision in a single write. Edits
    // queued by background work will use the new key only after this succeeds.
    pending.current++
    const task = serial.current
      .then(async () => {
        if (dead.current || active.session !== current.current?.session)
          throw Error('保存状態を確認してください。')
        if (active.secret) {
          const entry = await readSlot('personal')
          if (!entry?.cipher || entry.id !== old.current)
            throw Error('別のタブで更新されています。再読み込みしてください。')
          try {
            await unlock(entry, fd.get('current'))
          } catch {
            throw Error('現在のパスフレーズを確認してください。')
          }
        }
        const secret = await derive(pass)
        const entry = await pack(active.data, secret)
        await writeSlot('personal', entry, old.current)
        old.current = entry.id
        current.current = { ...current.current, secret }
        setStore(current.current)
        if (pending.current === 1) setStatus('保存済み')
        setModal('')
        notify(active.secret ? 'パスフレーズを変更しました' : '保存データを暗号化しました')
      })
      .finally(() => {
        pending.current--
      })
    serial.current = task.catch(() => {})
    return task
  }
  function snapshot() {
    return {
      app: cfg.name,
      version: 1,
      data: current.current.data,
    }
  }
  function saveFile() {
    download(
      cfg.name + '-' + localDay() + '.json',
      JSON.stringify(snapshot(), null, 2),
      'application/json',
    )
  }
  function backToData() {
    setImporting(null)
    setProtectedInput(null)
    setModal('data')
  }
  function restoreRaw(raw) {
    try {
      const item = parseRecord(raw, cfg.name, empty, validate)
      setImporting(item)
      setProtectedInput(null)
      setModal('restore')
    } catch {
      throw Error(cfg.title + ' のバックアップか、ファイルの内容を確認してください。')
    }
  }
  function revert() {
    if (lastUndo && allowLoss()) {
      set(lastUndo, false)
      setLastUndo(null)
      notify('直前の変更を元に戻しました')
    }
  }
  const switchTo = async (name) => {
    if (!allowLoss()) return
    if (pending.current) await serial.current
    if (dead.current && !confirm('保存されていない内容は失われます。切り替えますか？')) return
    try {
      if (name === 'memory') {
        install('memory', structuredClone(empty))
      } else await load(name)
    } catch (e) {
      fail(e)
    }
  }
  const undoButton = (
    <Btn
      icon={Undo2}
      variant="ghost icon"
      title="直前の変更を戻す"
      aria-label="直前の変更を戻す"
      disabled={!lastUndo}
      onClick={revert}
    />
  )
  const flipRail = () => {
    const next = !compact
    setCompact(next)
    try {
      localStorage.setItem(sideKey, next ? 'closed' : 'open')
    } catch {}
  }
  const hasOriginals =
    !!portable && !!store?.data?.library?.some((r) => r.versions.some((v) => v.localId))
  const display = mem ? '一時モード' : personal ? '自分用' : 'デモ'
  const start = () => switchTo('personal')
  const themePicker = (
    <div className="row">
      <span className="muted">外観</span>
      <Switches
        value={theme}
        set={setTheme}
        label="外観"
        items={[
          ['auto', '自動'],
          ['light', 'ライト'],
          ['dark', 'ダーク'],
        ]}
      />
    </div>
  )
  return (
    <Context.Provider
      value={{
        page,
        go,
        registry,
        openTool,
        apps: () => setModal('apps'),
        drafts,
        host,
        data: store?.data,
        status,
        set,
        insert,
        notify,
        fail,
        mode: store?.slot,
        start,
        help: () => setModal('guide'),
        manage: () => setModal('data'),
      }}
    >
      {store && !locked ? (
        <div className={'layout' + (compact ? ' folded' : '')} data-page={page}>
          <a className="skip" href="#content">
            本文へ移動
          </a>

          <aside className="rail" id="navigation" aria-label="ワークスペース">
            <button
              className="brand"
              {...tooltip(cfg.title + '　アプリ一覧')}
              onClick={() => setModal('apps')}
            >
              <img width="34" height="34" src="./icon.svg" alt="" />
              <span>{cfg.title}</span>
              <ChevronsUpDown size={16} />
            </button>
            <div className="rail-body">
              <nav className="nav" aria-label="メイン">
                {nav.map(([id, label, I]) => (
                  <button
                    title={label}
                    key={id}
                    aria-label={label}
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => {
                      if (id === page)
                        window.dispatchEvent(new CustomEvent('workspace-reselect', { detail: id }))
                      go(id)
                    }}
                  >
                    <I size={19} strokeWidth={page === id ? 2.15 : 1.8} />
                    <span>{label}</span>
                  </button>
                ))}
              </nav>
              <div ref={setHost} className="rail-slot" />
            </div>
            <div className="rail-tools">
              <Btn
                icon={CircleHelp}
                title="使い方"
                aria-label="使い方"
                variant="ghost"
                onClick={() => setModal('guide')}
              >
                <span>使い方</span>
              </Btn>
              <Btn
                variant="ghost"
                title="アプリを切り替え"
                aria-label="アプリ一覧"
                icon={LayoutGrid}
                onClick={() => setModal('apps')}
              >
                <span>アプリ一覧</span>
              </Btn>
            </div>
            <div className="mode-box">
              <div className="mode-info">
                <Tag>{display}</Tag>
                <small role="status" className={status === '未保存' ? 'red' : ''}>
                  {mem ? '保存なし' : status || 'このブラウザ'}
                </small>
                {store.secret && <Lock size={13} />}
                {!store.secret && status === '保存済み' && <CheckCircle2 size={14} />}
              </div>
              {!personal ? (
                <Btn variant="soft" onClick={start}>
                  自分用に切り替え <ArrowRight size={15} />
                </Btn>
              ) : (
                <Btn
                  variant="soft"
                  icon={store.secret ? Lock : Database}
                  onClick={() => (store.secret ? switchTo('demo') : setModal('data'))}
                >
                  {store.secret ? 'ロックする' : 'データ管理'}
                </Btn>
              )}
            </div>
          </aside>
          <div className="stage">
            <div className="topbar">
              <button
                className="mini-brand"
                {...tooltip(cfg.title + '　アプリ一覧')}
                onClick={() => setModal('apps')}
              >
                <img src="./icon.svg" width="28" height="28" alt="" />
                <span>{cfg.title}</span>
                <ChevronDown size={13} />
              </button>
              <div className="desk-find">
                <Btn
                  variant="ghost icon"
                  icon={compact ? PanelLeftOpen : PanelLeftClose}
                  {...tooltip(compact ? 'サイドバーを開く' : 'サイドバーをたたむ')}
                  aria-controls="navigation"
                  aria-expanded={!compact}
                  onClick={flipRail}
                />
                <button
                  className="find-field"
                  aria-description="クイック移動"
                  aria-keyshortcuts="Control+k Meta+k"
                  onClick={() => setModal('find')}
                >
                  <Search size={17} />
                  <span>画面や記録を検索</span>
                  <kbd>{platformKey} K</kbd>
                </button>
              </div>
              <div className="row tight util">
                <Btn icon={LayoutGrid} variant="ghost tool-launcher" onClick={() => setModal('apps')}>
                  ツール
                </Btn>
                <button
                  className="small-mode"
                  title={personal ? 'データ管理' : '自分用に切り替え'}
                  onClick={() => (personal ? setModal('data') : start())}
                >
                  {personal ? '自分用' : mem ? '一時' : 'デモ'} <ChevronRight size={11} />
                </button>
                <Btn
                  variant="ghost find-btn"
                  icon={Search}
                  aria-label="クイック移動"
                  onClick={() => setModal('find')}
                />
                {undoButton}
                <Appearance theme={theme} setTheme={setTheme} />
                <span role="presentation" className="tool-divider" />
                <Btn
                  icon={Database}
                  variant="ghost data-btn"
                  title="データ管理"
                  aria-label="データ管理"
                  onClick={() => setModal('data')}
                >
                  <span className="desktop">データ管理</span>
                </Btn>
              </div>
            </div>
            <ScrollTop />
            <main tabIndex="-1" id="content" ref={main}>
              <NetworkNote />
              {personal && localSession && typeof store.data.sourceCaption === 'string' && (
                <details className="source-caption">
                  <summary>このMacで読み込んだ資料</summary>
                  <p>{store.data.sourceCaption}</p>
                </details>
              )}
              {peer && !fatal && (
                <div className="between notice" role="status">
                  <span>別のタブで更新されました。続ける前に最新の記録を開いてください。</span>
                  <Btn
                    variant="small"
                    onClick={() => {
                      if (!pending.current && allowLoss()) location.reload()
                    }}
                  >
                    最新の記録を開く
                  </Btn>
                </div>
              )}
              {fatal && (
                <p className="notice red" role="alert">
                  {fatal}
                </p>
              )}
              <App key={store.session + generation} />
            </main>
          </div>
        </div>
      ) : (
        <div className="blank">
          <img src="./icon.svg" width="40" alt="" />
          {cfg.title}
          {locked ? <Btn onClick={() => setModal('unlock')}>ロック解除</Btn> : '準備中…'}
        </div>
      )}
      {modal === 'find' && (
        <Finder
          {...{
            registry,
            nav,
            go,
          }}
          close={() => setModal('')}
          apps={() => setModal('apps')}
        />
      )}
      {modal === 'guide' && (
        <Dialog title={cfg.title + ' の使い方'} close={() => setModal('')}>
          <PageHelp items={guide} />
          <div className="notice">
            <b>すばやく操作</b>
            <p>
              検索ボタンで画面名や保存した記録を探せます。上部の戻る矢印で直前の変更を取り消せます。パソコンでは左上のボタンでメニューをたためます。読み込みボタンがある画面にはファイルを直接ドロップできます。
            </p>
            <p className="desktop">
              <kbd>{platformKey} K</kbd> 検索　<kbd>{platformKey} Enter</kbd> フォームを保存
            </p>
          </div>
          <div className="notice">{privacy} デモには架空の例を使用しています。</div>
          <div className="between">
            <Link href={'https://github.com/YutoSekiguchi/' + cfg.name}>GitHub・仕様</Link>
            <Btn variant="primary" onClick={() => setModal('')}>
              閉じる
            </Btn>
          </div>
        </Dialog>
      )}
      {modal === 'apps' && (
        <Dialog title="アプリ一覧" close={() => setModal('')}>
          <div className="switch-apps">
            {cfg.apps.map(([k, t], i) => (
              <ToolLink
                className={'switch-app' + (k === cfg.name ? ' current' : '')}
                aria-current={k === cfg.name ? 'page' : undefined}
                key={k}
                href={appAddress(k)}
              >
                <img alt="" width={34} height={34} src={'./suite/' + k + '.svg'} />
                <span className="grow">
                  <b>{t}</b>
                  <small>
                    {localSession ? (localApps.has(k) ? 'このMac　' : '公開版　') : ''}
                    {names[i]}
                  </small>
                </span>
                {resolveTool(appAddress(k), location.href, localSession ? localApps : null) ? (
                  <ChevronRight size={15} />
                ) : (
                  <ArrowUpRight size={15} />
                )}
              </ToolLink>
            ))}
          </div>
          <div className="between">
            <small>
              研究データはアプリ別に保存します。Research OSで連携を選ぶと未完了の作業を読み取れます。
            </small>
            <Link href="https://yutosekiguchi.github.io/project-dock/apps.html">6アプリのリンク集</Link>
          </div>
        </Dialog>
      )}
      {modal === 'create' && (
        <Dialog
          title="自分用のスペースを作成"
          close={() => {
            setModal('')
            if (!store) switchTo('demo')
          }}
          save="空の状態で始める"
          submit={async (fd) => {
            const pass = fd.get('password')
            if (pass !== fd.get('verify')) throw Error('入力が一致しません。')
            const key = pass ? await derive(pass) : null
            const value = await pack(empty, key)
            await writeSlot('personal', value, '')
            install('personal', structuredClone(empty), value.id, key)
          }}
        >
          <input
            type="text"
            hidden
            readOnly
            autoComplete="username"
            name="username"
            value={cfg.name + '-workspace'}
          />
          <div data-focus tabIndex={-1} className="space-intro">
            <img src={'./suite/art-' + cfg.name + '.svg'} width={126} height={67} alt="" />
            <div>
              <b>{cfg.title}</b>
              <p>
                デモはそのまま残り、自分用の記録はこのブラウザに保存されます。ブラウザのサイトデータを消すと記録も消えます。
              </p>
            </div>
          </div>
          <Field
            label="保存データの暗号化（任意）"
            hint="空欄なら暗号化なし。同じサイト内の他のページから読める可能性があります。"
          >
            <input
              type="password"
              name="password"
              minLength={8}
              autoComplete="new-password"
              placeholder="8文字以上のパスフレーズ"
            />
          </Field>
          <Field label="パスフレーズをもう一度">
            <input type="password" name="verify" autoComplete="new-password" />
          </Field>
          <small>パスフレーズは復元できません。機密資料はローカル版を使用してください。</small>
        </Dialog>
      )}
      {modal === 'unlock' && (
        <Dialog
          title="自分用のデータを開く"
          close={() => switchTo('demo')}
          save="開く"
          submit={(fd) => load('personal', fd.get('pass'))}
        >
          <input
            type="text"
            hidden
            readOnly
            autoComplete="username"
            name="username"
            value={cfg.name + '-workspace'}
          />
          <Field label="パスフレーズ">
            <input required name="pass" type="password" autoComplete="current-password" />
          </Field>
          <Btn onClick={() => switchTo('demo')}>デモを見る</Btn>
          <details>
            <summary>パスフレーズを忘れた場合</summary>
            <p>
              パスフレーズは復元できません。以前に書き出したバックアップがあるか、先にファイルを確認してください。
            </p>
            <Btn variant="ghost warning" onClick={() => setModal('forgot')}>
              自分用の作り直しについて
            </Btn>
          </details>
        </Dialog>
      )}
      {modal === 'forgot' && locked && (
        <Dialog
          title="自分用を作り直す"
          close={() => setModal('unlock')}
          danger
          save="自分用のデータを削除"
          submit={async (fd) => {
            if (!lockedRevision.current || fd.get('confirm') !== cfg.title)
              throw Error('表示されたアプリ名を入力してください。')
            await writeSlot('personal', null, lockedRevision.current)
            lockedRevision.current = ''
            setLocked(false)
            await load('demo')
            setModal('create')
          }}
        >
          <p className="notice red">
            このブラウザにある {cfg.title}{' '}
            の「自分用」の記録をすべて削除します。元には戻せません。デモや他のアプリ、書き出したファイルは残ります。
          </p>
          <Field label={'削除する場合は「' + cfg.title + '」と入力'}>
            <input required name="confirm" autoComplete="off" spellCheck="false" />
          </Field>
        </Dialog>
      )}
      {modal === 'protection' && personal && (
        <Dialog
          title={store.secret ? 'パスフレーズを変更' : '保存データを暗号化'}
          close={backToData}
          save={store.secret ? '変更を保存' : '暗号化する'}
          submit={changeProtection}
        >
          <p>
            このブラウザの「自分用」に適用されます。記録はそのまま残り、以前のバックアップは変わりません。
          </p>
          <input
            type="text"
            hidden
            readOnly
            autoComplete="username"
            name="username"
            value={cfg.name + '-workspace'}
          />
          {store.secret && (
            <Field label="現在のパスフレーズ">
              <input name="current" type="password" required autoComplete="current-password" />
            </Field>
          )}
          <Field label="新しいパスフレーズ" hint="8文字以上。忘れると開けなくなります。">
            <input name="password" type="password" minLength={8} required autoComplete="new-password" />
          </Field>
          <Field label="新しいパスフレーズをもう一度">
            <input name="verify" type="password" required autoComplete="new-password" />
          </Field>
          <small>
            この設定後にロックするか、ページを開き直すと入力が必要です。既に開いている他のタブは閉じてください。
          </small>
        </Dialog>
      )}
      {modal === 'data' && (
        <Dialog title="データと設定" close={() => setModal('')}>
          <div className="between">
            <Tag>{display}</Tag>
            <small>
              {mem
                ? 'タブを閉じると消えます'
                : store.secret
                  ? '端末内に暗号化して保存'
                  : 'ブラウザに保存・暗号化なし'}
            </small>
          </div>
          <div className="row">
            {localSession && personal && (
              <small className="local-protection">
                このMacの初期資料と原本はブラウザ外にもあります。ブラウザの暗号化や初期化の対象は、この画面の記録だけです。
              </small>
            )}
            {!personal && (
              <Btn variant="primary" onClick={start}>
                自分用に切り替え
              </Btn>
            )}
            {store.slot !== 'demo' && !store.secret && (
              <Btn onClick={() => switchTo('demo')}>デモを見る</Btn>
            )}
            {store.secret && (
              <Btn icon={Lock} onClick={() => switchTo('demo')}>
                ロックしてデモへ
              </Btn>
            )}
            {personal && (
              <Btn icon={Lock} onClick={() => setModal('protection')}>
                {store.secret ? 'パスフレーズを変更' : '暗号化を設定'}
              </Btn>
            )}
            {!mem && <Btn onClick={() => switchTo('memory')}>一時モードを開く</Btn>}
          </div>
          <hr />
          <h3>バックアップ</h3>
          {hasOriginals && (
            <small className="notice">
              JSONはこのMacの原本を参照します。別の端末に持ち出す場合は「暗号化して保存」で原本を含めてください。
            </small>
          )}
          <div className="row">
            <Btn icon={Lock} onClick={() => setModal('protect')}>
              暗号化して保存
            </Btn>
            <Btn icon={Download} onClick={saveFile}>
              JSONを書き出す
            </Btn>
            <FileBtn
              accept=".json,.vault"
              onFile={async (file) => {
                if (/\.vault$/i.test(file.name)) {
                  setProtectedInput(file)
                  setModal('unseal')
                } else restoreRaw(await textOf(file, 432))
              }}
            >
              復元する
            </FileBtn>
          </div>
          <small>
            別の端末やブラウザでも、同じアプリから復元できます。通常のJSONは平文です。大切なデータには暗号化したファイル（.vault）をお使いください。
          </small>
          <small>{privacy}</small>
          <OfflineSettings />
          <hr />
          {themePicker}
          <div className="between">
            <Btn icon={BookOpen} onClick={() => setModal('guide')}>
              使い方
            </Btn>
            <Btn icon={LayoutGrid} onClick={() => setModal('apps')}>
              アプリ一覧
            </Btn>
            <Btn variant="ghost warning" icon={RotateCcw} onClick={() => setModal('reset')}>
              {store.slot === 'demo' ? 'デモを初期化' : 'データを空にする'}
            </Btn>
          </div>
        </Dialog>
      )}
      {modal === 'protect' && (
        <Dialog
          title="暗号化して保存"
          close={backToData}
          save="ファイルを保存"
          submit={async (fd) => {
            const pass = fd.get('password')
            if (pass !== fd.get('verify')) throw Error('パスフレーズが一致しません。')
            const output = snapshot()
            if (portable && fd.has('originals')) output.data = await portable(output.data)
            const file = await protectedFile(output, pass)
            download(cfg.name + '-' + localDay() + '.vault', file)
            backToData()
          }}
        >
          <p>「{display}」の現在の内容を保存します。復元にはここで決めたパスフレーズが必要です。</p>
          {hasOriginals &&
            (localSession ? (
              <>
                <label className="check">
                  <input name="originals" type="checkbox" defaultChecked />
                  このMacの原本も含める
                </label>
                <small>
                  登録中の原本をまとめて暗号化します。資料へのリンクはリンクのまま保存します。連携先の許可は引き継ぎません。
                </small>
              </>
            ) : (
              <small className="notice">
                Macの原本への参照が含まれています。原本を含めるにはMac版から書き出してください。
              </small>
            ))}
          <input
            type="text"
            hidden
            readOnly
            autoComplete="username"
            name="username"
            value={cfg.name + '-backup'}
          />
          <Field
            label="バックアップ用パスフレーズ"
            hint="8文字以上。ブラウザでの保存設定は変わりません。"
          >
            <input type="password" name="password" minLength={8} required autoComplete="new-password" />
          </Field>
          <Field label="パスフレーズをもう一度">
            <input type="password" name="verify" minLength={8} required autoComplete="new-password" />
          </Field>
          <small>パスフレーズは再発行できません。安全な場所で管理してください。</small>
        </Dialog>
      )}
      {modal === 'unseal' && protectedInput && (
        <Dialog
          title="暗号化したバックアップを開く"
          close={backToData}
          save="内容を確認"
          submit={async (fd) => restoreRaw(await openProtected(protectedInput, fd.get('pass')))}
        >
          <p>{protectedInput.name}</p>
          <input
            type="text"
            hidden
            readOnly
            autoComplete="username"
            name="username"
            value={cfg.name + '-backup'}
          />
          <Field label="保存時のパスフレーズ">
            <input type="password" required name="pass" autoComplete="current-password" />
          </Field>
          <small>次の画面で「復元する」を選ぶまで、現在のデータは変わりません。</small>
        </Dialog>
      )}
      {['reset', 'restore'].includes(modal) && (
        <Dialog
          title={display + 'のデータを置き換えますか？'}
          danger
          close={backToData}
          save={modal === 'reset' ? '初期化する' : '復元する'}
          submit={() => {
            if (!allowLoss()) return
            drafts.current.clear()
            set(modal === 'restore' ? importing : structuredClone(store.slot === 'demo' ? demo : empty))
            setGeneration((x) => x + 1)
            setImporting(null)
            setModal('')
            go(nav[0][0])
            notify('データを入れ替えました')
          }}
        >
          <p>現在のデータは置き換えられます。必要なら先に書き出してください。</p>
          {modal === 'restore' && (
            <div className="notice stack compact">
              <b>
                復元先　{cfg.title} ・ {display}
              </b>
              <p>
                {mem
                  ? '一時モードでは保存されません。'
                  : store.secret
                    ? '復元後も現在のパスフレーズでブラウザ内に保存します。'
                    : '復元先は暗号化されていません。暗号化ファイルのパスフレーズは引き継ぎません。'}
              </p>
            </div>
          )}
          <Btn icon={Download} onClick={saveFile}>
            現在のJSONを書き出す
          </Btn>
        </Dialog>
      )}
      {store && !locked && (
        <FileLanding key={store.session + generation} DialogBox={Dialog} Action={Btn} />
      )}
      {note && (
        <div className={'toast ' + (note.alert ? 'error' : '')} role={note.alert ? 'alert' : 'status'}>
          {note.alert ? <AlertCircle size={18} /> : <Check size={18} />}
          <span>{note.text}</span>
          <button aria-label="通知を閉じる" onClick={() => setNote(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {tool && store && !locked && (
        <ToolHost
          tool={tool}
          close={closeTool}
          log={(entry) => {
            if (tool.pid && store.slot === 'personal') set((prev) => addRehearsal(prev, tool.pid, entry))
          }}
        />
      )}
    </Context.Provider>
  )
}
export class Boundary extends React.Component {
  state = {
    broken: false,
  }
  static getDerivedStateFromError() {
    return {
      broken: true,
    }
  }
  render() {
    return this.state.broken ? (
      <div className="blank">
        <h2>表示を続けられませんでした</h2>
        <p>ブラウザを更新して、最後に保存した内容を開いてください。</p>
        <Btn onClick={() => location.reload()}>再読み込み</Btn>
      </div>
    ) : (
      this.props.children
    )
  }
}
