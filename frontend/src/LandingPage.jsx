import { Link } from 'react-router-dom'
import './landing.css'

const steps = [
  ['01', 'Upload', 'Add class notes as a PDF, DOCX, or TXT file.'],
  ['02', 'Extract', 'Turn the source into clear, searchable study material.'],
  ['03', 'Summarize', 'Review the main ideas and highlighted key points.'],
  ['04', 'Flashcards', 'Practice active recall one card at a time.'],
  ['05', 'Quiz', 'Check what you remember with a short quiz.'],
  ['06', 'Weak topics', 'Spot the ideas that need another pass.'],
  ['07', 'Schedule', 'Plan focused sessions before exam day.'],
  ['08', 'Analytics', 'Follow your scores and topic accuracy over time.'],
]

export default function LandingPage() {
  return <main className="ui-page landing-page">
    <header className="landing-header"><Link className="wordmark" to="/">studyai</Link><nav aria-label="Account"><Link to="/login">Log in</Link><Link className="ui-button ui-button-primary" to="/register">Create account</Link></nav></header>
    <section className="landing-hero" aria-labelledby="landing-title"><p className="eyebrow"><span className="eyebrow-rule" />A calmer way to prepare</p><h1 id="landing-title">Your notes, ready for exam day.</h1><p>Upload your course notes and turn them into a clear study path: summaries, flashcards, quizzes, and a schedule built around what you need to practice.</p><div className="ui-control-row"><Link className="ui-button ui-button-primary" to="/register">Create your study space</Link><Link className="ui-button" to="/login">Log in</Link></div><p className="landing-disclosure">AI-generated study content can be inaccurate. Check important details against your source.</p></section>
    <section className="ui-section landing-pipeline" aria-labelledby="pipeline-title"><div className="ui-section-head"><h2 id="pipeline-title">From notes to a study plan</h2><p>One connected study workflow</p></div><ol>{steps.map(([number, title, detail]) => <li key={number}><span>{number}</span><div><h3>{title}</h3><p>{detail}</p></div></li>)}</ol></section>
    <footer className="landing-footer"><Link to="/privacy">Privacy</Link><span>Your study materials stay at the center of the process.</span></footer>
  </main>
}
