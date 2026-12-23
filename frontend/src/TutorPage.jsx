import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { BookOpen, HelpCircle, Mic, RotateCcw, Send } from 'lucide-react'
import {
  askTutor, deleteTutorConversation, getMaterials,
} from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  PageHeader,
  Select,
  Skeleton,
  TypingDots,
} from './components/ui/index.js'
import './tutor.css'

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

  if (loadingMaterials) return <div className="oc-tutor-page"><Skeleton lines={4} /></div>
  if (loadError) return <div className="oc-tutor-page"><ErrorBanner title="Could not load materials" message={loadError} /></div>

  if (!materials.length) {
    return (
      <div className="oc-tutor-page">
        <PageHeader
          eyebrow="Document tutor"
          title="Ask your document"
          description="Get grounded answers with exact citations from your notes."
        />
        <EmptyState
          icon={HelpCircle}
          title="No materials uploaded yet."
          description="Upload a PDF, DOCX, or TXT file first, then ask questions directly against it."
          action={<Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link>}
        />
      </div>
    )
  }

  return (
    <div className="oc-tutor-page">
      <PageHeader
        eyebrow="Document tutor"
        title="Ask your document"
        description="Answers come only from your uploaded material, with clickable source citations."
      />

      <div className="oc-tutor-toolbar">
        <Field label="Material">
          {(props) => (
            <Select
              {...props}
              value={materialId}
              onChange={(event) => handleMaterialChange(event.target.value)}
              disabled={asking}
            >
              {materials.map((item) => (
                <option key={item.id} value={item.id}>{item.title} ({item.filename})</option>
              ))}
            </Select>
          )}
        </Field>
        {turns.length > 0 && (
          <Button variant="secondary" onClick={clearConversation} disabled={asking}>
            <RotateCcw size={15} aria-hidden="true" />
            New conversation
          </Button>
        )}
      </div>

      <div className="oc-suggestions" aria-label="Suggested prompts">
        {SUGGESTIONS.map((chip) => (
          <button
            key={chip}
            type="button"
            className="oc-suggestion-chip"
            disabled={asking}
            onClick={() => sendQuestion(chip)}
          >
            {chip}
          </button>
        ))}
      </div>

      <section className="oc-chat-stream" aria-live="polite" aria-label="Tutor conversation">
        {turns.length === 0 && !asking && (
          <Card>
            <p style={{ color: 'var(--text-soft)' }}>
              Pick a suggestion above or ask a question about this document. Follow-ups remember the last 6 turns.
            </p>
          </Card>
        )}

        {turns.map((turn) => {
          const activeKind = turn.pageKind || pageKind
          return (
            <motion.div
              className="oc-chat-turn"
              key={turn.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="oc-msg-user">
                <p>{turn.question}</p>
              </div>

              <Card
                as="article"
                variant={turn.grounded ? 'notebook' : 'default'}
                className={`oc-msg-assistant ${turn.grounded ? '' : 'is-ungrounded'}`}
              >
                <div className="oc-msg-head">
                  <span>Document tutor</span>
                  <ModeBadge mode={turn.mode} />
                </div>

                {!turn.grounded && (
                  <div className="oc-ungrounded-bar" role="status">
                    <strong>Not found in your document</strong>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={asking}
                      onClick={() => sendQuestion(turn.question, { allowGeneral: true })}
                    >
                      Allow general knowledge
                    </Button>
                  </div>
                )}

                <p className="oc-reading-prose">{turn.answer}</p>

                {turn.citations.length > 0 && (
                  <div className="oc-citations-row" aria-label="Source citations">
                    {turn.citations.map((citation) => {
                      const key = `${turn.id}:${citation.page}`
                      const isOpen = Boolean(expanded[key])
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`oc-citation-chip ${isOpen ? 'is-open' : ''}`}
                          aria-expanded={isOpen}
                          onClick={() => toggleCitation(turn.id, citation.page)}
                        >
                          <BookOpen size={13} aria-hidden="true" />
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
                    <div className="oc-citation-snippet" key={`snippet-${key}`}>
                      <small>{citationLabel(citation.page, activeKind)}</small>
                      <p>{citation.snippet}</p>
                    </div>
                  )
                })}

                {turn.quiz?.quizId && (
                  <div style={{ marginTop: 16 }}>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => navigate(`/app/quiz/${encodeURIComponent(turn.quiz.quizId)}`, { state: { quiz: turn.quiz } })}
                    >
                      Open quiz ({turn.quiz.questions?.length || 0} questions)
                    </Button>
                  </div>
                )}
              </Card>
            </motion.div>
          )
        })}

        {asking && (
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span style={{ fontSize: 'var(--text-14)', fontWeight: 600, color: 'var(--text-soft)' }}>
                Searching your document
              </span>
              <TypingDots />
            </div>
            <Skeleton lines={2} />
          </Card>
        )}
      </section>

      {error && <ErrorBanner message={error} />}

      <form
        className="oc-chat-composer"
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
        <Button
          variant={listening ? 'danger' : 'secondary'}
          size="sm"
          disabled={asking}
          onClick={startMicInput}
          aria-label="Ask using microphone"
        >
          <Mic size={16} aria-hidden="true" />
          {listening ? 'Listening…' : 'Mic'}
        </Button>
        <Button type="submit" variant="primary" disabled={asking || !question.trim()}>
          <Send size={15} aria-hidden="true" />
          {asking ? 'Asking…' : 'Ask'}
        </Button>
      </form>
    </div>
  )
}
