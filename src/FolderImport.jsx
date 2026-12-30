import { useState, useMemo, useRef } from 'react'
import { Dialog, Btn, Field, useApp, useEditing } from './ui'
import { processFile, formatBytes, availableBytes } from './library'
import { folderPlan, resolveTarget, groupImport } from './folders'
import { FolderInput, FolderOpen, Check } from 'lucide-react'

const sections = [
  ['docs', 'スライド・原稿・文献・メモ'],
  ['images', '画像'],
  ['code', 'ソースコード'],
  ['messages', 'メール・予定・JSON'],
  ['data', '集計データ'],
]
export function FolderImport({ s, entry, close }) {
  const { data: d, insert, notify } = useApp()
  const [files, selected] = useState(entry.files || [])
  const plan = useMemo(() => folderPlan(files), [files])
  const [mode, sort] = useState(
    entry.pid || s.pid ? 'current' : plan.groups.length > 1 ? 'group' : 'root',
  )
  const [chosen, pick] = useState(
    () =>
      new Set(
        plan.rows
          .filter((r) => r.type === 'docs')
          .slice(0, 80)
          .map((r) => r.path),
      ),
  )
  const [progress, read] = useState('')
  const [q, filter] = useState('')
  const [limit, more] = useState(80)
  const [err, report] = useState(entry.problem || '')
  const input = useRef()
  const pid = entry.pid || s.pid
  const [shelf, fileUnder] = useState(entry.collection || (pid === s.pid ? s.collection : ''))
  const active = d.projects.find((x) => x.id === pid)
  const list = plan.rows.filter((x) => chosen.has(x.path))
  const names = new Map()
  for (const row of list) {
    const t = resolveTarget(d.projects, row, mode, pid)
    const label = d.projects.find((x) => x.id === t.pid)?.title || t.folder || '名前と本文から振り分け'
    names.set(label, (names.get(label) || 0) + 1)
  }
  const total = list.reduce((n, x) => n + x.file.size, 0)
  const available = availableBytes(d)
  const show = plan.rows.filter((x) => x.path.toLowerCase().includes(q.toLowerCase().trim()))
  const warning =
    list.length > 80
      ? '一度に取り込めるのは80件までです。'
      : total > 96 * 1048576
        ? 'ファイルを選び直し、合計96 MB以内にしてください。'
        : ''
  function choose(rows, on) {
    const next = new Set(chosen)
    for (const row of rows)
      if (on) next.add(row.path)
      else next.delete(row.path)
    pick(next)
  }
  const trigger = () => input.current.click()
  useEditing(!!progress, 'フォルダを読み込んでいます。')
  return (
    <Dialog
      title="フォルダを取り込む"
      close={close}
      wide
      save={list.length ? list.length + '件を取り込む' : '取り込む'}
      disabled={!list.length || !!warning || !!progress}
      submit={async () => {
        if (warning || !list.length || progress) return
        const items = []
        try {
          for (const row of list) {
            const prefix = items.length + 1 + ' / ' + list.length + '　' + row.file.name
            read(prefix)
            let version
            try {
              version = await processFile(row.file, (n, m) => read(prefix + '　' + n + ' / ' + m))
            } catch (e) {
              throw Error(
                row.path +
                  '　' +
                  e.message +
                  '　このファイルを外して再試行できます。まだ保存していません。',
              )
            }
            version.path = row.path
            items.push({
              version,
              target: {
                ...resolveTarget(d.projects, row, mode, pid),
                collection: mode === 'current' ? shelf : '',
              },
            })
          }
          const result = await insert((prev) => {
            if (
              items.some(({ target }) => target.pid && !prev.projects.some((p) => p.id === target.pid))
            )
              throw Error('追加先が削除されました。フォルダを選び直してください。')
            return groupImport(prev, items)
          })
          close()
          if (!result) return
          if (result.folders.length > 1) s.visit('')
          else if (result.pid) s.visit(result.pid, 'files', '', mode === 'current' ? shelf.trim() : '')
          notify(
            [
              result.folders.length + 'フォルダ',
              result.added && '新規 ' + result.added + '件',
              result.updated && '新版 ' + result.updated + '件',
              result.duplicates && '登録済み ' + result.duplicates + '件',
            ]
              .filter(Boolean)
              .join('　'),
          )
        } finally {
          read('')
        }
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        multiple
        webkitdirectory=""
        aria-label="ローカルの研究フォルダを選ぶ"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files)
          e.currentTarget.value = ''
          if (!files.length) return
          const plan = folderPlan(files)
          selected(files)
          pick(
            new Set(
              plan.rows
                .filter((x) => x.type === 'docs')
                .slice(0, 80)
                .map((x) => x.path),
            ),
          )
          sort(active ? 'current' : plan.groups.length > 1 ? 'group' : 'root')
          filter('')
          more(80)
          report('')
        }}
      />
      {err && (
        <div role="alert" className="notice red">
          {err}
        </div>
      )}
      <div className="between">
        <p className="grow">選んだファイルをこのブラウザにコピーします。元の場所は変わりません。</p>
        <Btn icon={FolderInput} disabled={!!progress} onClick={trigger}>
          {files.length ? '選び直す' : 'フォルダを選ぶ'}
        </Btn>
      </div>
      {!files.length ? (
        <div className="folder-welcome">
          <FolderOpen size={36} strokeWidth={1.45} />
          <p>研究ごとのサブフォルダが入った親フォルダも選べます。</p>
          <small>
            選択後に対象のファイルと振り分け先を確認できます。自動で再確認するメモやコードは「取り込み設定」から接続できます。
          </small>
        </div>
      ) : (
        <>
          <fieldset disabled={!!progress} className="folder-selections">
            <Field label="振り分け方">
              <select value={mode} onChange={(e) => sort(e.target.value)}>
                {active && <option value="current">すべて「{active.title}」へ</option>}
                <option value="root">選んだフォルダ名でまとめる</option>
                <option value="group">直下のサブフォルダごとに分ける</option>
                <option value="auto">資料名と本文で自動判定</option>
              </select>
            </Field>
            {mode === 'current' && active && (
              <Field label="資料フォルダ">
                <input
                  value={shelf}
                  maxLength={80}
                  onChange={(e) => fileUnder(e.target.value)}
                  placeholder="種類に合わせて振り分ける"
                />
              </Field>
            )}
            <div className="folder-summary">
              {Array.from(names)
                .slice(0, 10)
                .map(([name, n]) => (
                  <span key={name}>
                    {name}　{n}件
                  </span>
                ))}
              {names.size > 10 && <small>ほか{names.size - 10}フォルダ</small>}
            </div>
            <div className="row">
              {sections.map(([k, label]) => {
                const group = plan.rows.filter((x) => x.type === k)
                if (!group.length) return null
                const n = group.filter((x) => chosen.has(x.path)).length
                return (
                  <button
                    key={k}
                    type="button"
                    className="kind-pick"
                    aria-pressed={n === group.length}
                    onClick={() => choose(group, n !== group.length)}
                  >
                    {n === group.length && <Check size={13} />}
                    {label}　{n}/{group.length}
                  </button>
                )
              })}
            </div>
            {plan.rows.length > 0 ? (
              <>
                <div className="row">
                  <input
                    type="search"
                    placeholder="ファイル名やフォルダ名で絞り込み"
                    aria-label="取り込む資料を検索"
                    className="grow"
                    value={q}
                    onChange={(e) => {
                      filter(e.target.value)
                      more(80)
                    }}
                  />
                  <Btn variant="small" onClick={() => choose(show, true)}>
                    表示分を選択
                  </Btn>
                  <Btn variant="small" onClick={() => choose(show, false)}>
                    選択を外す
                  </Btn>
                </div>
                <div className="file-review" aria-label="取り込み対象" role="group">
                  {show.slice(0, limit).map((x) => (
                    <label key={x.path} className="row nowrap">
                      <input
                        type="checkbox"
                        checked={chosen.has(x.path)}
                        onChange={(e) => choose([x], e.target.checked)}
                      />
                      <span className="grow">{x.path}</span>
                      <small>{formatBytes(x.file.size)}</small>
                    </label>
                  ))}
                  {show.length > limit && (
                    <Btn variant="ghost block" onClick={() => more(limit + 100)}>
                      さらに表示
                    </Btn>
                  )}
                  {!show.length && <p className="muted">該当する資料はありません。</p>}
                </div>
              </>
            ) : (
              <p className="muted">対応する資料がありません。別のフォルダを選んでください。</p>
            )}
          </fieldset>
          <div className="between">
            <small>
              選択中 {list.length}件　{formatBytes(total) || '0 MB'}　残り{' '}
              {formatBytes(available) || '0 MB'}
            </small>
            <small>
              {plan.skipped > 0 ? '対象外 ' + plan.skipped + '件　' : ''}隠しファイル・設定・60
              MB超などを除きます。
            </small>
          </div>
          {!!warning && (
            <p className="notice red" role="alert">
              {warning}
            </p>
          )}
          {!!progress && (
            <p className="notice" role="status">
              {progress}
            </p>
          )}
        </>
      )}
    </Dialog>
  )
}
