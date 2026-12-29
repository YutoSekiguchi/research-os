import React, { useState as S, useEffect as E, useRef as R, useContext, createContext } from 'react'
import {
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
  Layers3,
  ArrowRight,
  AlertCircle,
  Info,
  FolderOpen,
  Sun,
  Moon,
  Monitor,
  LayoutGrid,
  ShieldCheck,
  RotateCcw,
  ChevronRight,
  FilePlus2,
  Lightbulb,
  Eye,
  Plus,
} from 'lucide-react'
import cfg from './config'
import { textOf, localDay, uid, download, parseRecord, formatError, safeURL } from './data'
import { readSlot, writeSlot, pack, derive, unlock, protectedFile, openProtected } from './vault'
import { OfflineSettings, NetworkNote } from './offline'
import './style.css'
const Context = createContext()
const names = [
  '締切・査読・作業ログ',
  '文献検索と原稿の照合',
  '再提出と動作の比較',
  '発表と質疑の練習',
  '数値・引用のチェック',
  '開発と利用料金の管理',
]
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
  const [q, Q] = S(''),
    [idx, P] = S(0)
  const options = [
    ...nav.map(([key, label, icon]) => ({ label, icon, type: '画面', action: () => go(key) })),
    ...(registry.current?.() || []),
    { label: 'アプリ一覧', icon: LayoutGrid, type: '切り替え', action: apps },
  ]
  const words = q.toLowerCase().normalize('NFKC').trim().split(/\s+/)
  const list = options
    .filter((item) => {
      const val = [item.type, item.label, item.text].join(' ').normalize('NFKC').toLowerCase()
      return words.every((w) => val.includes(w))
    })
    .slice(0, 40)
  const choose = (i) => {
    if (list[i]) {
      close()
      list[i].action()
    }
  }
  return (
    <Dialog title="クイック移動" close={close}>
      <div className="search">
        <Search size={17} />
        <input
          data-focus
          type="search"
          aria-label="画面・記録を探す"
          value={q}
          placeholder="画面・記録を探す"
          onChange={(e) => {
            Q(e.target.value)
            P(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(idx)
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key) && list.length) {
              e.preventDefault()
              let j = (idx + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length
              P(j)
              document.getElementById('hit-' + j)?.scrollIntoView({ block: 'nearest' })
            }
          }}
        />
      </div>
      <div className="hitlist">
        {list.map(({ label, icon: Icon, type }, i) => (
          <button
            type="button"
            className={'choice ' + (i === idx ? 'current' : '')}
            key={i}
            id={'hit-' + i}
            onClick={() => choose(i)}
          >
            {Icon ? <Icon size={17} /> : <ChevronRight size={16} />}
            <span className="grow">{label}</span>
            <small>{type}</small>
          </button>
        ))}
        {!list.length && <p className="muted">見つかりません。語句を短くしてみてください。</p>}
      </div>
      <small>↑ ↓ で移動 ・ Enter で開く ・ Esc で閉じる</small>
    </Dialog>
  )
}
export const useApp = () => useContext(Context)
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
export function Blank({ icon: Icon = FolderOpen, title = 'まだデータがありません', note, children }) {
  return (
    <div className="blank">
      <Icon size={32} strokeWidth={1.6} />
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
    <a className={className} href={u} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={15} />
    </a>
  ) : (
    <span className="muted">{children}</span>
  )
}
export function Meter({ value = 0, max = 100, label = '進捗' }) {
  return <progress aria-label={label} value={Math.min(max || 1, Math.max(0, value))} max={max || 1} />
}
export function FileBtn({
  onFile,
  accept,
  multiple = false,
  children,
  icon = Upload,
  disabled,
  ...props
}) {
  const ref = R()
  const [busy, b] = S(false)
  const [issue, problem] = S('')
  return (
    <>
      <input
        ref={ref}
        type="file"
        hidden
        multiple={multiple}
        accept={accept}
        onChange={async (e) => {
          const fs = Array.from(e.currentTarget.files)
          e.target.value = ''
          if (!fs.length) return
          b(true)
          problem('')
          try {
            await onFile(multiple ? fs : fs[0])
          } catch (err) {
            problem(formatError(err))
          } finally {
            b(false)
          }
        }}
      />
      <Btn icon={icon} disabled={busy || disabled} onClick={() => ref.current.click()} {...props}>
        {busy ? '読込中…' : children}
      </Btn>
      {issue && (
        <div className="notice red between import-error" role="alert">
          <span className="grow">{issue}</span>
          <Btn icon={X} variant="icon ghost" aria-label="エラーを閉じる" onClick={() => problem('')} />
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
  disabled = false,
  extra,
}) {
  const r = R(),
    id = React.useId(),
    [err, msg] = S(''),
    [busy, b] = S(false)
  E(() => {
    const el = r.current
    el.showModal()
    ;(
      el.querySelector('[data-focus]') ||
      el.querySelector('input:not([hidden]):not([type=hidden]):not([type=file]),textarea')
    )?.focus()
    return () => el.close()
  }, [])
  E(() => {
    if (err) r.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
  }, [err])
  const inside = (
    <>
      <div className="between dialog-title">
        <h2 id={id}>{title}</h2>
        <Btn icon={X} aria-label="閉じる" variant="icon ghost" disabled={busy} onClick={close} />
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
          <Btn onClick={close} disabled={busy}>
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
        if (!busy) close()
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
            b(true)
            msg('')
            try {
              await submit(new FormData(e.currentTarget))
            } catch (e) {
              msg(formatError(e))
            } finally {
              b(false)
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
  E(() => {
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
export function Workspace({ App, demo, empty, nav, validate, guide, privacy }) {
  const [store, setStore] = S(null),
    [page, p] = S(nav[0][0]),
    [modal, m] = S(''),
    [note, n] = S(null),
    [theme, th] = S(() => {
      try {
        return localStorage.getItem(cfg.name + ':theme') || 'auto'
      } catch {
        return 'auto'
      }
    }),
    [status, stat] = S(''),
    [locked, l] = S(false),
    [fatal, f] = S(''),
    [lastUndo, u] = S(null),
    [importing, imp] = S(null),
    [protectedInput, chooseFile] = S(null)
  const current = R(null),
    timer = R(),
    serial = R(Promise.resolve()),
    pending = R(0),
    old = R(''),
    main = R(),
    dead = R(false)
  const fail = (e) => notify(formatError(e), true)
  function notify(text, alert = false) {
    clearTimeout(timer.current)
    n({ text, alert })
    timer.current = setTimeout(() => n(null), alert ? 8500 : 3200)
  }
  const registry = R(null),
    [generation, epoch] = S(0)
  E(() => {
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
        m('find')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [!!store, modal, locked])
  const personal = store?.slot === 'personal',
    mem = store?.slot === 'memory'
  const go = (id) => {
    n((note) => (note?.alert ? note : null))
    p(id)
    window.scrollTo({ top: 0 })
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
  }
  function install(slot, data, rev = '', secret = null, first = false) {
    imp(null)
    chooseFile(null)
    old.current = rev
    dead.current = false
    const obj = { slot, data, secret, session: uid() }
    current.current = obj
    setStore(obj)
    u(null)
    l(false)
    m('')
    f('')
    n(null)
    stat('')
    try {
      localStorage.setItem(cfg.name + ':active', slot === 'memory' ? 'demo' : slot)
    } catch {}
    if (!first) go(nav[0][0])
  }
  async function load(slot, pass = '', first = false) {
    await serial.current
    const entry = await readSlot(slot)
    if (entry?.cipher && !pass) {
      l(true)
      m('unlock')
      return
    }
    if (!entry && slot === 'personal') {
      m('create')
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
  E(() => {
    document.documentElement.style.setProperty('--brand', cfg.color)
    let slot = 'demo'
    try {
      if (localStorage.getItem(cfg.name + ':active') === 'personal') slot = 'personal'
    } catch {}
    load(slot, '', true).catch(() => {
      install('memory', structuredClone(demo), '', null, true)
      f('このブラウザでは保存データを開けません。一時モードで表示しています。')
    })
    const warn = (e) => {
      if (pending.current || dead.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  E(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(cfg.name + ':theme', theme)
    } catch {}
  }, [theme])
  function set(next, undo = true) {
    const prev = current.current
    if (!prev || store?.session !== prev.session) return
    const data = typeof next === 'function' ? next(prev.data) : next
    if (data === prev.data) return
    const obj = { ...prev, data }
    current.current = obj
    setStore(obj)
    if (undo) u(prev.data)
    if (prev.slot === 'memory') {
      dead.current = true
      return
    }
    pending.current++
    stat('保存中')
    serial.current = serial.current
      .then(async () => {
        if (dead.current) return
        const val = await pack(data, obj.secret)
        await writeSlot(prev.slot, val, old.current)
        old.current = val.id
      })
      .catch((err) => {
        dead.current = true
        f(err.message + ' 変更の保護には「データ」から書き出してください。')
      })
      .finally(() => {
        pending.current--
        if (!pending.current) stat(dead.current ? '未保存' : '保存済み')
      })
  }
  function snapshot() {
    return { app: cfg.name, version: 1, data: current.current.data }
  }
  function saveFile() {
    download(
      cfg.name + '-' + localDay() + '.json',
      JSON.stringify(snapshot(), null, 2),
      'application/json',
    )
  }
  function backToData() {
    imp(null)
    chooseFile(null)
    m('data')
  }
  function restoreRaw(raw) {
    try {
      const item = parseRecord(raw, cfg.name, empty, validate)
      imp(item)
      chooseFile(null)
      m('restore')
    } catch {
      throw Error(cfg.title + ' のバックアップか、ファイルの内容を確認してください。')
    }
  }

  function revert() {
    if (lastUndo) {
      set(lastUndo, false)
      u(null)
      notify('直前の変更を元に戻しました')
    }
  }
  const switchTo = async (name) => {
    if (dead.current && !confirm('保存されていない内容は失われます。切り替えますか？')) return
    try {
      if (name === 'memory') {
        await serial.current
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
  const display = mem ? '一時モード' : personal ? '自分用' : 'デモ'
  const start = () => switchTo('personal')
  const themePicker = (
    <div className="row">
      <span className="muted">外観</span>
      <Switches
        value={theme}
        set={th}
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
        data: store?.data,
        set,
        notify,
        fail,
        mode: store?.slot,
        start,
        help: () => m('guide'),
        manage: () => m('data'),
      }}
    >
      {store && !locked ? (
        <div className="layout">
          <a className="skip" href="#content">
            本文へ移動
          </a>
          <aside className="rail">
            <button className="brand" onClick={() => go(nav[0][0])}>
              <img width="34" height="34" src="./icon.svg" alt="" />
              <span>{cfg.title}</span>
            </button>
            <div className="rail-tools">
              <Btn icon={BookOpen} variant="ghost" onClick={() => m('guide')}>
                使い方
              </Btn>
              <Btn variant="ghost" icon={LayoutGrid} onClick={() => m('apps')}>
                アプリ一覧
              </Btn>
            </div>
            <div className="mode-box">
              <div className="row">
                <Tag>{display}</Tag>
                {store.secret && <Lock size={14} />}
                <small>{mem ? '保存なし' : status || 'このブラウザ'}</small>
              </div>
              {!personal ? (
                <Btn variant="primary" icon={ArrowRight} onClick={start}>
                  自分用に切り替え
                </Btn>
              ) : (
                <Btn
                  icon={store.secret ? Lock : Database}
                  onClick={() => (store.secret ? switchTo('demo') : m('data'))}
                >
                  {store.secret ? 'ロックする' : 'データ管理'}
                </Btn>
              )}
            </div>
          </aside>
          <nav className="nav" aria-label="メイン">
            {nav.map(([id, label, I]) => (
              <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
                <I size={19} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="stage">
            <div className="topbar">
              <button className="mini-brand" onClick={() => m('apps')}>
                <img src="./icon.svg" width="28" height="28" alt="" />
                <span>{cfg.title}</span>
              </button>
              <div className="crumb">
                <span>{cfg.title}</span>
                <ChevronRight size={14} />
                {nav.find((x) => x[0] === page)?.[1]}
              </div>
              <div className="row tight">
                <button className="small-mode" onClick={() => (personal ? m('data') : start())}>
                  {personal ? '自分用' : mem ? '一時' : 'デモ'} <ChevronRight size={11} />
                </button>
                <Btn
                  variant="ghost find-btn"
                  icon={Search}
                  aria-label="クイック移動"
                  onClick={() => m('find')}
                >
                  <span className="desktop">
                    検索　<kbd>⌘ K</kbd>
                  </span>
                </Btn>
                {undoButton}
                <Btn
                  variant="ghost icon help-mobile"
                  icon={BookOpen}
                  aria-label="使い方"
                  onClick={() => m('guide')}
                />
                <Btn icon={Database} variant="ghost" aria-label="データ管理" onClick={() => m('data')}>
                  <span className="desktop">データ</span>
                </Btn>
              </div>
            </div>
            <main tabIndex="-1" id="content" ref={main}>
              <NetworkNote />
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
          {locked ? <Btn onClick={() => m('unlock')}>ロック解除</Btn> : '準備中…'}
        </div>
      )}
      {modal === 'find' && (
        <Finder {...{ registry, nav, go }} close={() => m('')} apps={() => m('apps')} />
      )}
      {modal === 'guide' && (
        <Dialog title={cfg.title + ' の使い方'} close={() => m('')}>
          <PageHelp items={guide} />
          <div className="notice">
            <b>すばやく操作</b>
            <p>
              検索ボタンか ⌘ K（Ctrl K）で画面や記録を探せます。入力フォームは ⌘ Enter（Ctrl
              Enter）でも保存できます。上部の戻る矢印で直前の変更を取り消せます。
            </p>
          </div>
          <div className="notice">{privacy} デモには架空の例を使用しています。</div>
          <div className="between">
            <Link href={'https://github.com/YutoSekiguchi/' + cfg.name}>GitHub・仕様</Link>
            <Btn variant="primary" onClick={() => m('')}>
              閉じる
            </Btn>
          </div>
        </Dialog>
      )}
      {modal === 'apps' && (
        <Dialog title="アプリ一覧" close={() => m('')}>
          <div className="switch-apps">
            {cfg.apps.map(([k, t], i) => (
              <a
                className="switch-app"
                key={k}
                href={'https://yutosekiguchi.github.io/' + k + '/'}
                target="_blank"
                rel="noopener noreferrer"
              >
                <img alt="" width={34} height={34} src={'./suite/' + k + '.svg'} />
                <span className="grow">
                  <b>{t}</b>
                  <small>{names[i]}</small>
                </span>
                <ArrowUpRight size={15} />
              </a>
            ))}
          </div>
          <small>アプリ間で作業データは自動共有されません。</small>
        </Dialog>
      )}
      {modal === 'create' && (
        <Dialog
          title="自分用のスペースを作成"
          close={() => {
            m('')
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
          <p>
            デモとは別に、この端末のブラウザに自動保存します。ブラウザのサイトデータを消すと記録も消えます。
          </p>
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
          <Btn onClick={() => switchTo('demo')}>デモへ戻る</Btn>
        </Dialog>
      )}
      {modal === 'data' && (
        <Dialog title="データと設定" close={() => m('')}>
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
            {!personal && (
              <Btn variant="primary" onClick={start}>
                自分用に切り替え
              </Btn>
            )}
            {store.slot !== 'demo' && !store.secret && (
              <Btn onClick={() => switchTo('demo')}>デモへ戻る</Btn>
            )}
            {store.secret && (
              <Btn icon={Lock} onClick={() => switchTo('demo')}>
                ロックしてデモへ
              </Btn>
            )}
            {!mem && <Btn onClick={() => switchTo('memory')}>一時モードを開く</Btn>}
          </div>
          <hr />
          <h3>バックアップ</h3>
          <div className="row">
            <Btn icon={Lock} onClick={() => m('protect')}>
              暗号化して保存
            </Btn>
            <Btn icon={Download} onClick={saveFile}>
              JSONを書き出す
            </Btn>
            <FileBtn
              accept=".json,.vault"
              onFile={async (file) => {
                if (/\.vault$/i.test(file.name)) {
                  chooseFile(file)
                  m('unseal')
                } else restoreRaw(await textOf(file, 200))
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
            <Btn icon={BookOpen} onClick={() => m('guide')}>
              使い方
            </Btn>
            <Btn icon={LayoutGrid} onClick={() => m('apps')}>
              アプリ一覧
            </Btn>
            <Btn variant="ghost warning" icon={RotateCcw} onClick={() => m('reset')}>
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
            const file = await protectedFile(snapshot(), pass)
            download(cfg.name + '-' + localDay() + '.vault', file)
            backToData()
          }}
        >
          <p>「{display}」の現在の内容を保存します。復元にはここで決めたパスフレーズが必要です。</p>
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
          submit={async (fd) =>
            restoreRaw(JSON.stringify(await openProtected(protectedInput, fd.get('pass'))))
          }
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
            set(structuredClone(modal === 'restore' ? importing : store.slot === 'demo' ? demo : empty))
            epoch((x) => x + 1)
            imp(null)
            m('')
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
      {note && (
        <div className={'toast ' + (note.alert ? 'error' : '')} role={note.alert ? 'alert' : 'status'}>
          {note.alert ? <AlertCircle size={18} /> : <Check size={18} />}
          <span>{note.text}</span>
          <button aria-label="通知を閉じる" onClick={() => n(null)}>
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  )
}
export class Boundary extends React.Component {
  state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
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
