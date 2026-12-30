import { clock, uid } from './data.js'

export function targetFor(data, tool) {
  if (tool?.slug !== 'presentation-coach') return null
  const id = new URLSearchParams(new URL(tool.href).hash.slice(1)).get('deck')
  if (!id) return null
  const matches = data.projects.filter((p) => p.coach === id)
  return matches.length === 1 ? matches[0] : null
}

// Only a saved run of the requested presentation can enter the research log.
// Keep the timing summary without the recording, notes, transcript or slide titles.
export function addRehearsal(data, pid, entry, now = Date.now()) {
  const project = data.projects.find((p) => p.id === pid)
  if (
    !project?.coach ||
    entry?.type !== 'research-os:rehearsal' ||
    entry.deck !== project.coach ||
    typeof entry.id !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(entry.id) ||
    typeof entry.at !== 'string' ||
    !Number.isFinite(Date.parse(entry.at)) ||
    Math.abs(Date.parse(entry.at) - now) > 10 * 60 * 1000 ||
    ![entry.limit, entry.spoken, entry.slides, entry.seconds].every(Number.isSafeInteger) ||
    entry.limit < 1 ||
    entry.limit > 86400 ||
    entry.seconds < 1 ||
    entry.seconds > 86400 ||
    entry.slides < 1 ||
    entry.slides > 10000 ||
    entry.spoken < 0 ||
    entry.spoken > entry.slides ||
    data.notes.some((n) => n.rehearsal?.id === entry.id)
  )
    return data
  const { id, at, seconds, limit, spoken, slides, deck } = entry
  const complete = spoken === slides
  const title =
    '発表練習　' +
    clock(seconds) +
    ' / ' +
    clock(limit) +
    '　' +
    spoken +
    ' / ' +
    slides +
    '枚' +
    (complete ? '' : '（一部）') +
    (seconds > limit ? '　' + (seconds - limit) + '秒超過' : '')
  const note = { id: uid(), pid, at, title, rehearsal: { id, deck, limit, spoken, slides, seconds } }
  if (!data.timer) note.seconds = seconds
  return { ...data, notes: [note, ...data.notes] }
}
