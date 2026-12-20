import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { askTutor, deleteTutorConversation, getMaterials } from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import './tutor.css'
import './voice.css'

const LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'te-IN', label: 'Telugu (India)' },
]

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
  const [language, setLanguage] = useState('en-IN')
  const [voices, setVoices] = useState([])
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('')
  const [rate, setRate] = useState(1)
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

  if (loadingMaterials) {
    return (
      <div className="study-page ruled-page voice-page">
        <p className="eyebrow"><span className="eyebrow-rule" />Voice tutor</p>
        <div className="ui-skeleton study-skeleton" role="status"><span /><span /><span /></div>
      </div>
    )
  }

  if (!materials.length) {
    return (
      <div className="study-page ruled-page voice-page">
        <header className="study-page-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-rule" />Voice tutor</p>
            <h1>Voice tutor</h1>
            <p className="study-lede">Speak questions against your uploaded notes using your browser’s built-in speech tools.</p>
          </div>
        </header>
        <div className="ui-empty empty-note">
          <h3>No materials uploaded yet.</h3>
          <p>Upload a PDF, DOCX, or TXT file first to talk with your notes.</p>
          <Link className="ui-button ui-button-text text-button" to="/app/materials">Go to materials</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="study-page ruled-page voice-page">
      <header className="study-page-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-rule" />Web Speech API · Live transcript</p>
          <h1>Voice tutor</h1>
          <p className="study-lede">Push to talk, hear concise answers read aloud, and follow along with the full transcript.</p>
        </div>
      </header>

      {!recognitionSupported && (
        <div className="voice-notice" role="status">
          <strong>Speech recognition is not available in this browser</strong> (for example Firefox). You can still type your questions below and StudyAI will read every answer aloud using speech synthesis.
        </div>
      )}

      <div className="voice-controls">
        <label className="ui-field">
          Material
          <select value={materialId} onChange={(e) => handleMaterialChange(e.target.value)} disabled={asking || listening}>
            {materials.map((item) => (
              <option key={item.id} value={item.id}>{item.title} ({item.filename})</option>
            ))}
          </select>
        </label>

        <label className="ui-field">
          Language
          <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={listening}>
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>{lang.label} ({lang.code})</option>
            ))}
          </select>
        </label>

        <label className="ui-field">
          Voice
          <select value={selectedVoiceURI} onChange={(e) => setSelectedVoiceURI(e.target.value)} disabled={!synthesisSupported || !filteredVoices.length}>
            {filteredVoices.length ? filteredVoices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>
            )) : <option value="">Default browser voice</option>}
          </select>
        </label>

        <label className="ui-field">
          Speed ({rate}x)
          <input type="range" min="0.75" max="1.75" step="0.25" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        </label>
      </div>

      <div className="voice-toolbar">
        <button
          type="button"
          className={`ui-button ui-button-primary voice-mic-button ${listening ? 'is-listening' : ''}`}
          disabled={asking || !recognitionSupported}
          onClick={startListening}
        >
          {listening ? 'Stop listening' : 'Push to talk'}
        </button>

        <button type="button" className="ui-button" onClick={stopSpeaking} disabled={!speaking && !handsFree}>
          Stop speaking
        </button>

        <label className="ui-checkbox">
          <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} disabled={!recognitionSupported} />
          <span>Hands-free (listen again after speaking)</span>
        </label>

        {turns.length > 0 && (
          <button type="button" className="ui-button" onClick={clearConversation} disabled={asking}>
            New conversation
          </button>
        )}
      </div>

      <div className="voice-status" role="status" aria-live="polite">
        <span>Status: <strong>{listening ? 'Listening…' : asking ? 'Thinking…' : speaking ? 'Speaking…' : 'Ready'}</strong></span>
        <span>Audio note: Chrome and Edge may send speech audio to their servers. StudyAI stores only text.</span>
      </div>

      {interimText && (
        <div className="voice-live-interim" aria-live="polite">
          Hearing: “{interimText}”
        </div>
      )}

      {error && <div className="study-error" role="alert"><span>{error}</span></div>}

      <section className="voice-transcript" aria-label="Live conversation transcript" aria-live="polite">
        {turns.length === 0 && !asking && (
          <p className="tutor-empty">
            Press “Push to talk” or type below. Follow-ups like “Give me an example” remember the conversation.
          </p>
        )}

        {turns.map((turn) => (
          <div className="voice-turn" key={turn.id}>
            <div className="voice-bubble is-user"><p>{turn.question}</p></div>
            <article className={`voice-bubble is-assistant ${turn.grounded ? '' : 'is-ungrounded'}`}>
              <div className="voice-bubble-head">
                <span>Voice tutor</span>
                <ModeBadge mode={turn.mode} />
              </div>
              {!turn.grounded && (
                <div className="tutor-not-found" role="status">
                  <strong>Not found in your document</strong>
                </div>
              )}
              <p>{turn.spokenText}</p>
              {turn.citations.length > 0 && (
                <div className="tutor-citations">
                  {turn.citations.map((c) => (
                    <span className="tutor-citation-chip" key={`${turn.id}-${c.page}`}>
                      {citationLabel(c.page, turn.pageKind || pageKind)}
                    </span>
                  ))}
                </div>
              )}
            </article>
          </div>
        ))}
      </section>

      <form
        className="voice-typed-form"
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
        <button type="submit" className="ui-button ui-button-primary" disabled={asking || !typedQuestion.trim()}>
          {asking ? 'Asking…' : 'Ask & speak'}
        </button>
      </form>
    </div>
  )
}
