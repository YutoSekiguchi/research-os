import { useState, useEffect } from 'react'
import cfg from './config'
import { CloudOff, Check, Download, Trash2 } from 'lucide-react'
const scope = new URL('./', location.href).href
const script = new URL('sw.js', scope).href
const allowed =
  import.meta.env.PROD &&
  !document.querySelector('meta[name="research-session"]') &&
  'serviceWorker' in navigator &&
  'caches' in window &&
  new URL(scope).pathname.endsWith('/' + cfg.name + '/')
const folder = 'app-shell:' + scope + ':'
function own(reg) {
  return (
    reg?.scope === scope &&
    [reg.installing, reg.waiting, reg.active].some((w) => w?.scriptURL === script)
  )
}
async function installed() {
  const reg = await navigator.serviceWorker.getRegistration(scope)
  if (!own(reg) || !reg.active) return false
  for (const name of await caches.keys())
    if (name.startsWith(folder)) {
      const cache = await caches.open(name)
      if (await cache.match(scope + 'index.html')) return true
    }
  return false
}
async function ensureReady() {
  const prior = await navigator.serviceWorker.getRegistration(scope)
  if (prior?.scope === scope && !own(prior))
    throw Error('既存のオフライン設定があるため変更できません。')
  if (own(prior) && prior.active && !(await installed())) await prior.unregister()
  const reg = await navigator.serviceWorker.register(script, {
    scope,
    updateViaCache: 'none',
  })
  const worker = reg.installing || reg.waiting || reg.active
  if (worker && worker.state !== 'activated')
    await new Promise((yes, no) => {
      const timeout = setTimeout(() => finish(false), 30000)
      function finish(ok) {
        clearTimeout(timeout)
        worker.removeEventListener('statechange', check)
        ok ? yes() : no(Error('保存が完了しませんでした。通信と空き容量を確認してお試しください。'))
      }
      function check() {
        if (worker.state === 'activated') finish(true)
        else if (worker.state === 'redundant') finish(false)
      }
      worker.addEventListener('statechange', check)
      check()
    })
  return installed()
}
async function forget() {
  const reg = await navigator.serviceWorker.getRegistration(scope)
  if (own(reg)) await reg.unregister()
  for (const name of await caches.keys()) if (name.startsWith(folder)) await caches.delete(name)
  return false
}
export function OfflineSettings() {
  const [saved, setSaved] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    if (allowed)
      installed()
        .then(setSaved)
        .catch(() => setError('この環境ではオフライン設定を利用できません。'))
  }, [])
  if (!allowed) return null
  const change = async () => {
    setBusy(true)
    setError('')
    try {
      const done = saved ? await forget() : await ensureReady()
      if (!saved && !done) throw Error('再度オンラインで開き、この設定を確認してください。')
      setSaved(done)
    } catch (e) {
      setError(e?.message || 'オフライン設定を更新できませんでした。')
    } finally {
      setBusy(false)
    }
  }
  const Icon = saved ? Trash2 : Download
  return (
    <>
      <hr />
      <div className="between">
        <h3>オフライン利用</h3>
        <button type="button" className="btn small" onClick={change} disabled={busy || saved === null}>
          <Icon size={16} />
          {busy ? '処理中…' : saved ? 'オフライン用の画面を削除' : 'オフラインで使う'}
        </button>
      </div>
      {saved && (
        <b className="green" role="status">
          <Check size={15} /> 準備完了 ・ このブラウザで開けます
        </b>
      )}
      {error && (
        <p className="notice amber" role="alert">
          {error}
        </p>
      )}
      <small>
        このアプリの画面と機能を端末に保存します。外部サービスの利用には通信が必要です。解除しても入力した記録は残ります。
      </small>
    </>
  )
}
export function NetworkNote() {
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return offline ? (
    <p
      role="status"
      className="notice amber row"
      style={{
        marginBottom: 17,
      }}
    >
      <CloudOff size={17} />
      オフラインです。外部サービスを使うには接続が必要です。
    </p>
  ) : null
}
