import './about.css'

export default function AboutPage() {
  return <div className="study-page ruled-page about-page">
    <header className="study-page-heading"><div><p className="eyebrow"><span className="eyebrow-rule" />How the parts connect</p><h1>About StudyAI</h1><p className="study-lede">A small architecture for turning notes into useful practice.</p></div></header>
    <section className="about-architecture" aria-labelledby="architecture-title">
      <h2 id="architecture-title">StudyAI architecture</h2>
      <p className="about-intro">The React app sends requests to the Flask API. Flask stores study data in Firestore and sends generation requests to Groq. Results return through the API to your study desk.</p>
      <svg className="architecture-diagram" viewBox="0 0 840 300" role="img" aria-labelledby="diagram-title diagram-description">
        <title id="diagram-title">StudyAI system architecture</title>
        <desc id="diagram-description">React communicates with Flask. Flask reads and writes Firestore and requests generated study content from Groq.</desc>
        <defs><marker id="arrow-head" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="var(--ink)" /></marker></defs>
        <path className="architecture-edge" d="M205 145 H315" markerEnd="url(#arrow-head)" /><path className="architecture-edge" d="M525 145 H635" markerEnd="url(#arrow-head)" />
        <path className="architecture-edge" d="M420 190 V240" markerEnd="url(#arrow-head)" />
        <text className="architecture-edge-label" x="260" y="127" textAnchor="middle">HTTPS / JSON</text><text className="architecture-edge-label" x="580" y="127" textAnchor="middle">AI request</text><text className="architecture-edge-label" x="437" y="223">Account data</text>
        <g className="architecture-node"><rect x="25" y="100" width="180" height="90" /><text x="115" y="139" textAnchor="middle">React</text><text className="architecture-node-detail" x="115" y="163" textAnchor="middle">Web app</text></g>
        <g className="architecture-node"><rect x="315" y="100" width="210" height="90" /><text x="420" y="139" textAnchor="middle">Flask</text><text className="architecture-node-detail" x="420" y="163" textAnchor="middle">API and orchestration</text></g>
        <g className="architecture-node"><rect x="635" y="100" width="180" height="90" /><text x="725" y="139" textAnchor="middle">Groq</text><text className="architecture-node-detail" x="725" y="163" textAnchor="middle">AI generation</text></g>
        <g className="architecture-node"><rect x="330" y="240" width="180" height="52" /><text x="420" y="273" textAnchor="middle">Firestore</text></g>
      </svg>
      <ul className="about-component-list"><li><strong>React</strong><span>Pages, forms, charts, and study interactions.</span></li><li><strong>Flask</strong><span>Authentication, API routes, and request handling.</span></li><li><strong>Firestore</strong><span>Account materials, results, schedules, and progress.</span></li><li><strong>Groq</strong><span>AI-generated summaries, cards, quizzes, and study plans.</span></li></ul>
    </section>
  </div>
}
