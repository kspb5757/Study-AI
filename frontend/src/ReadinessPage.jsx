import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import {
  getLatestExamPlan, getMaterial, getMaterials, predictExamReadiness,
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
  Skeleton,
  Table,
} from './components/ui/index.js'
import './readiness.css'

const DISCLAIMER = 'Estimated readiness based on your StudyAI activity. It is not a prediction of exam results.'

function defaultExamDate() {
  const target = new Date()
  target.setDate(target.getDate() + 14)
  return target.toISOString().slice(0, 10)
}

function statusVariant(status) {
  const key = String(status || '').toLowerCase()
  if (key === 'strong') return 'success'
  if (key === 'weak' || key === 'needs revision') return 'danger'
  if (key === 'improving') return 'highlight'
  return 'neutral'
}

function bandVariant(label) {
  const key = String(label || '').toLowerCase()
  if (key === 'good') return 'success'
  if (key === 'moderate') return 'warning'
  if (key === 'low') return 'danger'
  return 'neutral'
}

export function ReadinessPage() {
  const showToast = useToast()
  const [materials, setMaterials] = useState([])
  const [availableTopics, setAvailableTopics] = useState([])
  const [loading, setLoading] = useState(true)
  const [examDate, setExamDate] = useState(defaultExamDate)
  const [hoursPerDay, setHoursPerDay] = useState('2')
  const [completedTopics, setCompletedTopics] = useState([])
  const [result, setResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const [list, latest] = await Promise.all([getMaterials(), getLatestExamPlan().catch(() => null)])
        if (!active) return
        setMaterials(list || [])
        if (latest) {
          setResult(latest)
          if (latest.examDate) setExamDate(latest.examDate)
          if (latest.hoursPerDay) setHoursPerDay(String(latest.hoursPerDay))
          if (Array.isArray(latest.completedTopics)) setCompletedTopics(latest.completedTopics)
        }
        const details = await Promise.all(
          (list || []).slice(0, 20).map((item) => getMaterial(item.id).catch(() => null)),
        )
        if (!active) return
        const uniqueTopics = []
        const seen = new Set()
        for (const detail of details) {
          for (const topic of (detail?.topics || [])) {
            const clean = String(topic || '').trim()
            if (clean && !seen.has(clean.toLowerCase())) {
              seen.add(clean.toLowerCase())
              uniqueTopics.push(clean)
            }
          }
        }
        setAvailableTopics(uniqueTopics)
      } catch (err) {
        if (active) setError(err.message || 'Could not load readiness data.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    const onUpdate = () => load()
    window.addEventListener('studyai:progress-updated', onUpdate)
    return () => { active = false; window.removeEventListener('studyai:progress-updated', onUpdate) }
  }, [])

  const subjectsList = useMemo(() => {
    return [...new Set((materials || []).map((item) => item.subject || item.title).filter(Boolean))]
  }, [materials])

  function toggleTopic(topic) {
    setCompletedTopics((current) => (
      current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic]
    ))
  }

  async function submitPrediction(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const prediction = await predictExamReadiness({
        examDate,
        hoursPerDay: Number(hoursPerDay),
        completedTopics,
      })
      setResult(prediction)
      showToast('Readiness estimate updated.')
    } catch (err) {
      const message = err.message || 'Could not compute readiness estimate.'
      setError(message)
      showToast(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="oc-readiness-page"><Skeleton lines={4} /></div>

  return (
    <div className="oc-readiness-page">
      <PageHeader
        eyebrow="Estimate, not a guarantee"
        title="Exam readiness"
        description={DISCLAIMER}
      />

      <Card>
        <form style={{ display: 'grid', gap: 20 }} onSubmit={submitPrediction}>
          <div className="oc-readiness-row">
            <Field label="Exam date">
              {(props) => <Input {...props} type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} required />}
            </Field>
            <Field label="Hours per day">
              {(props) => <Input {...props} type="number" min="0.5" max="16" step="0.5" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} required />}
            </Field>
          </div>

          {availableTopics.length > 0 && (
            <fieldset className="oc-readiness-fieldset">
              <legend>Tick topics you have already completed</legend>
              <div className="oc-readiness-check-grid">
                {availableTopics.map((topic) => (
                  <Checkbox
                    key={topic}
                    label={topic}
                    checked={completedTopics.includes(topic)}
                    onChange={() => toggleTopic(topic)}
                  />
                ))}
              </div>
            </fieldset>
          )}

          {subjectsList.length > 0 && (
            <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
              Grouping materials across {subjectsList.length} {subjectsList.length === 1 ? 'subject' : 'subjects'}: {subjectsList.join(', ')}.
            </p>
          )}

          {error && <ErrorBanner message={error} />}

          <div>
            <Button type="submit" variant="primary" disabled={submitting} loading={submitting}>
              {submitting ? 'Estimating readiness…' : 'Estimate readiness'}
            </Button>
          </div>
        </form>
      </Card>

      {!materials.length && (
        <EmptyState
          icon={Compass}
          title="No study materials yet."
          description="Upload notes and generate a summary so readiness can group your subjects and topics."
          action={<Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link>}
        />
      )}

      {result && (
        <section style={{ display: 'grid', gap: 24 }} aria-label="Readiness estimate results">
          <div className="oc-readiness-hero">
            <Card className="oc-gauge-card">
              <span className="oc-eyebrow" style={{ margin: 0 }}>Estimated readiness</span>
              <div
                className="oc-dial"
                role="img"
                aria-label={result.hasEnoughData && result.readiness != null ? `Estimated readiness ${result.readiness}%` : 'Estimated readiness not available'}
                style={{ '--readiness-percent': `${result.hasEnoughData && result.readiness != null ? result.readiness : 0}%` }}
              >
                <span className="oc-dial-value">
                  {result.hasEnoughData && result.readiness != null ? <CountUp value={result.readiness} suffix="%" /> : '—'}
                </span>
              </div>
              <Badge variant={bandVariant(result.label)}>{result.label}</Badge>
              <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>{result.disclaimer || DISCLAIMER}</p>
            </Card>

            <Card className="oc-components-list" aria-label="Readiness components">
              {[
                { label: 'Performance', weight: '50% weight', value: result.components?.performance, color: 'var(--navy)' },
                { label: 'Coverage', weight: '30% weight', value: result.components?.coverage, color: 'var(--success)' },
                { label: 'Revision', weight: '20% weight', value: result.components?.revision, color: 'var(--warning)' },
              ].map((bar) => (
                <div className="oc-comp-row" key={bar.label}>
                  <div className="oc-comp-label">
                    <strong>{bar.label}</strong>
                    <small>{bar.weight}</small>
                  </div>
                  <div
                    className="oc-progress-track"
                    role="progressbar"
                    aria-label={bar.label}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={bar.value ?? 0}
                  >
                    <div
                      className="oc-progress-fill"
                      style={{ width: `${Math.max(0, Math.min(100, bar.value ?? 0))}%`, backgroundColor: bar.color }}
                    />
                  </div>
                  <strong style={{ textAlign: 'right', fontSize: 'var(--text-14)' }}>
                    {bar.value != null ? `${bar.value}%` : 'N/A'}
                  </strong>
                </div>
              ))}
            </Card>
          </div>

          {(result.explanation || result.planAssumptions) && (
            <Card>
              {result.explanation && <p className="oc-reading-prose" style={{ marginBottom: 8 }}>{result.explanation}</p>}
              {result.planAssumptions && (
                <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
                  <strong>Plan assumptions:</strong> {result.planAssumptions.replace(/^Plan assumptions:\s*/i, '')}
                </p>
              )}
            </Card>
          )}

          <Card>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <span style={{ fontSize: 'var(--text-14)' }}>
                Estimated time needed: <strong>{result.hoursNeeded}h</strong> vs. available: <strong>{result.hoursAvailable}h</strong> ({result.daysRemaining} days left)
              </span>
              <Badge variant={result.timePressure === 'high' ? 'danger' : result.timePressure === 'moderate' ? 'warning' : 'success'}>
                Time pressure: {result.timePressure}
              </Badge>
            </div>
          </Card>

          <section aria-labelledby="subject-readiness-title">
            <h2 id="subject-readiness-title" style={{ marginBottom: 12 }}>By subject</h2>
            <Table>
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Current performance</th>
                  <th scope="col">Preparation status</th>
                </tr>
              </thead>
              <tbody>
                {(result.subjects || []).map((row) => (
                  <tr key={row.subject}>
                    <td><strong>{row.subject}</strong></td>
                    <td>{row.performance != null ? `${row.performance}%` : 'Not enough data yet'}</td>
                    <td><Badge variant={statusVariant(row.status)}>{row.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>

          {Array.isArray(result.plan) && result.plan.length > 0 && (
            <section aria-labelledby="readiness-plan-title">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h2 id="readiness-plan-title">Personalised plan</h2>
                <Badge>{result.plan.length} days</Badge>
              </div>
              <div className="oc-plan-grid">
                {result.plan.map((day) => (
                  <Card as="article" key={day.date}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong>{day.date}</strong>
                      <Badge variant={day.revision ? 'highlight' : 'neutral'}>
                        {day.revision ? 'Revision day' : 'Study day'}
                      </Badge>
                    </div>
                    {day.sessions?.length ? (
                      <ul className="oc-plan-sessions">
                        {day.sessions.map((session, idx) => (
                          <li key={`${day.date}-${idx}-${session.topic}`}>
                            <span>
                              <strong>{session.topic}</strong> — {session.task}
                              {session.weak ? ' (Weak topic)' : ''}
                            </span>
                            <small style={{ whiteSpace: 'nowrap', color: 'var(--text-soft)' }}>{session.minutes} min</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p style={{ marginTop: 12, fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>No sessions scheduled.</p>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          )}
        </section>
      )}
    </div>
  )
}
