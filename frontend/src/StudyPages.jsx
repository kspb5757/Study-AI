import { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  deleteMaterial, generateFlashcards, generateQuiz, generateSummary,
  getMaterial, getMaterials, updateMaterial, uploadMaterial, ocrPage, finishOcr, getOcrPages, getOcrStatus,
} from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge, ModeSelector } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import './study.css'

const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB || 50)
const MAX_FILE_SIZE = MAX_UPLOAD_MB * 1024 * 1024
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'png', 'jpg', 'jpeg', 'webp']
pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc

async function pageImage(file, pageNumber) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (file.name.toLowerCase().endsWith('.pdf')) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise
    const page = await pdf.getPage(pageNumber)
    let scale = 1.5
    let blob
    while (scale >= 0.5) {
      const viewport = page.getViewport({ scale })
      canvas.width = viewport.width; canvas.height = viewport.height
      await page.render({ canvasContext: context, viewport }).promise
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
      if (blob.size <= 3 * 1024 * 1024) return blob
      scale -= 0.2
    }
    return blob
  }
  const image = new Image()
  image.src = URL.createObjectURL(file)
  await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject })
  let scale = Math.min(1, 1800 / Math.max(image.width, image.height))
  canvas.width = image.width * scale; canvas.height = image.height * scale
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  URL.revokeObjectURL(image.src)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
}

function validateFile(file) {
  if (!file) return 'Choose a file to upload.'
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!ALLOWED_EXTENSIONS.includes(extension)) return 'Choose a PDF, DOCX, TXT, PNG, JPG, or WEBP file.'
  if (file.size > MAX_FILE_SIZE) return `This file is larger than ${MAX_UPLOAD_MB} MB. Choose a smaller file.`
  return ''
}

function LoadingLines({ count = 3 }) {
  return <div className="ui-skeleton study-skeleton" aria-label="Loading content" role="status">{Array.from({ length: count }, (_, index) => <span key={index} />)}</div>
}

function InlineError({ message, onRetry }) {
  return <div className="ui-error study-error" role="alert"><span>{message}</span>{onRetry && <button className="ui-button ui-button-text text-button" onClick={onRetry}>Try again</button>}</div>
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function MaterialStatusBadge({ status }) {
  const labels = { completed: '✓ Completed', processing: '◌ Processing', paused: '◷ Paused', partially_failed: '⚠ Partially Failed', failed: '✕ Failed', needs_ocr: '◌ Processing' }
  return <span className={`tool-badge material-status status-${status || 'completed'}`}>{labels[status] || 'Completed'}</span>
}

export function MaterialsPage() {
  const showToast = useToast()
  const inputRef = useRef(null)
  const [materials, setMaterials] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [retryFile, setRetryFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadedMaterial, setUploadedMaterial] = useState(null)
  const [progress, setProgress] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [confirmingId, setConfirmingId] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [ocrProgress, setOcrProgress] = useState(null)
  const [ocrError, setOcrError] = useState('')
  const [ocrStatus, setOcrStatus] = useState(null)
  const [cooldownNow, setCooldownNow] = useState(Date.now())
  const ocrCancelled = useRef(false)

  async function loadMaterials() {
    setLoading(true)
    setLoadError('')
    try { setMaterials(await getMaterials()); return true }
    catch (error) { setLoadError(error.message || 'Your materials could not be loaded.'); return false }
    finally { setLoading(false) }
  }

  useEffect(() => {
    loadMaterials()
    const timer = window.setInterval(loadMaterials, 5000)
    return () => window.clearInterval(timer)
  }, [])

  async function acceptFile(file) {
    const validationMessage = validateFile(file)
    if (validationMessage) {
      setUploadError(validationMessage)
      setRetryFile(null)
      showToast(validationMessage)
      return
    }
    setUploadError('')
    setRetryFile(null)
    setUploading(true)
    setProgress(0)
    try {
      const uploaded = await uploadMaterial(file, setProgress)
      setProgress(100)
      setRetryFile(null)
      setUploadedMaterial(uploaded)
      // Server-created OCR jobs own PDF processing. The browser fallback is only
      // used for the legacy needs_ocr response; otherwise it would OCR native
      // pages a second time and display a misleading page-by-page loop.
      if (uploaded.status === 'needs_ocr') await readOcr(file, uploaded)
      else if (uploaded.status === 'processing') await watchOcr(uploaded)
      await loadMaterials()
      showToast('Your file was uploaded.')
    } catch (error) {
      const message = error.message || 'Your file could not be uploaded. Please try again.'
      setUploadError(message)
      setRetryFile(file)
      showToast(message)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function watchOcr(material) {
    ocrCancelled.current = false
    setOcrError('')
    const total = Number(material.pageCount || 1)
    setOcrProgress({ done: 0, total, failed: [] })
    let active = true
    while (active && !ocrCancelled.current) {
      const status = await getOcrStatus(material.id)
      setOcrStatus(status)
      const failed = status.failedPages || []
      setOcrProgress({ done: Number(status.completed || status.done || 0), total: Number(status.total || total), failed })
      if (status.status === 'completed' || status.completed >= status.total) {
        setOcrProgress(null)
        showToast('Your notes were read successfully.')
        return
      }
      if (status.status === 'failed' || (status.failed > 0 && !status.pending?.length && !status.processing && !status.waiting)) {
        setOcrProgress(null)
        return
      }
      await new Promise((resolve) => window.setTimeout(resolve, 3000))
    }
    setOcrProgress(null)
  }

  async function readOcr(file, material) {
    ocrCancelled.current = false
    setOcrError('')
    const statusTimer = window.setInterval(async () => {
      try { setOcrStatus(await getOcrStatus(material.id)) } catch { /* page requests remain authoritative */ }
    }, 3000)
    const clockTimer = window.setInterval(() => setCooldownNow(Date.now()), 1000)
    const total = Number(material.pageCount || 1)
    setOcrProgress({ done: 0, total, failed: [] })
    const stored = await getOcrPages(material.id)
    const complete = new Set(stored.filter((page) => page.text?.trim()).map((page) => page.page))
    const failed = []
    for (let page = 1; page <= total; page += 1) {
      if (ocrCancelled.current) break
      if (complete.has(page)) { setOcrProgress((current) => ({ ...current, done: page })); continue }
      setOcrProgress({ done: page - 1, total, failed })
      try {
        let result
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try { result = await ocrPage(material.id, page, await pageImage(file, page)); break }
          catch (error) { if (!error.message?.toLowerCase().includes('rate')) throw error; await new Promise((resolve) => setTimeout(resolve, 5000)) }
        }
        if (!result) throw new Error('OCR rate limit reached.')
      } catch (error) { failed.push(page); setOcrError(error.message || `Could not read page ${page}.`) }
      setOcrProgress({ done: page, total, failed: [...failed] })
    }
    if (!ocrCancelled.current && failed.length === 0) {
      await finishOcr(material.id)
      setOcrProgress(null)
      showToast('Your notes were read successfully.')
    }
    window.clearInterval(statusTimer); window.clearInterval(clockTimer)
  }

  const retryAt = ocrStatus?.nextRetryAt ? new Date(ocrStatus.nextRetryAt).getTime() : 0
  const cooldownSeconds = retryAt > cooldownNow ? Math.ceil((retryAt - cooldownNow) / 1000) : 0
  const remainingPages = ocrStatus ? Math.max(0, ocrStatus.total - ocrStatus.completed - (ocrStatus.failed || 0)) : 0

  async function removeMaterial(id) {
    setDeletingId(id)
    try {
      await deleteMaterial(id)
      setMaterials((items) => items.filter((item) => item.id !== id))
      setConfirmingId('')
      showToast('Material deleted.')
    } catch (error) {
      showToast(error.message || 'This material could not be deleted.')
    } finally { setDeletingId('') }
  }

  return <div className="study-page ruled-page">
    <header className="study-page-heading">
      <div><p className="eyebrow"><span className="eyebrow-rule" />Your notebook</p><h1>Materials</h1><p className="study-lede">Your class notes, ready to become a study plan.</p></div>
      <span className="material-total">{loading ? '…' : `${materials.length} ${materials.length === 1 ? 'set' : 'sets'}`}</span>
    </header>

    <section className={`upload-zone ${dragging ? 'is-dragging' : ''} ${uploading ? 'is-uploading' : ''}`} onDragEnter={(event) => { event.preventDefault(); setDragging(true) }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }} onDrop={(event) => { event.preventDefault(); setDragging(false); acceptFile(event.dataTransfer.files?.[0]) }} aria-label="Upload study notes">
      <input ref={inputRef} className="visually-hidden" tabIndex={-1} type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => acceptFile(event.target.files?.[0])} />
      <span className="upload-mark" aria-hidden="true">ï¼‹</span>
      <div className="upload-copy"><h2>{uploading ? 'Uploading...' : 'Add a set of notes'}</h2><p>{uploading ? 'Reading your file, this can take a few minutes.' : `Drop a file here, or browse your device. PDF, DOCX, TXT, PNG, JPG up to ${MAX_UPLOAD_MB} MB.`}</p>{ocrProgress && <p>Reading page {Math.min(ocrProgress.done + 1, ocrProgress.total)} of {ocrProgress.total} · {ocrProgress.failed.length ? `Failed pages: ${ocrProgress.failed.join(', ')}` : 'You can leave this page; we\'ll keep reading.'}</p>}{ocrStatus?.status === 'waiting_for_provider' && <div role="status"><p>AI provider temporarily rate-limited OCR processing.</p><p>OCR temporarily paused. Processing will resume after the provider cooldown.</p><p>{cooldownSeconds ? `Estimated retry in ${cooldownSeconds}s.` : 'Cooldown expired; refreshing status.'} Completed: {ocrStatus.completed}/{ocrStatus.total}. Remaining: {remainingPages}. Failed: {ocrStatus.failed || 0}.</p></div>}{ocrStatus?.status === 'completed' && <p role="status">Document successfully processed.</p>}{ocrStatus?.failed > 0 && ocrStatus?.status !== 'waiting_for_provider' && <p role="alert">Some pages could not be processed. You can retry them.</p>}{ocrError && <p role="alert">{ocrError}</p>}</div>
      {!uploading && !ocrProgress && <button className="ui-button secondary-button" type="button" onClick={() => inputRef.current?.click()}>Upload notes</button>}
      {ocrProgress && <button className="ui-button secondary-button" type="button" onClick={() => { ocrCancelled.current = true; setOcrProgress(null) }}>Cancel reading</button>}
      {uploading && <div className="upload-progress" role="progressbar" aria-label="Upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div>}
      {uploadError && <div className="upload-error" role="alert"><span>{uploadError}</span><button className="ui-button" type="button" onClick={() => retryFile ? acceptFile(retryFile) : inputRef.current?.click()}>{retryFile ? 'Try again' : 'Choose another file'}</button></div>}
    </section>
    {uploadedMaterial && <div className="upload-success" role="status"><span>Added {uploadedMaterial.title}.</span><Link to={`/app/materials/${encodeURIComponent(uploadedMaterial.id)}`}>Open material</Link><button aria-label="Dismiss upload confirmation" onClick={() => setUploadedMaterial(null)}>Dismiss</button></div>}

    <section className="materials-section" aria-labelledby="materials-title">
      <div className="section-title-row"><h2 id="materials-title">All materials</h2><span className="section-count">{loading ? 'Loading' : materials.length ? `${materials.length} total` : ''}</span></div>
      {loadError ? <InlineError message={loadError} onRetry={loadMaterials} /> : loading ? <div className="materials-skeleton"><LoadingLines count={4} /></div> : materials.length === 0 ? <div className="ui-empty empty-note"><h3>Your first notes go here.</h3><p>Upload a class handout or your own notes to start making a study set.</p><button className="ui-button ui-button-text text-button" onClick={() => inputRef.current?.click()}>Choose your first file</button></div> : <div className="ui-table-wrap materials-table-wrap"><table className="ui-table materials-table"><thead><tr><th scope="col">Material</th><th scope="col">Added</th><th scope="col">Study tools</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead><tbody>{materials.map((material) => <tr key={material.id}>
        <td className="material-name"><Link to={`/app/materials/${encodeURIComponent(material.id)}`}>{material.title}</Link><span>{material.filename}</span></td>
        <td className="material-date">{formatDate(material.createdAt)}</td>
        <td><div className="material-badges"><MaterialStatusBadge status={material.status} /><span className={material.hasSummary ? 'tool-badge is-ready' : 'tool-badge'}>{material.hasSummary ? 'Summary ready' : 'Summary not created'}</span><span className={material.hasFlashcards ? 'tool-badge is-ready' : 'tool-badge'}>{material.hasFlashcards ? 'Flashcards ready' : 'Flashcards not created'}</span></div></td>
        <td className="material-actions">{confirmingId === material.id ? <div className="ui-confirm inline-confirm"><span>Delete this material?</span><button className="ui-button ui-button-text text-button danger-text" disabled={deletingId === material.id} onClick={() => removeMaterial(material.id)}>{deletingId === material.id ? 'Deleting…' : 'Delete'}</button><button className="ui-button ui-button-text text-button" autoFocus onClick={() => setConfirmingId('')}>Keep it</button></div> : <button className="ui-button ui-button-text icon-text-button" aria-label={`Delete ${material.title}`} onClick={() => setConfirmingId(material.id)}>Delete</button>}</td>
      </tr>)}</tbody></table></div>}
    </section>
  </div>
}

function StudyDeck({ cards, onRetry }) {
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [remembered, setRemembered] = useState({})
  const card = cards[index]
  const rememberedCount = Object.values(remembered).filter(Boolean).length

  function moveBy(amount) {
    setIndex((current) => (current + amount + cards.length) % cards.length)
    setFlipped(false)
  }
  function markCard(value) {
    setRemembered((current) => ({ ...current, [index]: value }))
    moveBy(1)
  }
  function handleCardKeyDown(event) {
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setFlipped((current) => !current) }
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveBy(-1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveBy(1) }
  }

  if (!cards.length) return <div className="ui-empty empty-note"><h3>No cards came back for these notes.</h3><p>Try generating flashcards again.</p><button className="ui-button ui-button-primary primary-button compact-button" onClick={onRetry}>Generate flashcards</button></div>
  if (rememberedCount === cards.length) return <div className="deck-complete" role="status"><h2>You reviewed every card.</h2><p>{cards.length} cards marked “Got it”. Review the full set again or return to your materials.</p><button className="ui-button ui-button-primary primary-button compact-button" onClick={() => { setRemembered({}); setIndex(0); setFlipped(false) }}>Review all cards</button></div>
  return <div className="deck-wrap">
    <div className="deck-topline"><span>{card.topic || 'Study card'}</span><span>{index + 1} of {cards.length}</span></div>
    <div className={`study-card ${flipped ? 'is-flipped' : ''}`} role="button" tabIndex={0} aria-label={`${flipped ? 'Answer' : 'Question'}: ${flipped ? card.back : card.front}. Press space to flip.`} onClick={() => setFlipped((current) => !current)} onKeyDown={handleCardKeyDown}>
      <div className="study-card-inner"><div className="study-card-face study-card-front"><span className="card-face-label">Question</span><p>{card.front}</p><span className="card-hint">Click or press Space to reveal</span></div><div className="study-card-face study-card-back" aria-hidden={!flipped}><span className="card-face-label">Answer</span><p>{card.back}</p><span className="card-hint">Click or press Space to return</span></div></div>
    </div>
    <div className="deck-controls"><button className="ui-button secondary-button deck-arrow" aria-label="Previous card" onClick={() => moveBy(-1)}>Previous</button><span className="remembered-count">{rememberedCount} of {cards.length} remembered</span><button className="ui-button secondary-button deck-arrow" aria-label="Next card" onClick={() => moveBy(1)}>Next</button></div>
    <div className="deck-actions"><button className="ui-button review-button" onClick={() => markCard(false)}>Review again</button><button className="ui-button ui-button-primary primary-button got-it-button" onClick={() => markCard(true)}>Got it</button></div>
  </div>
}

const TABS = ['Summary', 'Flashcards', 'Quiz']

function pickModeSummary(material, mode) {
  if (!material) return null
  const byMode = material.summaries || {}
  if (byMode[mode]) return byMode[mode]
  if (material.summary?.mode === mode) return material.summary
  if (!Object.keys(byMode).length && !material.summary?.mode && material.summary) return material.summary
  return null
}

function pickModeFlashcards(material, mode) {
  if (!material) return null
  const byMode = material.flashcardSets || {}
  if (byMode[mode]) return byMode[mode]
  if (material.flashcards?.mode === mode) return material.flashcards
  if (!Object.keys(byMode).length && !material.flashcards?.mode && material.flashcards) {
    return Array.isArray(material.flashcards) ? { cards: material.flashcards } : material.flashcards
  }
  return null
}

export function MaterialDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { learningMode } = useAuth()
  const showToast = useToast()
  const [material, setMaterial] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState('Summary')
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [cardsLoading, setCardsLoading] = useState(false)
  const [tabError, setTabError] = useState('')
  const [questionCount, setQuestionCount] = useState(5)
  const [types, setTypes] = useState(['mcq', 'true_false', 'short_answer'])
  const [quizLoading, setQuizLoading] = useState(false)
  const [subjectInput, setSubjectInput] = useState('')
  const [savingSubject, setSavingSubject] = useState(false)

  const summary = pickModeSummary(material, learningMode)
  const flashcardSet = pickModeFlashcards(material, learningMode)
  const cards = flashcardSet ? (flashcardSet.cards || flashcardSet) : null

  async function loadMaterial() {
    setLoading(true)
    setLoadError('')
    try {
      const result = await getMaterial(id)
      setMaterial(result)
      setSubjectInput(result.subject || result.title || '')
    }
    catch (error) { setLoadError(error.message || 'This material could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { setMaterial(null); setTab(location.state?.activeTab || 'Summary'); loadMaterial() }, [id])

  async function saveSubject(event) {
    event.preventDefault()
    const clean = subjectInput.trim()
    if (!clean || savingSubject) return
    setSavingSubject(true)
    try {
      const updated = await updateMaterial(id, { subject: clean })
      setMaterial((current) => current ? { ...current, subject: updated.subject } : current)
      setSubjectInput(updated.subject)
      showToast('Subject updated.')
    } catch (error) {
      showToast(error.message || 'Could not update subject.')
    } finally {
      setSavingSubject(false)
    }
  }

  async function requestSummary() {
    setSummaryLoading(true); setTabError('')
    try {
      const generated = await generateSummary(id, learningMode)
      const modeUsed = generated.mode || learningMode
      setMaterial((current) => {
        if (!current) return current
        return {
          ...current,
          summary: current.summary || generated,
          summaries: { ...(current.summaries || {}), [modeUsed]: generated },
          topics: current.topics?.length ? current.topics : (generated.topics || []),
        }
      })
    }
    catch (error) { setTabError(error.message || 'The summary could not be generated.'); showToast(error.message || 'The summary could not be generated.') }
    finally { setSummaryLoading(false) }
  }
  async function requestCards() {
    setCardsLoading(true); setTabError('')
    try {
      const result = await generateFlashcards(id, learningMode)
      const modeUsed = result.mode || learningMode
      setMaterial((current) => {
        if (!current) return current
        return {
          ...current,
          flashcards: current.flashcards || result,
          flashcardSets: { ...(current.flashcardSets || {}), [modeUsed]: result },
        }
      })
    }
    catch (error) { setTabError(error.message || 'Flashcards could not be generated.'); showToast(error.message || 'Flashcards could not be generated.') }
    finally { setCardsLoading(false) }
  }
  async function startQuiz() {
    setQuizLoading(true); setTabError('')
    try {
      const result = await generateQuiz({ materialId: id, count: questionCount, types, mode: learningMode })
      if (result.questions?.length < result.requestedCount) showToast(`We could only create ${result.questions.length} of ${result.requestedCount} questions from your notes.`)
      navigate(`/app/quiz/${encodeURIComponent(result.quizId)}`, { state: { quiz: result } })
    } catch (error) { setTabError(error.message || 'The quiz could not be created.'); showToast(error.message || 'The quiz could not be created.') }
    finally { setQuizLoading(false) }
  }

  if (loading) return <div className="study-page ruled-page"><p className="eyebrow"><span className="eyebrow-rule" />Material</p><LoadingLines count={5} /></div>
  if (loadError) return <div className="study-page ruled-page"><Link className="back-link" to="/app/materials">Back to materials</Link><InlineError message={loadError} onRetry={loadMaterial} /></div>

  return <div className="study-page ruled-page material-detail-page">
    <Link className="back-link" to="/app/materials">Back to materials</Link>
    <header className="study-page-heading detail-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Study material</p><h1>{material?.title || 'Untitled material'}</h1><p className="study-lede">{material?.topics?.join(', ') || 'Choose a study tool to get started.'}</p></div></header>
    <form className="subject-editor" onSubmit={saveSubject}>
      <label className="ui-field">
        Subject
        <input type="text" value={subjectInput} maxLength={120} onChange={(e) => setSubjectInput(e.target.value)} />
      </label>
      <button type="submit" className="ui-button" disabled={savingSubject || !subjectInput.trim()}>
        {savingSubject ? 'Saving…' : 'Save subject'}
      </button>
    </form>
    <div className="material-mode-row"><span>Learning mode</span><ModeSelector /></div>
    <div className="ui-tabs study-tabs" role="tablist" aria-label="Study tools">{TABS.map((item, index) => <button key={item} role="tab" id={`tab-${item.toLowerCase()}`} aria-selected={tab === item} aria-controls={`panel-${item.toLowerCase()}`} tabIndex={tab === item ? 0 : -1} className={`ui-tab ${tab === item ? 'is-active' : ''}`} onKeyDown={(event) => { const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : index; if (next !== index) { event.preventDefault(); const target = TABS[next]; setTab(target); document.getElementById(`tab-${target.toLowerCase()}`)?.focus() } }} onClick={() => { setTab(item); setTabError('') }}>{item}</button>)}</div>
    <section className="tab-panel" role="tabpanel" id={`panel-${tab.toLowerCase()}`} aria-labelledby={`tab-${tab.toLowerCase()}`}>
      {tabError && <InlineError message={tabError} onRetry={tab === 'Summary' ? requestSummary : tab === 'Flashcards' ? requestCards : tab === 'Quiz' ? startQuiz : null} />}
      {tab === 'Summary' && <>
        {!summary && !summaryLoading && <div className="tool-intro"><p>Turn this material into a short, clear review with the ideas worth remembering.</p><button className="ui-button ui-button-primary primary-button compact-button" onClick={requestSummary}>Generate summary</button></div>}
        {summaryLoading && <div className="summary-loading"><p>Pulling the main ideas together…</p><LoadingLines count={5} /></div>}
        {summary && <article className="ui-reading-panel summary-content"><div className="summary-meta-row"><p className="summary-title">{summary.title}</p><ModeBadge mode={summary.mode || learningMode} /></div><p className="summary-paragraph">{summary.summary}</p>{summary.keyPoints?.length > 0 && <ul className="key-points">{summary.keyPoints.map((point, index) => <li key={`${index}-${point}`}><mark className="ui-key-point">{point}</mark></li>)}</ul>}<div className="summary-topics"><span>Topics</span><p>{summary.topics?.join(', ') || 'No topics listed'}</p></div><p className="ai-note">AI-generated. Check against your source before relying on it.</p></article>}
      </>}
      {tab === 'Flashcards' && <>
        {!cards && !cardsLoading && <div className="tool-intro"><p>Practice recall one idea at a time. Flip a card when you’re ready to check your answer.</p><button className="ui-button ui-button-primary primary-button compact-button" onClick={requestCards}>Generate flashcards</button></div>}
        {cardsLoading && <div className="cards-loading"><LoadingLines count={4} /></div>}
        {cards && <><div className="deck-mode-row"><ModeBadge mode={flashcardSet?.mode || learningMode} /></div><StudyDeck key={`${id}-${flashcardSet?.mode || learningMode}`} cards={cards} onRetry={requestCards} /></>}
      </>}
      {tab === 'Quiz' && <div className="quiz-setup"><p className="quiz-intro">Choose a length and question style. You can mix all three.</p><fieldset className="quiz-fieldset"><legend>Number of questions</legend><div className="choice-row">{[5, 10, 15].map((count) => <label className="choice-pill" key={count}><input type="radio" name="question-count" value={count} checked={questionCount === count} onChange={() => setQuestionCount(count)} /><span>{count}</span></label>)}</div></fieldset><fieldset className="quiz-fieldset"><legend>Question types</legend><div className="type-choices">{[['mcq', 'Multiple choice'], ['true_false', 'True or false'], ['short_answer', 'Short answer']].map(([value, label]) => <label className="type-choice" key={value}><input type="checkbox" checked={types.includes(value)} onChange={() => setTypes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])} /><span>{label}</span></label>)}</div></fieldset><button className="ui-button ui-button-primary primary-button compact-button" disabled={quizLoading || !types.length} onClick={startQuiz}>{quizLoading ? 'Preparing quiz…' : 'Start quiz'}</button></div>}
    </section>
  </div>
}

export function FlashcardsPage() {
  const { learningMode } = useAuth()
  const showToast = useToast()
  const [searchParams] = useSearchParams()
  const topicFocus = searchParams.get('topic') || ''
  const [materials, setMaterials] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState(null)
  const [cards, setCards] = useState(null)
  const [cardsMode, setCardsMode] = useState('')
  const [cardsLoading, setCardsLoading] = useState(false)
  const [cardsError, setCardsError] = useState('')

  async function loadMaterials() {
    setLoading(true); setLoadError('')
    try { setMaterials((await getMaterials()).filter((item) => item.hasFlashcards)) }
    catch (error) { setLoadError(error.message || 'Materials with flashcards could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { loadMaterials() }, [])

  async function study(material) {
    setSelected(material); setCards(null); setCardsMode(''); setCardsError(''); setCardsLoading(true)
    try {
      const detail = await getMaterial(material.id)
      const result = pickModeFlashcards(detail, learningMode) ?? await generateFlashcards(material.id, learningMode)
      const deck = result.cards || result || []
      const focusedDeck = topicFocus ? deck.filter((card) => String(card.topic || '').toLowerCase().includes(topicFocus.toLowerCase())) : deck
      if (topicFocus && !focusedDeck.length) setCardsError(`No cards for ${topicFocus} in this material. Choose another material or review the full deck.`)
      else { setCards(focusedDeck); setCardsMode(result.mode || learningMode) }
    }
    catch (error) { const message = error.message || 'Flashcards could not be loaded.'; setCardsError(message); showToast(message) }
    finally { setCardsLoading(false) }
  }

  return <div className="study-page ruled-page flashcards-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Active recall</p><h1>Flashcards</h1><p className="study-lede">A small stack of questions can take you a long way.</p></div></header>
    {loading ? <LoadingLines count={4} /> : loadError ? <InlineError message={loadError} onRetry={loadMaterials} /> : materials.length === 0 ? <div className="ui-empty empty-note"><h3>No flashcards yet.</h3><p>Upload notes and generate a set of flashcards to start practicing.</p><Link className="ui-button ui-button-text text-button" to="/app/materials">Go to materials</Link></div> : <div className="flashcards-layout">
      <aside className="flashcard-material-picker"><h2>Choose a material</h2><div className="picker-list">{materials.map((material) => <button key={material.id} className={`picker-item ${selected?.id === material.id ? 'is-selected' : ''}`} onClick={() => study(material)} disabled={cardsLoading}><span>{material.title}</span><small>{material.filename}</small></button>)}</div></aside>
      <section className="flashcard-study-area" aria-label="Flashcard practice">{!selected && <div className="choose-card-note"><p>Choose a material to bring its flashcards to the desk.</p></div>}{cardsLoading && <LoadingLines count={4} />}{cardsError && <><InlineError message={cardsError} onRetry={() => selected && study(selected)} />{topicFocus && <Link className="ui-button ui-button-text text-button" to="/app/flashcards">Study the full deck</Link>}</>}{cards && !cardsLoading && <><div className="active-deck-title"><span>Now studying</span><h2>{selected.title}</h2><ModeBadge mode={cardsMode || learningMode} /></div><StudyDeck key={`${selected.id}-${cardsMode}`} cards={cards} onRetry={() => study(selected)} /></>}</section>
    </div>}
  </div>
}
