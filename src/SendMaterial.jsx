import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Btn, ToolLink, useApp } from './ui'
import { isLocal, bytesFor } from './library.js'
import { uid } from './data.js'

function destination(name) {
  if (isLocal()) {
    const apps = document.querySelector('meta[name="research-apps"]')?.content.split(' ') || []
    return apps.includes(name) ? '/' + name + '/' : ''
  }
  if (location.pathname.startsWith('/research-os/')) return '../' + name + '/'
  return ''
}

export function SendMaterial({ version: v, record: r, project }) {
  const { mode, openTool } = useApp()
  const [status, report] = useState('')
  const cleanup = useRef()
  useEffect(() => () => cleanup.current?.(), [v.id, mode])
  if (mode !== 'personal' || (!v.body && !v.localId)) return null
  const deck = destination('presentation-coach')
  const checker = destination('paper-checker')
  const coach = deck && r.kind === 'slides' && ['pdf', 'pptx', 'txt', 'md'].includes(v.ext)
  const check = checker && ['pdf', 'pptx', 'docx', 'bib', 'tex', 'txt', 'md'].includes(v.ext)
  if (!coach && !check) return null
  const original = isLocal() && v === r.versions.at(-1) && r.localSeed
  const linkedDeck = original && project?.coach && project.goalSource?.id === r.localSeed
  const group = project?.checker && isLocal() ? 'set=' + encodeURIComponent(project.checker) : ''
  const canTransfer = typeof BroadcastChannel === 'function'
  function offer(app, path) {
    cleanup.current?.()
    const nonce = uid()
    const channel = new BroadcastChannel('research-os/' + app + '/' + nonce)
    let ready = false,
      closed = false,
      requested = false
    const finish = () => {
      closed = true
      clearTimeout(expiry)
      channel.close()
    }
    const expiry = setTimeout(() => {
      finish()
      report('必要な場合は、もう一度開いてください。')
    }, 120000)
    cleanup.current = finish
    channel.onmessage = async ({ data }) => {
      if (!data || closed) return
      if (data.type === 'ready') {
        ready = true
        channel.postMessage({ type: 'offer', size: v.size, name: v.name, version: v.id, kind: r.kind })
        report('開いた画面で資料を確認してください。')
      } else if (data.type === 'cancel') {
        finish()
        report('')
      } else if (data.type === 'request' && ready && !requested) {
        requested = true
        try {
          const file = await bytesFor(v)
          if (closed) return
          channel.postMessage({ type: 'file', file })
          report('このブラウザ内で資料を渡しました。')
        } catch {
          if (closed) return
          channel.postMessage({ type: 'failed' })
          report('原本を読み込めません。資料を開き直してください。')
        }
        finish()
      }
    }
    const href = path + '#transfer=' + nonce + (app === 'paper-checker' && group ? '&' + group : '')
    if (openTool(href)) {
      const leave = () => {
        if (!requested) {
          finish()
          report('')
        }
      }
      window.addEventListener('research-tool-closed', leave, { once: true })
      cleanup.current = () => {
        window.removeEventListener('research-tool-closed', leave)
        finish()
      }
    } else {
      report('タブが開かない場合は、ポップアップの設定を確認してください。')
      window.open(href, '_blank', 'noopener,noreferrer')
    }
  }
  return (
    <>
      {coach &&
        (linkedDeck ? (
          <ToolLink
            className="btn small"
            target="_blank"
            rel="noopener noreferrer"
            href={deck + '#deck=' + encodeURIComponent(project.coach)}
          >
            発表を練習 <ArrowUpRight size={14} />
          </ToolLink>
        ) : (
          canTransfer && (
            <Btn variant="small" onClick={() => offer('presentation-coach', deck)}>
              発表練習へ <ArrowUpRight size={14} />
            </Btn>
          )
        ))}
      {check &&
        (original && group && v.ext === 'pdf' ? (
          <ToolLink
            className="btn small"
            target="_blank"
            rel="noopener noreferrer"
            href={checker + '#' + group}
          >
            原稿を照合 <ArrowUpRight size={14} />
          </ToolLink>
        ) : (
          canTransfer && (
            <Btn variant="small" onClick={() => offer('paper-checker', checker)}>
              原稿チェックへ <ArrowUpRight size={14} />
            </Btn>
          )
        ))}
      {status && (
        <small className="transfer-status" role="status">
          {status}
        </small>
      )}
    </>
  )
}
