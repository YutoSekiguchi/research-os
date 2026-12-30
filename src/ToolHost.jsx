import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, RotateCcw } from 'lucide-react'
import './toolHost.css'

export function ToolHost({ tool, close, log }) {
  const el = useRef(null)
  const child = useRef(null)
  const [state, report] = useState('loading')
  const [attempt, retry] = useState(0)
  const [record, toggle] = useState(true)
  const received = useEffectEvent((e) => {
    if (
      !tool.pid ||
      !record ||
      e.source !== child.current?.contentWindow ||
      e.origin !== location.origin
    )
      return
    log(e.data)
  })
  useEffect(() => {
    const send = (e) => received(e)
    window.addEventListener('message', send)
    return () => window.removeEventListener('message', send)
  }, [])
  useEffect(() => {
    const node = el.current
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    if (state !== 'loading') return
    const id = setTimeout(() => report('timeout'), 15000)
    return () => clearTimeout(id)
  }, [state, attempt])
  function ready() {
    try {
      const frame = child.current
      if (!frame || frame.contentWindow.location.href === 'about:blank') return
      const doc = frame.contentDocument
      const app = doc?.documentElement.dataset.product
      if (!doc?.getElementById('root') || (app && app !== tool.slug)) throw Error()
      report('ready')
    } catch {
      report('error')
    }
  }
  function dismiss() {
    try {
      const target = child.current?.contentWindow
      // Ask the companion's own draft/recording/storage guards before unmounting it.
      if (
        target &&
        !target.dispatchEvent(new target.Event('beforeunload', { cancelable: true })) &&
        !confirm('編集中、または保存前の内容があります。破棄して研究に戻りますか？')
      )
        return
    } catch {
      if (state === 'ready' && !confirm('保存状態を確認できません。研究に戻りますか？')) return
    }
    close()
  }
  return (
    <dialog
      className="tool-host"
      aria-labelledby="tool-host-title"
      ref={el}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
    >
      <header>
        <button onClick={dismiss} className="back-to-study" aria-label="研究に戻る">
          <ArrowLeft size={17} />
          研究に戻る
        </button>
        <h2 id="tool-host-title">
          <img width={23} height={23} src={'./suite/' + tool.slug + '.svg'} alt="" />
          <span>{tool.title}</span>
        </h2>
        <div className="tool-options">
          {tool.pid && (
            <label title="この発表の練習を記録したときに、時間と枚数を研究の作業ログにも残します">
              <input type="checkbox" checked={record} onChange={(e) => toggle(e.target.checked)} />
              作業ログ<span>にも記録</span>
            </label>
          )}
          {!tool.transfer && (
            <a href={tool.href} target="_blank" rel="noopener noreferrer" aria-label="別タブで開く">
              <span>別タブで開く</span>
              <ArrowUpRight size={16} />
            </a>
          )}
        </div>
      </header>
      <div className="companion-frame">
        <iframe
          key={attempt}
          title={tool.title}
          ref={child}
          src={tool.src}
          referrerPolicy="no-referrer"
          onLoad={ready}
          onError={() => report('error')}
        />
        {state !== 'ready' && (
          <div className="loading-tool" role="status">
            {state === 'loading' ? (
              '開いています…'
            ) : (
              <>
                <p>アプリを開けませんでした。接続を確認して、もう一度お試しください。</p>
                <button
                  onClick={() => {
                    report('loading')
                    retry(attempt + 1)
                  }}
                >
                  <RotateCcw size={16} />
                  再読み込み
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  )
}
