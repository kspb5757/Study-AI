import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ArrowLeft, BookOpen, CheckCircle2, ClipboardList, RotateCw, XCircle } from 'lucide-react'
import { generateQuiz, getAnalytics, getMaterials, getQuiz, getQuizAttempts, submitQuiz } from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CountUp,
  EmptyState,
  ErrorBanner,
  Field,
  PageHeader,
  Skeleton,
  Table,
  Textarea,
} from './components/ui/index.js'
import './quiz.css'

function historyKey(userId) {
  return userId ? `studyai_quiz_history_${userId}` : 'studyai_quiz_history'
}

function readQuizHistory(userId) {
  try { return JSON.parse(localStorage.getItem(historyKey(userId))) || [] }
  catch { return [] }
}

function writeQuizHistory(userId, attempt) {
  try {
    const key = historyKey(userId)
    const history = readQuizHistory(userId).filter((item) => item.quizId !== attempt.quizId)
    history.unshift(attempt)
    localStorage.setItem(key, JSON.stringify(history.slice(0, 30)))
  } catch { /* quiz results remain available in the current view */ }
}

function isMaterialReady(status) {
  return ['ready', 'uploaded', 'completed'].includes(status || 'completed')
}

function scrollPageTop() {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  window.scrollTo({ top: 0, behavior })
}

function formatAttemptDate(value) {
  const raw = String(value || '')
  const date = new Date(raw.length > 10 ? raw : `${raw.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

export function QuizHistoryPage() {
  const { user, learningMode } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const prefersReduced = useReducedMotion()

  const [materials, setMaterials] = useState([])
  const [attempts, setAttempts] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [generatingId, setGeneratingId] = useState('')

  async function loadHistory() {
    setLoading(true); setError('')
    try {
      const [remoteAttempts, matList, perf] = await Promise.all([
        getQuizAttempts(),
        getMaterials().catch(() => []),
        getAnalytics().catch(() => null),
      ])
      setMaterials(matList || [])
      setAnalytics(perf)

      const saved = readQuizHistory(user?.id)
      const savedByQuizId = new Map(saved.map((item) => [item.quizId, item]))
      const remote = (remoteAttempts || []).map((item) => {
        const local = savedByQuizId.get(item.quizId)
        return {
          ...item,
          quiz: local?.quiz || null,
          answers: local?.answers || item.answers || null,
          submission: local?.submission || (item.results ? {
            score: item.score ?? 0,
            total: item.total ?? item.results.length,
            percent: item.percent ?? 0,
            perTopic: item.perTopic || {},
            results: item.results,
          } : null),
        }
      })
      const remoteIds = new Set(remote.map((item) => item.quizId).filter(Boolean))
      const combined = [...remote, ...saved.filter((item) => !remoteIds.has(item.quizId))]
      combined.sort((a, b) => String(b.date).localeCompare(String(a.date)))
      setAttempts(combined)
    } catch (requestError) {
      setError(requestError.message || 'Quiz history could not be loaded.')
    } finally { setLoading(false) }
  }

  useEffect(() => { loadHistory() }, [user?.id])

  async function startMaterialQuiz(material) {
    if (generatingId || !isMaterialReady(material.status)) return
    setGeneratingId(material.id)
    try {
      const created = await generateQuiz({
        materialId: material.id,
        count: 5,
        types: ['mcq', 'true_false', 'short_answer'],
        mode: learningMode,
      })
      if (created.questions?.length < created.requestedCount) {
        showToast(`We could only create ${created.questions.length} of ${created.requestedCount} questions from your notes.`)
      }
      navigate(`/app/quiz/${encodeURIComponent(created.quizId)}`, { state: { quiz: created } })
    } catch (err) {
      showToast(err.message || 'Could not generate a quiz for this material.')
    } finally {
      setGeneratingId('')
    }
  }

  const trendAttempts = useMemo(
    () => [...(analytics?.attempts || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [analytics],
  )

  return (
    <div className="oc-quiz-page">
      <PageHeader
        eyebrow="Your practice"
        title="Quiz & performance"
        description="Generate quizzes from your uploaded notes and track your database-backed scores."
        meta={<Badge variant="navy">{loading ? 'Loading' : `${attempts.length} ${attempts.length === 1 ? 'attempt' : 'attempts'}`}</Badge>}
      />

      {loading ? (
        <Skeleton lines={4} label="Loading quiz page" />
      ) : error ? (
        <ErrorBanner title="Could not load quiz data" message={error} onRetry={loadHistory} />
      ) : (
        <>
          {/* Uploaded materials section */}
          <Card as="section" aria-labelledby="quiz-materials-title">
            <CardHeader
              title="Your materials"
              subtitle={`Generate a 5-question ${learningMode} mode quiz directly from any ready material.`}
            />
            {materials.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="No materials uploaded yet"
                description="Upload your class notes on the Materials page to generate quizzes."
                action={<Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link>}
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th scope="col">Material</th>
                    <th scope="col">Subject</th>
                    <th scope="col">Added</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="visually-hidden">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((material) => {
                    const ready = isMaterialReady(material.status)
                    const busy = generatingId === material.id
                    return (
                      <tr key={material.id}>
                        <td>
                          <strong>{material.title}</strong>
                          <span style={{ display: 'block', fontSize: 13, color: 'var(--text-soft)' }}>{material.filename}</span>
                        </td>
                        <td>{material.subject || material.title}</td>
                        <td style={{ color: 'var(--text-soft)', whiteSpace: 'nowrap' }}>{formatAttemptDate(material.createdAt)}</td>
                        <td>
                          <Badge variant={ready ? 'success' : 'warning'}>
                            {ready ? 'Ready' : 'Processing'}
                          </Badge>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={busy}
                            disabled={Boolean(generatingId) || !ready}
                            title={!ready ? 'Still processing — available once OCR finishes' : undefined}
                            onClick={() => startMaterialQuiz(material)}
                          >
                            {!ready ? 'Processing…' : busy ? 'Generating…' : 'Generate quiz'}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
            )}
          </Card>

          {/* My performance panel */}
          <Card as="section" aria-labelledby="my-performance-title">
            <CardHeader
              title="My performance"
              subtitle="Calculated from your saved quiz attempts in the database."
            />
            {!analytics || (analytics.totalAttempts ?? attempts.length) === 0 ? (
              <p style={{ color: 'var(--text-soft)' }}>
                Complete your first quiz above to see your average, best score, topic accuracy, and score trend.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 20 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Total attempts</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--navy)' }}>
                      <CountUp value={analytics.totalAttempts ?? attempts.length} />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Average score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--navy)' }}>
                      <CountUp value={analytics.average || 0} suffix="%" />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Best score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--success)' }}>
                      <CountUp value={analytics.bestScore || 0} suffix="%" />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Latest score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--navy)' }}>
                      <CountUp value={analytics.latestScore || 0} suffix="%" />
                    </div>
                  </div>
                </div>

                {trendAttempts.length >= 2 ? (
                  <div style={{ width: '100%', height: 220 }} role="img" aria-label="Quiz score trend">
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={trendAttempts} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#D9DDE8" strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={(v) => formatAttemptDate(v)} tick={{ fill: '#4B5565', fontSize: 12 }} axisLine={{ stroke: '#D9DDE8' }} tickLine={false} />
                        <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: '#4B5565', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v) => [`${v}%`, 'Score']} />
                        <Line type="monotone" dataKey="percent" stroke="#14213D" strokeWidth={2.5} isAnimationActive={!prefersReduced} dot={{ fill: '#FFE066', stroke: '#14213D', strokeWidth: 2, r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
                    Complete at least 2 quizzes to see your score trend chart.
                  </p>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                  <div>
                    <h3 style={{ fontSize: 'var(--text-16)', marginBottom: 8 }}>Topics</h3>
                    {analytics.topicAccuracy?.length ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {analytics.topicAccuracy.map((t) => (
                          <Badge key={t.topic} variant={t.percent < 60 ? 'danger' : t.percent >= 75 ? 'success' : 'neutral'}>
                            {t.topic}: {t.percent}%
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>No topic data yet.</p>
                    )}
                  </div>

                  <div>
                    <h3 style={{ fontSize: 'var(--text-16)', marginBottom: 8 }}>By material</h3>
                    {analytics.materialAccuracy?.length ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {analytics.materialAccuracy.map((m) => (
                          <Badge key={m.materialId} variant={m.percent < 60 ? 'danger' : 'navy'}>
                            {m.title}: {m.percent}% ({m.attempts})
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>No per-material quiz data yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* Past attempts */}
          <section aria-label="Recent quiz attempts">
            <h2 style={{ marginBottom: 12 }}>Recent attempts</h2>
            {attempts.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No quiz attempts yet"
                description="Generate a quiz from one of your materials above to start tracking your progress."
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th scope="col">Quiz</th>
                    <th scope="col">Date</th>
                    <th scope="col">Score</th>
                    <th scope="col"><span className="visually-hidden">Review</span></th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((attempt, index) => (
                    <tr key={attempt.id || attempt.quizId || `${attempt.date}-${attempt.title}-${index}`}>
                      <td><strong>{attempt.title || 'Study quiz'}</strong></td>
                      <td style={{ color: 'var(--text-soft)' }}>{formatAttemptDate(attempt.date)}</td>
                      <td>
                        <Badge variant={Number(attempt.percent) < 60 ? 'danger' : 'success'}>
                          {attempt.percent}%
                        </Badge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {attempt.quizId && (attempt.submission || attempt.quiz) ? (
                          <Link
                            className="oc-btn oc-btn--text oc-btn--sm"
                            to={`/app/quiz/${encodeURIComponent(attempt.quizId)}`}
                            state={{ quiz: attempt.quiz, attempt }}
                          >
                            Review attempt
                          </Link>
                        ) : attempt.quizId ? (
                          <Link
                            className="oc-btn oc-btn--text oc-btn--sm"
                            to={`/app/quiz/${encodeURIComponent(attempt.quizId)}`}
                          >
                            Open quiz
                          </Link>
                        ) : (
                          <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Attempt details unavailable</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function answerText(question, answer) {
  if (answer === undefined || answer === null || String(answer).trim() === '') return 'No answer'
  return String(answer)
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', color: '#FFE066' },
  { left: '16%', delay: '0.12s', color: '#14213D' },
  { left: '24%', delay: '0.05s', color: '#C23843' },
  { left: '34%', delay: '0.18s', color: '#1F7A4D' },
  { left: '44%', delay: '0.08s', color: '#FFE066' },
  { left: '54%', delay: '0.2s', color: '#14213D' },
  { left: '64%', delay: '0.04s', color: '#C23843' },
  { left: '74%', delay: '0.15s', color: '#1F7A4D' },
  { left: '84%', delay: '0.09s', color: '#FFE066' },
  { left: '92%', delay: '0.16s', color: '#14213D' },
]

function QuizResults({ quiz, answers, result, showConfetti, onRetake, onSchedule }) {
  const prefersReduced = useReducedMotion()
  const scorePercent = Number(result.percent) || 0
  const [displayScore, setDisplayScore] = useState(prefersReduced || !showConfetti ? scorePercent : 0)

  useEffect(() => {
    if (prefersReduced || !showConfetti) {
      setDisplayScore(scorePercent)
      return undefined
    }
    let frame = 0
    const start = performance.now()
    const duration = 650
    function tick(now) {
      const progress = Math.min(1, (now - start) / duration)
      setDisplayScore(Math.round(scorePercent * progress))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [scorePercent, prefersReduced, showConfetti])

  const resultById = useMemo(() => new Map((result.results || []).map((item) => [item.questionId, item])), [result])
  const topicRows = Array.isArray(result.perTopic)
    ? result.perTopic
    : Object.entries(result.perTopic || {}).map(([topic, values]) => ({ topic, ...values }))
  const perTopic = topicRows.map((item) => ({ ...item, value: Number(item.percent ?? (item.total ? Math.round((item.correct / item.total) * 100) : 0)) }))

  return (
    <div className="oc-quiz-page">
      <Card className="oc-results-hero">
        {showConfetti && scorePercent >= 80 && !prefersReduced && (
          <div className="oc-confetti" aria-hidden="true">
            {CONFETTI_PIECES.map((piece, idx) => (
              <i
                key={idx}
                style={{ left: piece.left, animationDelay: piece.delay, backgroundColor: piece.color }}
              />
            ))}
          </div>
        )}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span className="oc-eyebrow" style={{ margin: 0 }}>
            <span className="oc-eyebrow-rule" aria-hidden="true" />
            Quiz complete
          </span>
          <ModeBadge mode={quiz.mode} />
        </div>
        <div className="oc-score-display">
          {displayScore}<span>%</span>
        </div>
        <p style={{ color: 'var(--text-soft)', marginBottom: 16 }}>
          {result.score} of {result.total} correct
        </p>
        <div className="oc-progress-track" style={{ maxWidth: 360, margin: '0 auto' }}>
          <span className="oc-progress-fill" style={{ width: `${Math.max(0, Math.min(100, scorePercent))}%` }} />
        </div>
      </Card>

      <Card as="section">
        <CardHeader title="By topic" />
        {perTopic.length ? (
          <div className="oc-topic-bars">
            {perTopic.map((topic) => (
              <div className={`oc-topic-row ${topic.value < 60 ? 'is-weak' : ''}`} key={topic.topic}>
                <span>
                  <strong>{topic.topic}</strong>
                  {topic.value < 60 ? ' · Needs practice' : ''}
                </span>
                <div className="oc-topic-track">
                  <span className="oc-topic-fill" style={{ width: `${Math.max(0, Math.min(100, topic.value))}%` }} />
                </div>
                <strong>{topic.value}%</strong>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: 'var(--text-soft)' }}>Topic breakdown is not available for this attempt.</p>
        )}
      </Card>

      <section aria-label="Question review" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2>Question review</h2>
        {quiz.questions.map((question, index) => {
          const detail = resultById.get(question.id) || {}
          const given = answerText(question, answers[question.id])
          return (
            <Card
              as="article"
              key={question.id}
              className={`oc-review-card ${detail.correct ? 'is-correct' : 'is-incorrect'}`}
            >
              <div className="oc-review-head">
                <span style={{ fontSize: 'var(--text-14)', fontWeight: 600, color: 'var(--text-soft)' }}>
                  Question {index + 1}
                </span>
                <Badge variant={detail.correct ? 'success' : 'danger'}>
                  {detail.correct ? (
                    <><CheckCircle2 size={14} aria-hidden="true" /> Correct</>
                  ) : (
                    <><XCircle size={14} aria-hidden="true" /> Incorrect — Review</>
                  )}
                </Badge>
              </div>
              <h3 style={{ fontSize: 'var(--text-20)' }}>{question.question}</h3>
              <div className="oc-review-answers">
                <div>
                  <span className="oc-review-label">Your answer</span>
                  <p>{given}</p>
                </div>
                <div>
                  <span className="oc-review-label">Correct answer</span>
                  <p>{detail.correctAnswer || 'Not provided'}</p>
                </div>
              </div>
              {detail.explanation && (
                <div style={{ marginTop: 12 }}>
                  <span className="oc-review-label">Explanation</span>
                  <p className="oc-reading-prose">{detail.explanation}</p>
                </div>
              )}
              {question.type === 'short_answer' && detail.feedback && (
                <div style={{ marginTop: 12 }}>
                  <span className="oc-review-label">AI feedback</span>
                  <p className="oc-reading-prose">{detail.feedback}</p>
                </div>
              )}
            </Card>
          )
        })}
      </section>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button variant="primary" onClick={onRetake}>
          <RotateCw size={16} aria-hidden="true" />
          Retake quiz
        </Button>
        <Button variant="secondary" onClick={onSchedule}>Open study schedule</Button>
        <Link className="oc-btn oc-btn--text" to="/app/quiz">Back to quiz history</Link>
      </div>
    </div>
  )
}

export function QuizPage() {
  const { quizId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const showToast = useToast()
  const prefersReduced = useReducedMotion()
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [questionIndex, setQuestionIndex] = useState(0)
  const [result, setResult] = useState(null)
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [confirmation, setConfirmation] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reloadCount, setReloadCount] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadQuiz() {
      setLoading(true); setError('')
      const incoming = location.state?.quiz?.quizId === quizId ? location.state.quiz : null
      try {
        const loadedQuiz = incoming || await getQuiz(quizId)
        if (!active) return
        const savedAttempt = location.state?.attempt?.quizId === quizId
          ? location.state.attempt
          : readQuizHistory(user?.id).find((item) => item.quizId === quizId)
        setQuiz(loadedQuiz)
        setAnswers(savedAttempt?.answers || {})
        setResult(savedAttempt?.submission || null)
        if (!savedAttempt?.submission) setJustSubmitted(false)
        try { sessionStorage.setItem(`studyai_quiz_${quizId}`, JSON.stringify(loadedQuiz)) } catch { /* server response remains available in this view */ }
        setQuestionIndex(0); setConfirmation(false)
      } catch (requestError) {
        if (!active) return
        setQuiz(null)
        setError(requestError.message || 'This quiz could not be loaded.')
      } finally { if (active) setLoading(false) }
    }
    loadQuiz()
    return () => { active = false }
  }, [quizId, location.state, reloadCount, user?.id])

  const questions = quiz?.questions || []
  const currentQuestion = questions[questionIndex]
  const answeredCount = questions.filter((question) => String(answers[question.id] ?? '').trim() !== '').length
  const unansweredCount = questions.length - answeredCount
  const progress = questions.length ? ((questionIndex + 1) / questions.length) * 100 : 0

  function changeAnswer(value) {
    setAnswers((current) => ({ ...current, [currentQuestion.id]: value }))
    setConfirmation(false)
  }

  async function doSubmit() {
    if (!quiz || submitting) return
    setSubmitting(true); setError(''); setConfirmation(false)
    try {
      const submission = await submitQuiz(quiz.quizId, answers)
      const attempt = { quizId: quiz.quizId, title: quiz.title, date: new Date().toISOString().slice(0, 10), percent: submission.percent, quiz, answers, submission }
      setJustSubmitted(true)
      setResult(submission)
      writeQuizHistory(user?.id, attempt)
      window.dispatchEvent(new CustomEvent('studyai:progress-updated'))
      navigate(`/app/quiz/${encodeURIComponent(quiz.quizId)}`, { replace: true, state: { quiz, attempt } })
      showToast('Your quiz results are ready.')
      scrollPageTop()
    } catch (requestError) {
      const message = requestError.message || 'Your answers could not be submitted.'
      setError(message); showToast(message)
    } finally { setSubmitting(false) }
  }

  function submitClick() {
    if (unansweredCount) setConfirmation(true)
    else doSubmit()
  }

  function retake() {
    setAnswers({}); setQuestionIndex(0); setResult(null); setJustSubmitted(false); setConfirmation(false); setError('')
    navigate(`/app/quiz/${encodeURIComponent(quiz.quizId)}`, { replace: true, state: { quiz } })
    scrollPageTop()
  }

  if (loading) return <div className="oc-quiz-page"><Skeleton lines={4} /></div>
  if (error && !quiz) {
    return (
      <div className="oc-quiz-page">
        <Link className="oc-btn oc-btn--text" to="/app/quiz"><ArrowLeft size={16} aria-hidden="true" /> Back to quiz history</Link>
        <ErrorBanner title="Quiz unavailable" message={error} onRetry={() => setReloadCount((c) => c + 1)} />
        <div><Link className="oc-btn oc-btn--secondary" to="/app/materials">Choose study material</Link></div>
      </div>
    )
  }
  if (!quiz || !questions.length) {
    return (
      <div className="oc-quiz-page">
        <ErrorBanner title="This quiz has no questions" message="Start another quiz from your study materials." />
        <div><Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link></div>
      </div>
    )
  }

  if (result) {
    return (
      <div className="oc-quiz-page">
        <PageHeader
          eyebrow={quiz.title || 'Study quiz'}
          title="Quiz results"
          breadcrumbs={[
            { label: 'Quiz history', to: '/app/quiz' },
            { label: quiz.title || 'Results' },
          ]}
        />
        <QuizResults
          quiz={quiz}
          answers={answers}
          result={result}
          showConfetti={justSubmitted}
          onRetake={retake}
          onSchedule={() => navigate('/app/schedule')}
        />
      </div>
    )
  }

  return (
    <div className="oc-quiz-page">
      <PageHeader
        eyebrow={quiz.title || 'Study quiz'}
        title={`Question ${questionIndex + 1} of ${questions.length}`}
        breadcrumbs={[
          { label: 'Quiz history', to: '/app/quiz' },
          { label: quiz.title || 'Active quiz' },
        ]}
        meta={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ModeBadge mode={quiz.mode} />
            <Badge>{answeredCount} answered</Badge>
          </div>
        }
      />

      <div
        className="oc-progress-track"
        role="progressbar"
        aria-label="Quiz progress"
        aria-valuemin="1"
        aria-valuemax={questions.length}
        aria-valuenow={questionIndex + 1}
      >
        <span className="oc-progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <nav className="oc-quiz-palette" aria-label="Question palette">
        {questions.map((question, index) => {
          const isCurrent = index === questionIndex
          const isAnswered = String(answers[question.id] ?? '').trim() !== ''
          return (
            <button
              key={question.id}
              type="button"
              className={`oc-palette-btn ${isCurrent ? 'is-current' : ''} ${isAnswered ? 'is-answered' : ''}`}
              aria-label={`Question ${index + 1}${isAnswered ? ', answered' : ', unanswered'}${isCurrent ? ', current' : ''}`}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => { setQuestionIndex(index); setConfirmation(false) }}
            >
              {index + 1}
            </button>
          )
        })}
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentQuestion.id}
          initial={prefersReduced ? false : { opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={prefersReduced ? undefined : { opacity: 0, x: -10 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          <Card className="oc-question-card" as="section" aria-labelledby="current-question" aria-live="polite" aria-atomic="true">
            <p className="oc-eyebrow" style={{ marginBottom: 4 }}>
              {currentQuestion.type === 'mcq' ? 'Multiple choice' : currentQuestion.type === 'true_false' ? 'True or false' : 'Short answer'}
              {currentQuestion.topic ? ` · ${currentQuestion.topic}` : ''}
            </p>
            <h2 id="current-question" tabIndex="-1">{currentQuestion.question}</h2>

            {(currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false') && (
              <fieldset className="oc-options-list">
                <legend className="visually-hidden">Choose one answer</legend>
                {(currentQuestion.type === 'true_false' ? (currentQuestion.options?.length ? currentQuestion.options : ['True', 'False']) : currentQuestion.options || []).map((option) => (
                  <label className={`oc-option-label ${answers[currentQuestion.id] === option ? 'is-selected' : ''}`} key={option}>
                    <input
                      type="radio"
                      name={`answer-${currentQuestion.id}`}
                      value={option}
                      checked={answers[currentQuestion.id] === option}
                      onChange={() => changeAnswer(option)}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {currentQuestion.type === 'short_answer' && (
              <Field label="Your answer">
                {(props) => (
                  <Textarea
                    {...props}
                    rows="5"
                    value={answers[currentQuestion.id] || ''}
                    placeholder="Write a short answer in your own words"
                    onChange={(event) => changeAnswer(event.target.value)}
                  />
                )}
              </Field>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>

      {error && <ErrorBanner message={error} onRetry={doSubmit} retryLabel="Try submitting again" />}

      {confirmation && (
        <ConfirmDialog
          title="A few questions are unanswered"
          description={`You have ${unansweredCount} unanswered ${unansweredCount === 1 ? 'question' : 'questions'}. Submit your quiz anyway?`}
        >
          <Button variant="secondary" onClick={() => setConfirmation(false)}>Keep answering</Button>
          <Button variant="primary" disabled={submitting} loading={submitting} onClick={doSubmit}>
            {submitting ? 'Submitting…' : 'Submit anyway'}
          </Button>
        </ConfirmDialog>
      )}

      <div className="oc-quiz-nav">
        <Button variant="secondary" disabled={questionIndex === 0} onClick={() => { setQuestionIndex((index) => index - 1); setConfirmation(false) }}>
          Previous
        </Button>
        <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
          {answeredCount} of {questions.length} answered
        </span>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="secondary" disabled={questionIndex === questions.length - 1} onClick={() => { setQuestionIndex((index) => index + 1); setConfirmation(false) }}>
            Next
          </Button>
          <Button variant="primary" disabled={submitting} loading={submitting} onClick={submitClick}>
            {submitting ? 'Submitting quiz…' : 'Submit quiz'}
          </Button>
        </div>
      </div>
    </div>
  )
}
