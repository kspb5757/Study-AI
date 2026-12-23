import { forwardRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'

export const Button = forwardRef(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    success = false,
    disabled = false,
    type = 'button',
    className = '',
    onClick,
    children,
    ...props
  },
  ref,
) {
  const [ripples, setRipples] = useState([])

  function handleClick(event) {
    if (!disabled && !loading) {
      const rect = event.currentTarget.getBoundingClientRect()
      const sizePx = Math.max(rect.width, rect.height)
      const x = event.clientX ? event.clientX - rect.left - sizePx / 2 : rect.width / 2 - sizePx / 2
      const y = event.clientY ? event.clientY - rect.top - sizePx / 2 : rect.height / 2 - sizePx / 2
      const id = Date.now() + Math.random()
      setRipples((prev) => [...prev.slice(-2), { id, x, y, size: sizePx }])
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((item) => item.id !== id))
      }, 450)
    }
    onClick?.(event)
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      onClick={handleClick}
      className={`oc-btn oc-btn--${variant} oc-btn--${size} ${loading ? 'is-loading' : ''} ${success ? 'is-success' : ''} ${className}`}
      {...props}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="oc-btn-ripple"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
          aria-hidden="true"
        />
      ))}
      {loading && <Loader2 className="oc-btn-spinner" size={16} aria-hidden="true" />}
      {!loading && success && <Check size={16} aria-hidden="true" />}
      {children}
    </button>
  )
})
