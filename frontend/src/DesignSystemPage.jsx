import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useToast } from './ToastContext.jsx'

const palette = [
  ['Paper', '#F6F7FB', 'var(--paper)'], ['Ink', '#14213D', 'var(--ink)'],
  ['Pencil', '#5B6478', 'var(--pencil)'], ['Highlighter', '#FFE066', 'var(--highlight)'],
  ['Margin red', '#D64550', 'var(--margin-red)'], ['Pass green', '#2F855A', 'var(--pass-green)'],
  ['Rule', '#D9DDE8', 'var(--rule)'],
]

export default function DesignSystemPage() {
  const showToast = useToast()
  const [tab, setTab] = useState('Materials')
  const [flipped, setFlipped] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  if (!import.meta.env.DEV) return <Navigate to="/login" replace />

  return <main className="ui-page">
    <header className="ui-header"><div><p className="eyebrow"><span className="eyebrow-rule" />StudyAI</p><h1>Design system</h1><p>Shared colors, type, and components for a calmer study workspace.</p></div><span className="ui-version">Notebook foundations</span></header>

    <section className="ui-section"><div className="ui-section-head"><h2>Color palette</h2><p>Paper, ink, and study marks</p></div><div className="ui-swatch-list">{palette.map(([name, hex, token]) => <div className="ui-swatch" key={name}><div className="ui-swatch-color" style={{ backgroundColor: token }} /><div className="ui-swatch-copy"><strong>{name}</strong><code>{hex}</code></div></div>)}</div></section>

    <section className="ui-section"><div className="ui-section-head"><h2>Type scale</h2><p>Bricolage Grotesque and Source Serif 4</p></div><div className="ui-type-grid">
      <div className="ui-type-sample"><code>Heading 1 · clamp(2rem, 4vw, 2.9rem) · 800</code><div style={{ fontSize: 'clamp(2rem, 4vw, 2.9rem)', fontWeight: 800, letterSpacing: '-.04em', lineHeight: 1.08 }}>A clearer way to learn</div></div>
      <div className="ui-type-sample"><code>Heading 2 · 1.45rem</code><h2>Turn notes into knowledge</h2></div>
      <div className="ui-type-sample"><code>Body · 16px · Bricolage Grotesque</code><p style={{ margin: 0, fontSize: 'var(--text-body)', lineHeight: 1.5 }}>Small study sessions add up. Keep the next step clear and manageable.</p></div>
      <div className="ui-type-sample"><code>Study text · 1.12rem / 1.6 · max 70ch</code><p className="study-sample">Photosynthesis turns light energy into chemical energy that a plant can store and use.</p></div>
    </div></section>

    <section id="controls" className="ui-section"><div className="ui-section-head"><h2>Controls</h2><p>Clear labels, thin borders, visible focus</p></div><div className="ui-control-row"><button className="ui-button ui-button-primary">Upload notes</button><button className="ui-button">Cancel</button><button className="ui-button ui-button-danger">Delete material</button><button className="ui-button ui-button-text">View details</button></div><div className="ui-field-row" style={{ marginTop: 19 }}><label className="ui-field">Material title<input type="text" defaultValue="Photosynthesis" /></label><label className="ui-field">Study set<select defaultValue="biology"><option value="biology">Biology notes</option><option value="systems">Operating systems</option></select></label></div><label className="ui-checkbox" style={{ marginTop: 17 }}><input type="checkbox" defaultChecked /> Include short-answer questions</label></section>

    <section className="ui-section"><div className="ui-section-head"><h2>Navigation and tables</h2><p>Tabs and ruled rows</p></div><div className="ui-tabs" role="tablist" aria-label="Design system example tabs">{['Materials', 'Flashcards', 'Quiz'].map((item) => <button className="ui-tab" role="tab" aria-selected={tab === item} key={item} onClick={() => setTab(item)}>{item}</button>)}</div><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Material</th><th>Added</th><th>Study tools</th></tr></thead><tbody><tr><td className="ui-study-cell">{tab === 'Materials' ? 'Photosynthesis' : tab === 'Flashcards' ? 'Cell structure' : 'Operating systems'}</td><td>Dec 14, 2026</td><td>Summary · Flashcards</td></tr><tr><td className="ui-study-cell">Operating Systems</td><td>Dec 12, 2026</td><td>Summary · Flashcards</td></tr></tbody></table></div></section>

    <section className="ui-section"><div className="ui-section-head"><h2>Feedback states</h2><p>Keep status and recovery close to the work</p></div><div className="ui-confirm"><p>Delete “Photosynthesis” from your materials?</p><button className="ui-button ui-button-danger">Delete</button><button className="ui-button">Keep material</button></div><div className="ui-control-row" style={{ marginTop: 14 }}><div className="ui-toast" role="status">Your notes are ready to study.<button aria-label="Close toast">×</button></div><button className="ui-button" onClick={() => showToast('Your notes are ready to study.')}>Show toast</button></div><div className="ui-control-row" style={{ marginTop: 14, alignItems: 'stretch' }}><div className="ui-skeleton" aria-label="Skeleton loader"><span /><span /><span /></div><div className="ui-empty"><h3>No study sets yet</h3><p>Upload your first notes to start a study set.</p><a href="#controls">Upload notes</a></div><div className="ui-error" role="alert"><h3>Could not load this page</h3><p>{retryCount ? `Retry requested ${retryCount} ${retryCount === 1 ? 'time' : 'times'}.` : 'Check your connection and try again.'}</p><button className="ui-button" onClick={() => setRetryCount((count) => count + 1)}>Try again</button></div></div></section>

    <section className="ui-section"><div className="ui-section-head"><h2>Study surfaces</h2><p>Ruled paper, marker highlights, index cards</p></div><div className="ui-reading-panel"><p>Plants use light energy to build sugars. <mark className="ui-key-point">The light reactions capture energy in ATP and NADPH.</mark></p><p>Read the source again whenever a detail feels uncertain.</p></div><div className="ui-study-showcase"><button type="button" className="ui-index-card" aria-label="Flip example flashcard" onClick={() => setFlipped((value) => !value)}><small>{flipped ? 'Answer' : 'Question'} · click to flip</small><p>{flipped ? 'The Calvin cycle uses carbon dioxide, ATP, and NADPH to build sugars.' : 'What does the Calvin cycle use to build sugars?'}</p></button><div className="ui-metrics"><div><span className="ui-metric-label">Quiz score</span><div className="ui-score">84<span>%</span></div></div><div><span className="ui-metric-label">Topic accuracy</span><div className="ui-topic-list"><div className="ui-topic"><span>Light reactions</span><div className="ui-topic-track"><div className="ui-topic-fill" style={{ width: '78%' }} /></div><span>78%</span></div><div className="ui-topic is-weak"><span>Calvin cycle</span><div className="ui-topic-track"><div className="ui-topic-fill" style={{ width: '52%' }} /></div><span>52%</span></div></div></div></div></div></section>
    <footer className="ui-demo-footer"><span className="ui-caption">One border radius · 2px. No gradients. No soft shadows.</span></footer>
  </main>
}
