import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { ArrowRight, Calendar, CheckSquare, Upload } from 'lucide-react'
import { useAuth } from './AuthContext.jsx'
import {
  generateQuiz, generateSchedule, getAnalytics, getMaterials, getSchedule, toggleScheduleSession,
} from './api.js'
import { useToast } from './ToastContext.jsx'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  CountUp,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
} from './components/ui/index.js'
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
  return (
    <div className="oc-progress-meter">
      <div className="oc-progress-meter-copy">
        <span>{label}</span>
        <strong>{done} of {total}</strong>
      </div>
      <div
        className="oc-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin="0"
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span className="oc-progress-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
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
      window.dispatchEvent(new CustomEvent('studyai:progress-updated'))
    } catch (requestError) { showToast(requestError.message || 'That session could not be updated.') }
    finally { setToggling('') }
  }

  return (
    <div className="oc-data-page">
      <PageHeader
        eyebrow="Plan your revision"
        title="Study schedule"
        description="Make room for practice, breaks, and another look before exam day."
      />

      {loading ? (
        <Skeleton lines={4} label="Loading schedule" />
      ) : (
        <>
          {error && <ErrorBanner message={error} onRetry={loadPage} />}

          <Card>
            <form className="oc-schedule-form" onSubmit={createPlan}>
              <div className="oc-schedule-row">
                <Field label="Exam date">
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      min={todayKey()}
                      value={examDate}
                      onChange={(event) => setExamDate(event.target.value)}
                      required
                    />
                  )}
                </Field>
                <Field label="Hours per day">
                  {(props) => (
                    <Select {...props} value={hoursPerDay} onChange={(event) => setHoursPerDay(event.target.value)}>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((hours) => (
                        <option key={hours} value={hours}>{hours} {hours === 1 ? 'hour' : 'hours'}</option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>

              <fieldset className="oc-schedule-materials">
                <legend>Materials to include</legend>
                {materials.length ? (
                  <div className="oc-schedule-material-grid">
                    {materials.map((material) => (
                      <Checkbox
                        key={material.id}
                        label={material.title}
                        checked={selectedIds.includes(material.id)}
                        onChange={() => setSelectedIds((current) => current.includes(material.id) ? current.filter((id) => id !== material.id) : [...current, material.id])}
                      />
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
                    Add notes before creating a study plan. <Link to="/app/materials" style={{ color: 'var(--text)', fontWeight: 600 }}>Go to materials</Link>
                  </p>
                )}
              </fieldset>

              <div>
                <Button type="submit" variant="primary" disabled={creating || !materials.length} loading={creating}>
                  {creating ? 'Creating your study plan…' : 'Create study plan'}
                </Button>
              </div>
            </form>
          </Card>

          {schedule?.days?.length ? (
            <section aria-labelledby="plan-title">
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
                <div>
                  <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Your upcoming study days</p>
                  <h2 id="plan-title">A steady path to exam day</h2>
                </div>
                <ProgressMeter done={completedCount} total={allSessions.length} label="Sessions completed" />
              </div>

              <div className="oc-timeline">
                {schedule.days.map((day, dayIndex) => {
                  const isToday = String(day.date).slice(0, 10) === todayKey()
                  const isRevision = Boolean(day.revision)
                  return (
                    <Card
                      as="article"
                      key={`${day.date}-${dayIndex}`}
                      className={`oc-timeline-day ${isToday ? 'is-today' : ''}`}
                    >
                      <header className="oc-day-head">
                        <div>
                          <h3 style={{ fontSize: 'var(--text-20)' }}>
                            {prettyDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}
                          </h3>
                          <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>
                            {isToday ? 'Today' : `Day ${dayIndex + 1}`}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          {isToday && <Badge variant="danger">Today</Badge>}
                          {isRevision && <Badge variant="highlight">Revision</Badge>}
                        </div>
                      </header>

                      <ul className="oc-session-list">
                        {(day.sessions || []).map((session, sessionIndex) => {
                          const key = `${dayIndex}-${sessionIndex}`
                          const weak = Boolean(session.weak)
                          return (
                            <li className={`oc-session-item ${session.done ? 'is-done' : ''}`} key={key}>
                              <label className="oc-session-label">
                                <input
                                  type="checkbox"
                                  checked={Boolean(session.done)}
                                  disabled={toggling === key}
                                  onChange={() => toggleSession(dayIndex, sessionIndex)}
                                />
                                <span className="oc-session-copy">
                                  <strong>{session.task}</strong>
                                  <small>
                                    {session.topic} · {session.minutes} min
                                    {weak ? ' · Weak topic' : ''}
                                  </small>
                                </span>
                              </label>
                              {toggling === key ? (
                                <Badge>Saving…</Badge>
                              ) : session.done ? (
                                <Badge variant="success">Done</Badge>
                              ) : null}
                            </li>
                          )
                        })}
                      </ul>
                    </Card>
                  )
                })}
              </div>
            </section>
          ) : !error && (
            <EmptyState
              icon={Calendar}
              title="Your plan will show up here."
              description="Choose your exam date and the notes you want to review, then create a plan for the days ahead."
            />
          )}
        </>
      )}
    </div>
  )
}

function ChartSummary({ children }) {
  return <p className="oc-chart-summary">{children}</p>
}

export function AnalyticsPage() {
  const navigate = useNavigate()
  const showToast = useToast()
  const prefersReduced = useReducedMotion()
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dateRange, setDateRange] = useState('all')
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
  useEffect(() => {
    loadAnalytics()
    const onUpdate = () => loadAnalytics()
    window.addEventListener('studyai:progress-updated', onUpdate)
    return () => window.removeEventListener('studyai:progress-updated', onUpdate)
  }, [])

  const attempts = useMemo(() => {
    const sorted = [...(analytics?.attempts || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    if (dateRange === 'all') return sorted
    const days = dateRange === '7d' ? 7 : 30
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - days)
    const cutoffIso = cutoff.toISOString().slice(0, 10)
    return sorted.filter((item) => String(item.date).slice(0, 10) >= cutoffIso)
  }, [analytics, dateRange])
  const topics = useMemo(() => [...(analytics?.topicAccuracy || [])].sort((a, b) => Number(a.percent) - Number(b.percent)), [analytics])
  const weakest = analytics?.weakTopics || []
  const trendSummary = attempts.length ? `Score trend across ${attempts.length} attempts: ${attempts.map((attempt) => `${attempt.title}, ${prettyDate(attempt.date)} ${attempt.percent}%`).join('; ')}.` : 'No quiz attempts are available yet. Complete a quiz to start a score trend.'
  const topicSummary = topics.length ? `Topic accuracy: ${topics.map((topic) => `${topic.topic}, ${topic.percent}%`).join('; ')}.` : 'No topic accuracy data is available yet.'

  const tooltipStyle = {
    border: '1px solid rgba(255, 255, 255, 0.16)',
    borderRadius: '10px',
    backgroundColor: '#090A14',
    color: '#FFFFFF',
    fontFamily: 'DM Sans, Inter, sans-serif',
    fontSize: '13px',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65)',
  }

  return (
    <div className="oc-data-page">
      <PageHeader
        eyebrow="Look back, learn forward"
        title="Analytics"
        description="Notice what is sticking and where a little more practice can help."
        actions={
          <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Date filter">
            {[['all', 'All time'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']].map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={dateRange === key ? 'primary' : 'secondary'}
                onClick={() => setDateRange(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      />

      {loading ? (
        <Skeleton lines={4} label="Loading analytics" />
      ) : error ? (
        <ErrorBanner title="Could not load analytics" message={error} onRetry={loadAnalytics} />
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
            <Card>
              <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Average score</p>
              {attempts.length ? (
                <div className="oc-big-stat">
                  <CountUp value={Math.round(attempts.reduce((s, a) => s + (Number(a.percent) || 0), 0) / attempts.length)} /><span>%</span>
                </div>
              ) : (
                <p style={{ color: 'var(--text-soft)' }}>Not enough data</p>
              )}
            </Card>
            <Card>
              <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Quizzes taken</p>
              <div className="oc-big-stat"><CountUp value={attempts.length} /></div>
            </Card>
            <Card>
              <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Materials studied</p>
              <div className="oc-big-stat"><CountUp value={analytics?.materialsStudied ?? 0} /></div>
            </Card>
          </div>

          <div className="oc-analytics-grid">
            <Card as="section" aria-labelledby="score-trend-title">
              <CardHeader title="Score trend" subtitle="Recent attempts" />
              {attempts.length >= 2 ? (
                <div className="oc-chart-wrap" role="img" aria-label="Line chart showing quiz scores over time">
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={attempts} margin={{ top: 12, right: 16, left: -12, bottom: 0 }} accessibilityLayer>
                      <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.12)" strokeDasharray="3 3" />
                      <XAxis dataKey="date" tickFormatter={(value) => prettyDate(value)} tick={{ fill: 'rgba(255, 255, 255, 0.65)', fontSize: 12 }} axisLine={{ stroke: 'rgba(255, 255, 255, 0.16)' }} tickLine={false} />
                      <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: 'rgba(255, 255, 255, 0.65)', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => [`${value}%`, 'Score']} labelFormatter={(value) => prettyDate(value, { month: 'long', day: 'numeric', year: 'numeric' })} />
                      <Line
                        type="monotone"
                        dataKey="percent"
                        name="Score"
                        stroke="#4F46FF"
                        strokeWidth={2.5}
                        isAnimationActive={!prefersReduced}
                        dot={{ fill: '#8B85FF', stroke: '#4F46FF', strokeWidth: 2, r: 4 }}
                        activeDot={{ fill: '#FFFFFF', stroke: '#4F46FF', strokeWidth: 2, r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: 'var(--text-soft)', padding: '24px 0' }}>
                  Not enough data — complete at least 2 quizzes in this period to see your score trend.
                </p>
              )}
              <ChartSummary>{trendSummary}</ChartSummary>
            </Card>

            <Card as="section" aria-labelledby="topic-accuracy-title">
              <CardHeader title="Topic accuracy" subtitle="Lowest scores first" />
              {topics.length ? (
                <div className="oc-chart-wrap" role="img" aria-label="Horizontal bar chart showing accuracy by topic">
                  <ResponsiveContainer width="100%" height={Math.max(240, topics.length * 44)}>
                    <BarChart data={topics} layout="vertical" margin={{ top: 8, right: 24, left: 12, bottom: 8 }} accessibilityLayer>
                      <CartesianGrid horizontal={false} stroke="rgba(255, 255, 255, 0.12)" />
                      <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: 'rgba(255, 255, 255, 0.65)', fontSize: 12 }} axisLine={{ stroke: 'rgba(255, 255, 255, 0.16)' }} tickLine={false} />
                      <YAxis type="category" dataKey="topic" width={120} tick={{ fill: '#FFFFFF', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => [`${value}%`, 'Accuracy']} />
                      <Bar dataKey="percent" name="Accuracy" barSize={16} radius={[0, 4, 4, 0]} isAnimationActive={!prefersReduced}>
                        {topics.map((topic) => (
                          <Cell key={topic.topic} fill={Number(topic.percent) < 60 ? '#FF5A6E' : '#4F46FF'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: 'var(--text-soft)', padding: '24px 0' }}>Not enough data — topic mastery appears after you complete quizzes.</p>
              )}
              <ChartSummary>{topicSummary}</ChartSummary>
            </Card>
          </div>

          <Card as="section" aria-labelledby="learning-gaps-title">
            <CardHeader title="Learning gaps" subtitle="Topics under review" />
            {practiceError && (
              <div style={{ marginBottom: 16 }}>
                <ErrorBanner message={practiceError.message} onRetry={() => practiceTopic(practiceError.topic)} />
              </div>
            )}
            {weakest.length ? (
              <ul className="oc-gaps-list">
                {weakest.map((topic) => (
                  <li key={topic.topic}>
                    <div>
                      <strong style={{ display: 'block', color: 'var(--text)' }}>{topic.topic}</strong>
                      <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
                        {topic.percent}% accuracy · Needs practice
                      </span>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={Boolean(practicingTopic)}
                      loading={practicingTopic === topic.topic}
                      onClick={() => practiceTopic(topic.topic)}
                    >
                      {practicingTopic === topic.topic ? 'Preparing quiz…' : 'Practice this topic'}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ color: 'var(--text-soft)' }}>No weak topics are flagged right now. Keep up the steady practice.</p>
            )}
          </Card>
        </>
      )}
    </div>
  )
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
  useEffect(() => {
    loadDashboard()
    const onUpdate = () => loadDashboard()
    window.addEventListener('studyai:progress-updated', onUpdate)
    return () => window.removeEventListener('studyai:progress-updated', onUpdate)
  }, [])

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

  return (
    <div className="oc-data-page">
      <PageHeader
        eyebrow="Your study desk"
        title={`Welcome back, ${name}.`}
        description="A little focused practice makes a difference."
      />

      {loading ? (
        <Skeleton lines={4} label="Loading dashboard" />
      ) : error ? (
        <ErrorBanner message={error} onRetry={loadDashboard} />
      ) : (
        <div className="oc-dashboard-grid">
          <Card variant="notebook" as="section" aria-labelledby="next-session-title">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <p className="oc-eyebrow" style={{ margin: 0 }}>
                <span className="oc-eyebrow-rule" aria-hidden="true" />
                Next study session
              </p>
              <Link className="oc-btn oc-btn--text oc-btn--sm" to="/app/schedule">
                Open schedule <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            {nextSession ? (
              <>
                <p className="oc-session-meta">
                  {nextSession.day.date === todayKey()
                    ? 'Today'
                    : prettyDate(nextSession.day.date, { weekday: 'long', month: 'long', day: 'numeric' })}
                  {' · '}
                  {nextSession.session.minutes} min
                </p>
                <h2 id="next-session-title" style={{ marginBottom: 6 }}>{nextSession.session.task}</h2>
                <p style={{ color: 'var(--text-soft)' }}>{nextSession.session.topic}</p>
              </>
            ) : (
              <div>
                <h2 id="next-session-title" style={{ marginBottom: 6 }}>No sessions planned yet.</h2>
                <p style={{ color: 'var(--text-soft)', marginBottom: 12 }}>
                  Create a study plan around your exam date to see your next session here.
                </p>
                <Link className="oc-btn oc-btn--text" to="/app/schedule" style={{ paddingLeft: 0 }}>
                  Create a study plan <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            )}

            <div className="oc-dashboard-actions">
              <Link className="oc-btn oc-btn--primary" to="/app/materials">
                <Upload size={16} aria-hidden="true" />
                Upload notes
              </Link>
              <div className="oc-quiz-picker-wrap">
                <Button
                  variant="secondary"
                  disabled={!materials.length}
                  aria-expanded={quizMenuOpen}
                  onClick={() => materials.length === 1 ? openQuizFor(materials[0]) : setQuizMenuOpen((open) => !open)}
                >
                  <CheckSquare size={16} aria-hidden="true" />
                  Start a quiz
                </Button>
                {quizMenuOpen && (
                  <div className="oc-quiz-picker-menu" role="group" aria-label="Choose material for your quiz">
                    {materials.map((material) => (
                      <button type="button" key={material.id} onClick={() => openQuizFor(material)}>
                        {material.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!materials.length && (
                <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>
                  Add a material before starting a quiz.
                </span>
              )}
            </div>
          </Card>

          <aside className="oc-dashboard-aside">
            <Card as="section">
              <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Latest quiz score</p>
              {latestAttempt ? (
                <>
                  <div className="oc-big-stat"><CountUp value={latestAttempt.percent} /><span>%</span></div>
                  <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)', marginBottom: 12 }}>
                    {latestAttempt.title} · {prettyDate(latestAttempt.date)}
                  </p>
                </>
              ) : (
                <p style={{ color: 'var(--text-soft)', marginBottom: 12 }}>
                  Your first quiz score will appear here.
                </p>
              )}
              <Link className="oc-btn oc-btn--text oc-btn--sm" to="/app/quiz" style={{ paddingLeft: 0 }}>
                See quiz history <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </Card>

            <Card as="section">
              <p className="oc-eyebrow"><span className="oc-eyebrow-rule" aria-hidden="true" />Topics to revisit</p>
              {analytics?.weakTopics?.length ? (
                <ul className="oc-weak-list">
                  {analytics.weakTopics.slice(0, 3).map((topic) => (
                    <li key={topic.topic}>
                      <span>{topic.topic}</span>
                      <Badge variant="danger">{topic.percent}%</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ color: 'var(--text-soft)', marginBottom: 12 }}>
                  No topics need extra attention right now.
                </p>
              )}
              <Link className="oc-btn oc-btn--text oc-btn--sm" to="/app/analytics" style={{ paddingLeft: 0 }}>
                Explore your analytics <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </Card>
          </aside>
        </div>
      )}
    </div>
  )
}
