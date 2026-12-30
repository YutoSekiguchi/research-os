import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileUp } from 'lucide-react'

// A drop invokes exactly the same handler as the file picker. Only the topmost
// dialog (or the visible page) can receive a file. Never guess between CSV uses.
export const receivers = new WeakMap()

function available() {
  const active = [...document.querySelectorAll('dialog[open]')].at(-1)
  return [...(active || document).querySelectorAll('input[type=file][data-receive]')].filter(
    (el) =>
      !el.disabled &&
      !el.closest('form[inert]') &&
      (el.closest('dialog') || undefined) === active &&
      receivers.has(el),
  )
}
function permits(input, files) {
  const endings = input.accept
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
  return (
    (input.multiple || files.length === 1) &&
    files.every((f) =>
      endings.some((s) => (s[0] === '.' ? f.name.toLowerCase().endsWith(s) : f.type === s)),
    )
  )
}
function describe(input) {
  return (
    input.dataset.receive +
    '　' +
    input.accept
      .split(',')
      .map((t) => t.replace(/^\./, '').toUpperCase())
      .join(' / ')
  )
}
export default function FileLanding({ DialogBox, Action }) {
  const [over, setOver] = useState(null)
  const [offer, setOffer] = useState(null)
  useEffect(() => {
    let clear
    const files = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
    const reset = () => {
      clearTimeout(clear)
      setOver(null)
    }
    const enter = (e) => {
      if (!files(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      clearTimeout(clear)
      clear = setTimeout(reset, 1100)
      setOver(
        (prev) =>
          prev || {
            targets: available(),
            root: [...document.querySelectorAll('dialog[open]')].at(-1) || document.body,
          },
      )
    }
    const leave = (e) => {
      if (!e.relatedTarget) reset()
    }
    const drop = (e) => {
      if (!files(e)) return
      e.preventDefault()
      reset()
      if (e.researchHandled) return
      const list = [...e.dataTransfer.files]
      const dest = e.target?.closest?.('[data-destination]')?.dataset
      const target = dest?.destination,
        collection = dest?.collection
      if (!list.length) return
      const targets = available()
      const choices = targets.filter((t) => permits(t, list))
      if (choices.length === 1) receivers.get(choices[0])(list, target, collection)
      else setOffer({ files: list, choices, targets, target, collection })
    }
    const eventMap = {
      dragover: enter,
      dragenter: enter,
      drop,
      dragleave: leave,
      dragend: reset,
      blur: reset,
    }
    for (const [name, handler] of Object.entries(eventMap)) window.addEventListener(name, handler)
    return () => {
      clearTimeout(clear)
      for (const [name, handler] of Object.entries(eventMap)) window.removeEventListener(name, handler)
    }
  }, [])
  if (offer) {
    const { files, choices, targets } = offer
    return (
      <DialogBox
        title={choices.length ? '取り込み先を選択' : 'ここでは読み込めません'}
        close={() => setOffer(null)}
      >
        <p>
          {files[0].name}
          {files.length > 1 ? ' ほか' + (files.length - 1) + '件' : ''}
        </p>
        {choices.length ? (
          choices.map((node, i) => (
            <Action
              key={i}
              icon={FileUp}
              onClick={() => {
                setOffer(null)
                if (node.isConnected && !node.disabled)
                  receivers.get(node)?.(files, offer.target, offer.collection)
              }}
            >
              {node.dataset.receive}
            </Action>
          ))
        ) : (
          <div className="notice stack compact">
            {targets.length > 0 && (
              <p>
                {files.length > 1
                  ? '1ファイルずつ指定するか、複数選べる形式を確認してください。'
                  : 'ファイル形式を確認してください。'}
              </p>
            )}
            {targets.map((node, i) => (
              <p key={i}>{describe(node)}</p>
            ))}
            {!targets.length && <p>読み込みボタンのある画面を開き、もう一度ドロップしてください。</p>}
            <p>バックアップの復元は「データ管理」から行います。</p>
          </div>
        )}
        <Action onClick={() => setOffer(null)}>{choices.length ? 'キャンセル' : '戻る'}</Action>
      </DialogBox>
    )
  }
  if (!over || !over.root.isConnected) return null
  return createPortal(
    <div className="drop-hint">
      <div>
        <FileUp size={33} />
        <b>{over.targets.length ? 'ここにファイルをドロップ' : '読み込み画面でドロップできます'}</b>
        {over.targets.map((node, i) => (
          <small key={i}>{describe(node)}</small>
        ))}
        {!over.targets.length && <small>バックアップを復元するには「データ管理」を開きます。</small>}
      </div>
    </div>,
    over.root,
  )
}
