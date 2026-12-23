import { Card, CardHeader, PageHeader } from './components/ui/index.js'
import './about.css'

export default function AboutPage() {
  return (
    <div className="oc-about-page">
      <PageHeader
        eyebrow="How the parts connect"
        title="About StudyAI"
        description="A small architecture for turning notes into useful practice."
      />

      <Card as="section" aria-labelledby="architecture-title">
        <CardHeader
          title="StudyAI architecture"
          subtitle="The React app sends requests to the Flask API. Flask stores study data in Firestore and sends generation requests to Groq. Results return through the API to your study desk."
        />

        <svg
          className="oc-architecture-svg"
          viewBox="0 0 840 300"
          role="img"
          aria-labelledby="diagram-title diagram-description"
        >
          <title id="diagram-title">StudyAI system architecture</title>
          <desc id="diagram-description">
            React communicates with Flask. Flask reads and writes Firestore and requests generated study content from Groq.
          </desc>
          <defs>
            <marker id="arrow-head" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="var(--navy)" />
            </marker>
          </defs>
          <path className="oc-arch-edge" d="M205 145 H315" markerEnd="url(#arrow-head)" />
          <path className="oc-arch-edge" d="M525 145 H635" markerEnd="url(#arrow-head)" />
          <path className="oc-arch-edge" d="M420 190 V240" markerEnd="url(#arrow-head)" />
          <text className="oc-arch-edge-label" x="260" y="130" textAnchor="middle">HTTPS / JSON</text>
          <text className="oc-arch-edge-label" x="580" y="130" textAnchor="middle">AI request</text>
          <text className="oc-arch-edge-label" x="437" y="223">Account data</text>

          <g className="oc-arch-node">
            <rect x="25" y="100" width="180" height="90" />
            <text x="115" y="139" textAnchor="middle">React</text>
            <text className="oc-arch-detail" x="115" y="163" textAnchor="middle">Web app</text>
          </g>
          <g className="oc-arch-node">
            <rect x="315" y="100" width="210" height="90" />
            <text x="420" y="139" textAnchor="middle">Flask</text>
            <text className="oc-arch-detail" x="420" y="163" textAnchor="middle">API and orchestration</text>
          </g>
          <g className="oc-arch-node">
            <rect x="635" y="100" width="180" height="90" />
            <text x="725" y="139" textAnchor="middle">Groq</text>
            <text className="oc-arch-detail" x="725" y="163" textAnchor="middle">AI generation</text>
          </g>
          <g className="oc-arch-node">
            <rect x="330" y="240" width="180" height="52" />
            <text x="420" y="273" textAnchor="middle">Firestore</text>
          </g>
        </svg>

        <ul className="oc-about-grid">
          <Card as="li" padding="sm">
            <strong style={{ display: 'block', color: 'var(--text)', marginBottom: 4 }}>React</strong>
            <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>Pages, forms, charts, and study interactions.</span>
          </Card>
          <Card as="li" padding="sm">
            <strong style={{ display: 'block', color: 'var(--text)', marginBottom: 4 }}>Flask</strong>
            <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>Authentication, API routes, and request handling.</span>
          </Card>
          <Card as="li" padding="sm">
            <strong style={{ display: 'block', color: 'var(--text)', marginBottom: 4 }}>Firestore</strong>
            <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>Account materials, results, schedules, and progress.</span>
          </Card>
          <Card as="li" padding="sm">
            <strong style={{ display: 'block', color: 'var(--text)', marginBottom: 4 }}>Groq</strong>
            <span style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>AI-generated summaries, cards, quizzes, and study plans.</span>
          </Card>
        </ul>
      </Card>
    </div>
  )
}
