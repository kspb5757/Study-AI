import { useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useToast } from './ToastContext.jsx'

export const LEARNING_MODES = [
  { value: 'beginner', label: 'Beginner', description: 'Simple words, analogies & worked example' },
  { value: 'exam', label: 'Exam', description: 'Point-form, definitions & exam traps' },
  { value: 'deep', label: 'Deep', description: 'Step-by-step reasoning & edge cases' },
]

export const MODE_LABELS = {
  beginner: 'Beginner mode',
  exam: 'Exam mode',
  deep: 'Deep mode',
}

export function ModeBadge({ mode }) {
  if (!mode) return null
  const label = MODE_LABELS[mode] || MODE_LABELS.beginner
  return <span className={`mode-badge is-${mode in MODE_LABELS ? mode : 'beginner'}`}>{label}</span>
}

export function ModeSelector({ compact = false, onModeChange }) {
  const { learningMode, setLearningMode } = useAuth()
  const showToast = useToast()
  const [saving, setSaving] = useState('')
  const activeMode = learningMode in MODE_LABELS ? learningMode : 'beginner'

  async function selectMode(nextMode) {
    if (nextMode === activeMode || saving) return
    setSaving(nextMode)
    try {
      await setLearningMode(nextMode)
      onModeChange?.(nextMode)
    } catch (error) {
      showToast(error.message || 'Could not update your learning mode.')
    } finally {
      setSaving('')
    }
  }

  return (
    <div
      className={`mode-selector ${compact ? 'is-compact' : ''}`}
      role="group"
      aria-label="Learning mode"
    >
      {LEARNING_MODES.map((option) => {
        const isActive = option.value === activeMode
        return (
          <button
            key={option.value}
            type="button"
            className={`mode-segment ${isActive ? 'is-active' : ''}`}
            aria-pressed={isActive}
            disabled={Boolean(saving)}
            onClick={() => selectMode(option.value)}
          >
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </button>
        )
      })}
    </div>
  )
}
