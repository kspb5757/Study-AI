import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  ArrowLeft, BookOpen, CheckCircle2, ClipboardList, PlusCircle, RotateCw, Sparkles, Target, XCircle,
} from 'lucide-react'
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
  Select,
  Skeleton,
  Table,
  Textarea,
} from './components/ui/index.js'
import './quiz.css'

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

function answerText(question, answer) {
  if (answer === undefined || answer === null || String(answer).trim() === '') return 'No answer'
  return String(answer)
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', color: '#8B85FF' },
  { left: '16%', delay: '0.12s', color: '#4F46FF' },
  { left: '24%', delay: '0.05s', color: '#FF5A6E' },
  { left: '34%', delay: '0.18s', color: '#34D399' },
  { left: '44%', delay: '0.08s', color: '#8B85FF' },
  { left: '54%', delay: '0.2s', color: '#4F46FF' },
  { left: '64%', delay: '0.04s', color: '#FF5A6E' },
  { left: '74%', delay: '0.15s', color: '#34D399' },
  { left: '84%', delay: '0.09s', color: '#8B85FF' },
  { left: '92%', delay: '0.16s', color: '#4F46FF' },
]

function computeAttemptStats(attemptList) {
  if (!attemptList.length) {
    return { totalAttempts: 0, average: 0, bestScore: 0, latestScore: 0, topicAccuracy: [], trend: [] }
  }
  const ordered = [...attemptList].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const percents = ordered.map((item) => Number(item.percent) || 0)
  const topicTotals = new Map()
  for (const attempt of ordered) {
    const perTopic = attempt.perTopic || {}
    const entries = Array.isArray(perTopic)
      ? perTopic.map((entry) => [entry.topic || 'Key concepts', entry])
      : Object.entries(perTopic)
    for (const [topic, values] of entries) {
      const prev = topicTotals.get(topic) || [0, 0]
      prev[0] += Number(values?.correct || 0)
      prev[1] += Number(values?.total || 0)
      topicTotals.set(topic, prev)
    }
  }
  const topicAccuracy = [...topicTotals.entries()].map(([topic, [correct, total]]) => ({
    topic,
    percent: total ? Math.round((correct * 100) / total) : 0,
  }))
  return {
    totalAttempts: ordered.length,
    average: Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length),
    bestScore: Math.round(Math.max(...percents)),
    latestScore: Math.round(percents[percents.length - 1]),
    topicAccuracy,
    trend: ordered,
  }
}

function QuizResults({
  quiz,
  answers,
  result,
  showConfetti,
  onRetake,
  onNewQuiz,
  generatingNew,
  onBack,
  backLabel = 'Back to materials',
  onSchedule,
}) {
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
  const perTopic = topicRows.map((item) => ({
    ...item,
    value: Number(item.percent ?? (item.total ? Math.round((item.correct / item.total) * 100) : 0)),
  }))

  const weakTopics = useMemo(() => {
    const weakNames = new Set(perTopic.filter((t) => t.value < 60).map((t) => t.topic))
    return perTopic
      .filter((t) => weakNames.has(t.topic))
      .map((t) => {
        const missed = (quiz.questions || []).filter((q) => {
          const detail = resultById.get(q.id)
          return q.topic === t.topic && detail && !detail.correct
        })
        return {
          topic: t.topic,
          percent: t.value,
          missedQuestions: missed,
        }
      })
  }, [perTopic, quiz.questions, resultById])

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
        <CardHeader title="Accuracy by topic" />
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

      {weakTopics.length > 0 && (
        <Card as="section" aria-label="Weak topics to revise">
          <CardHeader
            title="What to revise next"
            subtitle="Topics below 60% accuracy in this attempt."
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {weakTopics.map((wt) => (
              <div
                key={wt.topic}
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-control)',
                  border: '1px solid rgba(255, 90, 110, 0.35)',
                  background: 'var(--margin-red-soft)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Target size={15} aria-hidden="true" />
                    {wt.topic}
                  </strong>
                  <Badge variant="danger">{wt.percent}%</Badge>
                </div>
                {wt.missedQuestions.length > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: 'var(--text-soft)' }}>
                    {wt.missedQuestions.map((q) => {
                      const detail = resultById.get(q.id)
                      return (
                        <li key={q.id} style={{ marginBottom: 4 }}>
                          <strong style={{ color: 'var(--text)' }}>{q.question}</strong>
                          {detail?.correctAnswer ? ` — Review: ${detail.correctAnswer}` : ''}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p style={{ fontSize: 14, color: 'var(--text-soft)' }}>
                    Review your source notes and summary for {wt.topic}.
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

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
                  Question {index + 1}{question.topic ? ` · ${question.topic}` : ''}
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
        <Button variant="primary" onClick={onRetake} disabled={generatingNew}>
          <RotateCw size={16} aria-hidden="true" />
          Retake this quiz
        </Button>
        {onNewQuiz && (
          <Button variant="secondary" onClick={onNewQuiz} loading={generatingNew} disabled={generatingNew}>
            <Sparkles size={16} aria-hidden="true" />
            {generatingNew ? 'Generating new quiz…' : 'New quiz'}
          </Button>
        )}
        {onBack && (
          <Button variant="secondary" onClick={onBack} disabled={generatingNew}>
            {backLabel}
          </Button>
        )}
        <Button variant="text" onClick={onSchedule} disabled={generatingNew}>
          Open study schedule
        </Button>
      </div>
    </div>
  )
}

function QuizSessionRunner({
  quiz,
  initialAnswers = {},
  initialResult = null,
  initialJustSubmitted = false,
  onSubmitted,
  onRetake,
  onNewQuiz,
  generatingNew = false,
  onBack,
  backLabel = 'Back to materials',
  onSchedule,
}) {
  const showToast = useToast()
  const prefersReduced = useReducedMotion()
  const [answers, setAnswers] = useState(initialAnswers)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [result, setResult] = useState(initialResult)
  const [justSubmitted, setJustSubmitted] = useState(initialJustSubmitted)
  const [confirmation, setConfirmation] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setAnswers(initialAnswers)
    setResult(initialResult)
    setJustSubmitted(initialJustSubmitted)
    setQuestionIndex(0)
    setConfirmation(false)
    setError('')
  }, [quiz?.quizId, initialResult, initialJustSubmitted])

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
      setJustSubmitted(true)
      setResult(submission)
      window.dispatchEvent(new CustomEvent('studyai:progress-updated'))
      if (onSubmitted) await onSubmitted(submission, answers)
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

  function handleRetake() {
    setAnswers({})
    setResult(null)
    setJustSubmitted(false)
    setQuestionIndex(0)
    setConfirmation(false)
    setError('')
    if (onRetake) onRetake()
    scrollPageTop()
  }

  if (!quiz || !questions.length) {
    return (
      <div className="oc-quiz-page">
        <ErrorBanner title="This quiz has no questions" message="Choose another material to start a quiz." />
        {onBack && <Button variant="primary" onClick={onBack}>{backLabel}</Button>}
      </div>
    )
  }

  if (result) {
    return (
      <QuizResults
        quiz={quiz}
        answers={answers}
        result={result}
        showConfetti={justSubmitted}
        onRetake={handleRetake}
        onNewQuiz={onNewQuiz}
        generatingNew={generatingNew}
        onBack={onBack}
        backLabel={backLabel}
        onSchedule={onSchedule}
      />
    )
  }

  return (
    <div className="oc-quiz-page">
      <PageHeader
        eyebrow={quiz.title || 'Study quiz'}
        title={`Question ${questionIndex + 1} of ${questions.length}`}
        actions={onBack ? (
          <Button variant="text" size="sm" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden="true" />
            {backLabel}
          </Button>
        ) : undefined}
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

export function QuizHistoryPage() {
  const { user, learningMode } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const prefersReduced = useReducedMotion()

  const [materials, setMaterials] = useState([])
  const [attempts, setAttempts] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [generatingId, setGeneratingId] = useState('')
  const [generateError, setGenerateError] = useState('')
  const [lastRequestedMaterial, setLastRequestedMaterial] = useState(null)
  const [selectedMaterialFilter, setSelectedMaterialFilter] = useState('all')

  // Inline quiz state (no redirect away from /app/quiz)
  const [activeMaterial, setActiveMaterial] = useState(null)
  const [activeQuiz, setActiveQuiz] = useState(null)
  const [activeAnswers, setActiveAnswers] = useState({})
  const [activeResult, setActiveResult] = useState(null)
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [askedQuestionsByMaterial, setAskedQuestionsByMaterial] = useState({})
  const autoStartTriggered = useRef(false)

  const refreshPerformance = useCallback(async () => {
    const [remoteAttempts, perf] = await Promise.all([
      getQuizAttempts(),
      getAnalytics().catch(() => null),
    ])
    const sorted = [...(remoteAttempts || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    setAttempts(sorted)
    setAnalytics(perf)
  }, [])

  const loadPage = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [remoteAttempts, matList, perf] = await Promise.all([
        getQuizAttempts(),
        getMaterials().catch(() => []),
        getAnalytics().catch(() => null),
      ])
      setMaterials(matList || [])
      setAnalytics(perf)
      const sorted = [...(remoteAttempts || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
      setAttempts(sorted)
    } catch (requestError) {
      setError(requestError.message || 'Quiz data could not be loaded.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    setActiveQuiz(null)
    setActiveResult(null)
    setActiveAnswers({})
    setActiveMaterial(null)
    setSelectedMaterialFilter('all')
    loadPage()
  }, [user?.id, loadPage])

  const startMaterialQuiz = useCallback(async (material, { avoidRepeats = false } = {}) => {
    if (!material || generatingId || !isMaterialReady(material.status)) return
    setGeneratingId(material.id)
    setGenerateError('')
    setLastRequestedMaterial(material)
    try {
      const excluded = avoidRepeats ? (askedQuestionsByMaterial[material.id] || []) : []
      const created = await generateQuiz({
        materialId: material.id,
        count: 5,
        types: ['mcq', 'true_false', 'short_answer'],
        mode: learningMode,
        ...(excluded.length ? { excludedQuestions: excluded } : {}),
      })
      if (created.questions?.length < created.requestedCount) {
        showToast(`Created ${created.questions.length} of ${created.requestedCount} questions from your notes.`)
      }
      const newQuestionTexts = (created.questions || []).map((q) => q.question).filter(Boolean)
      setAskedQuestionsByMaterial((prev) => ({
        ...prev,
        [material.id]: [...new Set([...(prev[material.id] || []), ...newQuestionTexts])].slice(-30),
      }))
      setActiveMaterial(material)
      setActiveQuiz(created)
      setActiveAnswers({})
      setActiveResult(null)
      setJustSubmitted(false)
      setSelectedMaterialFilter(material.id)
      scrollPageTop()
    } catch (err) {
      const msg = err.message || 'Could not generate a quiz for this material.'
      const friendly = /rate limit|429|too many/i.test(msg)
        ? `${msg} Please wait a moment and click Retry.`
        : msg
      setGenerateError(friendly)
      showToast(friendly)
    } finally {
      setGeneratingId('')
    }
  }, [generatingId, askedQuestionsByMaterial, learningMode, showToast])

  useEffect(() => {
    const startId = searchParams.get('startMaterial')
    if (!startId || loading || autoStartTriggered.current || !materials.length) return
    const target = materials.find((m) => m.id === startId)
    autoStartTriggered.current = true
    setSearchParams({}, { replace: true })
    if (target && isMaterialReady(target.status)) {
      startMaterialQuiz(target)
    }
  }, [searchParams, loading, materials, setSearchParams, startMaterialQuiz])

  async function reviewAttemptInline(attempt) {
    if (!attempt.quizId) return
    setGeneratingId(attempt.quizId)
    setGenerateError('')
    try {
      const loadedQuiz = await getQuiz(attempt.quizId)
      const matchedMat = materials.find((m) => (attempt.materialIds || []).includes(m.id)) || null
      setActiveMaterial(matchedMat)
      setActiveQuiz(loadedQuiz)
      setActiveAnswers(attempt.answers || {})
      setActiveResult(attempt.results ? {
        score: attempt.score ?? 0,
        total: attempt.total ?? attempt.results.length,
        percent: attempt.percent ?? 0,
        perTopic: attempt.perTopic || {},
        results: attempt.results,
      } : null)
      setJustSubmitted(false)
      scrollPageTop()
    } catch (err) {
      showToast(err.message || 'Could not open this quiz attempt.')
    } finally {
      setGeneratingId('')
    }
  }

  const materialStatsMap = useMemo(() => {
    const map = new Map()
    for (const entry of analytics?.materialAccuracy || []) {
      map.set(entry.materialId, entry)
    }
    for (const attempt of attempts) {
      for (const mid of attempt.materialIds || []) {
        if (!map.has(mid)) {
          map.set(mid, { materialId: mid, attempts: 0, bestScore: 0 })
        }
      }
    }
    return map
  }, [analytics, attempts])

  const filteredAttempts = useMemo(() => {
    if (selectedMaterialFilter === 'all') return attempts
    return attempts.filter((a) => (a.materialIds || []).includes(selectedMaterialFilter))
  }, [attempts, selectedMaterialFilter])

  const filteredStats = useMemo(() => {
    if (selectedMaterialFilter === 'all' && analytics) {
      return {
        totalAttempts: analytics.totalAttempts ?? attempts.length,
        average: analytics.average ?? 0,
        bestScore: analytics.bestScore ?? 0,
        latestScore: analytics.latestScore ?? 0,
        topicAccuracy: analytics.topicAccuracy || [],
        trend: [...(analytics.attempts || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))),
      }
    }
    return computeAttemptStats(filteredAttempts)
  }, [selectedMaterialFilter, analytics, attempts, filteredAttempts])

  if (activeQuiz) {
    return (
      <QuizSessionRunner
        quiz={activeQuiz}
        initialAnswers={activeAnswers}
        initialResult={activeResult}
        initialJustSubmitted={justSubmitted}
        onSubmitted={async (submission, submittedAnswers) => {
          setActiveResult(submission)
          setActiveAnswers(submittedAnswers)
          setJustSubmitted(true)
          await refreshPerformance()
        }}
        onRetake={() => {
          setActiveAnswers({})
          setActiveResult(null)
          setJustSubmitted(false)
        }}
        onNewQuiz={activeMaterial ? () => startMaterialQuiz(activeMaterial, { avoidRepeats: true }) : undefined}
        generatingNew={Boolean(activeMaterial && generatingId === activeMaterial.id)}
        onBack={() => {
          setActiveQuiz(null)
          setActiveResult(null)
          setActiveAnswers({})
          setJustSubmitted(false)
        }}
        backLabel="Back to materials"
        onSchedule={() => navigate('/app/schedule')}
      />
    )
  }

  return (
    <div className="oc-quiz-page">
      <PageHeader
        eyebrow="Your practice"
        title="Quiz & performance"
        description="Start a quiz from any uploaded material and review your Firestore-backed progress on the same page."
        meta={<Badge variant="navy">{loading ? 'Loading' : `${attempts.length} ${attempts.length === 1 ? 'attempt' : 'attempts'}`}</Badge>}
      />

      {loading ? (
        <Skeleton lines={4} label="Loading quiz page" />
      ) : error ? (
        <ErrorBanner title="Could not load quiz data" message={error} onRetry={loadPage} />
      ) : (
        <>
          {generateError && (
            <ErrorBanner
              title="Quiz generation paused"
              message={generateError}
              retryLabel="Retry"
              onRetry={lastRequestedMaterial ? () => startMaterialQuiz(lastRequestedMaterial) : undefined}
            />
          )}

          {/* Uploaded materials section */}
          <Card as="section" aria-labelledby="quiz-materials-title">
            <CardHeader
              title="Your materials"
              subtitle={`Start an unlimited number of ${learningMode} mode quizzes directly on this page.`}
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
                    <th scope="col">Attempts</th>
                    <th scope="col">Best score</th>
                    <th scope="col"><span className="visually-hidden">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((material) => {
                    const ready = isMaterialReady(material.status)
                    const busy = generatingId === material.id
                    const matAttempts = attempts.filter((a) => (a.materialIds || []).includes(material.id))
                    const stat = materialStatsMap.get(material.id)
                    const attemptCount = stat?.attempts ?? matAttempts.length
                    const bestScore = stat?.bestScore ?? (matAttempts.length ? Math.max(...matAttempts.map((a) => Number(a.percent) || 0)) : 0)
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
                        <td style={{ whiteSpace: 'nowrap' }}>{attemptCount}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {attemptCount > 0 ? (
                            <Badge variant={bestScore < 60 ? 'danger' : 'success'}>{bestScore}%</Badge>
                          ) : (
                            <span style={{ color: 'var(--text-soft)', fontSize: 13 }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                            <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {attemptCount > 0 && (
                                <Button
                                  variant="text"
                                  size="sm"
                                  onClick={() => setSelectedMaterialFilter(material.id)}
                                >
                                  Analysis
                                </Button>
                              )}
                              <Button
                                variant="primary"
                                size="sm"
                                loading={busy}
                                disabled={Boolean(generatingId) || !ready}
                                title={!ready ? 'Still processing — available once text extraction finishes' : undefined}
                                onClick={() => startMaterialQuiz(material)}
                              >
                                <PlusCircle size={15} aria-hidden="true" />
                                {!ready ? 'Processing…' : busy ? 'Generating…' : 'Start quiz'}
                              </Button>
                            </div>
                            {!ready && (
                              <span style={{ fontSize: 11, color: 'var(--text-soft)' }}>
                                Disabled while file is processing
                              </span>
                            )}
                          </div>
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
              title="Performance analysis"
              subtitle={selectedMaterialFilter === 'all'
                ? 'Calculated across all saved quiz attempts in Firestore.'
                : `Filtered to ${materials.find((m) => m.id === selectedMaterialFilter)?.title || 'selected material'}.`}
              action={materials.length > 0 ? (
                <div style={{ minWidth: 210 }}>
                  <Select
                    aria-label="Filter analysis by material"
                    value={selectedMaterialFilter}
                    onChange={(event) => setSelectedMaterialFilter(event.target.value)}
                  >
                    <option value="all">All materials ({attempts.length})</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : undefined}
            />
            {filteredStats.totalAttempts === 0 ? (
              <p style={{ color: 'var(--text-soft)' }}>
                {selectedMaterialFilter === 'all'
                  ? 'Complete your first quiz above to see your average, best score, topic accuracy, and score trend.'
                  : 'No quiz attempts recorded for this material yet. Click Start quiz above to take one.'}
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 20 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Total attempts</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--text)' }}>
                      <CountUp value={filteredStats.totalAttempts} />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Average score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--text)' }}>
                      <CountUp value={filteredStats.average} suffix="%" />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Best score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--success)' }}>
                      <CountUp value={filteredStats.bestScore} suffix="%" />
                    </div>
                  </div>
                  <div style={{ padding: 14, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Latest score</span>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-24)', fontWeight: 700, color: 'var(--text)' }}>
                      <CountUp value={filteredStats.latestScore} suffix="%" />
                    </div>
                  </div>
                </div>

                {filteredStats.trend.length >= 2 ? (
                  <div style={{ width: '100%', height: 220 }} role="img" aria-label="Quiz score trend">
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={filteredStats.trend} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.12)" strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={(v) => formatAttemptDate(v)} tick={{ fill: 'rgba(255, 255, 255, 0.65)', fontSize: 12 }} axisLine={{ stroke: 'rgba(255, 255, 255, 0.16)' }} tickLine={false} />
                        <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: 'rgba(255, 255, 255, 0.65)', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ backgroundColor: '#090A14', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#FFFFFF', borderRadius: '10px' }} formatter={(v) => [`${v}%`, 'Score']} />
                        <Line type="monotone" dataKey="percent" stroke="#4F46FF" strokeWidth={2.5} isAnimationActive={!prefersReduced} dot={{ fill: '#8B85FF', stroke: '#4F46FF', strokeWidth: 2, r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
                    Complete at least 2 quizzes{selectedMaterialFilter !== 'all' ? ' for this material' : ''} to see your score trend chart.
                  </p>
                )}

                <div>
                  <h3 style={{ fontSize: 'var(--text-16)', marginBottom: 8 }}>Topic-wise accuracy</h3>
                  {filteredStats.topicAccuracy?.length ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {filteredStats.topicAccuracy.map((t) => (
                        <Badge key={t.topic} variant={t.percent < 60 ? 'danger' : t.percent >= 75 ? 'success' : 'neutral'}>
                          {t.topic}: {t.percent}%
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>No topic data yet.</p>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Past attempts */}
          <section aria-label="Attempt history">
            <h2 style={{ marginBottom: 12 }}>
              {selectedMaterialFilter === 'all' ? 'Attempt history' : 'Material attempt history'}
            </h2>
            {filteredAttempts.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No quiz attempts yet"
                description="Start a quiz from one of your materials above to track your progress."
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
                  {filteredAttempts.map((attempt, index) => (
                    <tr key={attempt.id || `${attempt.quizId}-${attempt.date}-${index}`}>
                      <td><strong>{attempt.title || 'Study quiz'}</strong></td>
                      <td style={{ color: 'var(--text-soft)' }}>{formatAttemptDate(attempt.date)}</td>
                      <td>
                        <Badge variant={Number(attempt.percent) < 60 ? 'danger' : 'success'}>
                          {attempt.percent}%
                        </Badge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {attempt.quizId ? (
                          <Button
                            variant="text"
                            size="sm"
                            loading={generatingId === attempt.quizId}
                            disabled={Boolean(generatingId)}
                            onClick={() => reviewAttemptInline(attempt)}
                          >
                            Review attempt
                          </Button>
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

export function QuizPage() {
  const { quizId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reloadCount, setReloadCount] = useState(0)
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
          : null
        setQuiz(loadedQuiz)
        setAnswers(savedAttempt?.answers || {})
        setResult(savedAttempt?.submission || null)
        if (!savedAttempt?.submission) setJustSubmitted(false)
      } catch (requestError) {
        if (!active) return
        setQuiz(null)
        setError(requestError.message || 'This quiz could not be loaded.')
      } finally { if (active) setLoading(false) }
    }
    loadQuiz()
    return () => { active = false }
  }, [quizId, location.state, reloadCount, user?.id])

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

  return (
    <QuizSessionRunner
      quiz={quiz}
      initialAnswers={answers}
      initialResult={result}
      initialJustSubmitted={justSubmitted}
      onSubmitted={(submission, submittedAnswers) => {
        setResult(submission)
        setAnswers(submittedAnswers)
        setJustSubmitted(true)
      }}
      onRetake={() => {
        setAnswers({})
        setResult(null)
        setJustSubmitted(false)
      }}
      onBack={() => navigate('/app/quiz')}
      backLabel="Back to quiz & materials"
      onSchedule={() => navigate('/app/schedule')}
    />
  )
}
