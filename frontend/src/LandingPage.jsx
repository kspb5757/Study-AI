import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  Layers,
  Sparkles,
  Target,
  Upload,
} from 'lucide-react'
import { Badge, Button, Card, Logo } from './components/ui/index.js'
import './landing.css'

const steps = [
  ['01', 'Upload', 'Add class notes as a PDF, DOCX, TXT, or image file.', Upload],
  ['02', 'Extract', 'Turn the source into clear, searchable study material.', FileText],
  ['03', 'Summarize', 'Review the main ideas and highlighted key points.', BookOpen],
  ['04', 'Flashcards', 'Practice active recall one card at a time.', Layers],
  ['05', 'Quiz', 'Check what you remember with a short quiz.', CheckCircle2],
  ['06', 'Weak topics', 'Spot the ideas that need another pass.', Target],
  ['07', 'Schedule', 'Plan focused sessions before exam day.', Calendar],
  ['08', 'Analytics', 'Follow your scores and topic accuracy over time.', BarChart3],
]

export default function LandingPage() {
  const prefersReduced = useReducedMotion()

  return (
    <div className="oc-landing">
      <header className="oc-landing-header">
        <div className="oc-landing-header-inner">
          <Link to="/" aria-label="StudyAI home" style={{ textDecoration: 'none' }}>
            <Logo variant="light" size="md" animate />
          </Link>
          <nav className="oc-landing-nav" aria-label="Account">
            <Link className="oc-btn oc-btn--text" to="/login">Log in</Link>
            <Link className="oc-btn oc-btn--primary" to="/register">Create account</Link>
          </nav>
        </div>
      </header>

      <main className="oc-landing-main">
        <section className="oc-landing-hero" aria-labelledby="landing-title">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="oc-eyebrow">
              <span className="oc-eyebrow-rule" aria-hidden="true" />
              Official Campus Study Workspace
            </p>
            <h1 id="landing-title">Your notes, ready for exam day.</h1>
            <p className="oc-landing-hero-copy">
              Upload your course notes and turn them into a clear study path: summaries, flashcards, quizzes, and a schedule built around what you need to practice.
            </p>
            <div className="oc-landing-cta">
              <Link className="oc-btn oc-btn--primary oc-btn--lg" to="/register">
                Create your study space
              </Link>
              <Link className="oc-btn oc-btn--secondary oc-btn--lg" to="/login">
                Log in
              </Link>
            </div>
            <p className="oc-landing-disclosure">
              AI-generated study content can be inaccurate. Check important details against your source.
            </p>
          </motion.div>

          <Card variant="notebook" className="oc-auth-preview" aria-label="Example study summary">
            <div className="oc-auth-preview-meta">
              <span>Biology · Chapter 04</span>
              <Badge variant="success">Ready to review</Badge>
            </div>
            <h2 style={{ marginBottom: 8 }}>Photosynthesis</h2>
            <p className="oc-reading-prose" style={{ marginBottom: 10 }}>
              Plants turn light into stored energy through a sequence of reactions.
            </p>
            <p className="oc-reading-prose">
              The <mark className="oc-highlight">light reactions capture energy</mark>; the Calvin cycle uses it to build sugars.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, fontSize: 14, color: 'var(--text-soft)' }}>
              <Sparkles size={15} aria-hidden="true" />
              <span>Summary · Flashcards · Quiz</span>
            </div>
          </Card>
        </section>

        <section aria-labelledby="pipeline-title">
          <div className="oc-landing-workflow-head">
            <p className="oc-eyebrow">
              <span className="oc-eyebrow-rule" aria-hidden="true" />
              One connected study workflow
            </p>
            <h2 id="pipeline-title">From notes to a study plan</h2>
            <p>Eight structured steps from raw lecture files to exam readiness.</p>
          </div>
          <ol className="oc-landing-steps">
            {steps.map(([number, title, detail, Icon], idx) => (
              <motion.li
                key={number}
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.26, delay: prefersReduced ? 0 : idx * 0.04 }}
              >
                <Card className="oc-step-card">
                  <div className="oc-step-top">
                    <span className="oc-step-num">{number}</span>
                    <span className="oc-step-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                  </div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </Card>
              </motion.li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="oc-landing-footer">
        <div className="oc-landing-footer-inner">
          <Logo variant="light" size="sm" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <Link to="/privacy">Privacy</Link>
            <span>Your study materials stay at the center of the process.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
