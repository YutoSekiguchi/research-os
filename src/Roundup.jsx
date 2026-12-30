import { useMemo, useState } from 'react'
import { Copy, Download, FileText, RotateCcw } from 'lucide-react'
import { Btn, Dialog, Switches, useEditing } from './ui'
import { download } from './data.js'
import { roles, inRole } from './live.js'
import { draftMarkdown, draftName } from './writing.js'
import { projectActivity, roundup, hasReport } from './roundup.js'
import './roundup.css'

export function Roundup({ s, close, pid }) {
  const [days, choose] = useState(7)
  const [role, scope] = useState('all')
  const [options, configure] = useState({
    showCounts: true,
    showChecks: false,
    showDecisions: false,
    goals: false,
  })
  const activity = useMemo(() => projectActivity(s, days), [s, days])
  const [ids, include] = useState(pid ? [pid] : null)
  const [text, setText] = useState(null)
  const [status, report] = useState('')
  const rows = activity.rows.filter((x) => inRole(x.p, role))
  const included = rows
    .filter((x) => (!ids || ids.includes(x.p.id)) && hasReport(x, options))
    .map((x) => x.p.id)
  const result = roundup(activity, { role, ids, ...options })
  const edited = text !== null && text !== result.doc.body
  const unsaved = edited && (!status || status.startsWith('書き出せ'))
  const doc = { ...result.doc, body: text ?? result.doc.body }
  const name = draftName(doc)
  useEditing(unsaved, '進捗報告に書き出し前の編集があります。')
  const select = (fn) => {
    if (unsaved && !confirm('編集内容を破棄し、選んだ条件で報告を作り直しますか？')) return
    setText(null)
    report('')
    fn()
  }
  async function output(kind) {
    try {
      if (kind === 'copy') {
        await navigator.clipboard.writeText(draftMarkdown(doc))
        report('コピーしました')
      } else if (kind === 'md') {
        download(name, draftMarkdown(doc), 'text/markdown;charset=utf-8')
        report('Markdownを書き出しました')
      } else {
        const { wordDocument } = await import('./wordExport.js')
        download(
          name.slice(0, -3) + '.docx',
          wordDocument(doc),
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        report('Word文書を書き出しました')
      }
    } catch {
      report('書き出せませんでした。本文を選択してコピーできます。')
    }
  }
  return (
    <Dialog title="進捗報告" wide close={close} dirty={unsaved}>
      <div className="roundup">
        <div className="review-choices">
          <Switches
            items={[
              [7, '7日間'],
              [14, '14日間'],
              [30, '30日間'],
            ]}
            label="集計期間"
            value={days}
            set={(n) => select(() => choose(n))}
          />
          <Switches
            items={roles}
            label="対象の区分"
            value={role}
            set={(r) =>
              select(() => {
                scope(r)
                include(null)
              })
            }
          />
          <div className="between">
            <b>研究 {result.activitySeen}件</b>
            <button className="text-skip" onClick={() => select(() => include(null))}>
              対象をすべて選択
            </button>
          </div>
          <div className="pick-reports" role="group" aria-label="報告に含める研究">
            {rows.map((row) => {
              const p = row.p
              const available = hasReport(row, options)
              return (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    disabled={!available}
                    checked={included.includes(p.id)}
                    onChange={(e) => {
                      const prior = ids || rows.map((x) => x.p.id)
                      const next = e.target.checked
                        ? [...prior, p.id]
                        : prior.filter((id) => id !== p.id)
                      select(() => include(next))
                    }}
                  />
                  <span>
                    {p.short || p.title}
                    {!available && <small>　対象なし</small>}
                  </span>
                </label>
              )
            })}
            {!rows.length && <small>該当する研究がありません。</small>}
          </div>
          <div className="report-options">
            {[
              ['goals', '研究の目標'],
              ['showCounts', '関連する更新の件数'],
              ...(activity.rows.some((x) => x.decisions.length)
                ? [['showDecisions', '会議で決まったこと']]
                : []),
              ['showChecks', '未確定の作業候補'],
            ].map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={(e) => select(() => configure({ ...options, [key]: e.target.checked }))}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="review-output">
          <b>{doc.title}</b>
          <small>
            共有前に内容をご確認ください。メール・Slackの原文は転載しません。
            {options.showCounts && result.overlaps && '複数の研究に関わる更新は、全体で1件と数えます。'}
          </small>
          <textarea
            aria-label="進捗報告の本文"
            value={doc.body}
            placeholder="選択した条件で書き出せる記録や予定はありません。"
            rows={14}
            onChange={(e) => {
              setText(e.target.value)
              report('')
            }}
          />
          <div className="between">
            <small>この場での編集は報告にだけ反映されます。</small>
            {edited && (
              <button className="text-skip" onClick={() => select(() => {})}>
                <RotateCcw size={14} />
                元に戻す
              </button>
            )}
          </div>
          <div className="report-actions">
            <Btn variant="small" icon={Copy} disabled={!doc.body.trim()} onClick={() => output('copy')}>
              コピー
            </Btn>
            <Btn
              variant="small"
              icon={FileText}
              disabled={!doc.body.trim()}
              onClick={() => output('md')}
            >
              Markdown
            </Btn>
            <Btn
              variant="primary small"
              icon={Download}
              disabled={!doc.body.trim()}
              onClick={() => output('word')}
            >
              Word
            </Btn>
          </div>
          <small role="status">{status}</small>
        </div>
      </div>
    </Dialog>
  )
}
