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
import { Home, Projects, Extras, DeskModals, useDesk, shade, AutomaticTasks } from './Studio'
import { Planner } from './Planner.jsx'
import { materialText, overviewText, highlightProjects } from './research'
import { conferenceLabel } from './venues'
import { matchOrCreate } from './intake'
import { current, fileKinds, portable } from './library'
import { labels as sourceNames } from './live.js'
import {
  Sun,
  Folder,
  Check,
  CalendarDays,
  ListChecks,
  MessageSquareText,
  BookOpen,
  Plus,
  ArrowRight,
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
  elapsed,
  flipTimer,
  writeSession,
  duration,
  logWeek,
} from './model.js'
const nav = [
  ['today', '今日', Sun],
  ['projects', '研究', Folder],
  ['calendar', '予定', CalendarDays],
  ['tasks', 'タスク', ListChecks],
  ['review', '査読対応', MessageSquareText],
  ['notes', '作業ログ', BookOpen],
]
const guide = [
  [
    'まとめて探す',
    '検索ボタンか ⌘ K で、いまの研究、予定、連絡、下書き、資料の本文を探せます。言葉をスペースで区切ると、すべてを含む結果に絞れます。',
  ],
  [
    '資料を見ながら書く',
    '研究の「作業机」で資料を並べて、ページを出典に追加できます。進捗メモは最初の編集から自動保存されます。⌘ + Enter で次の作業を書き残すと候補になります。',
  ],
  [
    '予定を見渡す',
    '予定には締切・目標・作業候補も並びます。候補から空き時間に作業枠を置けます。作業枠はこのブラウザに保存され、外部のカレンダーには送信しません。',
  ],
  [
    '発表と進捗報告',
    '「ツール」から原稿チェックや発表練習を開けます。「作業ログ」からは最近の記録を研究ごとにまとめ、編集してWordやMarkdownで書き出せます。',
  ],
  [
    '資料を置く',
    '今日の画面にPDFやPowerPointをドロップできます。議事録やメール、URLもそのまま貼り付けられます。',
  ],
  [
    '候補から始める',
    '依頼・TODO・査読の指摘を拾います。「始める」で計測を開始。題名を押すと根拠を見たり、内容を調整したりできます。',
  ],
  [
    'テーマをまとめる',
    '研究フォルダに目標と作業、資料、査読、作業ログをまとめます。略称を登録するとファイル名などから自動で振り分けます。',
  ],
  [
    '原稿とスライド',
    '同名の資料を同じフォルダに入れると版を残して更新します。本文・発表ノートを検索でき、PDFでは左右キーでページを切り替えられます。',
  ],
  [
    '取り込み設定',
    '連携した場所は起動時や画面に戻ったときに確認します。候補は推測を含みます。期限や対応状況は元の資料を確認してください。',
  ],
]
const privacy =
  'ファイルとメモはこのブラウザに保存します。外部の連携先には、設定したときに読み取りのために接続します。'
const states = ['未対応', '修正中', '確認待ち', '完了']
const labels = {
  projects: '研究フォルダ',
  tasks: 'タスク',
  reviews: '査読コメント',
  notes: '作業ログ',
}
const dueBadge = (d) => (
  <Tag tone={!d ? 'gray' : daysLeft(d) < 0 ? 'red' : daysLeft(d) < 2 ? 'amber' : ''}>{countdown(d)}</Tag>
)
function FocusBar({ task, timer, set, stop, bench }) {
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
          {safeURL(task.link) && <Link href={task.link}>元の資料を開く</Link>}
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
          {bench && <Btn onClick={bench}>作業机</Btn>}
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
  const markers = new Map(d.projects.map((p, i) => [p.id, shade(p, i)[1]]))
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
  const pending = upcoming(d)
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
        k === 'projects'
          ? 'このフォルダと、関連する下書き・作業枠・目標・資料の登録・タスク・査読対応・作業ログを削除しますか？ 元ファイルには影響しません。'
          : 'この記録を削除しますか？',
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
    if (k === 'projects') {
      for (const key of ['library', 'rules'])
        if (data[key]) data[key] = data[key].filter((x) => x.pid !== row.id)
      if (d.sources) {
        data.sources = { ...d.sources }
        for (const key of ['repos', 'dirs'])
          if (d.sources[key]) data.sources[key] = d.sources[key].filter((x) => x.pid !== row.id)
      }
    }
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
      if (row.goal && row.goal !== obj.goal) delete obj.goalSource
      if (row.title !== obj.title) delete obj.short
      obj.group = (fields.group || '').trim()
      obj.role = (fields.role || '').trim()
      obj.anchors = (fields.anchors || '')
        .split(/[,、，\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
      if (row.anchors && JSON.stringify(row.anchors) !== JSON.stringify(obj.anchors))
        obj.briefEdited = true
      obj.pin = fd.has('pin')
      obj.aliases = (fields.aliases || '')
        .split(/[,、，\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
      if (d.projects.some((p) => p.title === obj.title && p.id !== obj.id))
        throw Error('同じ名前のフォルダがあります。')
      if (!row.id) obj.created = new Date().toISOString()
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
    if (
      k === 'tasks' &&
      row.id &&
      (row.follow || row.sourceKey) &&
      (obj.due !== row.due || row.pid !== obj.pid)
    )
      obj.follow = false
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
    if (k !== 'projects' && !d.projects.length) {
      const { p, projects } = matchOrCreate(d)
      obj.pid = p.id
      data.projects = projects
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
        due: fields.nextDue || '',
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
    if (k === 'projects' && (page === 'projects' || !row.id))
      desk.visit(obj.id, row.id && detail === obj.id ? desk.startTab : 'overview')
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
            {t.due && (
              <time dateTime={t.due}>
                {dateText(t.due)}
                {typeof t.follow?.time === 'string' && t.follow.time ? '　' + t.follow.time : ''}
              </time>
            )}
          </small>
          {t.link ? (
            <Link href={t.link}>{t.source || '元の資料'}を開く</Link>
          ) : t.fromRecord && d.library?.some((r) => r.id === t.fromRecord) ? (
            <button className="link" onClick={() => desk.view(t.fromRecord)}>
              元の資料を開く
            </button>
          ) : null}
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
        {!t.done && t.due && dueBadge(t.due)}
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
    <Blank title="資料やメモから始められます" note="研究の名前が決まっていなくても記録できます。">
      <div className="row">
        <Btn onClick={() => go('today')}>今日の画面へ</Btn>
        {action('projects', 'フォルダを作る')}
      </div>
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
            {r.record && d.library?.some((x) => x.id === r.record) && (
              <button className="link" onClick={() => desk.view(r.record, r.page || 1, r.version)}>
                記録した資料を開く{r.page ? '　p. ' + r.page : ''}
              </button>
            )}
          </article>
        ))}
      </div>
    ) : (
      <p className="muted">次回やることを残しておきましょう。</p>
    )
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
  const desk = useDesk({ jump, open, selected, task, done, notes, reviews, startTime })
  const automatic =
    show === 'done' ? [] : desk.items.filter(test).sort((a, b) => daysLeft(a.due) - daysLeft(b.due))
  const weekPanel = (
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
  )
  const short = (p) => p?.short || p?.title || ''
  const searchProject = (p) =>
    [p?.title, p?.short, p?.venue, p?.role, ...(p?.aliases || [])].filter(Boolean).join(' ')
  const findNotes = d.projects.flatMap((p) =>
    (p.writing || []).map((doc) => ({
      label: doc.title || '無題',
      type: '下書き',
      group: '資料',
      context: short(p),
      text: searchProject(p) + ' ' + doc.body,
      action: () => desk.bench(p.id, { docId: doc.id }),
    })),
  )
  useFinder(() => [
    {
      label: '進捗報告をまとめる',
      type: '書き出し',
      text: '週報 会議 打ち合わせ Word Markdown',
      action: () => desk.show({ type: 'report' }),
    },
    ...(d.projects.length
      ? [
          {
            label: '作業机を開く',
            type: '続きから',
            text: '直前の下書き 執筆',
            action: desk.continueWriting,
          },
        ]
      : []),
    ...findNotes,
    { label: 'メモを残す', type: '追加', action: () => desk.capture() },
    { label: '資料のリンクを登録', type: '追加', action: () => desk.capture('link') },
    { label: '取り込み設定', type: '連携', action: desk.connect },
    { label: '研究フォルダを作る', type: '追加', action: () => open('projects') },
    ...d.projects.flatMap((p) => [
      {
        label: p.title,
        type: '研究',
        group: '研究',
        onlySearch: true,
        context: [p.role, conferenceLabel(p.venue)].filter(Boolean).join('　'),
        text: overviewText(p),
        action: () => desk.visit(p.id),
      },
      {
        label: short(p),
        type: '作業机',
        group: '研究',
        onlySearch: true,
        context: '資料を見ながら書く',
        text: searchProject(p) + ' 執筆',
        action: () => desk.bench(p.id),
      },
    ]),
    ...desk.dates.map((x) => ({
      label: x.title,
      type: x.tag || '予定',
      group: '予定',
      onlySearch: true,
      context: [x.day, x.time, x.optional ? '任意' : '', x.projects.map(short).join('・')]
        .filter(Boolean)
        .join('　'),
      text: [x.detail, sourceNames[x.source], ...x.projects.map(searchProject)].join(' '),
      action: () => desk.calendar(x.day, '', x.id),
    })),
    ...(desk.b.cloud.linked
      ? [
          { label: '研究の更新', type: '連携', action: () => desk.updates() },
          { label: '共著の更新', type: '連携', action: () => desk.updates('coauthor') },
          ...desk.live.rows
            .filter((x) => !x.day || x.superseded)
            .map((x) => ({
              label: x.title,
              type: x.tag || '連携',
              group: x.day ? '予定' : x.kind === 'message' ? '連絡' : '資料',
              onlySearch: true,
              context: [
                sourceNames[x.source],
                x.day,
                x.superseded ? '変更前' : '',
                x.projects.map(short).join('・'),
              ]
                .filter(Boolean)
                .join('　'),
              text: [x.day, x.time, x.detail, ...x.projects.map(searchProject)]
                .filter(Boolean)
                .join(' '),
              action: () =>
                desk.updates(
                  'all',
                  x.day
                    ? x.superseded || (x.endDay || x.day) < desk.b.today
                      ? 'history'
                      : 'dates'
                    : x.kind === 'message'
                      ? 'messages'
                      : 'files',
                  { query: x.title, source: x.source },
                ),
            })),
        ]
      : []),
    ...desk.records.map((r) => ({
      label: r.name,
      type: fileKinds[r.kind],
      group: '資料',
      onlySearch: true,
      version: current(r),
      context: [short(project(r.pid)), r.collection].filter(Boolean).join('　'),
      text: [searchProject(project(r.pid)), materialText(r)].join(' '),
      action: (page) => desk.view(r.id, page || 1),
    })),
    ...desk.items.map((item) => ({
      label: item.title,
      type: '候補',
      group: '作業',
      context: short(project(item.pid)),
      text: item.why,
      action: () => desk.act(item, 'edit'),
    })),
    ...d.tasks.map((t) => ({
      label: t.title,
      type: 'タスク',
      group: '作業',
      context: short(project(t.pid)),
      text: project(t.pid)?.title,
      action: () => open('tasks', t),
    })),
    ...d.reviews.map((t) => ({
      label: t.title,
      type: '査読',
      group: '作業',
      context: short(project(t.pid)),
      text: t.answer,
      action: () => open('reviews', t),
    })),
    ...d.notes.map((t) => ({
      label: t.title,
      type: 'ログ',
      group: '作業',
      context: short(project(t.pid)),
      action: () => open('notes', t),
    })),
  ])
  return (
    <>
      <Shortcuts
        title="研究フォルダ"
        icon={Folder}
        items={highlightProjects(d, desk.items, desk.b.today, active.length).map((p) => ({
          label: p.short || p.title,
          detail: conferenceLabel(p.venue),
          action: () => desk.visit(p.id),
          selected: p.id === detail,
          color: markers.get(p.id),
        }))}
        more={() => {
          desk.visit('')
        }}
      />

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
      {focus && (
        <FocusBar
          task={focus}
          timer={d.timer}
          set={set}
          stop={stopTime}
          bench={
            selected?.id === focus.pid && desk.startTab === 'work'
              ? null
              : () => desk.bench(focus.pid, { docId: focus.fromDraft, record: focus.fromRecord })
          }
        />
      )}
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
      <DeskModals s={desk} />
      {page === 'today' && <Home s={desk} weekPanel={weekPanel} budget={budget} setBudget={setBudget} />}
      {page === 'projects' && <Projects s={desk} />}
      {page === 'calendar' && <Planner s={desk} />}
      {page === 'tasks' && (
        <>
          <Heading
            title="タスク"
            note={
              desk.b.cloud.linked
                ? '依頼や締切から拾った作業は、そのまま始められます。'
                : '期限・研究ごとに作業を整理します。'
            }
          >
            <Btn onClick={() => setBatch('')}>まとめて追加</Btn>
            {loadTasks()}
            <Btn disabled={!d.projects.length} icon={CalendarPlus} onClick={exportTasks}>
              予定を書き出す
            </Btn>
            {action('tasks')}
          </Heading>
          <Section className="stack">
            {!d.projects.length ? (
              start
            ) : (
              <>
                {tools}
                {show !== 'done' && (automatic.length > 0 || d.rules?.length > 0) && (
                  <AutomaticTasks s={desk} items={automatic} filter={filter} />
                )}
                {!!sorted.length && !!automatic.length && <h2>登録したタスク</h2>}
                {sorted.length ? (
                  <div className="list">{sorted.map(task)}</div>
                ) : automatic.length ? null : (
                  no
                )}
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
            {!!d.projects.length && (
              <Btn icon={Download} onClick={() => desk.show({ type: 'report', pid: filter })}>
                進捗報告
              </Btn>
            )}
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
          {k !== 'projects' && d.projects.length > 0 && (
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
                projects: 'フォルダ名',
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
              <Extras row={row} />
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
                  <input type="date" name="due" defaultValue={row.due || ''} />
                  {!!row.follow && <small>連携元の締切を反映中。変更した日付は固定します。</small>}
                </Field>
                <Field label="所要時間の目安（分）">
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
                <input type="date" name="nextDue" />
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
        portable,
      }}
    />
  </Boundary>,
)
