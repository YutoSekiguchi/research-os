import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Files,
  FolderOpen,
  NotebookPen,
} from 'lucide-react'
import { Btn, ToolLink } from './ui'
import { clock, dateText, countdown } from './data'
import { meetingKit, meetingSeries, resumeReading } from './preparation'
import { meetingKey } from './writing.js'
import { recentWriting } from './writing'
import { PresentationActions, Ref } from './ResearchView'
import { VenueLabel } from './VenueLabel'
import './preparation.css'

function ParticipantList({ kit, choose, paint }) {
  const { projects, p } = kit
  if (projects.length === 1) return null
  return (
    <div className="prep-people">
      <div role="group" aria-label="準備する研究">
        {projects.map((x, i) => (
          <button key={x.id} aria-pressed={x.id === p.id} title={x.title} onClick={() => choose(x.id)}>
            <i aria-hidden="true" style={{ background: paint(x, i)[1] }} />
            <span>{x.short || x.title}</span>
            <small>{x.role}</small>
            {p.id === x.id ? <Check size={14} /> : <ChevronRight size={13} />}
          </button>
        ))}
      </div>
      <select aria-label="準備する研究" value={p.id} onChange={(e) => choose(e.target.value)}>
        {projects.map((x) => (
          <option key={x.id} value={x.id}>
            {[x.role, x.short || x.title].filter(Boolean).join('　')}
          </option>
        ))}
      </select>
    </div>
  )
}

function eventDate(event) {
  const time = event.time || (event.endDay > event.day ? '〜' + dateText(event.endDay) : '')
  return [dateText(event.day), time].filter(Boolean).join('　')
}
export function Preparation({ s, first, now, paint }) {
  if (!first) return null
  const { anchor, event, rows } = meetingSeries(s.dates, first, s.b.today, now, s.preparation)
  const kit = meetingKit(s, event, s.preparation)
  if (!kit) return null
  const { key, projects, p, deck, talk, last, pick, file, draft, previous } = kit
  const toEvent = () => s.calendar(event.day, '', event.id)
  const choose = (pid) => s.setPreparation({ anchor, key, pid })
  const meeting = () => s.bench(p.id, { ...kit.request, fromHome: true })
  const team = projects.length > 1
  const fileLabel =
    file?.source === 'drive' ? 'Driveの資料' : file?.source === 'slack' ? 'Slackの資料' : '関連資料'
  const date = event.day < s.b.today ? '開催中' : countdown(event.day)
  return (
    <section className="prep" aria-label="次の予定の準備">
      <div className={'prep-sheet' + (team ? ' shared' : '')}>
        <header>
          {rows.length > 1 ? (
            <label className="prep-when">
              <CalendarDays size={16} />
              <time dateTime={event.day}>{eventDate(event)}</time>
              <ChevronDown size={14} />
              <span>{date}</span>
              <select
                aria-label="準備する日程"
                value={key}
                onChange={(e) => s.setPreparation({ anchor, key: e.target.value, pid: p.id })}
              >
                {rows.map((x) => (
                  <option key={x.id} value={meetingKey(x)}>
                    {eventDate(x)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <button className="prep-when" onClick={toEvent}>
              <CalendarDays size={16} />
              <time dateTime={event.day}>{eventDate(event)}</time>
              <span>{date}</span>
            </button>
          )}
          <h2>
            <button className="prep-event" onClick={toEvent}>
              {event.title} <ChevronRight size={16} />
            </button>
          </h2>
          {team && (
            <button className="prep-count" onClick={toEvent}>
              {projects.length}研究
            </button>
          )}
        </header>
        <ParticipantList kit={kit} choose={choose} paint={paint} />
        <div
          className={'prep-focus' + (deck ? ' next-talk' : '')}
          style={{ '--ink': paint(p, s.d.projects.indexOf(p))[1] }}
        >
          {deck?.v.cover ? (
            <button
              className="prep-cover"
              onClick={() => s.view(deck.slides.id, 1, deck.v.id)}
              title={deck.slides.name + 'を開く'}
            >
              <img src={deck.v.cover} alt={deck.slides.name} />
            </button>
          ) : (
            <button
              className="prep-folder"
              onClick={() => s.visit(p.id, 'files')}
              aria-label={'研究資料を開く　' + p.title}
            >
              <FolderOpen size={46} strokeWidth={1.2} />
              <span>研究資料</span>
            </button>
          )}
          <div className="prep-main">
            <div className="prep-caption" aria-live="polite" aria-atomic="true">
              <button className="prep-project" onClick={() => s.visit(p.id)}>
                {p.title}
                <ChevronRight size={15} />
              </button>
              <div className="prep-note">
                {talk && talk.date > event.day ? (
                  <button
                    onClick={() =>
                      kit.performance
                        ? s.calendar(talk.date, p.id, kit.performance.id)
                        : s.visit(p.id, 'timeline')
                    }
                    title={talk.detail}
                  >
                    {dateText(talk.date)}　{talk.label}
                    <ChevronRight size={13} />
                  </button>
                ) : (
                  <VenueLabel venue={p.venue} fallback={p.role || p.phase} />
                )}
                {last && (
                  <button className="talk-last" onClick={() => s.visit(p.id, 'log')}>
                    前回 {clock(last.seconds)} ・ {last.spoken}/{last.slides}枚<ChevronRight size={13} />
                  </button>
                )}
              </div>
            </div>
            <div className="prep-tools">
              {deck ? (
                <PresentationActions
                  s={s}
                  p={p}
                  material={deck}
                  practice={talk?.practice}
                  className="prep-deck"
                />
              ) : (
                <>
                  {pick && (
                    <Ref
                      s={s}
                      item={
                        talk?.refs?.some((r) => r.id === pick.id) ? { ...pick, label: '発表情報' } : pick
                      }
                    />
                  )}
                  {file && (
                    <ToolLink
                      className="btn small prep-file"
                      aria-label={fileLabel + '　' + file.title}
                      title={file.title}
                      href={file.url}
                    >
                      <Files size={15} />
                      <span>{file.title}</span>
                      <span className="prep-short">{fileLabel}</span>
                      <ArrowUpRight size={13} />
                    </ToolLink>
                  )}
                  {!file && !pick && (
                    <Btn variant="small" icon={Files} onClick={() => s.visit(p.id, 'files')}>
                      資料を見る
                    </Btn>
                  )}
                </>
              )}
              <Btn variant="small" icon={NotebookPen} className="prep-memo" onClick={meeting}>
                {draft ? 'メモの続き' : '会議メモ'}
              </Btn>
            </div>
          </div>
        </div>
        {previous && (
          <details className="prep-previous" key={p.id}>
            <summary>{dateText(previous.row.day)}に決めたこと</summary>
            <p>{previous.decisions}</p>
          </details>
        )}
      </div>
    </section>
  )
}

export function ContinueHere({ s }) {
  const last = recentWriting(s.d.projects)[0]
  const reading = resumeReading(s.records, s.d.reading).slice(0, last ? 1 : 2)
  if (!last && !reading.length) return null
  return (
    <section className="prep-continue" aria-label="前回の続き">
      <span>続きから</span>
      {last && (
        <button
          className="last-draft"
          onClick={() => s.bench(last.p.id, { docId: last.doc.id, fromHome: true })}
        >
          <NotebookPen size={16} />
          <b>{last.doc.title || '無題'}</b>
          <small>{last.p.short || last.p.title}</small>
          <ChevronRight size={14} />
        </button>
      )}
      {reading.map(({ r, v, item }) => (
        <button
          key={r.id}
          title={r.name}
          className="last-reading"
          onClick={() => s.view(r.id, item.page, v.id)}
        >
          <BookOpen size={16} />
          <b>{r.name}</b>
          <small>
            {v.id !== r.versions[0].id && '旧版　'}p. {item.page}
          </small>
          <ChevronRight size={14} />
        </button>
      ))}
    </section>
  )
}
