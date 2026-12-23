import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { BookOpen, Check, Trash2, Upload } from 'lucide-react'
import { useToast } from './ToastContext.jsx'
import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Logo,
  PageHeader,
  Select,
  Skeleton,
  SuccessBanner,
  Table,
  Tabs,
} from './components/ui/index.js'

const palette = [
  ['Page', '#000000', 'var(--page)'],
  ['Surface', '#090A14', 'var(--surface)'],
  ['Accent Indigo', '#4F46FF', 'var(--accent-indigo)'],
  ['Text', '#FFFFFF', 'var(--text)'],
  ['Text soft', 'rgba(255,255,255,0.72)', 'var(--text-soft)'],
  ['Danger', '#FF5A6E', 'var(--margin-red)'],
  ['Highlight', '#8B85FF', 'var(--highlight)'],
  ['Success', '#34D399', 'var(--success)'],
  ['Border', 'rgba(255,255,255,0.12)', 'var(--border)'],
]

export default function DesignSystemPage() {
  const showToast = useToast()
  const [tab, setTab] = useState('Materials')
  const [retryCount, setRetryCount] = useState(0)

  if (!import.meta.env.DEV) return <Navigate to="/login" replace />

  return (
    <main style={{ maxWidth: 1080, margin: '0 auto', padding: '40px 24px 80px' }}>
      <PageHeader
        eyebrow="Official Campus"
        title="StudyAI Design System"
        description="Tokens, typography, brand marks, and accessible UI primitives for a calm university study portal."
        breadcrumbs={[{ label: 'Campus', to: '/' }, { label: 'Design System' }]}
        meta={<Badge variant="navy">Light Theme</Badge>}
      />

      <div style={{ display: 'grid', gap: 'var(--space-8)' }}>
        <Card>
          <CardHeader title="Brand & Logo" subtitle="Tilted notebook mark on light and navy surfaces" />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
            <div style={{ padding: 20, background: 'var(--page)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
              <Logo variant="light" size="lg" />
            </div>
            <div style={{ padding: 20, background: 'var(--navy)', borderRadius: 'var(--radius-control)' }}>
              <Logo variant="navy" size="lg" />
            </div>
            <div style={{ padding: 16, background: 'var(--surface)', borderRadius: 'var(--radius-control)', border: '1px solid var(--border)' }}>
              <Logo variant="light" size="md" animate />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Color Palette" subtitle="Derived from the StudyAI notebook mark" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 16 }}>
            {palette.map(([name, hex, token]) => (
              <div key={name} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-control)', overflow: 'hidden', background: 'var(--surface)' }}>
                <div style={{ height: 56, backgroundColor: token, borderBottom: '1px solid var(--border)' }} />
                <div style={{ padding: '10px 12px' }}>
                  <strong style={{ display: 'block', fontSize: 'var(--text-14)', color: 'var(--text)' }}>{name}</strong>
                  <code style={{ fontSize: 12, color: 'var(--text-soft)' }}>{hex}</code>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Typography" subtitle="Source Serif 4 for headings, Inter for interface and body (14, 16, 20, 24, 32, 40)" />
          <div style={{ display: 'grid', gap: 16 }}>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>40px · Source Serif 4</code><div style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-40)', fontWeight: 700, color: 'var(--text)', lineHeight: 1.15 }}>Your notes, ready for exam day.</div></div>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>32px · Source Serif 4</code><h1>Material Summary &amp; Review</h1></div>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>24px · Source Serif 4</code><h2>Key Concepts &amp; Definitions</h2></div>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>20px · Source Serif 4</code><h3>Chapter 4: Photosynthesis</h3></div>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>16px · Inter Body (70ch reading width)</code><p className="oc-reading-prose">Plants convert light energy into chemical energy. <mark className="oc-highlight">The light reactions capture energy in ATP and NADPH</mark> before the Calvin cycle builds sugars.</p></div>
            <div><code style={{ fontSize: 12, color: 'var(--text-soft)' }}>14px · Inter UI</code><p style={{ fontSize: 'var(--text-14)', color: 'var(--text-soft)' }}>Updated Dec 23, 2026 · 12 pages indexed</p></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Controls & Form Fields" subtitle="6px radius, solid campus buttons, clear focus rings" />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
            <Button variant="primary"><Upload size={16} aria-hidden="true" /> Upload notes</Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="text">View details</Button>
            <Button variant="danger"><Trash2 size={16} aria-hidden="true" /> Delete</Button>
            <Button variant="primary" loading>Saving…</Button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <Field label="Material title" hint="Shown in your library">
              {(props) => <Input {...props} defaultValue="Biology — Chapter 4" />}
            </Field>
            <Field label="Study set">
              {(props) => (
                <Select {...props} defaultValue="bio">
                  <option value="bio">Biology 101</option>
                  <option value="os">Operating Systems</option>
                </Select>
              )}
            </Field>
            <Field label="With validation error" error="Please enter at least 2 characters.">
              {(props) => <Input {...props} defaultValue="A" />}
            </Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Checkbox label="Include short-answer questions" defaultChecked />
          </div>
        </Card>

        <Card>
          <CardHeader title="Badges, Tabs & Tables" subtitle="Structured campus lists with generous row spacing" />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            <Badge>Default</Badge>
            <Badge variant="navy">Exam mode</Badge>
            <Badge variant="success"><Check size={13} aria-hidden="true" /> Completed</Badge>
            <Badge variant="warning">Needs practice</Badge>
            <Badge variant="danger">Failed</Badge>
            <Badge variant="highlight">Key concept</Badge>
          </div>
          <div style={{ marginBottom: 16 }}>
            <Tabs items={['Materials', 'Flashcards', 'Quiz']} active={tab} onChange={setTab} />
          </div>
          <Table>
            <thead>
              <tr>
                <th scope="col">Material</th>
                <th scope="col">Added</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>{tab === 'Materials' ? 'Photosynthesis' : tab === 'Flashcards' ? 'Cell Structure' : 'Operating Systems'}</strong></td>
                <td>Dec 23, 2026</td>
                <td><Badge variant="success">Ready</Badge></td>
              </tr>
              <tr>
                <td><strong>Thermodynamics Lecture 2</strong></td>
                <td>Dec 20, 2026</td>
                <td><Badge variant="warning">Processing</Badge></td>
              </tr>
            </tbody>
          </Table>
        </Card>

        <Card variant="notebook">
          <CardHeader title="Notebook Reading Card" subtitle="Thin red margin line and yellow highlighter reserved for study content" />
          <p className="oc-reading-prose">
            <mark className="oc-highlight">Active recall strengthens memory retrieval</mark> more effectively than passive re-reading. Use flashcards and short quizzes to surface weak topics early.
          </p>
        </Card>

        <Card>
          <CardHeader title="Feedback States" subtitle="Skeleton shimmer, empty state, error recovery, confirmation, and toast" />
          <div style={{ display: 'grid', gap: 16 }}>
            <Skeleton lines={3} />
            <SuccessBanner message="Your notes were processed and are ready to study." action={<Button size="sm" variant="text" onClick={() => showToast('Toast notification triggered.')}>Show toast</Button>} />
            <ErrorBanner
              title="Could not reach the server"
              message={retryCount ? `Retry requested ${retryCount} time(s).` : 'Check your connection and try again.'}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
            <ConfirmDialog
              title="Delete “Photosynthesis”?"
              description="This permanently removes the material and its generated study tools."
            >
              <Button variant="secondary" size="sm">Keep material</Button>
              <Button variant="danger" size="sm">Delete</Button>
            </ConfirmDialog>
            <EmptyState
              icon={BookOpen}
              title="No study materials yet"
              description="Upload your first PDF, DOCX, or TXT notes to generate summaries, flashcards, and quizzes."
              action={<Button variant="primary">Upload notes</Button>}
            />
          </div>
        </Card>
      </div>
    </main>
  )
}
