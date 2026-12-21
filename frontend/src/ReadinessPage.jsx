import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getLatestExamPlan, getMaterial, getMaterials, predictExamReadiness,
} from './api.js'
import { useToast } from './ToastContext.jsx'
import './readiness.css'

const DISCLAIMER = 'Estimated readiness based on your StudyAI activity. It is not a prediction of exam results.'

function defaultExamDate() {
  const target = new Date()
  target.setDate(target.getDate() + 14)
  return target.toISOString().slice(0, 10)
}

function statusClass(status) {
  const key = String(status || '').toLowerCase()
  if (key === 'strong') return 'is-strong'
  if (key === 'weak') return 'is-weak'
  if (key === 'improving') return 'is-improving'
  if (key === 'needs revision') return 'is-needs-revision'
  return ''
}

function bandClass(label) {
  const key = String(label || '').toLowerCase()
  if (key === 'good') return 'is-good'
  if (key === 'moderate') return 'is-moderate'
  if (key === 'low') return 'is-low'
  return ''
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
    return () => { active = false }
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

  if (loading) {
    return (
      <div className="study-page ruled-page readiness-page">
        <p className="eyebrow"><span className="eyebrow-rule" />Exam readiness</p>
        <div className="ui-skeleton study-skeleton" role="status"><span /><span /><span /></div>
      </div>
    )
  }

  return (
    <div className="study-page ruled-page readiness-page">
      <header className="study-page-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-rule" />Estimate, not a guarantee</p>
          <h1>Exam readiness</h1>
          <p className="study-lede">{DISCLAIMER}</p>
        </div>
      </header>

      <form className="readiness-form" onSubmit={submitPrediction}>
        <div className="readiness-row">
          <label className="ui-field">
            Exam date
            <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} required />
          </label>
          <label className="ui-field">
            Hours per day
            <input type="number" min="0.5" max="16" step="0.5" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} required />
          </label>
        </div>

        {availableTopics.length > 0 && (
          <fieldset className="readiness-fieldset">
            <legend>Tick topics you have already completed</legend>
            <div className="readiness-check-grid">
              {availableTopics.map((topic) => (
                <label className="ui-checkbox" key={topic}>
                  <input
                    type="checkbox"
                    checked={completedTopics.includes(topic)}
                    onChange={() => toggleTopic(topic)}
                  />
                  <span>{topic}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {subjectsList.length > 0 && (
          <p className="study-lede">Grouping materials across {subjectsList.length} {subjectsList.length === 1 ? 'subject' : 'subjects'}: {subjectsList.join(', ')}.</p>
        )}

        {error && <div className="study-error" role="alert"><span>{error}</span></div>}

        <div>
          <button type="submit" className="ui-button ui-button-primary" disabled={submitting}>
            {submitting ? 'Estimating readiness…' : 'Estimate readiness'}
          </button>
        </div>
      </form>

      {!materials.length && (
        <div className="ui-empty empty-note">
          <h3>No study materials yet.</h3>
          <p>Upload notes and generate a summary so readiness can group your subjects and topics.</p>
          <Link className="ui-button ui-button-text text-button" to="/app/materials">Go to materials</Link>
        </div>
      )}

      {result && (
        <section className="readiness-results" aria-label="Readiness estimate results">
          <div className="readiness-hero">
            <div className="readiness-gauge-card">
              <span className="eyebrow">Estimated readiness</span>
              <div className="readiness-score-value">
                {result.hasEnoughData && result.readiness != null ? `${result.readiness}%` : '—'}
              </div>
              <div className="readiness-doughnut" role="img" aria-label={result.hasEnoughData && result.readiness != null ? `Estimated readiness ${result.readiness}%` : 'Estimated readiness not available'} style={{ '--readiness-percent': `${result.hasEnoughData && result.readiness != null ? result.readiness : 0}%` }}>
                <span className="readiness-doughnut-value">{result.hasEnoughData && result.readiness != null ? `${result.readiness}%` : '—'}</span>
              </div>
              <span className={`readiness-band-badge ${bandClass(result.label)}`}>
                {result.label}
              </span>
              <p className="readiness-disclaimer">{result.disclaimer || DISCLAIMER}</p>
            </div>

            <div className="readiness-components" aria-label="Readiness components">
              {[
                { label: 'Performance', weight: '50% weight', value: result.components?.performance, cls: '' },
                { label: 'Coverage', weight: '30% weight', value: result.components?.coverage, cls: 'is-coverage' },
                { label: 'Revision', weight: '20% weight', value: result.components?.revision, cls: 'is-revision' },
              ].map((bar) => (
                <div className="readiness-bar-row" key={bar.label}>
                  <span className="readiness-bar-label">
                    <strong>{bar.label}</strong>
                    <small>{bar.weight}</small>
                  </span>
                  <div className="readiness-bar-track" role="progressbar" aria-label={bar.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={bar.value ?? 0}>
                    <div className={`readiness-bar-fill ${bar.cls}`} style={{ width: `${Math.max(0, Math.min(100, bar.value ?? 0))}%` }} />
                  </div>
                  <span className="readiness-bar-value">{bar.value != null ? `${bar.value}%` : 'N/A'}</span>
                </div>
              ))}
            </div>
          </div>

          {result.explanation && (
            <p className="readiness-explanation">{result.explanation}</p>
          )}
          {result.planAssumptions && (
            <p className="readiness-explanation"><strong>Plan assumptions:</strong> {result.planAssumptions.replace(/^Plan assumptions:\s*/i, '')}</p>
          )}

          <div className={`readiness-pressure is-${result.timePressure}`}>
            <span>
              Estimated time needed: <strong>{result.hoursNeeded}h</strong> vs. available: <strong>{result.hoursAvailable}h</strong> ({result.daysRemaining} days left)
            </span>
            <span className="readiness-status-word">
              Time pressure: {result.timePressure}
            </span>
          </div>

          <section aria-labelledby="subject-readiness-title">
            <div className="section-title-row">
              <h2 id="subject-readiness-title">By subject</h2>
            </div>
            <div className="ui-table-wrap">
              <table className="ui-table">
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
                      <td>
                        <span className={`readiness-status-word ${statusClass(row.status)}`}>
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {Array.isArray(result.plan) && result.plan.length > 0 && (
            <section aria-labelledby="readiness-plan-title">
              <div className="section-title-row">
                <h2 id="readiness-plan-title">Personalised plan</h2>
                <span className="section-count">{result.plan.length} days</span>
              </div>
              <div className="readiness-plan-grid">
                {result.plan.map((day) => (
                  <article className="readiness-day" key={day.date}>
                    <div className="readiness-day-head">
                      <span>{day.date}</span>
                      <span className="readiness-status-word">{day.revision ? 'Revision day' : 'Study day'}</span>
                    </div>
                    {day.sessions?.length ? (
                      <ul className="readiness-sessions">
                        {day.sessions.map((session, idx) => (
                          <li key={`${day.date}-${idx}-${session.topic}`}>
                            <span><strong>{session.topic}</strong> — {session.task}{session.weak ? ' (Weak topic)' : ''}</span>
                            <small>{session.minutes} min</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="study-lede">No sessions scheduled.</p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </section>
      )}
    </div>
  )
}
