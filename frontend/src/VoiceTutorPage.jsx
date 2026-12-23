import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, BookOpen, Loader2, Mic, MicOff, RotateCcw, Send, Square, Volume2 } from 'lucide-react'
import { askTutor, deleteTutorConversation, getMaterials } from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorBanner,
  Field,
  PageHeader,
  Select,
  Skeleton,
  SoundWave,
} from './components/ui/index.js'
import './tutor.css'
import './voice.css'

const DEFAULT_LANGUAGE = 'en-IN'
const DEFAULT_RATE = 1

function getRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function speechErrorMessage(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'Microphone permission was denied. Allow microphone access in your browser settings and try again.'
  }
  if (code === 'no-speech') {
    return 'No speech was detected. Check your microphone and try speaking again.'
  }
  if (code === 'network') {
    return 'A network error interrupted speech recognition. Check your connection or use typed input below.'
  }
  if (code === 'audio-capture') {
    return 'No microphone was found on this device. You can type your question below.'
  }
  return `Speech recognition error (${code || 'unknown'}). Please try again or type your question.`
}

function citationLabel(page, pageKind) {
  return pageKind === 'section' ? `section ${page}` : `p. ${page}`
}

export function VoiceTutorPage() {
  const { learningMode } = useAuth()
  const showToast = useToast()
  const recognitionSupported = Boolean(getRecognitionCtor())
  const synthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

  const [materials, setMaterials] = useState([])
  const [materialId, setMaterialId] = useState('')
  const [loadingMaterials, setLoadingMaterials] = useState(true)
  const language = DEFAULT_LANGUAGE
  const [voices, setVoices] = useState([])
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('')
  const rate = DEFAULT_RATE
  const [handsFree, setHandsFree] = useState(false)
  const [conversationId, setConversationId] = useState('')
  const [pageKind, setPageKind] = useState('page')
  const [turns, setTurns] = useState([])
  const [typedQuestion, setTypedQuestion] = useState('')
  const [interimText, setInterimText] = useState('')
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')

  const recognitionRef = useRef(null)
  const handsFreeRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    handsFreeRef.current = handsFree
  }, [handsFree])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      try { recognitionRef.current?.abort() } catch { /* ignore */ }
      try { window.speechSynthesis?.cancel() } catch { /* ignore */ }
    }
  }, [])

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
      .catch((err) => { if (active) setError(err.message || 'Could not load materials.') })
      .finally(() => { if (active) setLoadingMaterials(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!synthesisSupported) return undefined
    function loadVoices() {
      const list = window.speechSynthesis.getVoices() || []
      setVoices(list)
    }
    loadVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices)
  }, [synthesisSupported])

  const filteredVoices = useMemo(() => {
    const langPrefix = language.split('-')[0].toLowerCase()
    const exact = voices.filter((v) => v.lang.toLowerCase() === language.toLowerCase())
    if (exact.length) return exact
    const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix))
    return sameLang.length ? sameLang : voices
  }, [voices, language])

  useEffect(() => {
    if (!filteredVoices.length) {
      setSelectedVoiceURI('')
      return
    }
    if (!filteredVoices.some((v) => v.voiceURI === selectedVoiceURI)) {
      const preferred =
        filteredVoices.find((v) => v.name.toLowerCase().includes('microsoft neerja online')) ||
        filteredVoices.find((v) => v.name.toLowerCase().includes('neerja')) ||
        filteredVoices[0]
      setSelectedVoiceURI(preferred.voiceURI)
    }
  }, [filteredVoices, selectedVoiceURI])

  function stopSpeaking() {
    handsFreeRef.current = false
    setHandsFree(false)
    try { window.speechSynthesis?.cancel() } catch { /* ignore */ }
    setSpeaking(false)
  }

  function speakText(text) {
    if (!synthesisSupported || !text) return
    try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = language
    utterance.rate = Number(rate) || 1
    const voice = filteredVoices.find((v) => v.voiceURI === selectedVoiceURI)
    if (voice) utterance.voice = voice
    utterance.onstart = () => { if (mountedRef.current) setSpeaking(true) }
    utterance.onend = () => {
      if (!mountedRef.current) return
      setSpeaking(false)
      if (handsFreeRef.current && recognitionSupported) {
        startListening()
      }
    }
    utterance.onerror = () => {
      if (mountedRef.current) setSpeaking(false)
    }
    window.speechSynthesis.speak(utterance)
  }

  async function askVoiceTutor(text) {
    const trimmed = String(text || '').trim()
    if (!materialId || !trimmed || asking) return
    setAsking(true)
    setError('')
    setInterimText('')
    try {
      const response = await askTutor({
        materialId,
        question: trimmed,
        mode: learningMode,
        style: 'spoken',
        ...(conversationId ? { conversationId } : {}),
      })
      if (!mountedRef.current) return
      setConversationId(response.conversationId || conversationId)
      if (response.pageKind) setPageKind(response.pageKind)
      const spoken = response.spokenText || response.answer
      setTurns((current) => [
        ...current,
        {
          id: `${Date.now()}-${current.length}`,
          question: trimmed,
          answer: response.answer,
          spokenText: spoken,
          citations: response.citations || [],
          grounded: Boolean(response.grounded),
          mode: learningMode,
          pageKind: response.pageKind || pageKind,
        },
      ])
      setTypedQuestion('')
      speakText(spoken)
    } catch (err) {
      const message = err.message || 'The voice tutor could not respond.'
      if (mountedRef.current) setError(message)
      showToast(message)
    } finally {
      if (mountedRef.current) setAsking(false)
    }
  }

  function startListening() {
    const Recognition = getRecognitionCtor()
    if (!Recognition) {
      setError('Speech recognition is not supported in this browser. Type your question below to hear answers aloud.')
      return
    }
    if (listening) {
      try { recognitionRef.current?.stop() } catch { /* ignore */ }
      return
    }
    try { window.speechSynthesis?.cancel() } catch { /* ignore */ }
    setSpeaking(false)
    setError('')
    setInterimText('')

    const recognition = new Recognition()
    recognition.lang = language
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    recognitionRef.current = recognition

    let finalTranscript = ''
    recognition.onstart = () => { if (mountedRef.current) setListening(true) }
    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || ''
        if (event.results[i].isFinal) finalTranscript += ` ${piece}`
        else interim += ` ${piece}`
      }
      if (mountedRef.current) setInterimText(`${finalTranscript} ${interim}`.trim())
    }
    recognition.onerror = (event) => {
      if (!mountedRef.current) return
      setListening(false)
      setInterimText('')
      if (event.error !== 'aborted') {
        setError(speechErrorMessage(event.error))
      }
    }
    recognition.onend = () => {
      if (!mountedRef.current) return
      setListening(false)
      const spoken = finalTranscript.trim()
      if (spoken) {
        askVoiceTutor(spoken)
      }
    }
    try {
      recognition.start()
    } catch (err) {
      setListening(false)
      setError(err.message || 'Could not start microphone listening.')
    }
  }

  async function clearConversation() {
    const activeId = conversationId
    stopSpeaking()
    setConversationId('')
    setTurns([])
    setInterimText('')
    setError('')
    if (activeId) {
      try { await deleteTutorConversation(activeId) } catch { /* ignore */ }
    }
  }

  function handleMaterialChange(nextId) {
    stopSpeaking()
    setMaterialId(nextId)
    setConversationId('')
    setTurns([])
    setError('')
    const selected = materials.find((item) => item.id === nextId)
    setPageKind(String(selected?.filename || '').toLowerCase().endsWith('.pdf') ? 'page' : 'section')
  }

  if (loadingMaterials) return <div className="oc-voice-page"><Skeleton lines={4} /></div>

  if (!materials.length) {
    return (
      <div className="oc-voice-page">
        <PageHeader
          eyebrow="Voice tutor"
          title="Voice tutor"
          description="Speak questions against your uploaded notes using your browser’s built-in speech tools."
        />
        <EmptyState
          icon={Mic}
          title="No materials uploaded yet."
          description="Upload a PDF, DOCX, or TXT file first to talk with your notes."
          action={<Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link>}
        />
      </div>
    )
  }

  const stateKey = !recognitionSupported
    ? 'unsupported'
    : listening
      ? 'listening'
      : asking
        ? 'thinking'
        : speaking
          ? 'speaking'
          : 'idle'

  const stateMeta = {
    idle: { label: 'Ready', badge: 'neutral', desc: 'Press Push to talk or type a question below.', Icon: Mic },
    listening: { label: 'Listening…', badge: 'danger', desc: 'Speak clearly into your microphone.', Icon: Mic },
    thinking: { label: 'Thinking…', badge: 'warning', desc: 'Searching your uploaded material…', Icon: Loader2 },
    speaking: { label: 'Speaking…', badge: 'navy', desc: 'Reading answer aloud.', Icon: Volume2 },
    unsupported: { label: 'Typed mode', badge: 'warning', desc: 'Speech recognition unavailable; type below to hear answers aloud.', Icon: MicOff },
  }[stateKey]

  const StateIcon = stateMeta.Icon

  return (
    <div className="oc-voice-page">
      <PageHeader
        eyebrow="Web Speech API · Live transcript"
        title="Voice tutor"
        description="Push to talk, hear concise answers read aloud, and follow along with the full transcript."
      />

      {!recognitionSupported && (
        <div className="oc-voice-notice" role="status">
          <AlertTriangle size={18} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>Speech recognition is not available in this browser</strong> (for example Firefox). You can still type your questions below and StudyAI will read every answer aloud using speech synthesis.
          </div>
        </div>
      )}

      <Card>
        <div style={{ display: 'grid', gap: 20 }}>
          <Field label="Material">
            {(props) => (
              <Select
                {...props}
                value={materialId}
                onChange={(e) => handleMaterialChange(e.target.value)}
                disabled={asking || listening}
              >
                {materials.map((item) => (
                  <option key={item.id} value={item.id}>{item.title} ({item.filename})</option>
                ))}
              </Select>
            )}
          </Field>

          <div className="oc-voice-stage" role="status" aria-live="polite">
            <div className="oc-voice-indicator">
              <div className={`oc-voice-orb is-${stateKey}`}>
                <StateIcon size={24} className={stateKey === 'thinking' ? 'oc-btn-spinner' : ''} aria-hidden="true" />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Badge variant={stateMeta.badge}>{stateMeta.label}</Badge>
                  {(listening || speaking) && <SoundWave active />}
                </div>
                <p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>{stateMeta.desc}</p>
              </div>
            </div>

            <div className="oc-voice-controls">
              <Button
                variant={listening ? 'danger' : 'primary'}
                disabled={asking || !recognitionSupported}
                onClick={startListening}
              >
                {listening ? <><Square size={15} aria-hidden="true" /> Stop listening</> : <><Mic size={16} aria-hidden="true" /> Push to talk</>}
              </Button>
              <Button variant="secondary" onClick={stopSpeaking} disabled={!speaking && !handsFree}>
                Stop speaking
              </Button>
              {turns.length > 0 && (
                <Button variant="text" onClick={clearConversation} disabled={asking}>
                  <RotateCcw size={15} aria-hidden="true" />
                  New conversation
                </Button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <Checkbox
              label="Hands-free (listen again after speaking)"
              checked={handsFree}
              onChange={(e) => setHandsFree(e.target.checked)}
              disabled={!recognitionSupported}
            />
            <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>
              Audio note: Chrome and Edge may send speech audio to their servers. StudyAI stores only text.
            </span>
          </div>
        </div>
      </Card>

      {interimText && (
        <div className="oc-voice-interim" aria-live="polite">
          Hearing: “{interimText}”
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      <section className="oc-chat-stream" aria-label="Live conversation transcript" aria-live="polite">
        {turns.length === 0 && !asking && (
          <Card>
            <p style={{ color: 'var(--text-soft)' }}>
              Press “Push to talk” or type below. Follow-ups like “Give me an example” remember the conversation.
            </p>
          </Card>
        )}

        {turns.map((turn) => (
          <div className="oc-chat-turn" key={turn.id}>
            <div className="oc-msg-user"><p>{turn.question}</p></div>
            <Card as="article" variant={turn.grounded ? 'notebook' : 'default'} className={`oc-msg-assistant ${turn.grounded ? '' : 'is-ungrounded'}`}>
              <div className="oc-msg-head">
                <span>Voice tutor</span>
                <ModeBadge mode={turn.mode} />
              </div>
              {!turn.grounded && (
                <div className="oc-ungrounded-bar" role="status">
                  <strong>Not found in your document</strong>
                </div>
              )}
              <p className="oc-reading-prose">{turn.spokenText}</p>
              {turn.citations.length > 0 && (
                <div className="oc-citations-row">
                  {turn.citations.map((c) => (
                    <span className="oc-citation-chip" key={`${turn.id}-${c.page}`}>
                      <BookOpen size={13} aria-hidden="true" />
                      {citationLabel(c.page, turn.pageKind || pageKind)}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          </div>
        ))}
      </section>

      <form
        className="oc-chat-composer"
        onSubmit={(event) => {
          event.preventDefault()
          askVoiceTutor(typedQuestion)
        }}
      >
        <label className="visually-hidden" htmlFor="voice-typed-question">Type a question</label>
        <input
          id="voice-typed-question"
          type="text"
          value={typedQuestion}
          disabled={asking}
          placeholder="Type a question or follow-up (e.g. Give me an example)…"
          onChange={(e) => setTypedQuestion(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={asking || !typedQuestion.trim()}>
          <Send size={15} aria-hidden="true" />
          {asking ? 'Asking…' : 'Ask & speak'}
        </Button>
      </form>
    </div>
  )
}
