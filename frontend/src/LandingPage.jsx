import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  FileText,
  Layers,
  Menu,
  MessageSquare,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  X,
} from 'lucide-react'
import { Badge, Logo } from './components/ui/index.js'
import { SmokeCanvas } from './components/ui/SmokeCanvas.jsx'
import './landing.css'

const featureCards = [
  {
    id: 'summaries',
    tag: 'Reading',
    title: 'Summaries',
    description: 'Distill dense lecture slides and PDFs into structured, scannable key points.',
    Icon: BookOpen,
  },
  {
    id: 'flashcards',
    tag: 'Recall',
    title: 'Flashcards',
    description: 'Practice active recall one card at a time with instant self-check flips.',
    Icon: Layers,
  },
  {
    id: 'quiz',
    tag: 'Testing',
    title: 'Quiz',
    description: 'Generate targeted practice questions and review explanations for every answer.',
    Icon: CheckCircle2,
  },
  {
    id: 'tutor',
    tag: 'Guided Q&A',
    title: 'Tutor',
    description: 'Ask follow-up questions about your notes and get step-by-step explanations.',
    Icon: MessageSquare,
  },
  {
    id: 'voice',
    tag: 'Spoken Review',
    title: 'Voice',
    description: 'Talk through difficult concepts out loud in a focused voice study session.',
    Icon: Mic,
  },
  {
    id: 'coach',
    tag: 'Strategy',
    title: 'Coach',
    description: 'Turn weak topics and exam dates into a practical daily study plan.',
    Icon: Compass,
  },
]

const benefits = [
  {
    title: 'Source-grounded notes',
    description: 'Summaries, flashcards, and practice questions stay anchored to the materials you upload.',
    Icon: FileText,
  },
  {
    title: 'Active recall built in',
    description: 'Move seamlessly from reading a summary to testing yourself with flashcards and quizzes.',
    Icon: Layers,
  },
  {
    title: 'Weak-topic tracking',
    description: 'Spot the concepts you miss most often so your review time goes where it counts.',
    Icon: Target,
  },
  {
    title: 'Adaptive study schedule',
    description: 'Organize focused study sessions leading up to your exam date without guesswork.',
    Icon: Calendar,
  },
  {
    title: 'Voice & chat practice',
    description: 'Switch between typing with the AI Tutor and speaking out loud in Voice mode.',
    Icon: Mic,
  },
  {
    title: 'Clear progress analytics',
    description: 'Follow your quiz scores, topic accuracy, and readiness trends in one calm workspace.',
    Icon: BarChart3,
  },
]

const journeySteps = [
  {
    number: '01',
    title: 'Upload',
    detail: 'Add your class notes as PDF, DOCX, TXT, or image files.',
    Icon: Upload,
  },
  {
    number: '02',
    title: 'Summarize',
    detail: 'Turn raw pages into structured summaries and key concepts.',
    Icon: BookOpen,
  },
  {
    number: '03',
    title: 'Practice',
    detail: 'Test your memory with flashcards, quizzes, Tutor, and Voice.',
    Icon: CheckCircle2,
  },
  {
    number: '04',
    title: 'Improve',
    detail: 'Review weak topics, adjust your schedule, and track readiness.',
    Icon: Target,
  },
]

const faqs = [
  {
    question: 'What file types can I upload to StudyAI?',
    answer:
      'You can upload PDF, DOCX, TXT, and common image files of your lecture notes or study handouts. StudyAI extracts the text so you can summarize, quiz, and review it in one place.',
  },
  {
    question: 'How accurate are the AI-generated summaries and quizzes?',
    answer:
      'StudyAI generates summaries, flashcards, and questions directly from your uploaded materials. Because AI-generated content can still make mistakes, always verify important formulas, dates, and definitions against your original notes.',
  },
  {
    question: 'How is my privacy and study data handled?',
    answer:
      'Your uploaded materials and study progress are tied to your account so you can access your workspace across sessions. You can delete individual materials or manage your account data at any time, and read full details on the Privacy page.',
  },
]

export default function LandingPage() {
  const prefersReduced = useReducedMotion()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <div className="sx-landing">
      <div className="sx-nav-wrap">
        <header className="sx-pill-nav">
          <Link to="/" className="sx-nav-brand" aria-label="StudyAI home">
            <Logo variant="navy" size="md" animate />
          </Link>

          <nav className="sx-nav-links" aria-label="Page sections">
            <a href="#features">Features</a>
            <a href="#benefits">Benefits</a>
            <a href="#journey">How it works</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="sx-nav-actions">
            <Link className="sx-nav-login" to="/login">
              Log in
            </Link>
            <Link className="oc-btn oc-btn--primary oc-btn--sm" to="/register">
              Create account
            </Link>
          </div>

          <button
            type="button"
            className="sx-nav-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-landing-menu"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <nav id="mobile-landing-menu" className="sx-mobile-menu" aria-label="Mobile navigation">
            <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
            <a href="#benefits" onClick={() => setMobileMenuOpen(false)}>Benefits</a>
            <a href="#journey" onClick={() => setMobileMenuOpen(false)}>How it works</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
            <div className="sx-mobile-menu-actions">
              <Link className="oc-btn oc-btn--secondary" to="/login" onClick={() => setMobileMenuOpen(false)}>
                Log in
              </Link>
              <Link className="oc-btn oc-btn--primary" to="/register" onClick={() => setMobileMenuOpen(false)}>
                Create account
              </Link>
            </div>
          </nav>
        )}
      </div>

      <main className="sx-main">
        {/* Hero Section */}
        <section className="sx-hero" aria-labelledby="landing-title">
          <SmokeCanvas />
          <div className="sx-hero-grid">
            <motion.div
              className="sx-hero-copy-col"
              initial={prefersReduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
            >
              <p className="sx-eyebrow">STUDY WORKSPACE</p>
              <h1 id="landing-title" className="sx-hero-title">
                Your notes, <span className="sx-gradient-text">ready for exam day.</span>
              </h1>
              <p className="sx-hero-subtitle">
                Upload your course notes and turn them into summaries, flashcards, quizzes, and a focused study plan built around what you need to practice.
              </p>
              <div className="sx-hero-ctas">
                <Link className="oc-btn oc-btn--primary oc-btn--lg" to="/register">
                  Create account
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link className="oc-btn oc-btn--secondary oc-btn--lg" to="/login">
                  Log in
                </Link>
              </div>
              <p className="sx-hero-footnote">
                AI-generated study content can be inaccurate. Check important details against your source notes.
              </p>
            </motion.div>

            <motion.div
              className="sx-hero-visual"
              initial={prefersReduced ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: prefersReduced ? 0 : 0.08, ease: [0.4, 0, 0.2, 1] }}
            >
              <div className="sx-hero-glow" aria-hidden="true" />
              <div className="sx-preview-card">
                <div className="sx-preview-meta">
                  <span>Biology · Chapter 04</span>
                  <Badge variant="success">Ready to review</Badge>
                </div>
                <h2 className="sx-preview-title">Photosynthesis</h2>
                <p className="sx-preview-body">
                  Plants convert light into chemical energy through two linked stages.
                </p>
                <p className="sx-preview-body">
                  The <mark className="oc-highlight">light reactions capture energy</mark>; the Calvin cycle uses it to synthesize sugars.
                </p>
                <div className="sx-preview-footer">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Summaries · Flashcards · Quiz · Tutor</span>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Moving Feature Row */}
        <section id="features" className="sx-marquee-section" aria-labelledby="features-title">
          <div className="sx-section-container sx-section-head">
            <p className="sx-eyebrow">STUDY TOOLS</p>
            <h2 id="features-title" className="sx-section-title">
              Every study mode in one place
            </h2>
          </div>

          <div className="sx-marquee-viewport" aria-label="StudyAI features">
            <div className="sx-marquee-track">
              {[0, 1].map((dupIndex) => (
                <div
                  key={dupIndex}
                  className="sx-marquee-group"
                  aria-hidden={dupIndex === 1 ? 'true' : undefined}
                >
                  {featureCards.map((card) => {
                    const Icon = card.Icon
                    return (
                      <Link
                        key={`${dupIndex}-${card.id}`}
                        to="/register"
                        tabIndex={dupIndex === 1 ? -1 : 0}
                        className="sx-feature-card"
                      >
                        <div className="sx-feature-card-top">
                          <span className="sx-feature-tag">{card.tag}</span>
                          <span className="sx-feature-icon" aria-hidden="true">
                            <Icon size={18} />
                          </span>
                        </div>
                        <div className="sx-feature-card-bottom">
                          <h3>{card.title}</h3>
                          <p>{card.description}</p>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Six-item Benefits Grid */}
        <section id="benefits" className="sx-section" aria-labelledby="benefits-title">
          <div className="sx-section-container">
            <div className="sx-section-head">
              <p className="sx-eyebrow">WHY STUDYAI</p>
              <h2 id="benefits-title" className="sx-section-title">
                A calm workspace that adapts to your notes
              </h2>
            </div>

            <div className="sx-benefits-grid">
              {benefits.map((item, idx) => {
                const Icon = item.Icon
                return (
                  <motion.article
                    key={item.title}
                    className="sx-benefit-card"
                    initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.28, delay: prefersReduced ? 0 : idx * 0.05 }}
                  >
                    <span className="sx-benefit-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </motion.article>
                )
              })}
            </div>
          </div>
        </section>

        {/* Four-step Journey */}
        <section id="journey" className="sx-section" aria-labelledby="journey-title">
          <div className="sx-section-container">
            <div className="sx-section-head">
              <p className="sx-eyebrow">HOW IT WORKS</p>
              <h2 id="journey-title" className="sx-section-title">
                Your 4-step journey to exam readiness
              </h2>
            </div>

            <ol className="sx-journey-grid">
              {journeySteps.map((step, idx) => {
                const Icon = step.Icon
                return (
                  <motion.li
                    key={step.number}
                    initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.28, delay: prefersReduced ? 0 : idx * 0.06 }}
                  >
                    <div className="sx-journey-card">
                      <div className="sx-journey-top">
                        <span className="sx-journey-num">{step.number}</span>
                        <span className="sx-journey-icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                      </div>
                      <h3>{step.title}</h3>
                      <p>{step.detail}</p>
                    </div>
                  </motion.li>
                )
              })}
            </ol>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="sx-section" aria-labelledby="faq-title">
          <div className="sx-faq-container">
            <div className="sx-section-head sx-section-head--center">
              <p className="sx-eyebrow">FAQ</p>
              <h2 id="faq-title" className="sx-section-title">
                Frequently asked questions
              </h2>
            </div>

            <div className="sx-faq-list">
              {faqs.map((item) => (
                <details key={item.question} className="sx-faq-item">
                  <summary className="sx-faq-summary">
                    <span>{item.question}</span>
                    <Plus size={18} className="sx-faq-plus" aria-hidden="true" />
                  </summary>
                  <div className="sx-faq-answer">
                    <p>{item.answer}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="sx-section sx-cta-section" aria-labelledby="final-cta-title">
          <div className="sx-section-container">
            <motion.div
              className="sx-cta-banner"
              initial={prefersReduced ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.3 }}
            >
              <p className="sx-eyebrow">GET STARTED</p>
              <h2 id="final-cta-title" className="sx-cta-title">
                Start studying
              </h2>
              <p className="sx-cta-subtitle">
                Turn your uploaded notes into summaries, flashcards, and quizzes in minutes.
              </p>
              <div className="sx-cta-actions">
                <Link className="oc-btn oc-btn--primary oc-btn--lg" to="/register">
                  Create account
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link className="oc-btn oc-btn--secondary oc-btn--lg" to="/login">
                  Log in
                </Link>
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      <footer className="sx-footer">
        <div className="sx-footer-inner">
          <div className="sx-footer-left">
            <Logo variant="navy" size="sm" />
            <span className="sx-footer-note">
              Your study materials stay at the center of your workspace.
            </span>
          </div>
          <div className="sx-footer-links">
            <Link to="/privacy">
              <ShieldCheck size={15} aria-hidden="true" />
              Privacy
            </Link>
            <Link to="/login">Log in</Link>
            <Link to="/register">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
