import { lazy, Suspense, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { googleSignInConfigured, useAuth } from './AuthContext.jsx'
import { ModeSelector } from './ModeSelector.jsx'
import { ToastProvider, useToast } from './ToastContext.jsx'
const DesignSystemPage = lazy(() => import('./DesignSystemPage.jsx'))
const LandingPage = lazy(() => import('./LandingPage.jsx'))
const AboutPage = lazy(() => import('./AboutPage.jsx'))
const MaterialsPage = lazy(() => import('./StudyPages.jsx').then((module) => ({ default: module.MaterialsPage })))
const MaterialDetailPage = lazy(() => import('./StudyPages.jsx').then((module) => ({ default: module.MaterialDetailPage })))
const FlashcardsPage = lazy(() => import('./StudyPages.jsx').then((module) => ({ default: module.FlashcardsPage })))
const QuizHistoryPage = lazy(() => import('./QuizPages.jsx').then((module) => ({ default: module.QuizHistoryPage })))
const QuizPage = lazy(() => import('./QuizPages.jsx').then((module) => ({ default: module.QuizPage })))
const TutorPage = lazy(() => import('./TutorPage.jsx').then((module) => ({ default: module.TutorPage })))
const VoiceTutorPage = lazy(() => import('./VoiceTutorPage.jsx').then((module) => ({ default: module.VoiceTutorPage })))
const ReadinessPage = lazy(() => import('./ReadinessPage.jsx').then((module) => ({ default: module.ReadinessPage })))
const AnalyticsPage = lazy(() => import('./DataPages.jsx').then((module) => ({ default: module.AnalyticsPage })))
const DashboardPage = lazy(() => import('./DataPages.jsx').then((module) => ({ default: module.DashboardPage })))
const SchedulePage = lazy(() => import('./DataPages.jsx').then((module) => ({ default: module.SchedulePage })))
const PrivacyPage = lazy(() => import('./AccountPages.jsx').then((module) => ({ default: module.PrivacyPage })))
const SettingsPage = lazy(() => import('./AccountPages.jsx').then((module) => ({ default: module.SettingsPage })))
const CoachPage = lazy(() => import('./CoachPage.jsx'))

function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <main className="loading-page" aria-live="polite">Opening your notebook…</main>
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />
}

function AuthPage({ mode }) {
  const isRegister = mode === 'register'
  const { login, register, loginWithGoogle, connectionError, retryConnection } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  function update(event) { setValues((current) => ({ ...current, [event.target.name]: event.target.value })); setError('') }
  async function submit(event) {
    event?.preventDefault?.()
    setBusy(true); setError('')
    try {
      await (isRegister ? register : login)(values)
      navigate(location.state?.from?.pathname || '/app/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Something went wrong. Please try again.')
      showToast(requestError.message || 'We could not sign you in. Please try again.')
    } finally { setBusy(false) }
  }
  async function submitGoogle() {
    setBusy(true); setError('')
    try {
      await loginWithGoogle()
      navigate(location.state?.from?.pathname || '/app/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Google sign-in could not be completed. Please try again.')
      showToast(requestError.message || 'Google sign-in could not be completed. Please try again.')
    } finally { setBusy(false) }
  }

  return <main className="auth-page">
    <header className="auth-topbar"><Link className="wordmark" to="/login"><span className="brand-mark" aria-hidden="true"><span /></span>studyai</Link><p>{isRegister ? 'Already have an account?' : 'New to StudyAI?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Log in' : 'Create an account'}</Link></p></header>
    {connectionError && <div className="ui-error server-connection-error" role="alert"><h2>Cannot reach the server</h2><p>{connectionError}</p><button className="ui-button" onClick={retryConnection}>Try again</button></div>}
    <div className="auth-layout">
      <section className="auth-intro" aria-labelledby="welcome-title">
        <p className="eyebrow"><span className="eyebrow-rule" />A calmer way to prepare</p>
        <h1 id="welcome-title">Make your notes<br />work <span className="highlight-text">harder.</span></h1>
        <p className="intro-copy">Bring your class notes. Leave with a plan, a clearer head, and the confidence to remember what matters.</p>
        <div className="study-preview" aria-label="A preview of a study note summary">
          <div className="preview-head"><span className="preview-dot" />Today’s notebook <span className="preview-date">01 / 03</span></div>
          <div className="preview-paper">
            <p className="preview-kicker">Biology · chapter 04</p>
            <h2>Photosynthesis</h2>
            <p className="preview-body">Plants turn light into stored energy through a sequence of reactions.</p>
            <p className="preview-body">The <mark>light reactions capture energy</mark>; the Calvin cycle uses it to build sugars.</p>
            <div className="preview-footer"><span>3 key ideas</span><span className="preview-progress"><i /></span><span>Ready to review</span></div>
          </div>
          <div className="preview-caption">Your notes, made easier to remember.</div>
        </div>
      </section>
      <section className="auth-form-wrap" aria-labelledby="form-title">
        <div className="form-heading"><p className="form-step">{isRegister ? 'Your study space starts here' : 'Welcome back'}</p><h2 id="form-title">{isRegister ? 'Create your account' : 'Pick up where you left off'}</h2><p>{isRegister ? 'A few details, then your next good study session.' : 'Your notebook is ready when you are.'}</p></div>
        <form className="auth-form" onSubmit={submit}>
          {isRegister && <label>Your name<input name="name" type="text" autoComplete="name" placeholder="e.g. Alex Morgan" value={values.name} onChange={update} required minLength={2} /></label>}
          <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" value={values.email} onChange={update} required /></label>
          <label>Password<span className="password-field"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'} value={values.password} onChange={update} required minLength={8} /><button className="show-password" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button></span></label>
          {error && <div className="ui-error form-error" role="alert"><p>{error}</p>{error.startsWith('Cannot reach the server') && <button className="ui-button" type="button" onClick={() => submit()}>Try again</button>}</div>}
          <button className="ui-button ui-button-primary primary-button" type="submit" disabled={busy}>{busy ? <><span className="button-spinner" />{isRegister ? 'Creating your account' : 'Opening your notebook'}</> : isRegister ? 'Create account' : 'Log in'}</button>
          {googleSignInConfigured && <><div className="auth-divider" aria-hidden="true"><span>or continue with Google</span></div><button className="ui-button google-login-button" type="button" onClick={submitGoogle} disabled={busy}>{busy ? 'Connecting to Google' : 'Continue with Google'}</button></>}
          <p className="form-terms">By continuing, you agree to our <Link to="/privacy">privacy policy</Link>.</p>
        </form>
        <div className="form-footnote"><span className="footnote-line" />A little progress, every day.</div>
      </section>
    </div>
    <footer className="auth-footer"><span>© 2026 StudyAI</span><Link to="/privacy">Privacy</Link><span className="footer-note">Made for the work you put in.</span></footer>
  </main>
}

const navItems = [
  ['Coach', '/app/coach', '✦'],
  ['Dashboard', '/app/dashboard', '⌂'], ['Materials', '/app/materials', '▤'], ['Tutor', '/app/tutor', '?'], ['Voice', '/app/voice', '♪'], ['Flashcards', '/app/flashcards', '▱'], ['Quiz', '/app/quiz', '✓'], ['Schedule', '/app/schedule', '◷'], ['Readiness', '/app/readiness', '◎'], ['Analytics', '/app/analytics', '⌁'],
]

function AppShell() {
  const { user, logout, connectionError, retryConnection } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const active = navItems.find(([, path]) => location.pathname.startsWith(path))?.[0]
  const showAiNote = /^\/app\/(dashboard|materials|tutor|voice|flashcards|quiz|schedule|readiness|analytics)(\/|$)/.test(location.pathname)
  return <div className="app-shell">
    <aside className="sidebar"><Link to="/app/dashboard" className="wordmark"><span className="brand-mark" aria-hidden="true"><span /></span>studyai</Link><div className="sidebar-label">Your notebook</div><nav aria-label="Main navigation">{navItems.map(([label, path, glyph]) => <Link key={path} className={`nav-link ${active === label ? 'active' : ''}`} to={path}><span className="nav-glyph" aria-hidden="true">{glyph}</span>{label}</Link>)}</nav><div className="sidebar-bottom"><div className="sidebar-rule"/><button className="user-menu-button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}><span className="avatar">{user?.name?.slice(0, 1).toUpperCase() || 'S'}</span><span className="user-copy"><strong>{user?.name || 'Student'}</strong><small>Personal notebook</small></span><span className="menu-chevron">⌄</span></button>{menuOpen && <div className="user-menu"><Link to="/app/about" onClick={() => setMenuOpen(false)}>About StudyAI</Link><Link to="/app/settings" onClick={() => setMenuOpen(false)}>Settings</Link><button onClick={logout}>Log out</button></div>}</div></aside>
    <div className="mobile-topbar"><Link to="/app/dashboard" className="wordmark"><span className="brand-mark" aria-hidden="true"><span /></span>studyai</Link><nav className="mobile-account-links" aria-label="Account links"><Link className="mobile-user" to="/app/about">About</Link><Link className="mobile-user" to="/app/settings">Settings</Link></nav></div>
    <nav className="mobile-nav" aria-label="Main navigation">{navItems.map(([label, path, glyph]) => <Link key={path} aria-label={label} title={label} className={active === label ? 'active' : ''} to={path}><span aria-hidden="true">{glyph}</span><small>{label}</small></Link>)}</nav>
    <main className="app-content"><header className="app-header"><span className="app-header-label">Study mode</span><ModeSelector compact /></header>{connectionError && <div className="ui-error server-connection-error" role="alert"><h2>Cannot reach the server</h2><p>{connectionError}</p><button className="ui-button" onClick={retryConnection}>Try again</button></div>}<Outlet />{showAiNote && <footer className="ai-footer-note">AI-generated study content can be inaccurate. Check important details against your source materials.</footer>}</main>
  </div>
}

export default function App() {
  return <ToastProvider><Suspense fallback={<main className="loading-page" aria-live="polite">Loading your page…</main>}><Routes><Route path="/" element={<LandingPage />} /><Route path="/design" element={import.meta.env.DEV ? <DesignSystemPage /> : <Navigate to="/login" replace />} /><Route path="/login" element={<AuthPage mode="login" />} /><Route path="/register" element={<AuthPage mode="register" />} /><Route path="/privacy" element={<PrivacyPage />} /><Route element={<ProtectedRoute />}><Route path="/app" element={<AppShell />}><Route index element={<Navigate to="dashboard" replace />} /><Route path="dashboard" element={<DashboardPage />} /><Route path="materials" element={<MaterialsPage />} /><Route path="materials/:id" element={<MaterialDetailPage />} /><Route path="tutor" element={<TutorPage />} /><Route path="voice" element={<VoiceTutorPage />} /><Route path="flashcards" element={<FlashcardsPage />} /><Route path="quiz" element={<QuizHistoryPage />} /><Route path="quiz/:quizId" element={<QuizPage />} /><Route path="schedule" element={<SchedulePage />} /><Route path="readiness" element={<ReadinessPage />} /><Route path="analytics" element={<AnalyticsPage />} /><Route path="about" element={<AboutPage />} /><Route path="settings" element={<SettingsPage />} /></Route></Route><Route path="*" element={<Navigate to="/login" replace />} /></Routes></Suspense></ToastProvider>
}
