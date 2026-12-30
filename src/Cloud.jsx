import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  CloudCheck,
  CloudAlert,
  CloudOff,
  Mail,
  HardDrive,
  RefreshCw,
  Slack,
  Settings2,
  Users,
  ChevronRight,
  ListFilter,
} from 'lucide-react'
import { acknowledge, revisions, changesFor, seenByBrowser, storeReadState } from './changes'
import { mac } from './library.js'
import { labels, stamp } from './live.js'
import { Btn } from './ui'
import './updates.css'

const icons = { gmail: Mail, slack: Slack, drive: HardDrive, calendar: CalendarDays }
const errors = {
  client: 'このMacのCodexが見つかりません',
  settings: 'Macの接続設定を確認できません',
  disk: 'このMacに保存できません',
  auth: 'Codexの接続先を再認証してください',
  account: '接続中のアカウントが異なるため停止中です',
  rate: '利用制限のため次回に再試行します',
  format: '受け取ったデータの形式が変わりました',
  service: '接続先から取得できませんでした',
  timeout: '時間切れです。自動で再試行します',
  closed: '接続が中断されました',
}
export function useCloud(linked) {
  const [snapshot, update] = useState(null)
  const [failed, fail] = useState(false)
  const [sending, send] = useState(false)
  const seq = useRef(0)
  const lock = useRef(false)
  const memo = useRef(null)
  const markRead = useCallback((row) => {
    if (!row.fresh) return
    const old = seenByBrowser()
    const next = acknowledge(old, row)
    if (next !== old) storeReadState(next)
    update((prev) => {
      if (!prev?.items?.some((x) => x.id === row.id && x.fresh === row.fresh)) return prev
      return { ...prev, items: prev.items.map((x) => (x.id === row.id ? { ...x, fresh: '' } : x)) }
    })
  }, [])
  const read = useCallback(
    async (body) => {
      if (!linked || lock.current) return
      const n = ++seq.current
      if (body) {
        lock.current = true
        send(true)
      }
      try {
        const reply = await mac('updates', body)
        const versionKey = JSON.stringify(
          Object.values(reply.sources || {}).map((v) => [v.active, v.lastGood, v.count]),
        )
        const fingerprints =
          memo.current?.key === versionKey ? memo.current.hashes : await revisions(reply.items || [])
        if (seq.current === n) {
          memo.current = { key: versionKey, hashes: fingerprints }
          const saved = seenByBrowser()
          const { data, seen } = changesFor(reply, fingerprints, saved)
          if (JSON.stringify(saved) !== JSON.stringify(seen)) storeReadState(seen)
          fail(false)
          update(data)
        }
      } catch {
        if (seq.current === n) fail(true)
      } finally {
        if (body) {
          lock.current = false
          send(false)
        }
      }
    },
    [linked],
  )
  useEffect(() => {
    if (!linked) {
      seq.current++
      memo.current = null
      update(null)
      fail(false)
      return
    }
    read()
    const cancel = () => {
      seq.current += 1
    }
    const visible = () => {
      if (!document.hidden) read()
    }
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      cancel()
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [linked, read])
  const busy = !!snapshot?.busy
  useEffect(() => {
    if (!linked) return
    const timer = setInterval(
      () => {
        if (!document.hidden) read()
      },
      busy ? 1800 : 30000,
    )
    return () => clearInterval(timer)
  }, [read, busy, linked])
  const data = linked ? snapshot : null
  const sources = Object.entries(data?.sources || {})
  const active = sources.filter(([, v]) => v.active)
  const problem = failed
    ? 'Mac版と通信できません。メニューバーのResearch OSを開いてください。'
    : errors[data?.problem] || ''
  const partial = active.filter(([, v]) => v.error || v.limited).length
  const times = active.map(([, v]) => v.lastGood || 0).filter(Boolean)
  const last = times.length ? Math.max(...times) : 0
  const waiting = linked && !data && !failed
  const message = problem
    ? '接続を確認'
    : waiting
      ? '読み込み中'
      : busy
        ? '更新中'
        : !active.length
          ? '自動更新を停止中'
          : partial
            ? partial + '件の連携を確認'
            : last
              ? active.length + 'サービス連携'
              : '初回の更新を待っています'
  return {
    linked,
    markRead,
    data,
    waiting,
    busy,
    sending,
    problem,
    sources,
    active,
    last,
    partial,
    message,
    refresh: () => read({ action: 'refresh' }),
    toggle: (source, enabled) => read({ action: 'toggle', source, enabled }),
  }
}

function Indicator({ cloud: c }) {
  const issue = !!(c.problem || c.partial)
  const Icon =
    c.busy || c.waiting ? RefreshCw : issue ? CloudAlert : c.active.length ? CloudCheck : CloudOff
  return (
    <span className={'stream-indicator' + (issue ? ' issue' : '')}>
      <Icon className={c.busy ? 'spin' : ''} size={17} />
      <span>{c.message}</span>
      {!!c.last && !c.busy && <small>{stamp(c.last)} 更新</small>}
    </span>
  )
}

export function CloudSettings({ cloud: c }) {
  if (!c.linked) return null
  return (
    <section className="stream-settings" aria-label="研究の自動更新">
      <div className="between">
        <strong>研究の自動更新</strong>
        <Btn
          variant="small"
          icon={RefreshCw}
          disabled={c.sending || c.busy || !c.active.length}
          onClick={c.refresh}
        >
          {c.busy ? '更新中' : '今すぐ更新'}
        </Btn>
      </div>
      <p>
        このMacでResearch OSが動いている間、約{c.data?.interval || 30}
        分ごとに研究名や発表先に合うものを探します。ブラウザは閉じておけます。
      </p>
      {c.problem && (
        <p className="red" role="alert">
          {c.problem}
        </p>
      )}
      {c.waiting && <small role="status">接続中…</small>}
      <div className="stream-services">
        {c.sources.map(([name, v]) => {
          const Icon = icons[name]
          return (
            <label key={name}>
              <Icon size={19} />
              <span>
                <b>{labels[name]}</b>
                <small className={v.error ? 'red' : ''}>
                  {!v.active
                    ? '停止中'
                    : v.busy
                      ? '更新中…'
                      : v.error
                        ? errors[v.error] || errors.service
                        : v.commentIssue
                          ? 'コメントの一部を確認できません'
                          : v.limited
                            ? '一部のみ取得'
                            : v.lastGood
                              ? v.count + '件'
                              : '初回の更新待ち'}
                  {v.active && v.lastGood > 0
                    ? '　' + stamp(v.lastGood) + (v.error ? ' 時点' : ' 更新')
                    : ''}
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label={labels[name] + 'の自動更新'}
                checked={v.active}
                disabled={c.sending}
                onChange={(e) => c.toggle(name, e.target.checked)}
              />
            </label>
          )
        })}
      </div>
      <details>
        <summary>取得範囲と保存先</summary>
        <p>
          接続済みのCodexを通して、研究に関係するメール、参加中のSlack、閲覧できるDrive、個人と共有カレンダーを読み取ります。メールとSlackは初回に直近の記録を照合し、その後は差分を確認します。Driveの資料は元のファイルにリンクします。最近更新された研究の文書やスライドなどにある未解決コメントは、自分への割り当てとメンションを区別します。
        </p>
        <p>
          件名、短い抜粋、日時、リンクをこのMacの個人用フォルダに保存します。元のメッセージやファイルは編集しません。スイッチを切るとその接続の取得結果を消去します。取り込み済みの原本、保存したタスク、手書きの記録は残ります。
        </p>
        <p>
          一時的に取得できないときは前回分を表示します。再認証が必要な場合はCodexの接続先から同じアカウントでサインインし、ここで更新できます。
        </p>
      </details>
    </section>
  )
}

export function StreamStrip({ s }) {
  const c = s.b.cloud
  if (!c.linked || !s.d.projects.length) return null
  const unseen = s.live.rows.filter((x) => x.fresh).length
  const coauthors = s.d.projects.filter((p) => p.role === '共著')
  return (
    <div className="stream-strip">
      <button type="button" onClick={s.connect} title="連携先と自動更新の設定">
        <Indicator cloud={c} />
      </button>
      <div>
        {unseen > 0 && (
          <button className="text-skip stream-unseen" onClick={() => s.updates('all', 'changes')}>
            新着 {unseen}件<ChevronRight size={14} />
          </button>
        )}
        <button className="text-skip" onClick={() => s.updates('all')}>
          <ListFilter size={15} />
          研究の更新
          <ChevronRight size={14} />
        </button>
        {!!coauthors.length && (
          <button className="text-skip" onClick={() => s.updates('coauthor')}>
            <Users size={15} />
            共著 {coauthors.length}件<ChevronRight size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
export function StreamControls({ s }) {
  const c = s.b.cloud
  return (
    <div className="stream-controls">
      <button onClick={s.connect} title="連携先を確認">
        <Indicator cloud={c} />
        <Settings2 size={15} />
      </button>
      <Btn
        onClick={c.refresh}
        icon={RefreshCw}
        variant="small ghost"
        disabled={c.sending || c.busy || !c.active.length}
      >
        今すぐ更新
      </Btn>
    </div>
  )
}
