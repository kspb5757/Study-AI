import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

const SHAPES = [
  { id: 'book', type: 'book', x: '8%', y: '16%', size: 42, depth: 18, delay: '0s', duration: '18s', mobile: true },
  { id: 'pencil', type: 'pencil', x: '86%', y: '14%', size: 36, depth: 24, delay: '-4s', duration: '21s', mobile: true },
  { id: 'cap', type: 'cap', x: '78%', y: '72%', size: 46, depth: 14, delay: '-8s', duration: '24s', mobile: false },
  { id: 'paper', type: 'paper', x: '14%', y: '76%', size: 38, depth: 20, delay: '-2s', duration: '19s', mobile: true },
  { id: 'book-2', type: 'book', x: '52%', y: '10%', size: 32, depth: 12, delay: '-11s', duration: '22s', mobile: false },
  { id: 'pencil-2', type: 'pencil', x: '91%', y: '46%', size: 30, depth: 16, delay: '-6s', duration: '20s', mobile: false },
]

function ShapeSvg({ type, size }) {
  if (type === 'book') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      </svg>
    )
  }
  if (type === 'pencil') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        <path d="m15 5 4 4" />
      </svg>
    )
  }
  if (type === 'cap') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  )
}

export function AmbientBackground({ intensity = 'normal' }) {
  const prefersReduced = useReducedMotion()
  const [hidden, setHidden] = useState(typeof document !== 'undefined' ? document.hidden : false)
  const containerRef = useRef(null)

  useEffect(() => {
    function onVisibilityChange() {
      setHidden(document.hidden)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  useEffect(() => {
    if (prefersReduced || intensity === 'quiet') return undefined
    const finePointer = window.matchMedia?.('(pointer: fine)').matches
    if (!finePointer) return undefined

    let frame = 0
    function onPointerMove(event) {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const el = containerRef.current
        if (!el) return
        const nx = (event.clientX / window.innerWidth) - 0.5
        const ny = (event.clientY / window.innerHeight) - 0.5
        el.style.setProperty('--ptr-x', nx.toFixed(3))
        el.style.setProperty('--ptr-y', ny.toFixed(3))
      })
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [prefersReduced, intensity])

  return (
    <div
      ref={containerRef}
      className={`oc-ambient oc-ambient--${intensity} ${hidden ? 'is-paused' : ''}`}
      aria-hidden="true"
    >
      <div className="oc-ambient-gradient" />
      <div className="oc-ambient-rules" />
      {!prefersReduced && (
        <div className="oc-ambient-shapes">
          {SHAPES.map((shape) => (
            <div
              key={shape.id}
              className={`oc-ambient-shape ${shape.mobile ? '' : 'is-desktop-only'}`}
              style={{
                left: shape.x,
                top: shape.y,
                '--depth': shape.depth,
                '--float-delay': shape.delay,
                '--float-duration': shape.duration,
              }}
            >
              <div className="oc-ambient-shape-inner">
                <ShapeSvg type={shape.type} size={shape.size} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
