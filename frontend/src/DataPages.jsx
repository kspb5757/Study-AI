import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { useAuth } from './AuthContext.jsx'
import {
  generateQuiz, generateSchedule, getAnalytics, getMaterials, getSchedule, toggleScheduleSession,
} from './api.js'
import { useToast } from './ToastContext.jsx'
import './data-pages.css'

function todayKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function prettyDate(value, options = { month: 'short', day: 'numeric' }) {
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime()) ? String(value || '') : new Intl.DateTimeFormat(undefined, options).format(date)
}

function ProgressMeter({ done, total, label }) {
  const percent = total ? Math.round((done / total) * 100) : 0
  return <div className="progress-meter"><div className="progress-meter-copy"><span>{label}</span><strong>{done} of {total}</strong></div><div className="progress-meter-track" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax={total} aria-valuenow={done}><span style={{ width: `${percent}%` }} /></div></div>
}

export function SchedulePage() {
  const showToast = useToast()
  const [materials, setMaterials] = useState([])
  const [schedule, setSchedule] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [examDate, setExamDate] = useState(() => {
    const date = new Date(); date.setDate(date.getDate() + 14)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })
  const [hoursPerDay, setHoursPerDay] = useState(2)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [toggling, setToggling] = useState('')
  const [error, setError] = useState('')

  async function loadPage() {
    setLoading(true); setError('')
    try {
      const [materialList, latestSchedule] = await Promise.all([getMaterials(), getSchedule()])
      setMaterials(materialList)
      setSelectedIds((current) => current.length ? current.filter((id) => materialList.some((item) => item.id === id)) : materialList.map((item) => item.id))
      setSchedule(latestSchedule)
    } catch (requestError) { setError(requestError.message || 'Your study plan could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { loadPage() }, [])

  const allSessions = schedule?.days?.flatMap((day) => day.sessions || []) || []
  const completedCount = allSessions.filter((session) => session.done).length
  async function createPlan(event) {
    event.preventDefault()
    if (!selectedIds.length) { setError('Choose at least one material for your study plan.'); return }
    setCreating(true); setError('')
    try {
      setSchedule(await generateSchedule({ materialIds: selectedIds, examDate, hoursPerDay: Number(hoursPerDay) }))
      showToast('Your study plan is ready.')
    } catch (requestError) {
      const message = requestError.message || 'Your study plan could not be created.'
      setError(message); showToast(message)
    } finally { setCreating(false) }
  }

  async function toggleSession(dayIndex, sessionIndex) {
    const key = `${dayIndex}-${sessionIndex}`
    setToggling(key)
    try {
      const result = await toggleScheduleSession(schedule.id, { dayIndex, sessionIndex })
      setSchedule((current) => ({ ...current, days: current.days.map((day, dIndex) => dIndex !== dayIndex ? day : { ...day, sessions: day.sessions.map((session, sIndex) => sIndex === sessionIndex ? { ...session, done: result.done } : session) }) }))
    } catch (requestError) { showToast(requestError.message || 'That session could not be updated.') }
    finally { setToggling('') }
  }

  return <div className="study-page ruled-page data-page schedule-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Plan your revision</p><h1>Study schedule</h1><p className="study-lede">Make room for practice, breaks, and another look before exam day.</p></div></header>
    {loading ? <div className="ui-skeleton study-skeleton" role="status" aria-label="Loading schedule"><span /><span /><span /><span /></div> : <>
      {error && <div className="ui-error data-error" role="alert"><p>{error}</p><button className="ui-button" onClick={loadPage}>Try again</button></div>}
      <form className="schedule-form" onSubmit={createPlan}>
        <div className="schedule-form-fields"><label className="ui-field">Exam date<input type="date" min={todayKey()} value={examDate} onChange={(event) => setExamDate(event.target.value)} required /></label><label className="ui-field">Hours per day<select value={hoursPerDay} onChange={(event) => setHoursPerDay(event.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8].map((hours) => <option key={hours} value={hours}>{hours} {hours === 1 ? 'hour' : 'hours'}</option>)}</select></label></div>
        <fieldset className="schedule-materials"><legend>Materials to include</legend>{materials.length ? <div className="schedule-material-list">{materials.map((material) => <label className="ui-checkbox schedule-material" key={material.id}><input type="checkbox" checked={selectedIds.includes(material.id)} onChange={() => setSelectedIds((current) => current.includes(material.id) ? current.filter((id) => id !== material.id) : [...current, material.id])} /><span>{material.title}</span></label>)}</div> : <p className="schedule-no-materials">Add notes before creating a study plan. <Link to="/app/materials">Go to materials</Link></p>}</fieldset>
        <button className="ui-button ui-button-primary" type="submit" disabled={creating || !materials.length}>{creating ? 'Creating your study plan…' : 'Create study plan'}</button>
      </form>
      {schedule?.days?.length ? <section className="schedule-plan" aria-labelledby="plan-title"><div className="plan-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Your upcoming study days</p><h2 id="plan-title">A steady path to exam day</h2></div><ProgressMeter done={completedCount} total={allSessions.length} label="Sessions completed" /></div><div className="schedule-days">{schedule.days.map((day, dayIndex) => {
        const isToday = String(day.date).slice(0, 10) === todayKey()
        const isRevision = Boolean(day.revision)
        return <article className={`schedule-day ${isToday ? 'is-today' : ''}`} key={`${day.date}-${dayIndex}`}><header className="schedule-day-heading"><div><p className="schedule-day-date">{prettyDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}</p><span className="schedule-day-relative">{isToday ? 'Today' : `Day ${dayIndex + 1}`}</span></div><div className="schedule-day-tags">{isToday && <span className="today-tag">Today</span>}{isRevision && <span className="revision-tag">Revision</span>}</div></header><ul className="schedule-session-list">{(day.sessions || []).map((session, sessionIndex) => {
          const key = `${dayIndex}-${sessionIndex}`
          const weak = Boolean(session.weak)
          return <li className={`schedule-session ${weak ? 'is-weak' : ''} ${session.done ? 'is-done' : ''}`} key={key}><label><input type="checkbox" checked={Boolean(session.done)} disabled={toggling === key} onChange={() => toggleSession(dayIndex, sessionIndex)} /><span className="session-check" aria-hidden="true" /><span className="session-copy"><strong>{session.task}</strong><small>{session.topic} · {session.minutes} min{weak ? ' · Weak topic' : ''}</small></span></label><span className="session-status">{toggling === key ? 'Saving' : session.done ? 'Done' : ''}</span></li>
        })}</ul></article>
      })}</div></section> : !error && <div className="schedule-empty"><h2>Your plan will show up here.</h2><p>Choose your exam date and the notes you want to review, then create a plan for the days ahead.</p></div>}
    </>}
  </div>
}

function ChartSummary({ children }) { return <p className="chart-summary">{children}</p> }

export function AnalyticsPage() {
  const navigate = useNavigate()
  const showToast = useToast()
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [practicingTopic, setPracticingTopic] = useState('')
  const [practiceError, setPracticeError] = useState(null)

  async function practiceTopic(topic) {
    setPracticingTopic(topic); setPracticeError(null)
    try {
      const quiz = await generateQuiz({ topic, count: 5, types: ['mcq', 'true_false', 'short_answer'] })
      if (quiz.questions?.length < quiz.requestedCount) showToast(`We could only create ${quiz.questions.length} of ${quiz.requestedCount} questions from your notes.`)
      navigate(`/app/quiz/${encodeURIComponent(quiz.quizId)}`, { state: { quiz } })
    } catch (requestError) {
      const failure = { topic, message: requestError.message || 'A practice quiz could not be created.' }
      setPracticeError(failure); showToast(failure.message)
    } finally { setPracticingTopic('') }
  }

  async function loadAnalytics() {
    setLoading(true); setError('')
    try { setAnalytics(await getAnalytics()) }
    catch (requestError) { setError(requestError.message || 'Your analytics could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { loadAnalytics() }, [])

  const attempts = useMemo(() => [...(analytics?.attempts || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))), [analytics])
  const topics = useMemo(() => [...(analytics?.topicAccuracy || [])].sort((a, b) => Number(a.percent) - Number(b.percent)), [analytics])
  const weakest = analytics?.weakTopics || []
  const trendSummary = attempts.length ? `Score trend across ${attempts.length} attempts: ${attempts.map((attempt) => `${attempt.title}, ${prettyDate(attempt.date)} ${attempt.percent}%`).join('; ')}.` : 'No quiz attempts are available yet. Complete a quiz to start a score trend.'
  const topicSummary = topics.length ? `Topic accuracy: ${topics.map((topic) => `${topic.topic}, ${topic.percent}%`).join('; ')}.` : 'No topic accuracy data is available yet.'

  return <div className="study-page ruled-page data-page analytics-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Look back, learn forward</p><h1>Analytics</h1><p className="study-lede">Notice what is sticking and where a little more practice can help.</p></div></header>
    {loading ? <div className="ui-skeleton study-skeleton" role="status" aria-label="Loading analytics"><span /><span /><span /><span /></div> : error ? <div className="ui-error data-error" role="alert"><h2>Could not load analytics</h2><p>{error}</p><button className="ui-button" onClick={loadAnalytics}>Try again</button></div> : <>
      <section className="analytics-average" aria-label="Average quiz score"><div><p className="eyebrow"><span className="eyebrow-rule" />Your average score</p>{attempts.length ? <div className="analytics-average-number">{Number(analytics?.average) || 0}<span>%</span></div> : <p className="analytics-no-attempts">No scores yet. Complete a quiz to see your average.</p>}</div><p>Across {attempts.length} recent quiz attempts</p>{!attempts.length && <Link className="ui-button" to="/app/materials">Choose notes for a quiz</Link>}</section>
      <div className="analytics-chart-list">
        <section className="analytics-chart-section" aria-labelledby="score-trend-title"><div className="chart-title"><h2 id="score-trend-title">Score trend</h2><span>Recent attempts</span></div>{attempts.length ? <div className="chart-frame" role="img" aria-label="Line chart showing quiz scores over time"><ResponsiveContainer width="100%" height={260}><LineChart data={attempts} margin={{ top: 16, right: 16, left: -17, bottom: 0 }} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--rule)" strokeDasharray="0" /><XAxis dataKey="date" tickFormatter={(value) => prettyDate(value)} tick={{ fill: 'var(--pencil)', fontSize: 10 }} axisLine={{ stroke: 'var(--rule)' }} tickLine={false} /><YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: 'var(--pencil)', fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ border: '1px solid var(--rule)', borderRadius: 'var(--radius)', background: 'var(--paper)', fontFamily: 'var(--font-ui)', fontSize: 11 }} formatter={(value) => [`${value}%`, 'Score']} labelFormatter={(value) => prettyDate(value, { month: 'long', day: 'numeric', year: 'numeric' })} /><Line type="monotone" dataKey="percent" name="Score" stroke="var(--ink)" strokeWidth={2} dot={{ fill: 'var(--highlight)', stroke: 'var(--ink)', strokeWidth: 1.5, r: 4 }} activeDot={{ fill: 'var(--ink)', stroke: 'var(--paper)', strokeWidth: 2, r: 5 }} /></LineChart></ResponsiveContainer></div> : <div className="chart-no-data">Complete a quiz to see your score trend.</div>}<ChartSummary>{trendSummary}</ChartSummary></section>
        <section className="analytics-chart-section" aria-labelledby="topic-accuracy-title"><div className="chart-title"><h2 id="topic-accuracy-title">Topic accuracy</h2><span>Lowest scores first</span></div>{topics.length ? <div className="chart-frame topic-chart-frame" role="img" aria-label="Horizontal bar chart showing accuracy by topic"><ResponsiveContainer width="100%" height={Math.max(230, topics.length * 44)}><BarChart data={topics} layout="vertical" margin={{ top: 8, right: 28, left: 12, bottom: 8 }} accessibilityLayer><CartesianGrid horizontal={false} stroke="var(--rule)" /><XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: 'var(--pencil)', fontSize: 10 }} axisLine={{ stroke: 'var(--rule)' }} tickLine={false} /><YAxis type="category" dataKey="topic" width={115} tick={{ fill: 'var(--ink)', fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ border: '1px solid var(--rule)', borderRadius: 'var(--radius)', background: 'var(--paper)', fontFamily: 'var(--font-ui)', fontSize: 11 }} formatter={(value) => [`${value}%`, 'Accuracy']} /><Bar dataKey="percent" name="Accuracy" barSize={16} isAnimationActive={false}>{topics.map((topic) => <Cell key={topic.topic} fill={Number(topic.percent) < 60 ? 'var(--margin-red)' : 'var(--ink)'} />)}</Bar></BarChart></ResponsiveContainer></div> : <div className="chart-no-data">Topic scores will appear after you complete quizzes.</div>}<ChartSummary>{topicSummary}</ChartSummary></section>
      </div>
      <section className="learning-gaps" aria-labelledby="learning-gaps-title"><div className="chart-title"><h2 id="learning-gaps-title">Learning gaps</h2><span>Topics under review</span></div>{practiceError && <div className="ui-error data-error" role="alert"><p>{practiceError.message}</p><button className="ui-button" onClick={() => practiceTopic(practiceError.topic)}>Try again</button></div>}{weakest.length ? <ul>{weakest.map((topic) => <li key={topic.topic}><div><strong>{topic.topic}</strong><span>{topic.percent}% accuracy · Needs practice</span></div><button className="ui-button ui-button-primary" disabled={Boolean(practicingTopic)} onClick={() => practiceTopic(topic.topic)}>{practicingTopic === topic.topic ? 'Preparing quiz…' : 'Practice this topic'}</button></li>)}</ul> : <p className="learning-gaps-empty">No weak topics are flagged right now. Keep up the steady practice.</p>}</section>
    </>}
  </div>
}

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [analytics, setAnalytics] = useState(null)
  const [schedule, setSchedule] = useState(null)
  const [materials, setMaterials] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [quizMenuOpen, setQuizMenuOpen] = useState(false)

  async function loadDashboard() {
    setLoading(true); setError('')
    try {
      const [nextAnalytics, nextSchedule, nextMaterials] = await Promise.all([getAnalytics(), getSchedule(), getMaterials()])
      setAnalytics(nextAnalytics); setSchedule(nextSchedule); setMaterials(nextMaterials)
    } catch (requestError) { setError(requestError.message || 'Your dashboard could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { loadDashboard() }, [])

  const nextSession = useMemo(() => {
    const now = todayKey()
    for (const [dayIndex, day] of (schedule?.days || []).entries()) {
      if (String(day.date).slice(0, 10) < now) continue
      const sessionIndex = (day.sessions || []).findIndex((session) => !session.done)
      if (sessionIndex >= 0) return { day, dayIndex, session: day.sessions[sessionIndex], sessionIndex }
    }
    return null
  }, [schedule])
  const latestAttempt = useMemo(() => [...(analytics?.attempts || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0], [analytics])
  const name = user?.name?.trim().split(/\s+/)[0] || 'student'

  function openQuizFor(material) {
    navigate(`/app/materials/${encodeURIComponent(material.id)}`, { state: { activeTab: 'Quiz' } })
    setQuizMenuOpen(false)
  }

  return <div className="study-page ruled-page data-page dashboard-page">
    <header className="dashboard-welcome"><div><p className="eyebrow"><span className="eyebrow-rule" />Your study desk</p><h1>Welcome back, {name}.</h1><p className="study-lede">A little focused practice makes a difference.</p></div></header>
    {loading ? <div className="ui-skeleton study-skeleton" role="status" aria-label="Loading dashboard"><span /><span /><span /><span /></div> : error ? <div className="ui-error data-error" role="alert"><p>{error}</p><button className="ui-button" onClick={loadDashboard}>Try again</button></div> : <>
      <div className="dashboard-layout">
        <section className="dashboard-next" aria-labelledby="next-session-title"><div className="dashboard-section-title"><p className="eyebrow"><span className="eyebrow-rule" />Next study session</p><Link to="/app/schedule">Open schedule</Link></div>{nextSession ? <><p className="dashboard-session-date">{nextSession.day.date === todayKey() ? 'Today' : prettyDate(nextSession.day.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {nextSession.session.minutes} min</p><h2 id="next-session-title">{nextSession.session.task}</h2><p className="dashboard-session-topic">{nextSession.session.topic}</p></> : <div className="dashboard-no-session"><h2 id="next-session-title">No sessions planned yet.</h2><p>Create a study plan around your exam date to see your next session here.</p><Link to="/app/schedule">Create a study plan</Link></div>}
          <div className="dashboard-actions"><Link className="ui-button ui-button-primary" to="/app/materials">Upload notes</Link><div className="dashboard-quiz-action"><button className="ui-button" disabled={!materials.length} aria-expanded={quizMenuOpen} onClick={() => materials.length === 1 ? openQuizFor(materials[0]) : setQuizMenuOpen((open) => !open)}>Start a quiz</button>{quizMenuOpen && <div className="dashboard-quiz-menu" role="group" aria-label="Choose material for your quiz">{materials.map((material) => <button className="ui-button ui-button-text" key={material.id} onClick={() => openQuizFor(material)}>{material.title}</button>)}</div>}</div>{!materials.length && <span className="dashboard-action-hint">Add a material before starting a quiz.</span>}</div>
        </section>
        <aside className="dashboard-brief">
          <section className="dashboard-score"><p className="eyebrow"><span className="eyebrow-rule" />Latest quiz score</p>{latestAttempt ? <><div className="dashboard-score-number">{latestAttempt.percent}<span>%</span></div><p>{latestAttempt.title} · {prettyDate(latestAttempt.date)}</p><Link to="/app/quiz">See quiz history</Link></> : <><p className="brief-empty">Your first quiz score will appear here.</p><Link to="/app/quiz">View quiz history</Link></>}</section>
          <section className="dashboard-weak"><p className="eyebrow"><span className="eyebrow-rule" />Topics to revisit</p>{analytics?.weakTopics?.length ? <ul>{analytics.weakTopics.slice(0, 3).map((topic) => <li key={topic.topic}><span>{topic.topic} · Needs practice</span><strong>{topic.percent}%</strong></li>)}</ul> : <p className="brief-empty">No topics need extra attention right now.</p>}<Link to="/app/analytics">Explore your analytics</Link></section>
        </aside>
      </div>
    </>}
  </div>
}
