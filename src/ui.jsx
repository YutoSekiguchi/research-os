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
import { readSlot, writeSlot, pack, derive, unlock } from './vault'
import './style.css'
const Context = createContext()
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
  const { fail } = useApp()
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
          try {
            await onFile(multiple ? fs : fs[0])
          } catch (err) {
            fail(err)
          } finally {
            b(false)
          }
        }}
      />
      <Btn icon={icon} disabled={busy || disabled} onClick={() => ref.current.click()} {...props}>
        {busy ? '読込中…' : children}
      </Btn>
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
    ;(el.querySelector('[data-focus]') || el.querySelector('input:not([hidden]),textarea'))?.focus()
    return () => el.close()
  }, [])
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
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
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
        e.target.closest?.('input,textarea,select,button,[contenteditable=true]') ||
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
    [newSlot, create] = S(false),
    [importing, imp] = S(null)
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
  const personal = store?.slot === 'personal',
    mem = store?.slot === 'memory'
  const go = (id) => {
    p(id)
    window.scrollTo({ top: 0 })
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
  }
  function install(slot, data, rev = '', secret = null, first = false) {
    old.current = rev
    dead.current = false
    const obj = { slot, data, secret }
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
      create(true)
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
    if (!prev) return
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
  function saveFile() {
    download(
      cfg.name + '-' + localDay() + '.json',
      JSON.stringify({ app: cfg.name, version: 1, data: current.current.data }, null, 2),
      'application/json',
    )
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
                  {display}
                  {personal ? '' : '切替'}
                </button>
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
              {fatal && (
                <p className="notice red" role="alert">
                  {fatal}
                </p>
              )}
              <App key={store.slot} />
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
      {modal === 'guide' && (
        <Dialog title={cfg.title + ' の使い方'} close={() => m('')}>
          <PageHelp items={guide} />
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
          {cfg.apps.map(([k, t]) => (
            <Link key={k} className="app-link" href={'https://yutosekiguchi.github.io/' + k + '/'}>
              {t}
            </Link>
          ))}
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
            {store.slot !== 'demo' && <Btn onClick={() => switchTo('demo')}>デモへ戻る</Btn>}
            {!mem && <Btn onClick={() => switchTo('memory')}>一時モードを開く</Btn>}
          </div>
          <hr />
          <h3>バックアップ</h3>
          <div className="row">
            <Btn icon={Download} onClick={saveFile}>
              JSONを書き出す
            </Btn>
            <FileBtn
              accept=".json"
              onFile={async (file) => {
                try {
                  imp(parseRecord(await textOf(file, 200), cfg.name, empty, validate))
                  m('restore')
                } catch {
                  throw Error('読み込めません。正しいバックアップを確認してください。')
                }
              }}
            >
              復元する
            </FileBtn>
          </div>
          <small>書き出すファイルは暗号化されません。安全な場所に保管してください。{privacy}</small>
          <hr />
          {themePicker}
          <div className="between">
            <Btn icon={LayoutGrid} onClick={() => m('apps')}>
              アプリ一覧
            </Btn>
            <Btn variant="ghost warning" icon={RotateCcw} onClick={() => m('reset')}>
              {store.slot === 'demo' ? 'デモを初期化' : 'データを空にする'}
            </Btn>
          </div>
        </Dialog>
      )}
      {['reset', 'restore'].includes(modal) && (
        <Dialog
          title={display + 'のデータを置き換えますか？'}
          danger
          close={() => m('data')}
          save={modal === 'reset' ? '初期化する' : '復元する'}
          submit={() => {
            set(structuredClone(modal === 'restore' ? importing : store.slot === 'demo' ? demo : empty))
            imp(null)
            m('')
            go(nav[0][0])
            notify('データを入れ替えました')
          }}
        >
          <p>現在のデータは置き換えられます。必要なら先に書き出してください。</p>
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
