import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getQuiz, getQuizAttempts, submitQuiz } from './api.js'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import './quiz.css'

function readStoredQuiz(id) {
  try {
    const value = JSON.parse(sessionStorage.getItem(`studyai_quiz_${id}`))
    return value?.quizId === id ? value : null
  } catch { return null }
}

function readQuizHistory() {
  try { return JSON.parse(localStorage.getItem('studyai_quiz_history')) || [] }
  catch { return [] }
}

function writeQuizHistory(attempt) {
  try {
    const history = readQuizHistory().filter((item) => item.quizId !== attempt.quizId)
    history.unshift(attempt)
    localStorage.setItem('studyai_quiz_history', JSON.stringify(history.slice(0, 30)))
  } catch { /* quiz results remain available in the current view */ }
}

function scrollPageTop() {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  window.scrollTo({ top: 0, behavior })
}

function EmptyQuizHistory() {
  return <div className="ui-empty"><h3>No quiz attempts yet</h3><p>Generate a quiz from one of your study materials, then come back here to review your progress.</p><Link to="/app/materials">Go to materials</Link></div>
}

function formatAttemptDate(value) {
  const raw = String(value || '')
  const date = new Date(raw.length > 10 ? raw : `${raw.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

export function QuizHistoryPage() {
  const [attempts, setAttempts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadHistory() {
    setLoading(true); setError('')
    try {
      const remoteAttempts = await getQuizAttempts()
      const saved = readQuizHistory()
      const savedKeys = new Set(saved.map((item) => `${item.date}|${item.title}|${item.percent}`))
      const remote = (remoteAttempts || []).filter((item) => !savedKeys.has(`${item.date}|${item.title}|${item.percent}`))
      const combined = [...saved, ...remote.map((item) => ({ ...item, quizId: null, local: false }))]
      combined.sort((a, b) => String(b.date).localeCompare(String(a.date)))
      setAttempts(combined)
    } catch (requestError) {
      setError(requestError.message || 'Quiz history could not be loaded.')
    } finally { setLoading(false) }
  }

  useEffect(() => { loadHistory() }, [])

  return <div className="study-page ruled-page quiz-history-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Your practice</p><h1>Quiz history</h1><p className="study-lede">A record of the things you have tested yourself on.</p></div><div className="history-heading-actions"><span className="material-total">{loading ? 'Loading' : `${attempts.length} ${attempts.length === 1 ? 'attempt' : 'attempts'}`}</span><Link className="ui-button ui-button-primary" to="/app/materials">Start a quiz</Link></div></header>
    <section className="quiz-history-content" aria-label="Past quiz attempts">
      {loading ? <div className="ui-skeleton study-skeleton" role="status" aria-label="Loading quiz history"><span /><span /><span /><span /></div> : error ? <div className="ui-error" role="alert"><h3>Could not load quiz history</h3><p>{error}</p><button className="ui-button" onClick={loadHistory}>Try again</button></div> : attempts.length === 0 ? <EmptyQuizHistory /> : <div className="quiz-history-table-wrap"><table className="quiz-history-table"><thead><tr><th scope="col">Quiz</th><th scope="col">Date</th><th scope="col">Score</th><th scope="col"><span className="visually-hidden">Review</span></th></tr></thead><tbody>{attempts.map((attempt, index) => <tr key={attempt.quizId || `${attempt.date}-${attempt.title}-${index}`}><td className="quiz-history-title">{attempt.title || 'Study quiz'}</td><td className="quiz-history-date">{formatAttemptDate(attempt.date)}</td><td><span className={`quiz-score-badge ${Number(attempt.percent) < 60 ? 'is-weak' : ''}`}>{attempt.percent}%</span></td><td className="quiz-history-review">{attempt.quiz && attempt.submission ? <Link className="ui-button ui-button-text text-button" to={`/app/quiz/${encodeURIComponent(attempt.quizId)}`} state={{ quiz: attempt.quiz, attempt }}>Review attempt</Link> : <span>Attempt details unavailable</span>}</td></tr>)}</tbody></table></div>}
    </section>
  </div>
}

function answerText(question, answer) {
  if (answer === undefined || answer === null || String(answer).trim() === '') return 'No answer'
  return String(answer)
}

function QuizResults({ quiz, answers, result, onRetake, onSchedule }) {
  const scorePercent = Number(result.percent) || 0
  const resultById = useMemo(() => new Map((result.results || []).map((item) => [item.questionId, item])), [result])
  const topicRows = Array.isArray(result.perTopic)
    ? result.perTopic
    : Object.entries(result.perTopic || {}).map(([topic, values]) => ({ topic, ...values }))
  const perTopic = topicRows.map((item) => ({ ...item, value: Number(item.percent ?? (item.total ? Math.round((item.correct / item.total) * 100) : 0)) }))

  return <div className="quiz-results">
    <div className="quiz-result-header"><p className="eyebrow"><span className="eyebrow-rule" />Quiz complete <ModeBadge mode={quiz.mode} /></p><div className="quiz-score-large">{scorePercent}<span>%</span></div><p className="quiz-result-label">{result.score} of {result.total} correct</p><div className="quiz-result-rule"><span style={{ width: `${Math.max(0, Math.min(100, scorePercent))}%` }} /></div></div>
    <section className="quiz-topic-results"><h2>By topic</h2>{perTopic.length ? <div className="quiz-topic-bars">{perTopic.map((topic) => <div className={`quiz-topic-row ${topic.value < 60 ? 'is-weak' : ''}`} key={topic.topic}><span className="quiz-topic-name">{topic.topic}{topic.value < 60 ? ' · Needs practice' : ''}</span><div className="ui-topic-track quiz-topic-track"><span style={{ width: `${Math.max(0, Math.min(100, topic.value))}%` }} /></div><span className="quiz-topic-value">{topic.value}%</span></div>)}</div> : <p className="quiz-no-topic-data">Topic breakdown is not available for this attempt.</p>}</section>
    <section className="question-review"><h2>Question review</h2><div className="question-review-list">{quiz.questions.map((question, index) => {
      const detail = resultById.get(question.id) || {}
      const given = answerText(question, answers[question.id])
      return <article className={`review-question ${detail.correct ? 'is-correct' : 'is-incorrect'}`} key={question.id}>
        <div className="review-question-heading"><span>Question {index + 1}</span><span className="review-mark">{detail.correct ? 'Correct' : 'Review'}</span></div>
        <h3>{question.question}</h3>
        <div className="review-answer-grid"><div><span className="review-label">Your answer</span><p className="review-answer">{given}</p></div><div><span className="review-label">Correct answer</span><p className="review-answer">{detail.correctAnswer || 'Not provided'}</p></div></div>
        {detail.explanation && <div className="review-explanation"><span className="review-label">Explanation</span><p>{detail.explanation}</p></div>}
        {question.type === 'short_answer' && detail.feedback && <div className="review-feedback"><span className="review-label">AI feedback</span><p>{detail.feedback}</p></div>}
      </article>
    })}</div></section>
    <div className="quiz-result-actions"><button className="ui-button ui-button-primary" onClick={onRetake}>Retake quiz</button><button className="ui-button" onClick={onSchedule}>Open study schedule</button><Link className="quiz-back-link" to="/app/quiz">Back to quiz history</Link></div>
  </div>
}

export function QuizPage() {
  const { quizId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const showToast = useToast()
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [questionIndex, setQuestionIndex] = useState(0)
  const [result, setResult] = useState(null)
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
        const savedAttempt = location.state?.attempt?.quizId === quizId ? location.state.attempt : readQuizHistory().find((item) => item.quizId === quizId)
        setQuiz(loadedQuiz)
        setAnswers(savedAttempt?.answers || {})
        setResult(savedAttempt?.submission || null)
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
  }, [quizId, location.state, reloadCount])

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
      setResult(submission)
      writeQuizHistory(attempt)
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
    setAnswers({}); setQuestionIndex(0); setResult(null); setConfirmation(false); setError('')
    navigate(`/app/quiz/${encodeURIComponent(quiz.quizId)}`, { replace: true, state: { quiz } })
    scrollPageTop()
  }

  if (loading) return <div className="study-page ruled-page"><p className="eyebrow"><span className="eyebrow-rule" />Your quiz</p><div className="ui-skeleton study-skeleton" role="status"><span /><span /><span /></div></div>
  if (error && !quiz) return <div className="study-page ruled-page quiz-unavailable"><Link className="back-link" to="/app/quiz">Back to quiz history</Link><div className="ui-error" role="alert"><h3>Quiz unavailable</h3><p>{error}</p><button className="ui-button" onClick={() => setReloadCount((count) => count + 1)}>Try again</button><Link className="ui-button" to="/app/materials">Choose study material</Link></div></div>
  if (!quiz || !questions.length) return <div className="study-page ruled-page"><div className="ui-error" role="alert"><h3>This quiz has no questions</h3><p>Start another quiz from your study materials.</p><Link className="ui-button" to="/app/materials">Go to materials</Link></div></div>

  if (result) return <div className="study-page ruled-page quiz-page"><Link className="back-link" to="/app/quiz">Back to quiz history</Link><QuizResults quiz={quiz} answers={answers} result={result} onRetake={retake} onSchedule={() => navigate('/app/schedule')} /></div>

  return <div className="study-page ruled-page quiz-page">
    <Link className="back-link" to="/app/quiz">Back to quiz history</Link>
    <header className="quiz-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />{quiz.title || 'Study quiz'} <ModeBadge mode={quiz.mode} /></p><h1>Question {questionIndex + 1} <span>of {questions.length}</span></h1></div><span className="quiz-answered-count">{answeredCount} answered</span></header>
    <div className="quiz-progress" role="progressbar" aria-label="Quiz progress" aria-valuemin="1" aria-valuemax={questions.length} aria-valuenow={questionIndex + 1}><span style={{ width: `${progress}%` }} /></div>
    <nav className="question-palette" aria-label="Question palette">{questions.map((question, index) => <button key={question.id} className={`${index === questionIndex ? 'is-current ' : ''}${String(answers[question.id] ?? '').trim() ? 'is-answered' : ''}`} aria-label={`Question ${index + 1}${String(answers[question.id] ?? '').trim() ? ', answered' : ', unanswered'}${index === questionIndex ? ', current' : ''}`} aria-current={index === questionIndex ? 'step' : undefined} onClick={() => { setQuestionIndex(index); setConfirmation(false) }}>{index + 1}</button>)}</nav>

    <section className="quiz-question-panel" aria-labelledby="current-question" aria-live="polite" aria-atomic="true" key={currentQuestion.id}>
      <p className="quiz-question-type">{currentQuestion.type === 'mcq' ? 'Multiple choice' : currentQuestion.type === 'true_false' ? 'True or false' : 'Short answer'}{currentQuestion.topic ? ` · ${currentQuestion.topic}` : ''}</p>
      <h2 id="current-question" tabIndex="-1">{currentQuestion.question}</h2>
      {(currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false') && <fieldset className="quiz-answer-options"><legend className="visually-hidden">Choose one answer</legend>{(currentQuestion.type === 'true_false' ? (currentQuestion.options?.length ? currentQuestion.options : ['True', 'False']) : currentQuestion.options || []).map((option) => <label className={`quiz-answer-option ${answers[currentQuestion.id] === option ? 'is-selected' : ''}`} key={option}><input type="radio" name={`answer-${currentQuestion.id}`} value={option} checked={answers[currentQuestion.id] === option} onChange={() => changeAnswer(option)} /><span className="quiz-radio-mark" aria-hidden="true" /><span>{option}</span></label>)}</fieldset>}
      {currentQuestion.type === 'short_answer' && <label className="quiz-short-answer">Your answer<textarea rows="5" value={answers[currentQuestion.id] || ''} placeholder="Write a short answer in your own words" onChange={(event) => changeAnswer(event.target.value)} /></label>}
    </section>

    {error && <div className="study-error" role="alert"><span>{error}</span><button className="ui-button ui-button-text text-button" onClick={doSubmit}>Try submitting again</button></div>}
    {confirmation && <div className="ui-confirm quiz-submit-confirm" role="group" aria-live="polite" aria-labelledby="confirm-title" aria-describedby="confirm-description"><div><h2 id="confirm-title">A few questions are unanswered</h2><p id="confirm-description">You have {unansweredCount} unanswered {unansweredCount === 1 ? 'question' : 'questions'}. Submit your quiz anyway?</p></div><div className="quiz-confirm-actions"><button className="ui-button" onClick={() => setConfirmation(false)}>Keep answering</button><button className="ui-button ui-button-primary" disabled={submitting} onClick={doSubmit}>{submitting ? 'Submitting…' : 'Submit anyway'}</button></div></div>}

    <div className="quiz-navigation"><button className="ui-button" disabled={questionIndex === 0} onClick={() => { setQuestionIndex((index) => index - 1); setConfirmation(false) }}>Previous</button><span>{answeredCount} of {questions.length} answered</span><button className="ui-button" disabled={questionIndex === questions.length - 1} onClick={() => { setQuestionIndex((index) => index + 1); setConfirmation(false) }}>Next</button></div>
    <div className="quiz-submit-row"><button className="ui-button ui-button-primary" disabled={submitting} onClick={submitClick}>{submitting ? 'Submitting quiz…' : 'Submit quiz'}</button></div>
  </div>
}
