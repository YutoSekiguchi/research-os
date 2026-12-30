import ICAL from 'ical.js'
import { localDay, safeURL } from './data.js'
import { plain } from './intake.js'
export { fromEvent } from './event.js'
const pad = (n) => String(n).padStart(2, '0')
function when(t, tz) {
  const zid = tz || t.zone?.tzid
  let d
  if (t.isDate) return { day: [t.year, pad(t.month), pad(t.day)].join('-'), time: '' }
  if (zid && zid !== 'floating' && zid !== 'local' && zid !== 'UTC' && zid !== 'Z') {
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: zid,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
      const target = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute)
      let current = target
      for (let i = 0; i < 2; i++) {
        const p = Object.fromEntries(fmt.formatToParts(new Date(current)).map((x) => [x.type, x.value]))
        current += target - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute)
      }
      d = new Date(current)
    } catch {}
  }
  if (!d) d = t.toJSDate()
  return { day: localDay(0, d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) }
}
export function calendarEvents(source, now = new Date()) {
  const root = new ICAL.Component(ICAL.parse(source))
  if (root.name !== 'vcalendar') throw Error('カレンダーの形式を確認してください。')
  const start = localDay(0, now),
    end = localDay(100, now)
  const output = [],
    overrides = new Map(),
    events = []
  const children = root.getAllSubcomponents('vevent')
  if (children.length > 8000) throw Error('予定が8,000件を超えています。期間を分けてください。')
  for (const component of children) {
    if (!component.hasProperty('dtstart') && !component.hasProperty('recurrence-id')) continue
    const event = new ICAL.Event(component, { exceptions: [] })
    const recurrence = component.getFirstPropertyValue('recurrence-id')
    if (recurrence) overrides.set(event.uid + '@' + recurrence.toString(), event)
    else events.push(event)
  }
  let budget = 50000
  function add(event, at) {
    const c = event.component
    if (!at || String(c.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return
    const title = plain(event.summary)
    const { day, time } = when(at, c.getFirstProperty('dtstart')?.getParameter('tzid'))
    if (!title || day < start || day > end) return
    output.push({
      title,
      day,
      time,
      key: (event.uid || title) + '@' + day + time,
      url: safeURL(c.getFirstPropertyValue('url')),
    })
  }
  for (const event of events) {
    if (output.length > 750 || budget <= 0) break
    if (!event.isRecurring()) {
      add(event, event.startDate)
      continue
    }
    const freq = event.component.getFirstPropertyValue('rrule')?.freq
    if (['SECONDLY', 'MINUTELY', 'HOURLY'].includes(freq)) continue
    const it = event.iterator()
    for (let j = 0; j < 6000 && budget-- > 0; j++) {
      const at = it.next()
      if (!at || at.toString().slice(0, 10) > end) break
      if (!overrides.has(event.uid + '@' + at.toString())) add(event, at)
      if (output.length >= 750) break
    }
  }
  for (const other of overrides.values()) add(other, other.startDate)
  return output.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time)).slice(0, 750)
}
