import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { deleteMe } from './api.js'
import { useAuth } from './AuthContext.jsx'
import { useToast } from './ToastContext.jsx'
import './account-pages.css'

export function PrivacyPage() {
  const { user } = useAuth()
  return <main className="privacy-page account-page">
    <Link className="wordmark" to="/login"><span className="brand-mark" aria-hidden="true"><span /></span>studyai</Link>
    <p className="eyebrow"><span className="eyebrow-rule" />Your information</p>
    <h1>Privacy, in plain language.</h1>
    <p className="account-intro">Here is what StudyAI keeps and how your study materials are used.</p>
    <section className="privacy-section"><h2>Information stored in your account</h2><p>Your name and email identify your account. If you use Google sign-in, Firebase Authentication handles sign-in and StudyAI stores your verified email, display name, and account identifier; StudyAI never receives your Google password. StudyAI also stores your uploaded files and notes, generated summaries and flashcards, quiz answers and results, study schedules, and learning analytics so the study tools can work.</p></section>
    <section className="privacy-section"><h2>How AI is used</h2><p>When you ask for a summary, flashcards, quiz questions, or a study plan, your uploaded content and related instructions are sent to an AI service to produce those results.</p><p>AI-generated content can be inaccurate or incomplete. Check summaries, answers, and plans against your source materials before relying on them.</p></section>
    <section className="privacy-section"><h2>Scanned and handwritten notes</h2><p>Page images are sent to the AI provider only when you choose “Read my notes”. StudyAI does not store those images; only the transcribed text is stored.</p></section>
    <section className="privacy-section"><h2>Data stored in this browser</h2><p>Your sign-in token and basic profile are stored in browser storage. Quiz history and completed quiz details are also saved here so you can review recent attempts. An active quiz is kept in session storage while you work.</p></section>
    <section className="privacy-section"><h2>Voice tutor and speech recognition</h2><p>In Chrome and Edge, browser speech recognition may send your microphone audio to the browser vendor’s servers to turn speech into text. StudyAI itself stores only the resulting text transcript in your conversation history and never records or stores your audio.</p></section>
    <section className="privacy-section"><h2>Deleting your data</h2><p>Use Settings to request deletion of your account data. This deletes your StudyAI records and Firebase Authentication sign-in record, then clears local quiz history and signs you out.</p></section>
    <div className="privacy-actions"><Link className="ui-button" to="/login">Back to sign in</Link>{user ? <Link className="ui-button ui-button-text privacy-settings-link" to="/app/settings">Open settings</Link> : <Link className="ui-button ui-button-text privacy-settings-link" to="/login" state={{ from: { pathname: '/app/settings' } }}>Sign in to manage data</Link>}</div>
  </main>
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

  return <div className="study-page ruled-page account-settings-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />Your account</p><h1>Settings</h1><p className="study-lede">Manage your account and saved study data.</p></div></header>
    <section className="settings-account"><h2>Account details</h2><dl><div><dt>Name</dt><dd>{user?.name || 'Student'}</dd></div><div><dt>Email</dt><dd>{user?.email || 'No email available'}</dd></div></dl></section>
    <section className="settings-delete"><div><h2>Delete your data</h2><p>This permanently deletes your StudyAI account data, including uploaded materials, study results, schedules, and quiz history. You will be signed out.</p><Link to="/privacy">Read the privacy details</Link></div>
      {!confirming ? <button className="ui-button ui-button-danger" onClick={() => { setConfirming(true); setError('') }}>Delete my data</button> : <div className="ui-confirm delete-confirmation" role="group" aria-live="polite" aria-labelledby="delete-confirm-title"><div><h3 id="delete-confirm-title">Are you sure you want to delete your data?</h3><p>This cannot be undone.</p></div>{error && <><p className="delete-error" role="alert">{error}</p><button className="ui-button" disabled={deleting} onClick={confirmDelete}>Try again</button></>}<div className="delete-confirm-actions"><button className="ui-button" autoFocus disabled={deleting} onClick={() => { setConfirming(false); setError('') }}>Cancel</button><button className="ui-button ui-button-danger" disabled={deleting} onClick={confirmDelete}>{deleting ? 'Deleting your data…' : 'Yes, delete my data'}</button></div></div>}
    </section>
  </div>
}
