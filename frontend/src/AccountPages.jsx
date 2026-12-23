import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { deleteMe } from './api.js'
import { useAuth } from './AuthContext.jsx'
import { useToast } from './ToastContext.jsx'
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  ErrorBanner,
  Logo,
  PageHeader,
} from './components/ui/index.js'
import './account-pages.css'

export function PrivacyPage() {
  const { user } = useAuth()
  return (
    <div className="oc-privacy-page">
      <header className="oc-privacy-header">
        <Link to="/login" aria-label="StudyAI sign in" style={{ textDecoration: 'none' }}>
          <Logo variant="light" size="md" />
        </Link>
        <Link className="oc-btn oc-btn--text" to="/login">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to sign in
        </Link>
      </header>

      <main className="oc-privacy-main">
        <PageHeader
          eyebrow="Your information"
          title="Privacy, in plain language."
          description="Here is what StudyAI keeps and how your study materials are used."
        />

        <Card variant="notebook" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          <section className="oc-privacy-section">
            <h2>Information stored in your account</h2>
            <p className="oc-reading-prose">
              Your name and email identify your account. If you use Google sign-in, Firebase Authentication handles sign-in and StudyAI stores your verified email, display name, and account identifier; StudyAI never receives your Google password. StudyAI also stores your uploaded files and notes, generated summaries and flashcards, quiz answers and results, study schedules, and learning analytics so the study tools can work.
            </p>
          </section>

          <section className="oc-privacy-section">
            <h2>How AI is used</h2>
            <p className="oc-reading-prose" style={{ marginBottom: 10 }}>
              When you ask for a summary, flashcards, quiz questions, or a study plan, your uploaded content and related instructions are sent to an AI service to produce those results.
            </p>
            <p className="oc-reading-prose">
              AI-generated content can be inaccurate or incomplete. Check summaries, answers, and plans against your source materials before relying on them.
            </p>
          </section>

          <section className="oc-privacy-section">
            <h2>Scanned and handwritten notes</h2>
            <p className="oc-reading-prose">
              Page images are sent to the AI provider only when you choose “Read my notes”. StudyAI does not store those images; only the transcribed text is stored.
            </p>
          </section>

          <section className="oc-privacy-section">
            <h2>Data stored in this browser</h2>
            <p className="oc-reading-prose">
              Your sign-in token and basic profile are stored in browser storage. Quiz history and completed quiz details are also saved here so you can review recent attempts. An active quiz is kept in session storage while you work.
            </p>
          </section>

          <section className="oc-privacy-section">
            <h2>Voice tutor and speech recognition</h2>
            <p className="oc-reading-prose">
              In Chrome and Edge, browser speech recognition may send your microphone audio to the browser vendor’s servers to turn speech into text. StudyAI itself stores only the resulting text transcript in your conversation history and never records or stores your audio.
            </p>
          </section>

          <section className="oc-privacy-section">
            <h2>Deleting your data</h2>
            <p className="oc-reading-prose">
              Use Settings to request deletion of your account data. This deletes your StudyAI records and Firebase Authentication sign-in record, then clears local quiz history and signs you out.
            </p>
          </section>
        </Card>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Link className="oc-btn oc-btn--secondary" to="/login">Back to sign in</Link>
          {user ? (
            <Link className="oc-btn oc-btn--primary" to="/app/settings">Open settings</Link>
          ) : (
            <Link className="oc-btn oc-btn--primary" to="/login" state={{ from: { pathname: '/app/settings' } }}>
              Sign in to manage data
            </Link>
          )}
        </div>
      </main>
    </div>
  )
}

export function SettingsPage() {
  const { user, logout } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  async function confirmDelete() {
    setDeleting(true); setError('')
    try {
      await deleteMe()
      localStorage.removeItem('studyai_quiz_history')
      if (user?.id) localStorage.removeItem(`studyai_quiz_history_${user.id}`)
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('studyai_quiz_')) sessionStorage.removeItem(key)
      }
      logout()
      showToast('Your data has been deleted.')
      navigate('/login', { replace: true })
    } catch (requestError) {
      const message = requestError.message || 'Your data could not be deleted. Please try again.'
      setError(message)
      showToast(message)
    } finally { setDeleting(false) }
  }

  return (
    <div className="oc-settings-page">
      <PageHeader
        eyebrow="Your account"
        title="Settings"
        description="Manage your account and saved study data."
      />

      <Card as="section">
        <CardHeader title="Account details" />
        <dl className="oc-settings-dl">
          <div>
            <dt>Name</dt>
            <dd>{user?.name || 'Student'}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user?.email || 'No email available'}</dd>
          </div>
        </dl>
      </Card>

      <Card as="section" style={{ borderLeft: '4px solid var(--margin-red)' }}>
        <CardHeader
          title="Delete your data"
          subtitle="This permanently deletes your StudyAI account data, including uploaded materials, study results, schedules, and quiz history. You will be signed out."
        />
        <div style={{ marginBottom: 16 }}>
          <Link to="/privacy" style={{ color: 'var(--text)', fontWeight: 600, fontSize: 'var(--text-14)' }}>
            Read the privacy details
          </Link>
        </div>

        {!confirming ? (
          <Button variant="danger" onClick={() => { setConfirming(true); setError('') }}>
            <Trash2 size={16} aria-hidden="true" />
            Delete my data
          </Button>
        ) : (
          <ConfirmDialog
            title="Are you sure you want to delete your data?"
            description="This cannot be undone."
          >
            {error && (
              <div style={{ width: '100%', marginBottom: 12 }}>
                <ErrorBanner message={error} onRetry={confirmDelete} />
              </div>
            )}
            <Button variant="secondary" autoFocus disabled={deleting} onClick={() => { setConfirming(false); setError('') }}>
              Cancel
            </Button>
            <Button variant="danger" disabled={deleting} loading={deleting} onClick={confirmDelete}>
              {deleting ? 'Deleting your data…' : 'Yes, delete my data'}
            </Button>
          </ConfirmDialog>
        )}
      </Card>
    </div>
  )
}
