import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import * as pdfjsLib from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react'
import {
  deleteMaterial, generateFlashcards, generateQuiz, generateSummary,
  getAnalytics, getMaterial, getMaterials, updateMaterial, uploadMaterial, ocrPage, finishOcr, getOcrPages, getOcrStatus,
} from './api.js'
import { useAuth } from './AuthContext.jsx'
import { ModeBadge, ModeSelector } from './ModeSelector.jsx'
import { useToast } from './ToastContext.jsx'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Skeleton,
  SuccessBanner,
  Table,
  Tabs,
} from './components/ui/index.js'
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

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function isMaterialReady(status) {
  return ['ready', 'uploaded', 'completed'].includes(status || 'completed')
}

function MaterialStatusBadge({ status }) {
  const map = {
    completed: { label: 'Completed', variant: 'success', Icon: CheckCircle2 },
    ready: { label: 'Completed', variant: 'success', Icon: CheckCircle2 },
    uploaded: { label: 'Completed', variant: 'success', Icon: CheckCircle2 },
    processing: { label: 'Processing', variant: 'warning', Icon: Loader2 },
    paused: { label: 'Paused', variant: 'warning', Icon: Clock },
    partially_failed: { label: 'Partially failed', variant: 'warning', Icon: AlertTriangle },
    failed: { label: 'Failed', variant: 'danger', Icon: XCircle },
    needs_ocr: { label: 'Processing', variant: 'warning', Icon: Loader2 },
  }
  const entry = map[status] || map.completed
  const { Icon } = entry
  return (
    <Badge className="oc-material-status" variant={entry.variant}>
      <Icon size={13} aria-hidden="true" />
      {entry.label}
    </Badge>
  )
}

export function MaterialsPage() {
  const showToast = useToast()
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const [materials, setMaterials] = useState([])
  const [materialStats, setMaterialStats] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [retryFile, setRetryFile] = useState(null)
  const [selectedFileMeta, setSelectedFileMeta] = useState(null)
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
    try {
      const [matList, analytics] = await Promise.all([
        getMaterials(),
        getAnalytics().catch(() => null),
      ])
      setMaterials(matList)
      const statsMap = {}
      for (const entry of analytics?.materialAccuracy || []) {
        statsMap[entry.materialId] = entry
      }
      setMaterialStats(statsMap)
      return true
    }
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
      setSelectedFileMeta(null)
      showToast(validationMessage)
      return
    }
    setSelectedFileMeta({
      name: file.name,
      type: file.name.split('.').pop()?.toUpperCase() || file.type || 'FILE',
      size: formatBytes(file.size),
    })
    setUploadError('')
    setRetryFile(null)
    setUploading(true)
    setProgress(0)
    try {
      const uploaded = await uploadMaterial(file, setProgress)
      setProgress(100)
      setRetryFile(null)
      setUploadedMaterial(uploaded)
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

  const uploadStageLabel = uploading
    ? (progress >= 100 ? 'Processing document…' : 'Uploading file…')
    : ocrProgress
      ? 'Reading scanned or handwritten pages…'
      : 'Add a set of notes'

  return (
    <div className="oc-study-page">
      <PageHeader
        eyebrow="Your notebook"
        title="Materials"
        description="Your class notes, ready to become a study plan."
        meta={<Badge variant="navy">{loading ? '…' : `${materials.length} ${materials.length === 1 ? 'set' : 'sets'}`}</Badge>}
      />

      <section
        className={`oc-upload-zone ${dragging ? 'is-dragging' : ''}`}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); acceptFile(event.dataTransfer.files?.[0]) }}
        aria-label="Upload study notes"
      >
        <input
          ref={inputRef}
          className="visually-hidden"
          tabIndex={-1}
          type="file"
          accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(event) => acceptFile(event.target.files?.[0])}
        />

        <div className="oc-upload-icon" aria-hidden="true">
          <Upload size={22} />
        </div>

        <div className="oc-upload-copy">
          <h2>{uploadStageLabel}</h2>
          <p>
            {uploading
              ? 'Reading your file, this can take a few minutes.'
              : `Drop a file here, or browse your device. PDF, DOCX, TXT, PNG, JPG up to ${MAX_UPLOAD_MB} MB.`}
          </p>
        </div>

        {selectedFileMeta && (uploading || ocrProgress || uploadError) && (
          <motion.div
            className="oc-file-preview"
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
          >
            <FileText size={16} aria-hidden="true" />
            <strong>{selectedFileMeta.name}</strong>
            <span className="oc-file-preview-meta">
              {selectedFileMeta.type} · {selectedFileMeta.size}
            </span>
          </motion.div>
        )}

        {uploading && (
          <div className="oc-upload-stage">
            <div className="oc-upload-stage-head">
              <span>{progress >= 100 ? 'Processing' : 'Uploading'}</span>
              <span>{progress}%</span>
            </div>
            <div
              className="oc-progress-track"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={progress}
            >
              <span className="oc-progress-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {ocrProgress && (
          <div className="oc-ocr-box" role="status">
            <strong>
              Reading page {Math.min(ocrProgress.done + 1, ocrProgress.total)} of {ocrProgress.total}
            </strong>
            <p>
              {ocrProgress.failed.length
                ? `Failed pages: ${ocrProgress.failed.join(', ')}`
                : "You can leave this page; we'll keep reading."}
            </p>
            {ocrStatus?.status === 'waiting_for_provider' && (
              <div>
                <p>AI provider temporarily rate-limited OCR processing.</p>
                <p>OCR temporarily paused. Processing will resume after the provider cooldown.</p>
                <p>
                  {cooldownSeconds ? `Estimated retry in ${cooldownSeconds}s.` : 'Cooldown expired; refreshing status.'}{' '}
                  Completed: {ocrStatus.completed}/{ocrStatus.total}. Remaining: {remainingPages}. Failed: {ocrStatus.failed || 0}.
                </p>
              </div>
            )}
            {ocrStatus?.status === 'completed' && <p>Document successfully processed.</p>}
            {ocrStatus?.failed > 0 && ocrStatus?.status !== 'waiting_for_provider' && (
              <p role="alert">Some pages could not be processed. You can retry them.</p>
            )}
            {ocrError && <p role="alert" style={{ color: 'var(--margin-red)' }}>{ocrError}</p>}
          </div>
        )}

        {!uploading && !ocrProgress && (
          <Button variant="primary" onClick={() => inputRef.current?.click()}>
            <Upload size={16} aria-hidden="true" />
            Upload notes
          </Button>
        )}

        {ocrProgress && (
          <Button
            variant="secondary"
            onClick={() => { ocrCancelled.current = true; setOcrProgress(null) }}
          >
            Cancel reading
          </Button>
        )}

        {uploadError && (
          <motion.div
            style={{ width: '100%', maxWidth: 540 }}
            initial={{ x: -6 }}
            animate={{ x: [ -6, 6, -4, 4, 0 ] }}
            transition={{ duration: 0.32 }}
          >
            <ErrorBanner
              message={uploadError}
              retryLabel={retryFile ? 'Try again' : 'Choose another file'}
              onRetry={() => (retryFile ? acceptFile(retryFile) : inputRef.current?.click())}
            />
          </motion.div>
        )}
      </section>

      {uploadedMaterial && (
        <SuccessBanner
          message={`Added ${uploadedMaterial.title}.`}
          action={
            <Link className="oc-btn oc-btn--text oc-btn--sm" to={`/app/materials/${encodeURIComponent(uploadedMaterial.id)}`}>
              Open material
            </Link>
          }
          onDismiss={() => setUploadedMaterial(null)}
        />
      )}

      <section aria-labelledby="materials-title">
        <div className="oc-section-head">
          <h2 id="materials-title">All materials</h2>
          <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
            {loading ? 'Loading' : materials.length ? `${materials.length} total` : ''}
          </span>
        </div>

        {loadError ? (
          <ErrorBanner message={loadError} onRetry={loadMaterials} />
        ) : loading ? (
          <Skeleton lines={4} label="Loading materials" />
        ) : materials.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Your first notes go here."
            description="Upload a class handout or your own notes to start making a study set."
            action={
              <Button variant="primary" onClick={() => inputRef.current?.click()}>
                Choose your first file
              </Button>
            }
          />
        ) : (
          <Table className="oc-materials-table">
            <thead>
              <tr>
                <th scope="col">Material</th>
                <th scope="col">Subject</th>
                <th scope="col">Added</th>
                <th scope="col">Status</th>
                <th scope="col">Quizzes</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {materials.map((material) => {
                const ready = ['ready', 'uploaded', 'completed'].includes(material.status || 'completed')
                const stats = materialStats[material.id]
                const attemptCount = stats?.attempts ?? 0
                const bestScore = stats?.bestScore ?? 0
                return (
                <tr key={material.id}>
                  <td>
                    <Link className="oc-material-link" to={`/app/materials/${encodeURIComponent(material.id)}`}>
                      {material.title}
                    </Link>
                    <span className="oc-material-filename">{material.filename}</span>
                  </td>
                  <td>{material.subject || material.title}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-soft)' }}>
                    {formatDate(material.createdAt)}
                  </td>
                  <td>
                    <div className="oc-badge-row">
                      <MaterialStatusBadge status={material.status} />
                      <Badge variant={material.hasSummary ? 'success' : 'neutral'}>
                        {material.hasSummary ? 'Summary ready' : 'Summary not created'}
                      </Badge>
                      <Badge variant={material.hasFlashcards ? 'success' : 'neutral'}>
                        {material.hasFlashcards ? 'Flashcards ready' : 'Flashcards not created'}
                      </Badge>
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {attemptCount} {attemptCount === 1 ? 'attempt' : 'attempts'}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                        {attemptCount > 0 ? `Best: ${bestScore}%` : 'No score yet'}
                      </span>
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {confirmingId === material.id ? (
                      <div className="oc-inline-confirm" style={{ justifyContent: 'flex-end' }}>
                        <span style={{ fontSize: 'var(--text-14)' }}>Delete?</span>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={deletingId === material.id}
                          onClick={() => removeMaterial(material.id)}
                        >
                          {deletingId === material.id ? 'Deleting…' : 'Delete'}
                        </Button>
                        <Button variant="secondary" size="sm" autoFocus onClick={() => setConfirmingId('')}>
                          Keep it
                        </Button>
                      </div>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!ready}
                            title={!ready ? 'Still processing — quiz will unlock when text extraction finishes' : undefined}
                            onClick={() => navigate(`/app/quiz?startMaterial=${encodeURIComponent(material.id)}`)}
                          >
                            {ready ? 'Start quiz' : 'Processing…'}
                          </Button>
                          {!ready && (
                            <span style={{ fontSize: 11, color: 'var(--text-soft)' }}>
                              Available once processing finishes
                            </span>
                          )}
                        </div>
                        <Button
                          variant="text"
                          size="sm"
                          aria-label={`Delete ${material.title}`}
                          onClick={() => setConfirmingId(material.id)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  )
}

function StudyDeck({ cards, onRetry }) {
  const prefersReduced = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1)
  const [flipped, setFlipped] = useState(false)
  const [remembered, setRemembered] = useState({})
  const card = cards[index]
  const rememberedCount = Object.values(remembered).filter(Boolean).length

  function moveBy(amount) {
    setDirection(amount >= 0 ? 1 : -1)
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

  if (!cards.length) {
    return (
      <EmptyState
        icon={Layers}
        title="No cards came back for these notes."
        description="Try generating flashcards again."
        action={<Button variant="primary" onClick={onRetry}>Generate flashcards</Button>}
      />
    )
  }

  if (rememberedCount === cards.length) {
    return (
      <Card style={{ textAlign: 'center', padding: 'var(--space-8)' }} role="status">
        <h2 style={{ marginBottom: 8 }}>You reviewed every card.</h2>
        <p style={{ color: 'var(--text-soft)', marginBottom: 20 }}>
          {cards.length} cards marked “Got it”. Review the full set again or return to your materials.
        </p>
        <Button
          variant="primary"
          onClick={() => { setRemembered({}); setIndex(0); setFlipped(false) }}
        >
          <RotateCw size={16} aria-hidden="true" />
          Review all cards
        </Button>
      </Card>
    )
  }

  return (
    <div className="oc-deck-wrap">
      <div className="oc-deck-topline">
        <span>{card.topic || 'Study card'}</span>
        <span>{index + 1} of {cards.length}</span>
      </div>

      <div className="oc-progress-track" aria-hidden="true">
        <span className="oc-progress-fill" style={{ width: `${((index + 1) / cards.length) * 100}%` }} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.button
          key={index}
          type="button"
          className={`oc-flip-card ${flipped ? 'is-flipped' : ''}`}
          aria-label={`${flipped ? 'Answer' : 'Question'}: ${flipped ? card.back : card.front}. Press space to flip.`}
          onClick={() => setFlipped((current) => !current)}
          onKeyDown={handleCardKeyDown}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: direction * 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -direction * 24 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="oc-flip-card-inner">
            <div className="oc-flip-face">
              <span className="oc-flip-face-label">Question</span>
              <p className="oc-flip-face-text">{card.front}</p>
              <span className="oc-flip-hint">Click or press Space to reveal · Arrow keys to navigate</span>
            </div>
            <div className="oc-flip-face oc-flip-face--back" aria-hidden={!flipped}>
              <span className="oc-flip-face-label">Answer</span>
              <p className="oc-flip-face-text">{card.back}</p>
              <span className="oc-flip-hint">Click or press Space to return</span>
            </div>
          </div>
        </motion.button>
      </AnimatePresence>

      <div className="oc-deck-controls">
        <Button variant="secondary" size="sm" aria-label="Previous card" onClick={() => moveBy(-1)}>
          <ArrowLeft size={15} aria-hidden="true" />
          Previous
        </Button>
        <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>
          {rememberedCount} of {cards.length} remembered
        </span>
        <Button variant="secondary" size="sm" aria-label="Next card" onClick={() => moveBy(1)}>
          Next
          <ArrowRight size={15} aria-hidden="true" />
        </Button>
      </div>

      <div className="oc-deck-actions">
        <Button variant="secondary" onClick={() => markCard(false)}>
          Review again
        </Button>
        <Button variant="primary" onClick={() => markCard(true)}>
          <Check size={16} aria-hidden="true" />
          Got it
        </Button>
      </div>
    </div>
  )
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
  const [retrySeconds, setRetrySeconds] = useState(0)

  const summary = pickModeSummary(material, learningMode)
  const flashcardSet = pickModeFlashcards(material, learningMode)
  const cards = flashcardSet ? (flashcardSet.cards || flashcardSet) : null

  useEffect(() => {
    const onRateLimit = (event) => setRetrySeconds(Math.max(0, Number(event.detail?.seconds || 0)))
    window.addEventListener('studyai:ai-rate-limit', onRateLimit)
    return () => window.removeEventListener('studyai:ai-rate-limit', onRateLimit)
  }, [])
  useEffect(() => {
    if (!retrySeconds) return undefined
    const timer = window.setInterval(() => setRetrySeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [retrySeconds])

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

  async function requestSummary(force = false) {
    setSummaryLoading(true); setTabError('')
    try {
      const generated = await generateSummary(id, learningMode, { force })
      const modeUsed = generated.mode || learningMode
      setMaterial((current) => {
        if (!current) return current
        return {
          ...current,
          summary: force || !current.summary ? generated : current.summary,
          summaries: { ...(current.summaries || {}), [modeUsed]: generated },
          topics: current.topics?.length ? current.topics : (generated.topics || []),
        }
      })
      if (force) showToast('Summary regenerated.')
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

  if (loading) return <div className="oc-study-page"><Skeleton lines={5} /></div>
  if (loadError) {
    return (
      <div className="oc-study-page">
        <Link className="oc-btn oc-btn--text" to="/app/materials"><ArrowLeft size={16} aria-hidden="true" /> Back to materials</Link>
        <ErrorBanner message={loadError} onRetry={loadMaterial} />
      </div>
    )
  }

  return (
    <div className="oc-study-page">
      {retrySeconds > 0 && <div className="oc-callout" role="status">AI provider cooldown: retry in {retrySeconds}s.</div>}
      <PageHeader
        eyebrow="Study material"
        title={material?.title || 'Untitled material'}
        description={material?.topics?.join(', ') || 'Choose a study tool to get started.'}
        breadcrumbs={[
          { label: 'Materials', to: '/app/materials' },
          { label: material?.title || 'Material' },
        ]}
      />

      <Card>
        <form className="oc-subject-form" onSubmit={saveSubject}>
          <Field label="Subject">
            {(props) => (
              <Input
                {...props}
                type="text"
                value={subjectInput}
                maxLength={120}
                onChange={(e) => setSubjectInput(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="secondary" disabled={savingSubject || !subjectInput.trim()} loading={savingSubject}>
            {savingSubject ? 'Saving…' : 'Save subject'}
          </Button>
        </form>

        <div className="oc-mode-block" style={{ marginTop: 20 }}>
          <span className="oc-mode-block-label">Learning mode</span>
          <ModeSelector />
        </div>
      </Card>

      <div>
        <Tabs
          items={TABS}
          active={tab}
          onChange={(nextTab) => { setTab(nextTab); setTabError('') }}
          label="Study tools"
        />
      </div>

      <section role="tabpanel" id={`panel-${tab.toLowerCase()}`} aria-labelledby={`tab-${tab.toLowerCase()}`}>
        {tabError && (
          <div style={{ marginBottom: 16 }}>
            <ErrorBanner
              message={tabError}
              onRetry={tab === 'Summary' ? requestSummary : tab === 'Flashcards' ? requestCards : tab === 'Quiz' ? startQuiz : null}
            />
          </div>
        )}

        {tab === 'Summary' && (
          <>
            {!summary && !summaryLoading && (
              <Card>
                <p style={{ marginBottom: 16, color: 'var(--text-soft)' }}>
                  Turn this material into a short, clear review with the ideas worth remembering.
                </p>
                <Button variant="primary" onClick={() => requestSummary(false)}>Generate summary</Button>
              </Card>
            )}
            {summaryLoading && (
              <Card>
                <p style={{ marginBottom: 12, color: 'var(--text-soft)' }}>Pulling the main ideas together…</p>
                <Skeleton lines={5} />
              </Card>
            )}
            {summary && !summaryLoading && (
              <Card variant="notebook" as="article">
                <div className="oc-summary-meta">
                  <h2>{summary.title}</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <ModeBadge mode={summary.mode || learningMode} />
                    <Button variant="secondary" size="sm" onClick={() => requestSummary(true)}>
                      <RotateCw size={14} aria-hidden="true" />
                      Regenerate summary
                    </Button>
                  </div>
                </div>
                <section aria-labelledby="summary-overview">
                  <h3 id="summary-overview" style={{ fontSize: 'var(--text-20)', marginBottom: 8 }}>Overview</h3>
                  <p className="oc-reading-prose">{summary.summary}</p>
                </section>
                {summary.keyPoints?.length > 0 && (
                  <section aria-labelledby="summary-key-points" style={{ marginTop: 20 }}>
                    <h3 id="summary-key-points" style={{ fontSize: 'var(--text-20)', marginBottom: 10 }}>Key points</h3>
                    <ul className="oc-key-points">
                      {summary.keyPoints.map((point, index) => (
                        <li key={`${index}-${point}`}>
                          <mark className="oc-highlight">{point}</mark>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {summary.topicExplanations?.length > 0 && (
                  <section aria-labelledby="summary-topics-breakdown" style={{ marginTop: 20, display: 'grid', gap: 12 }}>
                    <h3 id="summary-topics-breakdown" style={{ fontSize: 'var(--text-20)' }}>Topic breakdown</h3>
                    {summary.topicExplanations.map((item) => (
                      <div key={item.topic} style={{ padding: '10px 14px', background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
                        <strong style={{ color: 'var(--text)' }}>{item.topic}</strong>
                        <p className="oc-reading-prose" style={{ marginTop: 4 }}>{item.explanation}</p>
                      </div>
                    ))}
                  </section>
                )}
                {summary.importantTerms?.length > 0 && (
                  <section aria-labelledby="summary-important-terms" style={{ marginTop: 20 }}>
                    <h3 id="summary-important-terms" style={{ fontSize: 'var(--text-20)', marginBottom: 10 }}>Important terms</h3>
                    <dl style={{ margin: 0, display: 'grid', gap: 8 }}>
                      {summary.importantTerms.map((item) => (
                        <div key={item.term} style={{ fontSize: 'var(--text-14)' }}>
                          <dt style={{ fontWeight: 700, color: 'var(--text)', display: 'inline' }}>{item.term}: </dt>
                          <dd style={{ margin: 0, display: 'inline', color: 'var(--text)' }}>{item.definition}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
                <section className="oc-summary-topics" aria-labelledby="summary-topics">
                  <strong id="summary-topics">Topics:</strong>
                  <span>{summary.topics?.join(', ') || 'No topics listed'}</span>
                </section>
                <p style={{ marginTop: 12, fontSize: 13, color: 'var(--text-soft)' }}>
                  AI-generated. Check against your source before relying on it.
                </p>
              </Card>
            )}
          </>
        )}

        {tab === 'Flashcards' && (
          <>
            {!cards && !cardsLoading && (
              <Card>
                <p style={{ marginBottom: 16, color: 'var(--text-soft)' }}>
                  Practice recall one idea at a time. Flip a card when you’re ready to check your answer.
                </p>
                <Button variant="primary" onClick={requestCards}>Generate flashcards</Button>
              </Card>
            )}
            {cardsLoading && <Skeleton lines={4} />}
            {cards && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div><ModeBadge mode={flashcardSet?.mode || learningMode} /></div>
                <StudyDeck key={`${id}-${flashcardSet?.mode || learningMode}`} cards={cards} onRetry={requestCards} />
              </div>
            )}
          </>
        )}

        {tab === 'Quiz' && (
          <Card>
            <div className="oc-quiz-setup">
              <p style={{ color: 'var(--text-soft)' }}>
                Choose a length and question style. You can mix all three.
              </p>
              <fieldset className="oc-fieldset">
                <legend>Number of questions</legend>
                <div className="oc-pill-choices">
                  {[5, 10, 15].map((count) => (
                    <label className="oc-pill-choice" key={count}>
                      <input
                        type="radio"
                        name="question-count"
                        value={count}
                        checked={questionCount === count}
                        onChange={() => setQuestionCount(count)}
                      />
                      <span>{count}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="oc-fieldset">
                <legend>Question types</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                  {[['mcq', 'Multiple choice'], ['true_false', 'True or false'], ['short_answer', 'Short answer']].map(([value, label]) => (
                    <Checkbox
                      key={value}
                      label={label}
                      checked={types.includes(value)}
                      onChange={() => setTypes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])}
                    />
                  ))}
                </div>
              </fieldset>

              <div>
                <Button variant="primary" disabled={quizLoading || !types.length} loading={quizLoading} onClick={startQuiz}>
                  {quizLoading ? 'Preparing quiz…' : 'Start quiz'}
                </Button>
              </div>
            </div>
          </Card>
        )}
      </section>
    </div>
  )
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
    try { setMaterials(await getMaterials()) }
    catch (error) { setLoadError(error.message || 'Materials could not be loaded.') }
    finally { setLoading(false) }
  }
  useEffect(() => { loadMaterials() }, [])

  async function study(material) {
    if (cardsLoading || !isMaterialReady(material.status)) return
    setSelected(material); setCards(null); setCardsMode(''); setCardsError(''); setCardsLoading(true)
    try {
      const detail = await getMaterial(material.id)
      const result = pickModeFlashcards(detail, learningMode) ?? await generateFlashcards(material.id, learningMode)
      setMaterials((prev) => prev.map((m) => (m.id === material.id ? { ...m, hasFlashcards: true } : m)))
      const deck = result.cards || result || []
      const focusedDeck = topicFocus ? deck.filter((card) => String(card.topic || '').toLowerCase().includes(topicFocus.toLowerCase())) : deck
      if (topicFocus && !focusedDeck.length) setCardsError(`No cards for ${topicFocus} in this material. Choose another material or review the full deck.`)
      else { setCards(focusedDeck); setCardsMode(result.mode || learningMode) }
    }
    catch (error) { const message = error.message || 'Flashcards could not be loaded.'; setCardsError(message); showToast(message) }
    finally { setCardsLoading(false) }
  }

  return (
    <div className="oc-study-page">
      <PageHeader
        eyebrow="Active recall"
        title="Flashcards"
        description="A small stack of questions can take you a long way."
      />

      {loading ? (
        <Skeleton lines={4} />
      ) : loadError ? (
        <ErrorBanner message={loadError} onRetry={loadMaterials} />
      ) : materials.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No materials uploaded yet."
          description="Upload your class notes first to study or generate flashcards."
          action={<Link className="oc-btn oc-btn--primary" to="/app/materials">Go to materials</Link>}
        />
      ) : (
        <div className="oc-flashcards-layout">
          <Card padding="sm" as="aside">
            <CardHeader title="Your materials" subtitle={`${materials.length} uploaded`} />
            <div className="oc-picker-list">
              {materials.map((material) => {
                const ready = isMaterialReady(material.status)
                const isSelected = selected?.id === material.id
                return (
                  <div
                    key={material.id}
                    className={`oc-picker-item ${isSelected ? 'is-selected' : ''}`}
                    style={{ cursor: 'default', gap: 8 }}
                  >
                    <div className="oc-material-picker-heading">
                      <div className="oc-material-picker-copy">
                        <strong>{material.title}</strong>
                        <small style={{ display: 'block' }}>{material.subject || material.title} · {material.filename}</small>
                        <small style={{ display: 'block' }}>{formatDate(material.createdAt)}</small>
                      </div>
                      <MaterialStatusBadge status={material.status} />
                    </div>
                    <Button
                      variant={isSelected ? 'secondary' : material.hasFlashcards ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={cardsLoading || !ready}
                      title={!ready ? 'Still processing — available once ready' : undefined}
                      onClick={() => study(material)}
                    >
                      {!ready
                        ? 'Still processing…'
                        : material.hasFlashcards
                          ? 'Study cards'
                          : 'Generate flashcards'}
                    </Button>
                    {!ready && (
                      <small style={{ color: 'var(--warning)' }}>Still processing — flashcards unlock once OCR finishes.</small>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>

          <section aria-label="Flashcard practice">
            {!selected && (
              <Card>
                <p style={{ color: 'var(--text-soft)' }}>Choose a material to bring its flashcards to the desk.</p>
              </Card>
            )}
            {cardsLoading && <Skeleton lines={4} />}
            {cardsError && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <ErrorBanner message={cardsError} onRetry={() => selected && study(selected)} />
                {topicFocus && (
                  <Link className="oc-btn oc-btn--text" to="/app/flashcards">Study the full deck</Link>
                )}
              </div>
            )}
            {cards && !cardsLoading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>Now studying</span>
                    <h2>{selected.title}</h2>
                  </div>
                  <ModeBadge mode={cardsMode || learningMode} />
                </div>
                <StudyDeck key={`${selected.id}-${cardsMode}`} cards={cards} onRetry={() => study(selected)} />
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
