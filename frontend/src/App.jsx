import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BarChart3,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Info,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Settings,
  Sparkles,
} from 'lucide-react'
import { googleSignInConfigured, useAuth } from './AuthContext.jsx'
import { SmokeCanvas } from './components/ui/SmokeCanvas.jsx'
import { ModeSelector } from './ModeSelector.jsx'
import { ToastProvider, useToast } from './ToastContext.jsx'
import {
  AmbientBackground,
  Badge,
  Button,
  Card,
  ErrorBanner,
  Logo,
  ModalSheet,
  PageTransition,
} from './components/ui/index.js'
import './styles/shell.css'
import './styles/auth.css'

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

let logoIntroShown = false

function LoadingScreen({ message = 'Opening your notebook…' }) {
  const animate = !logoIntroShown
  useEffect(() => {
    logoIntroShown = true
  }, [])
  return (
    <main className="oc-loading-screen" aria-live="polite">
      <Logo variant="light" size="lg" animate={animate} />
      <p>{message}</p>
    </main>
  )
}

function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingScreen message="Opening your notebook…" />
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />
}

function AuthPage({ mode }) {
  const isRegister = mode === 'register'
  const { login, register, loginWithGoogle, connectionError, retryConnection } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const prefersReduced = useReducedMotion()
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [succeeded, setSucceeded] = useState(false)

  function update(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
  }

  async function submit(event) {
    event?.preventDefault?.()
    setBusy(true)
    setError('')
    setSucceeded(false)
    try {
      await (isRegister ? register : login)(values)
      setSucceeded(true)
      navigate(location.state?.from?.pathname || '/app/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Something went wrong. Please try again.')
      showToast(requestError.message || 'We could not sign you in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function submitGoogle() {
    setBusy(true)
    setError('')
    setSucceeded(false)
    try {
      await loginWithGoogle()
      setSucceeded(true)
      navigate(location.state?.from?.pathname || '/app/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Google sign-in could not be completed. Please try again.')
      showToast(requestError.message || 'Google sign-in could not be completed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="oc-auth-page">
      <header className="oc-auth-topbar">
        <Link to="/" aria-label="StudyAI home" style={{ textDecoration: 'none' }}>
          <Logo variant="light" size="md" />
        </Link>
        <p className="oc-auth-switch">
          {isRegister ? 'Already have an account?' : 'New to StudyAI?'}
          <Link to={isRegister ? '/login' : '/register'}>
            {isRegister ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </header>

      <main className="oc-auth-container">
        <section className="oc-auth-intro" aria-labelledby="welcome-title">
          <p className="oc-eyebrow">
            <span className="oc-eyebrow-rule" aria-hidden="true" />
            A calmer way to prepare
          </p>
          <h1 id="welcome-title">
            Make your notes work <mark className="oc-highlight">harder.</mark>
          </h1>
          <p className="oc-auth-intro-copy">
            Bring your class notes. Leave with a plan, a clearer head, and the confidence to remember what matters.
          </p>

          <Card variant="notebook" className="oc-auth-preview" aria-label="A preview of a study note summary">
            <div className="oc-auth-preview-meta">
              <span>Biology · Chapter 04</span>
              <Badge variant="success">Ready to review</Badge>
            </div>
            <h2>Photosynthesis</h2>
            <p className="oc-reading-prose">
              Plants turn light into stored energy through a sequence of reactions.
            </p>
            <p className="oc-reading-prose">
              The <mark className="oc-highlight">light reactions capture energy</mark>; the Calvin cycle uses it to build sugars.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-soft)', marginTop: 12 }}>
              <span>3 key ideas</span>
              <span>Summary · Flashcards · Quiz</span>
            </div>
          </Card>
        </section>

        <section className="oc-auth-card" aria-labelledby="form-title">
          {connectionError && (
            <div style={{ marginBottom: 16 }}>
              <ErrorBanner
                title="Cannot reach the server"
                message={connectionError}
                onRetry={retryConnection}
              />
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              initial={prefersReduced ? false : { opacity: 0, x: isRegister ? 12 : -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, x: isRegister ? -12 : 12 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <Card padding="lg" className={error ? 'oc-auth-shake' : ''}>
                <div className="oc-auth-form-head">
                  <p className="oc-eyebrow">
                    <span className="oc-eyebrow-rule" aria-hidden="true" />
                    {isRegister ? 'Your study space starts here' : 'Welcome back'}
                  </p>
                  <h2 id="form-title">
                    {isRegister ? 'Create your account' : 'Pick up where you left off'}
                  </h2>
                  <p>
                    {isRegister
                      ? 'A few details, then your next good study session.'
                      : 'Your notebook is ready when you are.'}
                  </p>
                </div>

                <form className="oc-auth-form" onSubmit={submit}>
                  {isRegister && (
                    <div className="oc-float-field">
                      <input
                        id="auth-name"
                        className="oc-float-input"
                        name="name"
                        type="text"
                        autoComplete="name"
                        placeholder=" "
                        value={values.name}
                        onChange={update}
                        required
                        minLength={2}
                      />
                      <label className="oc-float-label" htmlFor="auth-name">
                        Your name
                      </label>
                    </div>
                  )}

                  <div className="oc-float-field">
                    <input
                      id="auth-email"
                      className="oc-float-input"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder=" "
                      value={values.email}
                      onChange={update}
                      required
                    />
                    <label className="oc-float-label" htmlFor="auth-email">
                      Email address
                    </label>
                  </div>

                  <div className="oc-float-field">
                    <input
                      id="auth-password"
                      className="oc-float-input has-toggle"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      placeholder=" "
                      value={values.password}
                      onChange={update}
                      required
                      minLength={8}
                    />
                    <label className="oc-float-label" htmlFor="auth-password">
                      Password {isRegister ? '(8+ characters)' : ''}
                    </label>
                    <button
                      type="button"
                      className="oc-password-toggle"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>

                  {error && (
                    <ErrorBanner
                      message={error}
                      onRetry={error.startsWith('Cannot reach the server') ? () => submit() : undefined}
                    />
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={busy}
                    disabled={busy}
                    style={{ width: '100%' }}
                  >
                    {succeeded ? (
                      <>
                        <Check size={18} aria-hidden="true" />
                        Opening notebook…
                      </>
                    ) : busy ? (
                      isRegister ? 'Creating your account…' : 'Opening your notebook…'
                    ) : isRegister ? (
                      'Create account'
                    ) : (
                      'Log in'
                    )}
                  </Button>

                  {googleSignInConfigured && (
                    <>
                      <div className="oc-auth-divider" aria-hidden="true">
                        <span>or</span>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        disabled={busy}
                        onClick={submitGoogle}
                        className="oc-google-btn"
                        style={{ width: '100%' }}
                      >
                        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                        {busy ? 'Connecting to Google…' : 'Continue with Google'}
                      </Button>
                    </>
                  )}

                  <p className="oc-auth-terms">
                    By continuing, you agree to our <Link to="/privacy">privacy policy</Link>.
                  </p>
                </form>
              </Card>
            </motion.div>
          </AnimatePresence>
        </section>
      </main>

      <footer className="oc-auth-footer">
        <Logo variant="light" size="sm" />
        <div className="oc-auth-footer-links">
          <span>© 2026 StudyAI</span>
          <Link to="/privacy">Privacy</Link>
        </div>
        <span>Made for the work you put in.</span>
      </footer>
    </div>
  )
}

const navGroups = [
  {
    label: 'Study',
    items: [
      { label: 'Dashboard', path: '/app/dashboard', Icon: LayoutDashboard },
      { label: 'Materials', path: '/app/materials', Icon: FileText },
      { label: 'Tutor', path: '/app/tutor', Icon: HelpCircle },
      { label: 'Voice', path: '/app/voice', Icon: Mic },
    ],
  },
  {
    label: 'Practice',
    items: [
      { label: 'Flashcards', path: '/app/flashcards', Icon: Layers },
      { label: 'Quiz', path: '/app/quiz', Icon: CheckSquare },
      { label: 'Coach', path: '/app/coach', Icon: Sparkles },
    ],
  },
  {
    label: 'Progress',
    items: [
      { label: 'Schedule', path: '/app/schedule', Icon: Calendar },
      { label: 'Readiness', path: '/app/readiness', Icon: Compass },
      { label: 'Analytics', path: '/app/analytics', Icon: BarChart3 },
    ],
  },
]

const allNavItems = navGroups.flatMap((group) => group.items)

const mobilePrimaryItems = [
  { label: 'Dashboard', path: '/app/dashboard', Icon: LayoutDashboard },
  { label: 'Materials', path: '/app/materials', Icon: FileText },
  { label: 'Tutor', path: '/app/tutor', Icon: HelpCircle },
  { label: 'Quiz', path: '/app/quiz', Icon: CheckSquare },
]

function AppShell() {
  const { user, logout, connectionError, retryConnection } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const accountMenuRef = useRef(null)

  const animateLogo = !logoIntroShown
  useEffect(() => {
    logoIntroShown = true
  }, [])

  useEffect(() => {
    setMenuOpen(false)
    setMoreOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    function onDocClick(event) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const active = allNavItems.find((item) => location.pathname.startsWith(item.path))?.label
  const showAiNote = /^\/app\/(dashboard|materials|tutor|voice|flashcards|quiz|coach|schedule|readiness|analytics)(\/|$)/.test(location.pathname)
  const isMoreActive = !mobilePrimaryItems.some((item) => location.pathname.startsWith(item.path))

  return (
    <div className="oc-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>

      <aside className="oc-sidebar" aria-label="Sidebar">
        <div className="oc-sidebar-brand">
          <Link to="/app/dashboard" aria-label="StudyAI dashboard" style={{ textDecoration: 'none' }}>
            <Logo variant="navy" size="md" animate={animateLogo} />
          </Link>
        </div>

        <nav className="oc-sidebar-nav" aria-label="Main navigation">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="oc-nav-group-label">{group.label}</p>
              <div className="oc-nav-list">
                {group.items.map(({ label, path, Icon }) => {
                  const isActive = active === label
                  return (
                    <Link
                      key={path}
                      to={path}
                      className={`oc-nav-link ${isActive ? 'is-active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="oc-sidebar-marker"
                          className="oc-nav-active-bar"
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          aria-hidden="true"
                        />
                      )}
                      <motion.span
                        style={{ display: 'inline-flex' }}
                        whileHover={{ x: 2 }}
                        transition={{ duration: 0.15 }}
                      >
                        <Icon size={18} aria-hidden="true" />
                      </motion.span>
                      <span>{label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="oc-sidebar-account" ref={accountMenuRef}>
          <button
            type="button"
            className="oc-account-trigger"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="oc-avatar" aria-hidden="true">
              {user?.name?.slice(0, 1).toUpperCase() || 'S'}
            </span>
            <span className="oc-account-copy">
              <strong>{user?.name || 'Student'}</strong>
              <small>Personal notebook</small>
            </span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                className="oc-account-menu"
                role="menu"
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.15 }}
              >
                <Link role="menuitem" to="/app/about" onClick={() => setMenuOpen(false)}>
                  <Info size={16} aria-hidden="true" />
                  About StudyAI
                </Link>
                <Link role="menuitem" to="/app/settings" onClick={() => setMenuOpen(false)}>
                  <Settings size={16} aria-hidden="true" />
                  Settings
                </Link>
                <button role="menuitem" type="button" className="is-danger" onClick={logout}>
                  <LogOut size={16} aria-hidden="true" />
                  Log out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>

      <div className="oc-main-wrap">
        <div className="oc-mobile-topbar">
          <Link to="/app/dashboard" aria-label="StudyAI dashboard" style={{ textDecoration: 'none' }}>
            <Logo variant="light" size="sm" animate={animateLogo} />
          </Link>
          <Link className="oc-btn oc-btn--text oc-btn--sm" to="/app/settings" aria-label="Settings">
            <Settings size={18} aria-hidden="true" />
            <span>Settings</span>
          </Link>
        </div>

        <header className="oc-topbar">
          <span className="oc-topbar-label">Study mode</span>
          <ModeSelector compact />
        </header>

        <main id="main-content" className="oc-main-content">
          {connectionError && (
            <div style={{ marginBottom: 24 }}>
              <ErrorBanner
                title="Cannot reach the server"
                message={connectionError}
                onRetry={retryConnection}
              />
            </div>
          )}

          <PageTransition key={location.pathname}>
            <Outlet />
          </PageTransition>

          {showAiNote && (
            <footer className="oc-ai-footer">
              AI-generated study content can be inaccurate. Check important details against your source materials.
            </footer>
          )}
        </main>
      </div>

      <nav className="oc-mobile-bottom-nav" aria-label="Main navigation">
        {mobilePrimaryItems.map(({ label, path, Icon }) => {
          const isActive = active === label
          return (
            <Link
              key={path}
              to={path}
              className={`oc-mobile-tab ${isActive ? 'is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          className={`oc-mobile-tab ${moreOpen || isMoreActive ? 'is-active' : ''}`}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <Menu size={19} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>

      <ModalSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="All study tools">
        {navGroups.map((group) => (
          <div className="oc-sheet-nav-group" key={group.label}>
            <p className="oc-sheet-nav-label">{group.label}</p>
            <div className="oc-sheet-nav-grid">
              {group.items.map(({ label, path, Icon }) => {
                const isActive = active === label
                return (
                  <Link
                    key={path}
                    to={path}
                    className={`oc-sheet-nav-item ${isActive ? 'is-active' : ''}`}
                    onClick={() => setMoreOpen(false)}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        ))}

        <div className="oc-sheet-nav-group" style={{ marginBottom: 0 }}>
          <p className="oc-sheet-nav-label">Account</p>
          <div className="oc-sheet-nav-grid">
            <Link to="/app/about" className="oc-sheet-nav-item" onClick={() => setMoreOpen(false)}>
              <Info size={17} aria-hidden="true" />
              <span>About StudyAI</span>
            </Link>
            <Link to="/app/settings" className="oc-sheet-nav-item" onClick={() => setMoreOpen(false)}>
              <Settings size={17} aria-hidden="true" />
              <span>Settings</span>
            </Link>
            <button
              type="button"
              className="oc-sheet-nav-item is-danger"
              onClick={() => {
                setMoreOpen(false)
                logout()
              }}
            >
              <LogOut size={17} aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </ModalSheet>
    </div>
  )
}

function AmbientLayer() {
  const location = useLocation()
  const p = location.pathname
  const intensity = (p === '/' || p === '/login' || p === '/register')
    ? 'strong'
    : (/^\/app\/(quiz|tutor|flashcards)(\/|$)/.test(p) || /^\/app\/materials\/.+/.test(p))
      ? 'quiet'
      : 'normal'
  return <AmbientBackground intensity={intensity} />
}

function GlobalCursorLayer() {
  return <SmokeCanvas global />
}

export default function App() {
  return (
    <ToastProvider>
      <GlobalCursorLayer />
      <AmbientLayer />
      <Suspense fallback={<LoadingScreen message="Loading your page…" />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/design" element={import.meta.env.DEV ? <DesignSystemPage /> : <Navigate to="/login" replace />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="materials" element={<MaterialsPage />} />
              <Route path="materials/:id" element={<MaterialDetailPage />} />
              <Route path="tutor" element={<TutorPage />} />
              <Route path="voice" element={<VoiceTutorPage />} />
              <Route path="flashcards" element={<FlashcardsPage />} />
              <Route path="quiz" element={<QuizHistoryPage />} />
              <Route path="quiz/:quizId" element={<QuizPage />} />
              <Route path="coach" element={<CoachPage />} />
              <Route path="schedule" element={<SchedulePage />} />
              <Route path="readiness" element={<ReadinessPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="about" element={<AboutPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </ToastProvider>
  )
}
