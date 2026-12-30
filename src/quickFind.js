// Keep text in this tab only. Weak keys let a replaced document or locked
// workspace (and its potentially very large index) leave memory.
const pagesFor = new WeakMap()
export const sections = ['研究', '資料', '予定', '作業', '連絡']
export const foldedQuery = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s‐‑‒–—_./\-・·]+/gu, '')
function queryToken(input) {
  const date = input.match(/^(?:(\d{4})[.\/年-])?(\d{1,2})[.\/月-](\d{1,2})日?$/)
  if (date && +date[2] >= 1 && +date[2] <= 12 && +date[3] >= 1 && +date[3] <= 31)
    return (date[1] || '') + date[2].padStart(2, '0') + date[3].padStart(2, '0')
  return foldedQuery(input)
}
const termsFor = (q) => [
  ...new Set(q.normalize('NFKC').trim().split(/\s+/).map(queryToken).filter(Boolean)),
]
const searchPages = (v, terms, required) => {
  let pages = pagesFor.get(v)
  if (!pages) {
    pages = v.pages.map((p, i) => [foldedQuery(p), foldedQuery(v.notes?.[i])])
    pagesFor.set(v, pages)
  }
  const found = new Set()
  let best = 0,
    page = 0,
    from = ''
  for (const [i, [body, notes]] of pages.entries()) {
    let score = 0,
      matchNote = false
    for (const term of terms) {
      const onPage = body.includes(term)
      if (!onPage && !notes.includes(term)) continue
      matchNote ||= !onPage
      found.add(term)
      score += required.includes(term) ? 4 : 1
    }
    if (score > best) {
      best = score
      page = i + 1
      from = matchNote ? '発表ノート' : '本文'
    }
    if (found.size === terms.length && best >= required.length * 4 + terms.length - required.length)
      break
  }
  if (!required.every((t) => found.has(t))) return null
  return { page, from }
}
export function quickFind(options, q, group = '') {
  const terms = termsFor(q)
  const joined = terms.join('')
  const counts = Object.fromEntries(sections.map((x) => [x, 0]))
  const list = []
  let total = 0
  for (const item of options) {
    let score = 0
    let match
    if (terms.length) {
      const name = foldedQuery(item.label)
      const context = foldedQuery(
        [item.type, item.context, item.group, item.text].filter(Boolean).join('|'),
      )
      const missing = terms.filter((t) => !name.includes(t) && !context.includes(t))
      if (missing.length && !item.version) continue
      if (item.version && (missing.length || !name.includes(joined))) {
        match = searchPages(item.version, terms, missing)
        if (!match) continue
      }
      score = name === joined ? 100 : name.startsWith(joined) ? 80 : name.includes(joined) ? 70 : 0
      score += terms.filter((t) => name.includes(t)).length * 12
      if (item.group === '研究' && item.type === '研究') score += 6
      if (match?.page) score += 5
      if (item.type === '作業机' && terms.includes('作業机')) score += 38
    }
    if (item.group && Object.hasOwn(counts, item.group)) counts[item.group]++
    total++
    if (!terms.length && !group && item.onlySearch) continue
    if (group && group !== item.group) continue
    const detail = [match?.page && 'p. ' + match.page + ' ' + match.from, item.context]
      .filter(Boolean)
      .join('　')
    list.push({ ...item, detail, page: match?.page || 1, score })
  }
  if (terms.length) list.sort((a, b) => b.score - a.score)
  return { total, counts, list }
}
