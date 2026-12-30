import { safeURL } from './data.js'
const research =
  /研究|ゼミ|論文|原稿|執筆|打合|打ち合|発表|査読|締め?切|〆切|提出|学会|スライド|リハーサル|遠隔実験|実験|ミーティング|進捗|卒論|修論|講演|ポスター|研究室|実演|卒研|口頭|輪講|輪読|\b(?:meeting|submission|paper|seminar|deadline|conference|rehearsal|talk|presentation|poster|review|camera.?ready|CHI|WISS|HCI|UIST|IUI|MTG)\b/i
export function fromEvent(event, all = false) {
  const { title, day, time = '', key, url = '' } = event
  if (!title || (!all && !research.test(title))) return null
  const deadline = /締め?切|〆|提出|締日|deadline|due by|submission/i.test(title)
  const prep = /発表|プレゼン|講演|リハーサル|presentation|rehearsal|talk/i.test(title)
  return {
    title: deadline ? '提出物を確認　' + title : prep ? '通し練習　' + title : '準備する　' + title,
    kind: 'calendar',
    due: day,
    until: day,
    origin: key || day + title + time,
    minutes: deadline ? 15 : prep ? 30 : 10,
    why: (deadline ? '締切' : '予定') + (time ? ' ' + time : ''),
    evidence: title + '　' + day + ' ' + time,
    url: safeURL(url),
  }
}
