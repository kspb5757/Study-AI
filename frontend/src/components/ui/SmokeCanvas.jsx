import { useEffect, useRef } from 'react'

export function SmokeCanvas({ global = false }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const coarse = window.matchMedia('(pointer: coarse)').matches
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (coarse || reduced) return undefined

    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const lowPower =
      Boolean(navigator.connection?.saveData) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)

    const trailCount = lowPower ? 8 : 16
    const nodeCount = lowPower ? 12 : 20
    const dampening = 0.025
    const tension = 0.99

    let phase = Math.random() * Math.PI * 2
    const target = { x: canvas.clientWidth * 0.5, y: canvas.clientHeight * 0.5 }
    let hasMoved = false
    let lastMoveAt = 0
    let lastFrameAt = 0
    let isVisible = true
    let rafId = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const trails = Array.from({ length: trailCount }, (_, i) => {
      const spring = 0.45 + (i / trailCount) * 0.025 + (Math.random() - 0.5) * 0.05
      const friction = 0.5 + (Math.random() - 0.5) * 0.005
      const nodes = Array.from({ length: nodeCount }, () => ({
        x: target.x,
        y: target.y,
        vx: 0,
        vy: 0,
      }))
      return { spring, friction, nodes }
    })

    const onMouseMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      target.x = event.clientX - rect.left
      target.y = event.clientY - rect.top
      if (!hasMoved) {
        hasMoved = true
        for (const trail of trails) {
          for (const node of trail.nodes) {
            node.x = target.x
            node.y = target.y
          }
        }
      }
      lastMoveAt = performance.now()
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting
      },
      { threshold: 0.05 },
    )
    observer.observe(canvas)

    window.addEventListener('mousemove', onMouseMove, { passive: true })
    window.addEventListener('resize', resize, { passive: true })

    const render = (now) => {
      rafId = requestAnimationFrame(render)
      if (!isVisible || !hasMoved) return
      if (now - lastFrameAt < 33) return
      lastFrameAt = now

      const idleTime = now - lastMoveAt
      const idleFade = idleTime <= 700 ? 1 : Math.max(0, 1 - ((idleTime - 700) / 1800))
      if (idleFade <= 0) {
        ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
        return
      }

      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)'
      ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight)

      phase += 0.0015 * 33
      const hue = 285 + Math.sin(phase) * 85

      ctx.globalCompositeOperation = 'lighter'
      const glow = `hsla(${hue.toFixed(1)}, 100%, 55%, ${(0.16 * idleFade).toFixed(4)})`
      ctx.shadowColor = glow
      ctx.shadowBlur = 26
      ctx.strokeStyle = `hsla(${hue.toFixed(1)}, 100%, 55%, ${(0.055 * idleFade).toFixed(4)})`
      ctx.lineWidth = 12
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      for (const trail of trails) {
        let spring = trail.spring
        const first = trail.nodes[0]
        first.vx += (target.x - first.x) * spring
        first.vy += (target.y - first.y) * spring

        for (let i = 0; i < trail.nodes.length; i += 1) {
          const node = trail.nodes[i]
          if (i > 0) {
            const prev = trail.nodes[i - 1]
            node.vx += (prev.x - node.x) * spring
            node.vy += (prev.y - node.y) * spring
            node.vx += prev.vx * dampening
            node.vy += prev.vy * dampening
          }
          node.vx *= trail.friction
          node.vy *= trail.friction
          node.x += node.vx
          node.y += node.vy
          spring *= tension
        }

        ctx.beginPath()
        ctx.moveTo(trail.nodes[0].x, trail.nodes[0].y)
        for (let i = 1; i < trail.nodes.length - 1; i += 1) {
          const curr = trail.nodes[i]
          const next = trail.nodes[i + 1]
          const midX = (curr.x + next.x) * 0.5
          const midY = (curr.y + next.y) * 0.5
          ctx.quadraticCurveTo(curr.x, curr.y, midX, midY)
        }
        const last = trail.nodes[trail.nodes.length - 1]
        ctx.lineTo(last.x, last.y)
        ctx.stroke()
      }
      ctx.shadowBlur = 0
    }

    rafId = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(rafId)
      observer.disconnect()
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className={`sx-smoke-canvas${global ? ' sx-smoke-canvas--global' : ''}`}
      aria-hidden="true"
    />
  )
}
