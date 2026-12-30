import { useState, useEffect } from 'react'
import { Dialog, Field } from './ui'
import { dateText, uid } from './data.js'
import { validDay } from './intake.js'
import { mac } from './library.js'
import { stamp } from './live.js'
import { arrangeWork, changeSession, clockAt, schedulingRows, workWindow } from './planner.js'

export function useDaySchedule(s, day) {
  const [result, received] = useState(null)
  const cloud = s.b.cloud
  const calendar = cloud.data?.sources?.calendar
  const date = calendar?.active && calendar.hasHours && validDay(day) ? day : ''
  const last = calendar?.lastGood
  useEffect(() => {
    if (!date) return
    let live = true
    mac('availability/' + date).then(
      ({ periods }) => {
        if (live) received({ date, last, periods })
      },
      () => {
        if (live) received({ date, last, failed: true })
      },
    )
    return () => {
      live = false
    }
  }, [date, last])
  const checked = date && result?.date === date && result.last === last ? result : null
  const checking = !!date && !checked
  const linked = Array.isArray(checked?.periods)
  const partial = cloud.problem || calendar?.limited || calendar?.error
  const message = checking
    ? 'Google カレンダーと照合中…'
    : linked
      ? '研究予定とメインカレンダー（' +
        stamp(last) +
        ' 取得' +
        (partial ? '・一部未確認' : '') +
        '）を照合。'
      : '研究予定のみを照合。' +
        (checked?.failed
          ? 'メインカレンダーと照合できません。'
          : date
            ? 'メインカレンダーの取得期間外です。'
            : calendar?.active
              ? 'メインカレンダーは次回の取得後に使えます。'
              : '')
  return { rows: schedulingRows(s.dates, day, checked?.periods), checking, message }
}

function WindowPreview({ plan, select }) {
  const missing = plan.entries.filter((x) => x.reason).length
  const busy = plan.timeline.filter((x) => x.occupied)
  const all = plan.entries.every((x) => x.checked)
  return (
    <div className="work-preview">
      <div className="between">
        <strong role="status">
          作業 {plan.total}分{!!missing && <span>　入らない作業 {missing}件</span>}
        </strong>
        <button
          type="button"
          className="text-skip"
          onClick={() => select(new Set(all ? plan.entries.map((x) => x.key) : []))}
        >
          {all ? 'すべて外す' : 'すべて選ぶ'}
        </button>
      </div>
      <div className="work-strip" aria-hidden="true">
        {plan.timeline.map((x) => (
          <i
            key={x.start}
            className={x.occupied ? 'occupied' : ''}
            title={clockAt(x.start) + '–' + clockAt(x.end) + '　' + x.label}
            style={{
              left: ((x.start - plan.from) * 100) / (plan.to - plan.from) + '%',
              width: ((x.end - x.start) * 100) / (plan.to - plan.from) + '%',
            }}
          />
        ))}
      </div>
      <div className="work-ruler">
        <time>{clockAt(plan.from)}</time>
        <small>
          {busy.length
            ? '予定あり　' + busy.map((x) => clockAt(x.start) + '–' + clockAt(x.end)).join('、')
            : '時間指定の予定なし'}
        </small>
        <time>{clockAt(plan.to)}</time>
      </div>
    </div>
  )
}

export function WorkPlanner({ s, work, day, close, saved }) {
  const [range, setRange] = useState(() => workWindow(day))
  const [skipped, skip] = useState(new Set())
  const [custom, setCustom] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [notice, setNotice] = useState('')
  const projects = new Map(s.d.projects.map((p) => [p.id, p.short || p.title]))
  const { rows, checking, message } = useDaySchedule(s, range.day)
  const plan = arrangeWork(rows, work, { ...range, skipped }, now)
  const count = plan.slots?.length || 0
  const toggle = (key) => {
    const next = new Set(skipped)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    skip(next)
    setNotice('')
  }
  function update(key, value) {
    const current = new Date()
    if (key === 'start' || key === 'end') setCustom(true)
    const defaults = key === 'day' && validDay(value) && !custom ? workWindow(value, current) : null
    setRange({
      ...range,
      ...(defaults ? { start: defaults.start, end: defaults.end } : {}),
      [key]: value,
    })
    setNow(current)
    setNotice('')
  }
  function submit() {
    const current = new Date()
    if (checking) return
    const checked = arrangeWork(rows, work, { ...range, skipped }, current)
    if (!count || JSON.stringify(plan.slots) !== JSON.stringify(checked.slots)) {
      setNow(current)
      setNotice('時刻が変わったため予定を組み直しました。時間帯をご確認ください。')
      return
    }
    const slots = plan.slots.map(({ pid, value }) => ({ pid, value: { ...value, id: uid() } }))
    s.set((prev) => slots.reduce((data, { pid, value }) => changeSession(data, pid, value), prev))
    close()
    saved(range.day, 'slot/' + slots[0].pid + '/' + slots[0].value.id)
    s.notify(dateText(range.day) + ' に' + count + '件の作業枠を保存しました')
  }
  return (
    <Dialog
      title="作業の予定を組む"
      close={close}
      submit={submit}
      disabled={!count || checking}
      save={count ? count + '件を予定に入れる' : '予定に入れる'}
    >
      <div className="work-window">
        <Field label="作業日">
          <input
            data-focus
            type="date"
            min={s.b.today}
            required
            value={range.day}
            onChange={(e) => update('day', e.target.value)}
          />
        </Field>
        {['start', 'end'].map((k) => (
          <Field key={k} label={k === 'start' ? '開始' : '終了'}>
            <input type="time" required value={range[k]} onChange={(e) => update(k, e.target.value)} />
          </Field>
        ))}
        <Field label="間の休憩">
          <select value={range.gap} onChange={(e) => update('gap', Number(e.target.value))}>
            {[0, 5, 10, 15].map((v) => (
              <option key={v} value={v}>
                {v ? v + '分' : 'なし'}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {notice && (
        <small role="alert" className="red">
          {notice}
        </small>
      )}
      {plan.error ? (
        <p className="red" role="status">
          {plan.error}
        </p>
      ) : (
        <>
          <WindowPreview plan={plan} select={skip} />
          <div className="work-selections">
            {plan.entries.map((x) => (
              <label key={x.key} data-excluded={!x.checked}>
                <input
                  type="checkbox"
                  checked={x.checked}
                  aria-label={x.item.title}
                  onChange={() => toggle(x.key)}
                />
                <span>
                  <strong>{x.item.title}</strong>
                  <small>
                    {[
                      projects.get(x.item.pid),
                      x.suggested ? '確認候補' : 'タスク',
                      x.minutes + '分',
                      x.item.due &&
                        Number(x.item.due.slice(5, 7)) + '/' + Number(x.item.due.slice(8)) + 'まで',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {x.start ? (
                  <time>
                    {x.start}–{x.end}
                  </time>
                ) : (
                  <small className={x.reason ? 'work-miss' : ''}>{x.reason || '対象外'}</small>
                )}
              </label>
            ))}
          </div>
        </>
      )}
      <small className="work-caption" role="status">
        {message}日本時間・終日を除く。作業枠だけをこのブラウザに保存します。候補・締切・Google
        カレンダーは変更しません。
      </small>
    </Dialog>
  )
}
