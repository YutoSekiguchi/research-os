import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Btn, Dialog } from './ui'
import { dateText, localDay } from './data'
import { deferOptions, deferLimit, validDay } from './intake'

export function DeferButton({ s, item }) {
  const max = deferLimit(s.d, item, s.b.today)
  if (max && max <= s.b.today) return null
  return (
    <button title="もう一度表示する日を選ぶ" onClick={() => s.show({ type: 'defer', item })}>
      あとで
    </button>
  )
}
export function DeferDialog({ s, item, close }) {
  const current = s.items.find((x) => x.key === item.key)
  const { min, max, choices } = deferOptions(s.d, current || item, s.b.today, s.dates)
  const [date, select] = useState('')
  function apply(day) {
    if (!current || !validDay(day) || day <= localDay() || (max && day > max)) return
    s.act(current, 'later', day)
    close()
  }
  const active = current && (!max || max >= min)
  return (
    <Dialog close={close} title="もう一度表示する日">
      <div className="defer-panel">
        <b>{current?.title || item.title}</b>
        {active ? (
          <>
            <small>
              {max
                ? '期限や作業枠に間に合うよう、' + dateText(max) + 'まで選べます。'
                : '指定した日に「今日の作業」に戻ります。'}
            </small>
            <div className="defer-options">
              {choices.map(([day, label]) => (
                <button key={day} onClick={() => apply(day)}>
                  {label}
                  <time dateTime={day}>{dateText(day)}</time>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
            <div className="defer-date">
              <label>
                日付を指定
                <input
                  value={date}
                  type="date"
                  min={min}
                  max={max || undefined}
                  onChange={(e) => select(e.target.value)}
                />
              </label>
              <Btn
                variant="primary"
                disabled={!validDay(date) || date < min || !!(max && date > max)}
                onClick={() => apply(date)}
              >
                この日に表示
              </Btn>
            </div>
            <small>元の予定や締切は変わりません。保留した候補はいつでも戻せます。</small>
          </>
        ) : (
          <p role="status">予定や候補が更新されました。現在の内容を確認してください。</p>
        )}
      </div>
    </Dialog>
  )
}
