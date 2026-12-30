import {
  Shortcuts,
  useFinder,
  FileBtn,
  Boundary,
  Workspace,
  Dialog,
  Btn,
  Tag,
  Link,
  Heading,
  Field,
  Section,
  Blank,
  Switches,
  SearchBox,
  Meter,
  useApp,
  form,
  required,
} from './ui'
import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  uid,
  localDay,
  dateText,
  daysLeft,
  countdown,
  clock,
  safeURL,
  download,
  csv,
  replaceBy,
  textOf,
} from './data'
import './app.css'
import {
  Sun,
  Sunrise,
  ListChecks,
  Flag,
  Hourglass,
  CalendarClock,
  Folder,
  Layers3,
  Check,
  CalendarDays,
  MessageSquareText,
  BookOpen,
  Plus,
  ArrowRight,
  ArrowLeft,
  Pencil,
  Trash2,
  Download,
  Star,
  CalendarPlus,
  NotebookPen,
  ChevronLeft,
  ChevronRight,
  Timer,
  Play,
  Pause,
  Square,
} from 'lucide-react'
import {
  phases,
  demo,
  empty,
  validate,
  upcoming,
  asCalendar,
  schedule,
  planImport,
  dossier,
  elapsed,
  flipTimer,
  writeSession,
  duration,
  logWeek,
} from './model.js'
const nav = [
  ['today', '今日', Sun],
  ['projects', '研究', Layers3],
  ['tasks', 'タスク', CalendarDays],
  ['review', '査読対応', MessageSquareText],
  ['notes', '作業ログ', BookOpen],
]
const guide = [
  [
    '研究を登録',
    '「研究を追加」で目標、締切、関連リンクを入力します。締切から逆算したタスクも作成できます。',
  ],
  [
    '今日の作業を決める',
    '期限が早い順に、同じ期限なら優先度・所要時間の順に表示します。丸を押して完了、タスク名で編集できます。',
  ],
  [
    '作業を中断するとき',
    '作業ログに次の一手を残すと「今日」から再開できます。研究を完了にすると今日の候補から外れます。',
  ],
  ['査読回答をまとめる', '指摘・回答・修正箇所を対応付けて記録し、CSVで書き出せます。'],
]
const privacy = 'リンク先を開く場合を除き、研究データを外部に送信しません。'
const states = ['未対応', '修正中', '確認待ち', '完了']
const labels = {
  projects: '研究',
  tasks: 'タスク',
  reviews: '査読コメント',
  notes: '作業ログ',
}
const dueBadge = (d) => (
  <Tag tone={!d ? 'gray' : daysLeft(d) < 0 ? 'red' : daysLeft(d) < 2 ? 'amber' : ''}>{countdown(d)}</Tag>
)
function FocusBar({ task, timer, set, stop }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (timer.start === null) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [timer])
  const secs = elapsed(timer, now)
  const paused = timer.start === null
  return (
    <div className="panel focusrow stack compact">
      <div className="between">
        <div className="grow">
          <div className="row">
            <Tag tone={paused ? 'gray' : secs > task.minutes * 60 ? 'amber' : 'green'}>
              {paused ? '一時停止中' : secs > task.minutes * 60 ? '目安を超過' : '計測中'}
            </Tag>
            <b className="timer-count">{clock(secs)}</b>
            <small>目安 {task.minutes}分</small>
          </div>
          <b>{task.title}</b>
        </div>
        <div className="row tight">
          <Btn
            icon={paused ? Play : Pause}
            onClick={() =>
              set((prev) => ({
                ...prev,
                timer: flipTimer(prev.timer),
              }))
            }
          >
            {paused ? '再開' : '一時停止'}
          </Btn>
          <Btn icon={Square} variant="primary" onClick={() => stop(false)}>
            止めて記録
          </Btn>
        </div>
      </div>
      <Meter value={secs} max={task.minutes * 60} label="目安に対する経過時間" />
      <small>計測中はこのページを閉じている時間も含めます。記録前に修正できます。</small>
    </div>
  )
}

function BatchTasks({ source, defaultProject, add, close }) {
  const { data: d } = useApp()
  const [text, setText] = useState(source),
    [pid, setPid] = useState(defaultProject || ''),
    [due, setDue] = useState('')
  let plan,
    error = ''
  try {
    plan = planImport(text, d.tasks, pid, due)
  } catch (e) {
    error = e.message
  }
  const count = plan?.rows.length || 0
  return (
    <Dialog
      title="タスクをまとめて追加"
      save={count ? count + '件を追加' : '追加'}
      disabled={!count}
      close={close}
      submit={(fd) => {
        if (!count) return
        const fresh = pid
          ? null
          : {
              id: uid(),
              title: required(fd.get('project')),
              due: '',
              phase: phases[0],
              goal: '',
              venue: '',
              links: [],
            }
        const next = plan.rows.map((t) => ({
          ...t,
          id: uid(),
          pid: fresh?.id || pid,
          done: false,
          star: false,
          minutes: Number(fd.get('minutes')),
        }))
        add(next, fresh)
      }}
    >
      {d.projects.length > 0 && (
        <Field label="追加する研究">
          <select aria-label="追加する研究" value={pid} onChange={(e) => setPid(e.target.value)}>
            {d.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
                {p.phase === '完了' ? '（完了）' : ''}
              </option>
            ))}
            <option value="">新しい研究を作成</option>
          </select>
        </Field>
      )}
      {!pid && (
        <Field label="新しい研究名">
          <input name="project" required placeholder="例　ペン入力の比較" />
        </Field>
      )}
      <Field
        label="作業リスト"
        hint="1行1件。Markdownならチェックリスト、箇条書き、通常の行の順に優先して取り込みます。"
      >
        <textarea
          name="body"
          rows={5}
          defaultValue={source}
          onChange={(e) => setText(e.target.value)}
          placeholder={'- [ ] 結果をまとめる\n- [ ] 図表を直す\n- [x] データの確認'}
        />
      </Field>
      <div className="grid2">
        <Field label="期限の既定値" hint="行末の（YYYY-MM-DD）を優先">
          <input name="due" type="date" defaultValue="" onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="各タスクの目安（分）">
          <input type="number" name="minutes" min="1" max="10080" defaultValue="30" required />
        </Field>
      </div>
      {error ? (
        <p role="alert" className="notice red">
          {error}
        </p>
      ) : (
        <div className="stack compact notice">
          <b role="status">
            {plan.mode} ・ 追加 {count}件 ・ 完了 {plan.completed}件 ・ 重複 {plan.duplicate}件
          </b>
          {plan.rows.slice(0, 6).map((t, i) => (
            <p key={i}>
              {t.title}　{t.due || '期限なし'}
            </p>
          ))}
          {count > 6 && <small>ほか{count - 6}件</small>}
          <small>チェック済みの行と、同じ研究・同名・同じ期限の未完了タスクは追加しません。</small>
        </div>
      )}
    </Dialog>
  )
}
function Activity({ items, render }) {
  const [offset, setOffset] = useState(0)
  const [date, setDate] = useState('')
  const [limit, setLimit] = useState(15)
  const { days, total, timed, seconds } = logWeek(items, offset)
  const peak = Math.max(1, ...days.map((t) => t.count))
  const subset = date
    ? items.filter((x) => localDay(0, new Date(x.at)) === date)
    : offset
      ? items.filter((x) => days.some((t) => localDay(0, new Date(x.at)) === t.day))
      : items
  function move(n) {
    setDate('')
    setLimit(15)
    setOffset(n)
  }
  return (
    <>
      <div className="workweek">
        <div className="week-overview">
          <div className="between">
            <h2>{offset ? dateText(days[0].day) + ' から' : '直近7日間'}</h2>
            <div className="row tight">
              <Btn
                icon={ChevronLeft}
                aria-label="ログを7日前へ"
                title="ログを7日前へ"
                variant="ghost icon"
                onClick={() => move(offset - 1)}
              />
              <Btn
                icon={ChevronRight}
                aria-label="ログを7日後へ"
                title="ログを7日後へ"
                variant="ghost icon"
                disabled={!offset}
                onClick={() => move(offset + 1)}
              />
            </div>
          </div>
          <div className="row">
            <div>
              <small>
                <BookOpen size={14} /> 記録
              </small>
              <b>{total}件</b>
            </div>
            <div>
              <small>
                <Timer size={14} /> 計測時間
              </small>
              <b>{timed ? duration(seconds) : '計測なし'}</b>
            </div>
          </div>
        </div>
        <div className="day-bars" aria-label="日ごとの記録数" role="group">
          {days.map((t) => (
            <button
              key={t.day}
              aria-label={dateText(t.day) + 'の記録 ' + t.count + '件'}
              title={dateText(t.day) + ' ・ ' + t.count + '件'}
              aria-pressed={date === t.day}
              onClick={() => {
                setDate(date === t.day ? '' : t.day)
                setLimit(15)
              }}
            >
              <span>{t.count || '–'}</span>
              <span className="log-bar">
                <i style={{ height: (t.count / peak) * 100 + '%' }} />
              </span>
              <small>
                {Number(t.day.slice(5, 7))}/{Number(t.day.slice(-2))}
              </small>
            </button>
          ))}
        </div>
      </div>
      <div className="between">
        <h2>
          {date ? dateText(date) : offset ? 'この7日間の記録' : 'すべての記録'}{' '}
          <small>{subset.length}件</small>
        </h2>
        {(date || offset !== 0) && (
          <Btn variant="small" onClick={() => move(0)}>
            全期間に戻す
          </Btn>
        )}
      </div>
      {subset.length ? (
        render(subset.slice(0, limit))
      ) : (
        <p className="muted">この条件の記録はありません。</p>
      )}
      {subset.length > limit && (
        <Btn variant="soft block" onClick={() => setLimit(limit + 20)}>
          さらに表示（残り{subset.length - limit}件）
        </Btn>
      )}
    </>
  )
}
function App() {
  const { page, go, data: d, set, notify } = useApp(),
    [filter, setFilter] = useState(''),
    [detail, setDetail] = useState(''),
    [query, setQuery] = useState(''),
    [show, setShow] = useState('open'),
    [modal, setModal] = useState(null),
    [day, setDay] = useState(''),
    [week, setWeek] = useState(0),
    [plan, setPlan] = useState(false),
    [phase, setPhase] = useState('着想'),
    [due, setDue] = useState('')
  const project = (id) => d.projects.find((p) => p.id === id)
  const selected = project(detail)
  const active = d.projects.filter((p) => p.phase !== '完了')
  const [shown, setShown] = useState(6)
  const colors = ['#129379', '#407cc3', '#c46a32', '#8f58c2', '#ba4778', '#247e88']
  const markers = new Map(d.projects.map((p, i) => [p.id, colors[i % colors.length]]))
  const marker = (id) => ({ '--project': markers.get(id) || 'var(--accent)' })
  const [batch, setBatch] = useState(null)
  const loadTasks = (dropOnly = false) => (
    <FileBtn
      accept=".md,.txt,.markdown"
      dropOnly={dropOnly}
      onFile={async (f) => {
        const body = (await textOf(f, 1)).trim()
        if (!body || body.length > 100000)
          throw Error('10万字以内のテキストやMarkdownのリストを指定してください。')
        setBatch(body)
      }}
    >
      作業リストを開く
    </FileBtn>
  )
  const [budget, setBudget] = useState(0)
  const [reviewTime, setReviewTime] = useState(null)
  const focus = d.tasks.find((t) => t.id === d.timer?.task)
  function startTime(t) {
    if (d.timer) return
    set({
      ...d,
      timer: {
        task: t.id,
        start: Date.now(),
        elapsed: 0,
      },
    })
    window.scrollTo({
      top: 0,
    })
  }
  function stopTime(done) {
    if (!d.timer) return
    const frozen = d.timer.start === null ? d.timer : flipTimer(d.timer)
    if (frozen !== d.timer)
      set({
        ...d,
        timer: frozen,
      })
    setReviewTime({
      task: frozen.task,
      seconds: Math.round(frozen.elapsed),
      done,
    })
  }
  const pending = upcoming(d),
    fits = pending.filter((t) => !budget || t.minutes <= budget),
    next = fits[0]
  const resume = next && d.notes.find((x) => x.pid === next.pid)
  const left = d.reviews.filter((r) => r.state !== '完了')
  useEffect(() => {
    setFilter('')
    if (page !== 'projects') setDetail('')
    setQuery('')
    setShow('open')
    setDay('')
    setWeek(0)
  }, [page])
  useEffect(() => {
    if (detail && !selected) setDetail('')
    if (filter && !d.projects.some((x) => x.id === filter)) setFilter('')
  }, [d.projects, filter, detail, selected])
  function open(k, row = {}, pid = '') {
    if (!d.projects.length && k !== 'projects') {
      notify('まず研究を1つ登録しましょう')
      k = 'projects'
    }
    setPlan(false)
    setDue(row.due || '')
    setPhase(row.phase || phases[0])
    setModal({
      k,
      row: {
        pid: pid || detail || filter || active[0]?.id || d.projects[0]?.id,
        ...row,
      },
    })
  }
  const { k, row } = modal || {}
  function remove() {
    if (
      !confirm(
        k === 'projects' ? '関連タスク・査読対応・作業ログも削除しますか？' : 'この記録を削除しますか？',
      )
    )
      return
    const data = {
      ...d,
      [k]: d[k].filter((r) => r.id !== row.id),
    }
    if (k === 'projects')
      for (const key of ['tasks', 'reviews', 'notes'])
        data[key] = data[key].filter((r) => r.pid !== row.id)
    if (data.timer && !data.tasks.some((t) => t.id === data.timer.task)) data.timer = null
    set(data)
    setModal(null)
    notify('削除しました。上部の矢印から元に戻せます')
  }
  const submit = (fd) => {
    const fields = form(fd)
    const obj = {
      ...row,
      ...fields,
      id: row.id || uid(),
      title: required(fields.title),
    }
    if (k === 'projects') {
      delete obj.pid
      obj.links = fields.links
        .split('\n')
        .filter((x) => x.trim())
        .map((s) => {
          const parts = s.split('|')
          const url = safeURL(parts.pop().trim())
          if (!url) throw Error('関連リンクには http または https のURLを指定してください。')
          return {
            label: parts.join('|').trim() || new URL(url).hostname,
            url,
          }
        })
    }
    if (k === 'tasks')
      Object.assign(obj, {
        minutes: Number(fields.minutes),
        star: fd.has('star'),
        done: fd.has('done'),
      })
    if (k === 'tasks' && row.id && row.id === focus?.id && obj.done)
      throw Error('時間を計測中です。「止めて記録」から完了にしてください。')
    if (k === 'notes') {
      obj.at = row.at || new Date().toISOString()
      if (row.title !== obj.title) delete obj.fromTask
    }
    const data = {
      ...d,
      [k]: replaceBy(d[k], obj),
    }
    if (k === 'tasks' && obj.done !== !!row.done) {
      data.notes = obj.done
        ? [
            {
              id: uid(),
              pid: obj.pid,
              at: new Date().toISOString(),
              title: '完了　' + obj.title,
              fromTask: obj.id,
            },
            ...d.notes,
          ]
        : d.notes.filter((n) => n.fromTask !== obj.id)
    }
    if (k === 'projects' && plan) {
      const gen = schedule(obj.due, obj.phase)
        .filter((t) => !data.tasks.some((v) => v.pid === obj.id && v.title === t.title))
        .map((t) => ({
          ...t,
          pid: obj.id,
        }))
      data.tasks = [...gen, ...d.tasks]
    }
    if (k === 'notes' && fields.nextTask) {
      const task = {
        id: uid(),
        title: fields.nextTask,
        pid: obj.pid,
        due: fields.nextDue || localDay(1),
        minutes: 30,
        done: false,
        star: true,
      }
      data.tasks = [task, ...data.tasks]
      delete obj.nextTask
      delete obj.nextDue
    }
    set(data)
    setModal(null)
    notify(labels[k] + 'を保存しました')
    if (k === 'tasks' && page === 'today') {
      setBudget(0)
      setDay('')
      setWeek(0)
    }
    if (k === 'projects' && page === 'projects') setDetail(obj.id)
    if (k !== 'projects' && filter && obj.pid !== filter) setFilter('')
    if (k === 'tasks' && show === 'done' && !obj.done) setShow('open')
  }
  const done = (t) => {
    if (focus?.id === t.id) return stopTime(true)
    const note = {
      id: uid(),
      pid: t.pid,
      at: new Date().toISOString(),
      title: '完了　' + t.title,
      fromTask: t.id,
    }
    set({
      ...d,
      tasks: replaceBy(d.tasks, {
        ...t,
        done: !t.done,
      }),
      notes: t.done ? d.notes.filter((n) => n.fromTask !== t.id) : [note, ...d.notes],
    })
    notify(t.done ? '未完了に戻しました' : '完了にしました')
  }
  function task(t) {
    return (
      <div className="row nowrap taskrow" key={t.id} style={marker(t.pid)}>
        <button
          className={'task-check ' + (t.done ? 'done' : '')}
          aria-label={t.title + (t.done ? 'を未完了に戻す' : 'を完了')}
          onClick={() => done(t)}
        >
          {t.done && <Check size={15} />}
        </button>
        <div className="grow">
          <button className="task-name" onClick={() => open('tasks', t)}>
            {t.star && <Star size={14} className="amber" fill="currentColor" />} {t.title}
          </button>
          <small className="task-byline">
            <span>
              <i className="p-dot" />
              {project(t.pid)?.title}
            </span>
            <span>{t.minutes}分</span>
            {t.due && <time dateTime={t.due}>{dateText(t.due)}</time>}
          </small>
        </div>
        {!t.done && !focus && (
          <Btn
            icon={Play}
            variant="ghost icon"
            title="時間を計測"
            aria-label={t.title + 'の時間を計測'}
            onClick={() => startTime(t)}
          />
        )}
        {!t.done && dueBadge(t.due)}
      </div>
    )
  }
  const exportTasks = () =>
    download(
      'research.ics',
      asCalendar([
        ...d.tasks.filter(test),
        ...d.projects
          .filter((x) => x.phase !== '完了' && (!filter || x.id === filter))
          .map((x) => ({
            ...x,
            title: x.title + ' 締切',
          })),
      ]),
      'text/calendar;charset=utf-8',
    )
  const test = (r) =>
    (!filter || filter === r.pid) &&
    [r.title, r.answer, r.reviewer, project(r.pid)?.title]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  const sorted = [...d.tasks]
    .filter(test)
    .filter((t) => show === 'all' || (show === 'open' ? !t.done : t.done))
    .sort((a, b) => daysLeft(a.due) - daysLeft(b.due))
  const reviewList = d.reviews
    .filter(test)
    .filter((t) => show === 'all' || (show === 'open' ? t.state !== '完了' : t.state === '完了'))
  const action = (kind, title) => (
    <Btn variant="primary" icon={Plus} onClick={() => open(kind)}>
      {title || labels[kind] + 'を追加'}
    </Btn>
  )
  const tools = (
    <div className="between">
      <SearchBox value={query} set={setQuery} placeholder="タイトル・研究名で検索" />
      <select aria-label="研究で絞り込み" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">すべての研究</option>
        {d.projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </select>
      {page !== 'notes' && (
        <Switches
          value={show}
          set={setShow}
          items={[
            ['open', '未完了'],
            ['done', '完了'],
            ['all', 'すべて'],
          ]}
        />
      )}
    </div>
  )
  const start = (
    <Blank
      welcome
      title="最初の研究を登録しましょう"
      note="研究名だけでも始められます。目標と締切は後から編集できます。"
    >
      {action('projects')}
    </Blank>
  )
  const no = (
    <Blank
      title="該当する記録はありません"
      note="必要に応じて新しく追加するか、検索条件を変更してください。"
    />
  )
  const notes = (rows) =>
    rows.length ? (
      <div className="list">
        {rows.map((r) => (
          <article key={r.id} className="note-entry" style={marker(r.pid)}>
            <div className="between">
              <small>
                <i className="p-dot" />
                {dateText(r.at)}{' '}
                {new Date(r.at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} ・{' '}
                {project(r.pid)?.title}
              </small>
              <Btn icon={Pencil} variant="ghost small" onClick={() => open('notes', r)}>
                編集
              </Btn>
            </div>
            <p className="pre log">{r.title}</p>
          </article>
        ))}
      </div>
    ) : (
      <p className="muted">次回やることを残しておきましょう。</p>
    )
  const progs = (p) => {
    const tasks = d.tasks.filter((t) => t.pid === p.id)
    const n = tasks.filter((t) => t.done).length
    return (
      <div className="stack compact p-progress" style={marker(p.id)}>
        <div className="between">
          <small>
            {p.venue || '投稿先未定'} ・ {dateText(p.due)}
          </small>
          <small>{tasks.length ? n + ' / ' + tasks.length + ' 完了' : 'タスク未登録'}</small>
        </div>
        <Meter value={n} max={tasks.length} label={p.title + ' の進捗'} />
      </div>
    )
  }
  const reviews = (rows) =>
    rows.length ? (
      <div className="list">
        {rows.map((r) => (
          <article key={r.id} className="stack compact">
            <div className="between">
              <div className="row">
                <Tag tone={r.state === '完了' ? 'green' : 'amber'}>{r.state}</Tag>
                <small>
                  {r.reviewer} ・ {project(r.pid)?.title}
                </small>
              </div>
              <Btn variant="small" icon={Pencil} onClick={() => open('reviews', r)}>
                編集
              </Btn>
            </div>
            <h3 className="pre">{r.title}</h3>
            {r.answer && <p className="pre">{r.answer}</p>}
            <small>修正箇所　{r.location || '未記入'}</small>
          </article>
        ))}
      </div>
    ) : (
      no
    )
  const dates = Array.from(
    {
      length: 7,
    },
    (_, i) => localDay(week * 7 + i),
  )
  const byDay = new Map()
  for (const t of pending) {
    if (!byDay.has(t.due)) byDay.set(t.due, [])
    byDay.get(t.due).push(t)
  }
  const filtered = day
    ? byDay.get(day) || []
    : week
      ? pending.filter((t) => dates.includes(t.due))
      : pending
  useEffect(() => setShown(6), [week, day, page])
  const jump = (id) => {
    if (page !== 'projects') {
      go('projects')
      setDetail(id)
    } else setDetail(id)
    window.scrollTo(0, 0)
  }
  useFinder(() => [
    ...d.projects.map((p) => ({
      label: p.title,
      type: '研究',
      text: p.venue + ' ' + p.goal,
      action: () => jump(p.id),
    })),
    ...d.tasks.map((t) => ({
      label: t.title,
      type: 'タスク',
      text: project(t.pid)?.title,
      action: () => open('tasks', t),
    })),
    ...d.reviews.map((t) => ({
      label: t.title,
      type: '査読',
      text: t.answer,
      action: () => open('reviews', t),
    })),
    ...d.notes.map((t) => ({
      label: t.title,
      type: 'ログ',
      action: () => open('notes', t),
    })),
  ])
  return (
    <>
      <Shortcuts
        title="進行中の研究"
        items={active.map((p) => ({
          label: p.title,
          action: () => jump(p.id),
          selected: p.id === detail,
          color: markers.get(p.id),
        }))}
        more={() => {
          setDetail('')
          go('projects')
        }}
      />
      {page === 'today' && loadTasks(true)}
      {batch !== null && (
        <BatchTasks
          defaultProject={filter || active[0]?.id || d.projects[0]?.id}
          source={batch}
          close={() => setBatch(null)}
          add={(tasks, created) => {
            set((prev) => ({
              ...prev,
              tasks: [...tasks, ...prev.tasks],
              projects: created ? [created, ...prev.projects] : prev.projects,
            }))
            setBatch(null)
            setFilter('')
            setQuery('')
            setShow('open')
            setBudget(0)
            go('tasks')
            notify(tasks.length + '件のタスクを追加しました')
          }}
        />
      )}
      {focus && <FocusBar task={focus} timer={d.timer} set={set} stop={stopTime} />}
      {reviewTime && focus?.id === reviewTime.task && (
        <Dialog
          title="作業時間を記録"
          save="ログに保存"
          close={() => setReviewTime(null)}
          extra={
            <Btn
              variant="warning ghost"
              onClick={() => {
                if (confirm('計測を破棄しますか？')) {
                  set({
                    ...d,
                    timer: null,
                  })
                  setReviewTime(null)
                }
              }}
            >
              破棄
            </Btn>
          }
          submit={(fd) => {
            const data = writeSession(
              d,
              String(fd.get('text')),
              Number(fd.get('mins')) * 60 + Number(fd.get('secs')),
              fd.has('mark'),
            )
            set(data)
            setReviewTime(null)
            notify('時間とメモを作業ログに残しました')
          }}
        >
          <h3>{focus.title}</h3>
          <div className="grid2">
            <Field label="作業時間（分）">
              <input
                type="number"
                min="0"
                step="1"
                name="mins"
                defaultValue={Math.floor(reviewTime.seconds / 60)}
                required
              />
            </Field>
            <Field label="秒">
              <input
                type="number"
                min="0"
                max="59"
                step="1"
                name="secs"
                defaultValue={reviewTime.seconds % 60}
                required
              />
            </Field>
          </div>
          <Field label="進んだこと・次にやること">
            <textarea
              name="text"
              placeholder="図2まで確認した。次は統計量と本文の照合から。"
              data-focus
            />
          </Field>
          <label className="check">
            <input type="checkbox" name="mark" defaultChecked={reviewTime.done} />
            このタスクを完了にする
          </label>
          <small>キャンセルすると、タイマーは一時停止のまま残ります。</small>
        </Dialog>
      )}
      {page === 'today' && (
        <>
          <Heading
            title="今日の研究"
            eyebrow={
              <>
                <Sunrise size={17} />
                {dateText(localDay())}
              </>
            }
            note={
              d.projects.length > 0 && (
                <span className="today-totals">
                  <span>
                    <Layers3 size={15} />
                    進行中 {active.length}件
                  </span>
                  <span>
                    <ListChecks size={15} />
                    今日まで {pending.filter((t) => daysLeft(t.due) <= 0).length}件
                  </span>
                  <span>
                    <MessageSquareText size={15} />
                    査読対応 {left.length}件
                  </span>
                </span>
              )
            }
          >
            {!d.projects.length ? null : (
              <>
                <Btn icon={NotebookPen} onClick={() => open('notes')}>
                  ログを残す
                </Btn>
                {action('tasks')}
              </>
            )}
          </Heading>
          {!d.projects.length ? (
            <Section>{start}</Section>
          ) : (
            <div className="cols">
              <div className="stack">
                <section
                  className={
                    next && (next.title.length > 17 || project(next.pid)?.title.length > 21)
                      ? 'hero next-task long-copy'
                      : 'hero next-task'
                  }
                >
                  <div className="task-heading">
                    <span className="row tight">
                      <Flag size={15} />
                      {budget ? '時間内にできる作業' : '次に取り組むこと'}
                    </span>
                    <label className="budget-select" title="使える時間">
                      <Hourglass size={14} aria-hidden />
                      <select
                        aria-label="使える時間"
                        value={budget}
                        onChange={(e) => setBudget(+e.target.value)}
                      >
                        <option value={0}>時間指定なし</option>
                        {[15, 30, 45, 60, 90].map((n) => (
                          <option key={n} value={n}>
                            {n}分以内
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="next-copy" aria-live="polite">
                    {next ? (
                      <>
                        <h2>{next.title}</h2>
                        <button className="open-topic" onClick={() => jump(next.pid)}>
                          <Folder size={14} />
                          <span>{project(next.pid)?.title}</span>
                          <ArrowRight size={14} />
                        </button>
                        <div className="row next-meta">
                          <span>
                            <Timer size={15} />
                            目安 {next.minutes}分
                          </span>
                          <span>
                            <CalendarClock size={15} />
                            {next.due ? '期限 ' + countdown(next.due) : '期限なし'}
                          </span>
                          <span>候補 {fits.length}件</span>
                        </div>
                      </>
                    ) : (
                      <h2>
                        {pending.length
                          ? 'この時間に収まるタスクはありません'
                          : '予定していた作業は完了です'}
                      </h2>
                    )}
                  </div>
                  {next ? (
                    <div className="row next-actions">
                      {!focus && (
                        <Btn icon={Play} onClick={() => startTime(next)}>
                          計測する
                        </Btn>
                      )}
                      <Btn icon={Check} className={focus ? '' : 'outline'} onClick={() => done(next)}>
                        完了にする
                      </Btn>
                      <Btn
                        icon={Pencil}
                        className="adjust"
                        onClick={() => open('tasks', next)}
                        title="タスクを調整"
                        aria-label="調整"
                      >
                        <span>調整</span>
                      </Btn>
                    </div>
                  ) : pending.length ? (
                    <Btn onClick={() => setBudget(0)}>時間の条件を外す</Btn>
                  ) : (
                    <Btn onClick={() => open('tasks')}>新しいタスクを作成</Btn>
                  )}
                </section>
                <Section
                  title={week === 0 ? '今日からの7日間' : dateText(dates[0]) + ' から'}
                  actions={
                    <>
                      <Btn
                        aria-label="前の週"
                        variant="ghost icon"
                        icon={ChevronLeft}
                        onClick={() => {
                          setWeek(week - 1)
                          setDay('')
                        }}
                      />
                      <Btn
                        variant="small"
                        onClick={() => {
                          setWeek(0)
                          setDay('')
                        }}
                      >
                        今日へ
                      </Btn>
                      <Btn
                        aria-label="次の週"
                        variant="ghost icon"
                        icon={ChevronRight}
                        onClick={() => {
                          setWeek(week + 1)
                          setDay('')
                        }}
                      />
                    </>
                  }
                >
                  <div className="daystrip">
                    {dates.map((dt) => {
                      const items = byDay.get(dt) || []
                      const count = items.length
                      const dow = new Date(dt + 'T12:00').getDay()
                      return (
                        <button
                          key={dt}
                          aria-pressed={dt === day}
                          aria-label={dateText(dt) + ' ' + count + '件'}
                          aria-current={localDay() === dt ? 'date' : undefined}
                          className={
                            day === dt
                              ? 'active'
                              : localDay() === dt
                                ? 'today'
                                : dow === 0
                                  ? 'sunday'
                                  : dow === 6
                                    ? 'saturday'
                                    : ''
                          }
                          onClick={() => setDay(day === dt ? '' : dt)}
                        >
                          <small>{'日月火水木金土'[dow]}</small>
                          <b>
                            {dt.endsWith('-01') ? (
                              <>
                                <em>{Number(dt.slice(5, 7))}/</em>1
                              </>
                            ) : (
                              Number(dt.slice(-2))
                            )}
                          </b>
                          <span className="date-marks" aria-hidden>
                            {items.slice(0, 3).map((t) => (
                              <i key={t.id} style={marker(t.pid)} />
                            ))}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div
                    className="between"
                    style={{
                      margin: '16px 0',
                    }}
                  >
                    <h3>
                      {day ? dateText(day) : week ? 'この7日間のタスク' : '未完了のタスク'}{' '}
                      <small>{filtered.length}件</small>
                    </h3>
                    <Btn variant="ghost small" onClick={() => (day ? setDay('') : go('tasks'))}>
                      {day ? '絞り込み解除' : '一覧へ'} <ArrowRight size={15} />
                    </Btn>
                  </div>
                  <div className="list">
                    {filtered.length ? (
                      filtered.slice(0, shown).map(task)
                    ) : (
                      <p className="muted">予定はありません。</p>
                    )}
                  </div>
                  {filtered.length > shown && (
                    <Btn variant="soft block" onClick={() => setShown(shown + 10)}>
                      さらに{Math.min(filtered.length - shown, 10)}件を表示
                    </Btn>
                  )}
                </Section>
              </div>
              <div className="stack">
                <Section
                  className="due-list"
                  title={
                    <span className="row tight">
                      <Flag size={17} />
                      研究の締切
                    </span>
                  }
                  actions={
                    <Btn
                      variant="ghost icon"
                      aria-label="研究を追加"
                      icon={Plus}
                      onClick={() => open('projects')}
                    />
                  }
                >
                  <div className="list">
                    {active.length ? (
                      [...active]
                        .sort((a, b) => daysLeft(a.due) - daysLeft(b.due))
                        .map((p) => (
                          <div className="stack compact" key={p.id} style={marker(p.id)}>
                            <div className="between">
                              <button className="task-name grow" onClick={() => jump(p.id)}>
                                <i className="p-dot" />
                                {p.title}
                              </button>
                              {dueBadge(p.due)}
                            </div>
                            {progs(p)}
                          </div>
                        ))
                    ) : (
                      <p className="muted">進行中の研究はありません</p>
                    )}
                  </div>
                </Section>
                <Section
                  className="resume-note"
                  title={
                    <span className="row tight">
                      <NotebookPen size={17} />
                      前回のメモ
                    </span>
                  }
                  actions={
                    <Btn variant="ghost small" onClick={() => go('notes')}>
                      ログ一覧
                    </Btn>
                  }
                >
                  {notes(resume ? [resume] : d.notes.slice(0, 1))}
                  {(resume || d.notes.length > 0) && (
                    <Btn
                      variant="soft block"
                      style={{
                        marginTop: 14,
                      }}
                      onClick={() => jump((resume || d.notes[0]).pid)}
                    >
                      研究の続きへ
                      <ArrowRight size={16} />
                    </Btn>
                  )}
                </Section>
              </div>
            </div>
          )}
        </>
      )}
      {page === 'projects' && (
        <>
          {!selected ? (
            <>
              <Heading title="研究一覧" note="研究ごとに作業・関連資料・査読対応をまとめます。">
                {action('projects')}
              </Heading>
              {!d.projects.length ? (
                start
              ) : (
                <div className="cards">
                  {d.projects.map((p) => (
                    <button
                      key={p.id}
                      style={marker(p.id)}
                      className="panel project-tile"
                      onClick={() => jump(p.id)}
                    >
                      <div className="between">
                        <span className="row tight">
                          <Folder size={18} />
                          <Tag>{p.phase}</Tag>
                        </span>
                        {dueBadge(p.due)}
                      </div>
                      <h2>
                        {p.title} <ArrowRight size={17} />
                      </h2>
                      <p className="muted grow">{p.goal || '目標を追加しましょう'}</p>
                      {progs(p)}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <Btn icon={ArrowLeft} variant="ghost" onClick={() => setDetail('')}>
                研究一覧
              </Btn>
              <Heading
                title={selected.title}
                eyebrow={selected.phase + ' ・ ' + (selected.venue || '投稿先未定')}
                note={selected.goal}
              >
                <Btn
                  icon={Download}
                  onClick={() => download(selected.title + '-進捗.md', dossier(d, selected))}
                >
                  進捗を保存
                </Btn>
                <Btn icon={Pencil} onClick={() => open('projects', selected)}>
                  研究を編集
                </Btn>
                {action('tasks')}
              </Heading>
              <div className="cols">
                <div className="stack">
                  <Section title="タスク">
                    <div className="list">
                      {d.tasks.some((t) => t.pid === detail) ? (
                        d.tasks.filter((t) => t.pid === detail).map(task)
                      ) : (
                        <p className="muted">研究の編集から、締切に合わせたタスクを提案できます。</p>
                      )}
                    </div>
                  </Section>
                  <Section
                    title="査読対応"
                    actions={
                      <Btn icon={Plus} variant="small" onClick={() => open('reviews')}>
                        追加
                      </Btn>
                    }
                  >
                    {reviews(d.reviews.filter((r) => r.pid === detail))}
                  </Section>
                </div>
                <div className="stack">
                  <Section title="進捗と関連資料" actions={dueBadge(selected.due)}>
                    <div className="stack">
                      {progs(selected)}
                      {selected.links.map((l, i) => (
                        <Link key={i} href={l.url}>
                          {l.label}
                        </Link>
                      ))}
                      <Btn icon={Plus} onClick={() => open('projects', selected)}>
                        リンクを追加
                      </Btn>
                    </div>
                  </Section>
                  <Section
                    title="作業ログ"
                    actions={
                      <Btn icon={Plus} variant="small" onClick={() => open('notes')}>
                        記録
                      </Btn>
                    }
                  >
                    {notes(d.notes.filter((r) => r.pid === detail))}
                  </Section>
                </div>
              </div>
            </>
          )}
        </>
      )}
      {page === 'tasks' && (
        <>
          <Heading title="タスク" note="期限・研究ごとに作業を整理します。">
            <Btn onClick={() => setBatch('')}>まとめて追加</Btn>
            {loadTasks()}
            <Btn disabled={!d.projects.length} icon={CalendarPlus} onClick={exportTasks}>
              予定を書き出す
            </Btn>
            {!!d.projects.length && action('tasks')}
          </Heading>
          <Section className="stack">
            {!d.projects.length ? (
              start
            ) : (
              <>
                {tools}
                <div className="list">{sorted.length ? sorted.map(task) : no}</div>
              </>
            )}
          </Section>
        </>
      )}
      {page === 'review' && (
        <>
          <Heading
            title="査読対応"
            note={'未完了 ' + left.length + '件 ・ 完了 ' + (d.reviews.length - left.length) + '件'}
          >
            <Btn
              icon={Download}
              disabled={!reviewList.length}
              onClick={() =>
                csv('responses.csv', [
                  ['研究', '査読者', 'コメント', '回答', '修正箇所', '状態'],
                  ...reviewList.map((r) => [
                    project(r.pid).title,
                    r.reviewer,
                    r.title,
                    r.answer,
                    r.location,
                    r.state,
                  ]),
                ])
              }
            >
              表示分をCSV
            </Btn>
            {action('reviews', '指摘を追加')}
          </Heading>
          <Section className="stack">
            {!d.projects.length ? (
              start
            ) : (
              <>
                {tools}
                {reviews(reviewList)}
              </>
            )}
          </Section>
        </>
      )}
      {page === 'notes' && (
        <>
          <Heading title="作業ログ" note="次に開いたとき、どこから再開するかを残しましょう。">
            {action('notes', 'ログを残す')}
          </Heading>
          <Section className="stack">
            {!d.projects.length ? (
              start
            ) : (
              <>
                {tools}
                {d.notes.length ? (
                  <Activity items={d.notes.filter(test)} render={notes} />
                ) : (
                  <Blank
                    title="最初のログを残しましょう"
                    note="作業の結果や次に試したいことを、短く記録できます。"
                    icon={NotebookPen}
                  >
                    {action('notes', 'ログを残す')}
                  </Blank>
                )}
              </>
            )}
          </Section>
        </>
      )}
      {modal && (
        <Dialog
          title={labels[k] + (row.id ? 'を編集' : 'を追加')}
          close={() => setModal(null)}
          submit={submit}
          extra={
            row.id && (
              <Btn icon={Trash2} variant="ghost warning" onClick={remove}>
                削除
              </Btn>
            )
          }
        >
          {k !== 'projects' && (
            <Field label="研究">
              <select name="pid" defaultValue={row.pid} required>
                {d.projects.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field
            label={
              {
                projects: '研究名',
                notes: '進んだこと・次にやること',
                tasks: '作業内容',
                reviews: '査読コメント',
              }[k]
            }
          >
            {['notes', 'reviews'].includes(k) ? (
              <textarea name="title" defaultValue={row.title} data-focus required rows={4} />
            ) : (
              <input name="title" data-focus required defaultValue={row.title} maxLength={180} />
            )}
          </Field>
          {k === 'projects' && (
            <>
              <div className="grid2">
                <Field label="投稿先・発表先">
                  <input name="venue" defaultValue={row.venue} />
                </Field>
                <Field label="段階">
                  <select
                    name="phase"
                    value={phase}
                    onChange={(e) => {
                      setPhase(e.target.value)
                      setPlan(false)
                    }}
                  >
                    {phases.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="目標">
                <textarea name="goal" defaultValue={row.goal} />
              </Field>
              <Field label="関連リンク" hint="1行に1件。資料名 | https://... またはURLのみ">
                <textarea
                  name="links"
                  defaultValue={row.links?.map((l) => l.label + ' | ' + l.url).join('\n')}
                />
              </Field>
              <Field label="研究の締切">
                <input
                  type="date"
                  name="due"
                  value={due}
                  onChange={(e) => {
                    setDue(e.target.value)
                    setPlan(false)
                  }}
                />
              </Field>
              {phase !== '完了' && due && daysLeft(due) >= 0 && (
                <>
                  <label className="check">
                    <input type="checkbox" checked={plan} onChange={(e) => setPlan(e.target.checked)} />
                    締切から逆算してタスクを追加
                  </label>
                  {plan && (
                    <div className="notice">
                      {schedule(due, phase).map((t) => (
                        <p key={t.title}>
                          {dateText(t.due)}　{t.title}
                        </p>
                      ))}
                      <small>同名の既存タスクは保持します。</small>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {k === 'tasks' && (
            <>
              <div className="grid2">
                <Field label="期限">
                  <input type="date" name="due" defaultValue={row.due ?? localDay()} />
                </Field>
                <Field label="所要時間（分）">
                  <input
                    type="number"
                    name="minutes"
                    defaultValue={row.minutes || 30}
                    min="1"
                    max="10080"
                    required
                  />
                </Field>
              </div>
              <div className="row">
                <label className="check">
                  <input type="checkbox" name="star" defaultChecked={row.star} />
                  優先する
                </label>
                <label className="check">
                  <input type="checkbox" name="done" defaultChecked={row.done} />
                  完了済み
                </label>
              </div>
            </>
          )}
          {k === 'notes' && !row.id && (
            <div className="grid2">
              <Field label="次にやること（任意）" hint="優先タスクとして同時に追加します。">
                <input name="nextTask" placeholder="例　図2の軸ラベルを整える" />
              </Field>
              <Field label="次の作業の期限">
                <input type="date" name="nextDue" defaultValue={localDay(1)} />
              </Field>
            </div>
          )}
          {k === 'reviews' && (
            <>
              <div className="grid2">
                <Field label="査読者">
                  <input name="reviewer" defaultValue={row.reviewer || 'R1'} />
                </Field>
                <Field label="進捗">
                  <select name="state" defaultValue={row.state}>
                    {states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="回答">
                <textarea name="answer" defaultValue={row.answer} />
              </Field>
              <Field label="修正箇所">
                <input name="location" defaultValue={row.location} placeholder="例　4.2節、図3" />
              </Field>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(
  <Boundary>
    <Workspace
      {...{
        App,
        demo,
        empty,
        validate,
        nav,
        guide,
        privacy,
      }}
    />
  </Boundary>,
)
