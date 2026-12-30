// The editable destination can also contain notes, journals and other projects.
// Build a compact caption without changing the record or inferring publication.
const meeting =
  /学会|研究会|大会|国際会議|シンポジウム|ワークショップ|カンファレンス|インタラクション|\b(?:conference|symposium|workshop|congress|meeting)\b/i
const other =
  /論文誌|学会誌|紀要|雑誌|打ち?合わ?せ|メモ|文献紹介|未定|検討中|\b(?:journal|transactions|tbd|lms)\b/i
const withEdition =
  /^(?:(?:acm|ieee)\s+)?[a-z][a-z0-9+&-]{1,15}(?:\s+asia)?\s*['’]?\d{2,4}(?:・\d{2,4})*$/i
const acronym = /^(?:(?:ACM|IEEE)\s+)?[A-Z][A-Z+&-]{1,15}$/
const shortName = /^(?:chi|hci|uist|iui|wiss|hcii|cscw|ubicomp|dis|hai|hri|siggraph)$/i

export function conferenceLabel(venue) {
  if (typeof venue !== 'string' || !venue.trim()) return ''
  const entries = venue.normalize('NFKC').split(/\s*(?:[·•|/、,;\n]|・(?!\s*\d))\s*/u)
  const names = new Map()
  for (const raw of entries) {
    const name = raw
      .trim()
      .replace(/・\s*\d+番.*$/u, '')
      .replace(/\s*([・'’])\s*(?=\d)/gu, '$1')
      .replace(/\s+/g, ' ')
    if (!name || other.test(name)) continue
    if (![meeting, withEdition, acronym, shortName].some((pattern) => pattern.test(name))) continue
    const [, title, editions] = name.toLowerCase().match(/^(.+?)(?:\s*['’]?(\d{2,4}(?:・\d{2,4})*))?$/u)
    if (!names.has(title)) names.set(title, new Set())
    if (editions) for (const n of editions.split('・')) names.get(title).add(n)
  }
  return Array.from(names, ([title, years]) =>
    years.size ? title + ' ' + [...years].join('・') : title,
  ).join(' · ')
}
