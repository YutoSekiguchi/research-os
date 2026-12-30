import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { FolderOpen, RefreshCw } from 'lucide-react'
import { useApp, Btn } from './ui'
import { mac } from './library'
import { prepareArrivals, importArrivals } from './arrivals'

const pref = 'research-os:finder'
const allowed = () => {
  try {
    return localStorage.getItem(pref)
  } catch {
    return 'off'
  }
}
export function useFinderInbox(device, personal) {
  const { data, insert, notify } = useApp()
  const [choice, setChoice] = useState(allowed)
  const [state, status] = useState({})
  const available = Boolean(personal && device.finder && data.localImport)
  const enabled = !!(available && (choice === null ? device.finder.initial : choice === 'on'))
  const tracker = useRef({ busy: false, at: 0, generation: 0 })
  const change = (on) => {
    const key = on ? 'on' : 'off'
    try {
      localStorage.setItem(pref, key)
    } catch {
      notify('設定はこの画面を開いている間だけ有効です。', true)
    }
    tracker.current.generation++
    tracker.current.busy = false
    tracker.current.at = 0
    setChoice(key)
    status({})
  }
  const scan = async (manual = false) => {
    const t = tracker.current
    if (!available || t.busy || (!manual && (!enabled || Date.now() - t.at < 1300))) return
    const id = ++t.generation
    const current = () => t.generation === id
    t.at = Date.now()
    t.busy = true
    status((prev) => ({ ...prev, busy: true }))
    try {
      const info = await mac('arrivals')
      const { ready, over, errors } = await prepareArrivals(data, info.items, undefined, current)
      if (!current()) return
      const result = ready.length
        ? await insert(
            (prev) =>
              current() ? importArrivals(prev, ready) : { data: prev, recent: [], added: 0, updated: 0 },
            false,
          )
        : null
      if (!current()) return
      const recent = result?.recent || []
      const issues = [
        ...(info.missing
          ? [info.missing + 'フォルダが見つかりません。名前や保存場所をご確認ください。']
          : []),
        ...(info.skipped ? [info.skipped + '件はサイズや読み込み上限のため対象外です。'] : []),
        ...(over ? [over + '件を容量不足で見送りました。'] : []),
        ...errors.map((x) => x.name + '　' + x.message),
      ]
      status((prev) => ({ checked: new Date(), issues, recent: recent.length ? recent : prev.recent }))
      if (recent.length) notify('Finderから' + recent.length + '件の資料を取り込みました。')
      else if (manual && !issues.length) notify('新しい資料はありません。')
    } catch (e) {
      if (current()) status({ issues: [e?.message || '研究フォルダを読み込めません。'] })
    } finally {
      if (current()) t.busy = false
    }
  }
  const onFocus = useEffectEvent(() => scan())
  useEffect(() => {
    const t = tracker.current
    const check = () => {
      if (!document.hidden) onFocus()
    }
    if (enabled) {
      check()
      window.addEventListener('focus', check)
      document.addEventListener('visibilitychange', check)
    }
    const preferences = (e) => {
      if (e.key === pref) {
        t.generation++
        t.busy = false
        t.at = 0
        setChoice(e.newValue)
        status({})
      }
    }
    window.addEventListener('storage', preferences)
    return () => {
      t.generation++
      t.busy = false
      t.at = 0
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('storage', preferences)
    }
  }, [enabled, available])
  const reveal = useCallback(
    async (project = '', collection = '') => {
      try {
        await mac('reveal', { project, collection })
      } catch {
        if (collection)
          try {
            await mac('reveal', { project, collection: '' })
            return
          } catch {}
        notify('Finderで開けませんでした。研究フォルダの場所を確認してください。', true)
      }
    },
    [notify],
  )
  return {
    available,
    enabled,
    state,
    scan,
    change,
    reveal,
    projects: device.finder?.projects || [],
    dismiss: () => status((prev) => ({ ...prev, recent: [] })),
  }
}
export function FinderOptions({ finder: f }) {
  if (!f.available) return null
  const { state } = f
  return (
    <section className="bridge-log">
      <div className="between">
        <strong>Finderの研究フォルダ</strong>
        <Btn variant="small" icon={FolderOpen} onClick={() => f.reveal()}>
          Finderで開く
        </Btn>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.enabled} onChange={(e) => f.change(e.target.checked)} />
        画面を開いたとき・戻ったときに新着資料を取り込む
      </label>
      <small>
        このMacに用意した「研究フォルダ」直下、各研究と付属の資料フォルダ直下を読みます。いちばん上に置くと、名前と本文から研究を判定します。PDF、PowerPoint（.pptx）、Word（.docx）、Markdown、テキスト、TeX、予定（.ics）が対象です。変更は新版に残し、Finderで削除してもこちらの記録は消しません。
      </small>
      <div className="between">
        <small>
          {state.checked
            ? '確認 ' + state.checked.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
            : f.enabled
              ? '自動で確認'
              : '手動で確認'}
        </small>
        <Btn variant="small" disabled={state.busy} icon={RefreshCw} onClick={() => f.scan(true)}>
          {state.busy ? '読み込み中…' : '今すぐ取り込む'}
        </Btn>
      </div>
      {state.issues?.slice(0, 10).map((x, i) => (
        <small className="red" key={i}>
          {x}
        </small>
      ))}
    </section>
  )
}
export function FinderNews({ s }) {
  const f = s.b.finder
  const rows = (f.state.recent || []).filter((x) => s.records.some((r) => r.id === x.id))
  if (!f.available || (!rows.length && !f.state.issues?.length)) return null
  return (
    <section className="finder-news">
      <div className="between">
        {rows.length > 0 && <strong>Finderから追加　{rows.length}件</strong>}
        {f.state.issues?.length > 0 && (
          <button className="text-skip" onClick={s.connect}>
            取り込めない資料を確認
          </button>
        )}
        {rows.length > 0 && (
          <button className="text-skip" onClick={f.dismiss}>
            閉じる
          </button>
        )}
      </div>
      {rows.slice(0, 5).map((x) => (
        <button className="arrival-row" key={x.id} onClick={() => s.view(x.id)}>
          <span>{s.d.projects.find((p) => p.id === x.pid)?.title}</span>
          <b>{x.name}</b>
        </button>
      ))}
    </section>
  )
}
