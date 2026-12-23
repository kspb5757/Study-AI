import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, CheckSquare, RotateCw, Sparkles } from 'lucide-react'
import { createRemediation, getIntelligenceOverview, getRemediations } from './api.js'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Skeleton,
} from './components/ui/index.js'

export default function CoachPage() {
  const [data, setData] = useState({ topics: [], wrongQuestions: [], behaviour: {} })
  const [savedRemediations, setSavedRemediations] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [help, setHelp] = useState(null)

  async function loadCoach() {
    setLoading(true)
    setError('')
    try {
      const [overview, saved] = await Promise.all([
        getIntelligenceOverview(),
        getRemediations().catch(() => []),
      ])
      setData(overview || { topics: [], wrongQuestions: [], behaviour: {} })
      setSavedRemediations(saved || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCoach()
    const onUpdate = () => loadCoach()
    window.addEventListener('studyai:progress-updated', onUpdate)
    return () => window.removeEventListener('studyai:progress-updated', onUpdate)
  }, [])

  function findSaved(item) {
    return savedRemediations.find(
      (r) => r.topic === item.topic && (!item.materialId || r.materialId === item.materialId),
    )
  }

  async function openNotes(item, force = false) {
    if (busy) return
    const existing = !force ? findSaved(item) : null
    if (existing && existing.explanation) {
      setHelp({
        id: existing.id,
        topic: existing.topic,
        materialId: existing.materialId,
        explanation: existing.explanation,
        quiz: { quizId: existing.quizId },
        reused: true,
      })
      return
    }
    setBusy(item.topic)
    setError('')
    try {
      const res = await createRemediation({ topic: item.topic, materialId: item.materialId, force })
      setHelp({ ...res, topic: item.topic, materialId: item.materialId })
      getRemediations().then((list) => setSavedRemediations(list || [])).catch(() => {})
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <PageHeader
        eyebrow="Learning intelligence"
        title="Coach"
        description="See where you are weak, review wrong answers, and get focused notes from your own materials."
      />

      {error && <ErrorBanner message={error} onRetry={loadCoach} />}

      {loading ? (
        <Skeleton lines={4} label="Loading coach overview" />
      ) : help ? (
        <Card variant="notebook" as="article">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Badge variant="highlight">Topic notes · {help.topic || 'Revision'}</Badge>
              {help.reused && <Badge variant="success">Saved notes</Badge>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {help.topic && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(busy)}
                  loading={busy === help.topic}
                  onClick={() => openNotes({ topic: help.topic, materialId: help.materialId }, true)}
                >
                  <RotateCw size={14} aria-hidden="true" />
                  Regenerate notes
                </Button>
              )}
              <Button variant="text" size="sm" onClick={() => setHelp(null)}>
                <ArrowLeft size={15} aria-hidden="true" />
                Back to topics
              </Button>
            </div>
          </div>

          <h2 style={{ marginBottom: 12 }}>{help.explanation?.simplifiedExplanation}</h2>

          {help.explanation?.keyPoints?.length > 0 && (
            <ul className="oc-key-points" style={{ margin: '16px 0' }}>
              {help.explanation.keyPoints.map((pt, idx) => (
                <li key={`${idx}-${pt}`}>
                  <mark className="oc-highlight">{pt}</mark>
                </li>
              ))}
            </ul>
          )}

          {help.explanation?.example && (
            <p className="oc-reading-prose" style={{ marginBottom: 12 }}>
              <strong>Example: </strong>{help.explanation.example}
            </p>
          )}

          {help.explanation?.commonMistakes?.length > 0 && (
            <div style={{ marginBottom: 12, fontSize: 'var(--text-14)' }}>
              <strong>Common mistakes:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {help.explanation.commonMistakes.map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {help.explanation?.citations?.length > 0 && (
            <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-14)', color: 'var(--text-soft)', marginBottom: 20 }}>
              <BookOpen size={15} aria-hidden="true" />
              Pages to revise: {[...new Set(help.explanation.citations.map((c) => c.page).filter(Boolean))].map((p) => `p. ${p}`).join(', ')}
            </p>
          )}

          {help.quiz?.quizId && (
            <div>
              <Link className="oc-btn oc-btn--primary" to={`/app/quiz/${help.quiz.quizId}`}>
                Start 5 practice questions
              </Link>
            </div>
          )}
        </Card>
      ) : (data.behaviour?.quizzesTaken ?? 0) === 0 && !data.topics?.length ? (
        <EmptyState
          icon={CheckSquare}
          title="Take a quiz first"
          description="Complete at least one quiz so Coach can find your weak topics, show wrong answers, and create targeted revision notes from your materials."
          action={<Link className="oc-btn oc-btn--primary" to="/app/quiz">Go to Quiz</Link>}
        />
      ) : (
        <>
          <Card>
            <p style={{ fontSize: 'var(--text-16)' }}>
              Quizzes taken: <strong>{data.behaviour.quizzesTaken || 0}</strong> · Average score: <strong>{data.behaviour.averageScore || 0}%</strong> · Strongest question type: <strong>{data.behaviour.strongestType || 'not determined yet'}</strong> · Weakest: <strong>{data.behaviour.weakestType || 'not determined yet'}</strong>.
            </p>
          </Card>

          {data.topics?.length ? (
            <section aria-label="Topics by accuracy">
              <h2 style={{ marginBottom: 12 }}>Topics to focus on (weakest first)</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-4)' }}>
                {data.topics.map((item) => {
                  const isStruggling = item.status === 'struggling'
                  const hasSaved = Boolean(findSaved(item))
                  return (
                    <Card
                      as="article"
                      key={`${item.materialId}-${item.topic}`}
                      style={isStruggling ? { borderLeft: '4px solid var(--margin-red)' } : undefined}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                        <Badge variant={isStruggling ? 'danger' : item.status === 'mastered' ? 'success' : 'neutral'}>
                          {item.status}
                        </Badge>
                        <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>{item.trend}</span>
                      </div>
                      <h3 style={{ fontSize: 'var(--text-20)', marginBottom: 4 }}>{item.topic}</h3>
                      <p style={{ fontSize: 13, color: 'var(--text-soft)', marginBottom: 6 }}>
                        Material: <strong>{item.materialTitle || 'Study material'}</strong>
                      </p>
                      <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)', marginBottom: 8 }}>
                        {item.latestPercent}% accuracy · {item.attempts} {item.attempts === 1 ? 'attempt' : 'attempts'}
                      </p>
                      {item.pagesToRevise?.length > 0 && (
                        <p style={{ fontSize: 13, color: 'var(--navy)', marginBottom: 14 }}>
                          Pages to revise: {item.pagesToRevise.map((p) => `p. ${p}`).join(', ')}
                        </p>
                      )}
                      <Button
                        variant={isStruggling ? 'primary' : 'secondary'}
                        size="sm"
                        disabled={Boolean(busy)}
                        loading={busy === item.topic}
                        onClick={() => openNotes(item, false)}
                      >
                        {busy === item.topic ? 'Preparing notes…' : hasSaved ? 'Open saved notes' : 'Get notes'}
                      </Button>
                    </Card>
                  )
                })}
              </div>
            </section>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="No topic breakdown yet"
              description="Complete a quiz with topic tags to unlock personalised topic coaching."
              action={<Link className="oc-btn oc-btn--primary" to="/app/quiz">Go to Quiz</Link>}
            />
          )}

          {data.wrongQuestions?.length > 0 && (
            <Card as="section" aria-label="Questions you got wrong">
              <CardHeader title="Questions to review" subtitle="Incorrect answers from your recent quizzes" />
              <div style={{ display: 'grid', gap: 14 }}>
                {data.wrongQuestions.map((wq, idx) => (
                  <div
                    key={`${wq.quizId}-${idx}`}
                    style={{
                      padding: 14,
                      background: 'var(--page)',
                      borderRadius: 'var(--radius-control)',
                      border: '1px solid var(--border)',
                      borderLeft: '3px solid var(--margin-red)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <Badge variant="danger">{wq.topic}</Badge>
                      <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>{wq.quizTitle}</span>
                    </div>
                    <strong style={{ display: 'block', color: 'var(--navy)', marginBottom: 6 }}>{wq.question}</strong>
                    <p style={{ fontSize: 'var(--text-14)', marginBottom: 4 }}>
                      <span style={{ color: 'var(--margin-red)', fontWeight: 600 }}>Your answer: </span>
                      {wq.yourAnswer ? String(wq.yourAnswer) : 'No answer'}
                    </p>
                    <p style={{ fontSize: 'var(--text-14)', marginBottom: 4 }}>
                      <span style={{ color: 'var(--success)', fontWeight: 600 }}>Correct answer: </span>
                      {wq.correctAnswer}
                    </p>
                    {wq.explanation && (
                      <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)', marginTop: 4 }}>
                        {wq.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
