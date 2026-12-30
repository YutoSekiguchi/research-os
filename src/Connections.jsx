import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useCloud, CloudSettings } from './Cloud'
import { useFinderInbox, FinderOptions } from './FinderInbox'
import { Dialog, Btn, Field, useApp } from './ui'
import { localDay, uid } from './data'
import { validate } from './model'
import { attachSeed, isLocal, mac } from './library'
import { jobsFor, attachDir, requestDir, removeDir, statusOf, normalizeRepository } from './sources'
import {
  CalendarDays,
  Mail,
  Slack,
  HardDrive,
  FolderInput,
  GitBranch,
  LayoutGrid,
  RefreshCw,
  X,
  LibraryBig,
  RotateCcw,
} from 'lucide-react'

// Only a consent fingerprint is retained on the device. Imported settings
// never initiate a new request unless the same configuration was approved here.
const consentKey = 'research-os:read-permissions'
async function fingerprint(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash)).join('.')
}
export function useConnections() {
  const { data: d, mode, set, notify } = useApp()
  const personal = mode === 'personal'
  const local = isLocal()
  const [device, deviceSet] = useState({ loading: local && personal })
  const [state, show] = useState({ list: [], actions: [] })
  const cloud = useCloud(!!device.linked && personal && local)
  const finder = useFinderInbox(device, personal && local)
  const [today, date] = useState(localDay)
  const attempt = useRef(0)
  const last = useRef(0)
  const raw = JSON.stringify(personal ? d.sources || {} : {})
  async function importCatalog(force = false, alive = () => true) {
    if (!personal || !local) return
    try {
      const seed = await mac('catalog')
      if (!alive()) return
      const names = seed.folders.map((x) => x.title)
      const info = {
        mac: seed.mac,
        finder: seed.finder,
        slack: seed.slack,
        linked: !!seed.linked,
        count: names.length,
        version: seed.version,
      }
      const memory = 'research-os:loaded-catalog'
      let seen = false
      try {
        seen = localStorage.getItem(memory) === seed.version
      } catch {}
      if (seed.version && names.length && (force || (!seen && d.localImport !== seed.version))) {
        set(
          (prev) => {
            const merged = attachSeed(force ? { ...prev, localImport: '' } : prev, seed)
            if (!validate(merged)) throw Error()
            return merged
          },
          force,
          () => {
            try {
              localStorage.setItem(memory, seed.version)
            } catch {}
          },
        )
        if (force) notify('このMacの資料を照合しました')
      }
      deviceSet(info)
    } catch {
      if (alive()) deviceSet({ error: '個人用の資料を読み込めません。Mac 版を開き直してください。' })
    }
  }
  const onLoad = useEffectEvent(importCatalog)
  useEffect(() => {
    let alive = true
    if (local && personal) onLoad(false, () => alive)
    return () => {
      alive = false
    }
  }, [personal, local])
  const refresh = useCallback(
    async (authorize = false) => {
      const id = ++attempt.current
      const connections = JSON.parse(raw)
      if (device.linked || (local && device.loading))
        for (const kind of ['mail', 'calendar', 'slack']) delete connections[kind]
      const jobs = jobsFor(connections, local)
      last.current = Date.now()
      if (!jobs.length) {
        show({ list: [], actions: [] })
        return
      }
      let granted = authorize
      try {
        const sig = await fingerprint(raw)
        if (id !== attempt.current) return
        if (authorize) localStorage.setItem(consentKey, sig)
        else granted = localStorage.getItem(consentKey) === sig
      } catch {}
      if (id !== attempt.current) return
      if (!granted) {
        show({ pending: true, list: jobs.map((x) => ({ label: x.label })), actions: [] })
        return
      }
      const results = jobs.map((x) => ({ label: x.label, busy: true, actions: [] }))
      const update = () => {
        if (id !== attempt.current) return
        show({
          list: results.slice(),
          actions: results.flatMap((x) => x.actions),
          busy: results.some((x) => x.busy),
          at: Date.now(),
        })
      }
      update()
      await Promise.all(
        jobs.map(async (job, i) => {
          try {
            const actions = await job.read()
            results[i] = { label: job.label, actions }
          } catch (e) {
            results[i] = { label: job.label, error: statusOf(e), actions: [] }
          }
          update()
        }),
      )
    },
    [raw, local, device.linked, device.loading],
  )
  const invalidate = useCallback(() => {
    attempt.current += 1
  }, [])
  const next = useRef('')
  useEffect(() => {
    const newPermission = next.current === raw
    next.current = ''
    refresh(newPermission)
    function focus() {
      date(localDay())
      if (Date.now() - last.current > 300000) refresh()
    }
    window.addEventListener('focus', focus)
    const fromTool = () => {
      if (JSON.parse(raw).suite === true) refresh()
    }
    window.addEventListener('research-tool-closed', fromTool)
    const tick = setInterval(() => date(localDay()), 60000)
    return () => {
      invalidate()
      window.removeEventListener('focus', focus)
      window.removeEventListener('research-tool-closed', fromTool)
      clearInterval(tick)
    }
  }, [refresh, raw, invalidate])
  function change(sources) {
    next.current = JSON.stringify(sources)
    set((prev) => ({ ...prev, sources }))
  }
  return {
    personal,
    local,
    device,
    state,
    finder,
    cloud,
    today,
    change,
    refresh,
    loadPersonal: () => importCatalog(true),
    sources: JSON.parse(raw),
  }
}

export function FolderChoice({ projects, value, onChange, none = '自動で振り分ける' }) {
  return (
    <Field label="保存先">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{none}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
            {p.phase === '完了' ? '（完了）' : ''}
          </option>
        ))}
      </select>
    </Field>
  )
}
const switches = [
  ['mail', 'メール', Mail, 'Macの「メール」で最近届いた研究関連の依頼を確認します。'],
  ['calendar', 'カレンダー', CalendarDays, 'Macの「カレンダー」から発表や打合せなどの準備を拾います。'],
  [
    'github',
    'GitHub の担当 Issue',
    GitBranch,
    'このMacの gh で、担当中の未完了Issueのうち直近100日に更新されたものを確認します。',
  ],
  ['slack', 'Slack', Slack, '自分宛てのメッセージを検索します。Slack のユーザートークンが必要です。'],
  [
    'suite',
    'ほかの5アプリ',
    LayoutGrid,
    'このブラウザの「自分用」から、読む予定の論文や未分類の変更などを拾います。暗号化した記録は開きません。',
  ],
]
export function Connections({ bridge: b, close, pid = '', onDrop }) {
  const { data: d } = useApp()
  const [target, choose] = useState(pid)
  const [repo, type] = useState('')
  const [problem, report] = useState('')
  const { state, device, sources: s, change, local } = b
  async function run(fn) {
    report('')
    try {
      await fn()
    } catch (e) {
      if (e.name !== 'AbortError') report(e.message || '接続できません。')
    }
  }
  const addRepo = (e) => {
    e.preventDefault()
    const id = normalizeRepository(repo)
    if (!id) return report('公開リポジトリを「所有者/リポジトリ名」の形式で指定してください。')
    if (s.repos?.some((x) => x.repo.toLowerCase() === id.toLowerCase()))
      return report('このリポジトリはすでに接続されています。')
    if (s.repos?.length >= 10) return report('公開リポジトリは10件まで接続できます。')
    report('')
    type('')
    change({ ...s, repos: [...(s.repos || []), { pid: target, repo: id, id: uid() }] })
  }
  return (
    <Dialog title="作業を拾う場所" close={close}>
      {!b.personal ? (
        <p className="notice">「自分用」に切り替えると、この端末で使う連携先を選べます。</p>
      ) : (
        <>
          <CloudSettings cloud={b.cloud} />
          {b.cloud.linked && <strong>その他の取り込み先</strong>}
          <p>
            ここで選んだ場所を、起動時と5分以上たってから画面に戻ったときに読み直します。元の資料や相手のメッセージは変更しません。
          </p>
          <FinderOptions finder={b.finder} />
          {state.list.length > 0 && (
            <div className="bridge-log">
              <div className="between">
                <strong>
                  {state.pending
                    ? '接続先の確認が必要です'
                    : state.busy
                      ? '読み込み中…'
                      : '読み込み結果'}
                </strong>
                <Btn
                  variant="small"
                  disabled={!!state.busy}
                  icon={RefreshCw}
                  onClick={() => b.refresh(true)}
                >
                  {state.pending ? 'この端末で許可' : '更新する'}
                </Btn>
              </div>
              {state.list.map((x, i) => (
                <div className="between" key={x.label + i}>
                  <span>{x.label}</span>
                  <small className={x.error ? 'red' : ''}>
                    {x.error || (x.busy ? '確認中' : state.pending ? '未接続' : x.actions.length + '件')}
                  </small>
                </div>
              ))}
            </div>
          )}
          {local && device.count > 0 && (
            <div className="bridge-log">
              <div className="row">
                <HardDrive size={17} />
                <strong>このMacに用意した資料</strong>
              </div>
              <small>
                最初に登録した{device.count}
                フォルダの原本と、メール・Slackなどの参照リンクです。リンクの内容は登録した時点の記録です。
              </small>
              <Btn
                variant="small"
                icon={RotateCcw}
                onClick={() => {
                  if (
                    confirm(
                      'このMacにある初期資料で、削除した登録を補います。編集した内容は保持します。',
                    )
                  )
                    b.loadPersonal()
                }}
              >
                不足分を読み込む
              </Btn>
            </div>
          )}
          <div className="stack compact">
            {switches
              .filter(([key]) => !b.cloud.linked || !['slack', 'calendar', 'mail'].includes(key))
              .filter(([key]) =>
                key === 'suite'
                  ? local || location.pathname.includes('/research-os/')
                  : local && (device.mac || key === 'github' || key === 'slack'),
              )
              .map(([key, label, Icon, text]) => {
                const unavailable = key === 'slack' && !device.slack
                return (
                  <label key={key} className="source-option">
                    <Icon size={19} />
                    <span className="grow">
                      <strong>{label}</strong>
                      <small>
                        {text}
                        {unavailable ? ' このMacでは未設定です。JSONまたは貼り付けも使えます。' : ''}
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      disabled={unavailable && !s[key]}
                      checked={s[key] === true}
                      onChange={(e) => change({ ...s, [key]: e.target.checked })}
                    />
                  </label>
                )
              })}
          </div>
          <div className="stack compact">
            <h3>研究フォルダとつなぐ</h3>
            <FolderChoice projects={d.projects} value={target} onChange={choose} />
            {typeof window.showDirectoryPicker === 'function' ? (
              <>
                <Btn
                  icon={FolderInput}
                  onClick={() =>
                    run(async () => {
                      const dir = await attachDir(target)
                      change({ ...s, dirs: [...(s.dirs || []), dir] })
                    })
                  }
                >
                  パソコンのフォルダを選ぶ
                </Btn>
                <small>
                  直近100日のメモ・コードを2階層下まで、更新順に最大75件調べます。読み取りのみです。
                </small>
              </>
            ) : (
              <small>
                パソコンのフォルダを直接つなぐには、デスクトップ版のChromeまたはEdgeで開いてください。
              </small>
            )}
            {(s.dirs || []).map((x) => (
              <div className="between" key={x.id}>
                <span>{x.name}</span>
                <div className="row">
                  <Btn
                    variant="small"
                    onClick={() =>
                      run(async () => {
                        await requestDir(x.id)
                        b.refresh(true)
                      })
                    }
                  >
                    アクセスを許可
                  </Btn>
                  <Btn
                    icon={X}
                    aria-label={x.name + ' の連携を解除'}
                    variant="small ghost"
                    onClick={() =>
                      run(async () => {
                        await removeDir(x.id)
                        change({ ...s, dirs: s.dirs.filter((r) => r.id !== x.id) })
                      })
                    }
                  >
                    解除
                  </Btn>
                </div>
              </div>
            ))}
            <form className="row" onSubmit={addRepo}>
              <input
                className="grow"
                value={repo}
                onChange={(e) => type(e.target.value)}
                placeholder="所有者 / 公開リポジトリ"
                aria-label="GitHub 公開リポジトリ"
                required
              />
              <Btn icon={GitBranch} type="submit">
                接続
              </Btn>
            </form>
            <small>
              指定した公開リポジトリ名をGitHubへ送り、直近100日に更新された未完了のIssueを確認します。
            </small>
            {(s.repos || []).map((x) => (
              <div className="between" key={x.repo}>
                <span>{x.repo}</span>
                <Btn
                  icon={X}
                  aria-label={x.repo + ' の連携を解除'}
                  variant="small ghost"
                  onClick={() => change({ ...s, repos: s.repos.filter((r) => r.repo !== x.repo) })}
                >
                  解除
                </Btn>
              </div>
            ))}
            {problem && (
              <p className="notice red" role="alert">
                {problem}
              </p>
            )}
          </div>
          <div className="bridge-log">
            <h3>そのまま取り込めるもの</h3>
            <small>
              予定は .ics、メールは .eml、Slackの履歴は
              .json、コードや議事録も「資料を追加」に置けます。スレッドや思いつきは「メモ」に貼り付けてください。
            </small>
            <Btn
              onClick={() => {
                close()
                onDrop()
              }}
              icon={LibraryBig}
            >
              メモを貼り付ける
            </Btn>
          </div>
        </>
      )}
    </Dialog>
  )
}
