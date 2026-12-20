import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  askTutor, deleteTutorConversation, getMaterials,
} from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import './tutor.css'
import './voice.css'

const SUGGESTIONS = [
  'Explain Chapter 3',
  'Summarise page 25',
  'Generate questions from page 25',
]

function citationLabel(page, pageKind) {
  return pageKind === 'section' ? `section ${page}` : `p. ${page}`
}

export function TutorPage() {
  const { learningMode } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const [materials, setMaterials] = useState([])
  const [materialId, setMaterialId] = useState('')
  const [loadingMaterials, setLoadingMaterials] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [conversationId, setConversationId] = useState('')
  const [pageKind, setPageKind] = useState('page')
  const [turns, setTurns] = useState([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState({})
  const [listening, setListening] = useState(false)

  useEffect(() => {
    let active = true
    setLoadingMaterials(true)
    getMaterials()
      .then((list) => {
        if (!active) return
        setMaterials(list || [])
        if (list?.length) {
          setMaterialId(list[0].id)
          setPageKind(String(list[0].filename || '').toLowerCase().endsWith('.pdf') ? 'page' : 'section')
        }
      })
      .catch((err) => {
        if (active) setLoadError(err.message || 'Could not load your materials.')
      })
      .finally(() => {
        if (active) setLoadingMaterials(false)
      })
    return () => { active = false }
  }, [])

  function handleMaterialChange(nextId) {
    setMaterialId(nextId)
    setConversationId('')
    setTurns([])
    setExpanded({})
    setError('')
    const selected = materials.find((item) => item.id === nextId)
    setPageKind(String(selected?.filename || '').toLowerCase().endsWith('.pdf') ? 'page' : 'section')
  }

  async function clearConversation() {
    const activeId = conversationId
    setConversationId('')
    setTurns([])
    setExpanded({})
    setError('')
    if (activeId) {
      try { await deleteTutorConversation(activeId) } catch { /* local state is already cleared */ }
    }
  }

  async function sendQuestion(text, options = {}) {
    const trimmed = String(text || '').trim()
    if (!materialId || !trimmed || asking) return
    setAsking(true)
    setError('')
    try {
      const response = await askTutor({
        materialId,
        question: trimmed,
        mode: learningMode,
        ...(conversationId ? { conversationId } : {}),
        ...(options.allowGeneral ? { allowGeneral: true } : {}),
      })
      setConversationId(response.conversationId || conversationId)
      if (response.pageKind) setPageKind(response.pageKind)
      setTurns((current) => [
        ...current,
        {
          id: `${Date.now()}-${current.length}`,
          question: trimmed,
          answer: response.answer,
          citations: response.citations || [],
          grounded: Boolean(response.grounded),
          mode: learningMode,
          pageKind: response.pageKind || pageKind,
          quiz: response.quiz || null,
        },
      ])
      setQuestion('')
    } catch (err) {
      const message = err.message || 'The tutor could not answer right now.'
      setError(message)
      showToast(message)
    } finally {
      setAsking(false)
    }
  }

  function toggleCitation(turnId, page) {
    const key = `${turnId}:${page}`
    setExpanded((current) => ({ ...current, [key]: !current[key] }))
  }

  function startMicInput() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      showToast('Speech recognition is unavailable in this browser. Type your question instead.')
      return
    }
    if (listening) return
    const recognition = new Recognition()
    recognition.lang = 'en-IN'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onstart = () => setListening(true)
    recognition.onerror = (event) => {
      setListening(false)
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showToast('Microphone permission was denied.')
      } else if (event.error === 'no-speech') {
        showToast('No speech detected. Try again.')
      } else if (event.error === 'network') {
        showToast('Network error during speech recognition.')
      }
    }
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript.trim()) {
        setQuestion(transcript.trim())
        sendQuestion(transcript.trim())
      }
    }
    recognition.onend = () => setListening(false)
    try { recognition.start() } catch { setListening(false) }
  }

  if (loadingMaterials) {
    return (
      <div className="study-page ruled-page tutor-page">
        <p className="eyebrow"><span className="eyebrow-rule" />Ask your document</p>
        <div className="ui-skeleton study-skeleton" role="status"><span /><span /><span /></div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="study-page ruled-page tutor-page">
        <div className="ui-error" role="alert"><h3>Could not load materials</h3><p>{loadError}</p></div>
      </div>
    )
  }

  if (!materials.length) {
    return (
      <div className="study-page ruled-page tutor-page">
        <header className="study-page-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-rule" />Document tutor</p>
            <h1>Ask your document</h1>
            <p className="study-lede">Get grounded answers with exact citations from your notes.</p>
          </div>
        </header>
        <div className="ui-empty empty-note">
          <h3>No materials uploaded yet.</h3>
          <p>Upload a PDF, DOCX, or TXT file first, then ask questions directly against it.</p>
          <Link className="ui-button ui-button-text text-button" to="/app/materials">Go to materials</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="study-page ruled-page tutor-page">
      <header className="study-page-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-rule" />Document tutor</p>
          <h1>Ask your document</h1>
          <p className="study-lede">Answers come only from your uploaded material, with clickable source citations.</p>
        </div>
      </header>

      <div className="tutor-controls">
        <label className="ui-field tutor-material-field">
          Material
          <select value={materialId} onChange={(event) => handleMaterialChange(event.target.value)} disabled={asking}>
            {materials.map((item) => (
              <option key={item.id} value={item.id}>{item.title} ({item.filename})</option>
            ))}
          </select>
        </label>
        {turns.length > 0 && (
          <button type="button" className="ui-button" onClick={clearConversation} disabled={asking}>
            New conversation
          </button>
        )}
      </div>

      <div className="tutor-suggestions" aria-label="Suggested prompts">
        {SUGGESTIONS.map((chip) => (
          <button key={chip} type="button" className="tutor-chip" disabled={asking} onClick={() => sendQuestion(chip)}>
            {chip}
          </button>
        ))}
      </div>

      <section className="tutor-chat" aria-live="polite" aria-label="Tutor conversation">
        {turns.length === 0 && !asking && (
          <p className="tutor-empty">
            Pick a suggestion above or ask a question about this document. Follow-ups remember the last 6 turns.
          </p>
        )}

        {turns.map((turn) => {
          const activeKind = turn.pageKind || pageKind
          return (
            <div className="tutor-turn" key={turn.id}>
              <div className="tutor-message is-user">
                <p>{turn.question}</p>
              </div>
              <article className={`tutor-message is-assistant ${turn.grounded ? '' : 'is-ungrounded'}`}>
                <div className="tutor-message-head">
                  <span>Document tutor</span>
                  <ModeBadge mode={turn.mode} />
                </div>

                {!turn.grounded && (
                  <div className="tutor-not-found" role="status">
                    <strong>Not found in your document</strong>
                    <button
                      type="button"
                      className="ui-button ui-button-text text-button"
                      disabled={asking}
                      onClick={() => sendQuestion(turn.question, { allowGeneral: true })}
                    >
                      Allow general knowledge
                    </button>
                  </div>
                )}

                <p>{turn.answer}</p>

                {turn.citations.length > 0 && (
                  <div className="tutor-citations" aria-label="Source citations">
                    {turn.citations.map((citation) => {
                      const key = `${turn.id}:${citation.page}`
                      const isOpen = Boolean(expanded[key])
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`tutor-citation-chip ${isOpen ? 'is-open' : ''}`}
                          aria-expanded={isOpen}
                          onClick={() => toggleCitation(turn.id, citation.page)}
                        >
                          {citationLabel(citation.page, activeKind)}
                        </button>
                      )
                    })}
                  </div>
                )}

                {turn.citations.map((citation) => {
                  const key = `${turn.id}:${citation.page}`
                  if (!expanded[key]) return null
                  return (
                    <div className="tutor-snippet" key={`snippet-${key}`}>
                      <small>{citationLabel(citation.page, activeKind)}</small>
                      <p>{citation.snippet}</p>
                    </div>
                  )
                })}

                {turn.quiz?.quizId && (
                  <div className="tutor-quiz-action">
                    <button
                      type="button"
                      className="ui-button ui-button-primary"
                      onClick={() => navigate(`/app/quiz/${encodeURIComponent(turn.quiz.quizId)}`, { state: { quiz: turn.quiz } })}
                    >
                      Open quiz ({turn.quiz.questions?.length || 0} questions)
                    </button>
                  </div>
                )}
              </article>
            </div>
          )
        })}

        {asking && (
          <div className="tutor-message is-assistant">
            <div className="tutor-message-head"><span>Searching your document…</span></div>
            <div className="ui-skeleton study-skeleton" role="status"><span /><span /></div>
          </div>
        )}
      </section>

      {error && <div className="study-error" role="alert"><span>{error}</span></div>}

      <form
        className="tutor-form"
        onSubmit={(event) => {
          event.preventDefault()
          sendQuestion(question)
        }}
      >
        <label className="visually-hidden" htmlFor="tutor-question">Ask a question</label>
        <input
          id="tutor-question"
          type="text"
          value={question}
          disabled={asking}
          placeholder="Ask about a topic, page 25, Chapter 3, or say “simplify”…"
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button
          type="button"
          className={`ui-button tutor-mic-button ${listening ? 'is-listening' : ''}`}
          disabled={asking}
          onClick={startMicInput}
          aria-label="Ask using microphone"
        >
          {listening ? 'Listening…' : 'Mic'}
        </button>
        <button type="submit" className="ui-button ui-button-primary" disabled={asking || !question.trim()}>
          {asking ? 'Asking…' : 'Ask'}
        </button>
      </form>
    </div>
  )
}
