import { motion, useReducedMotion } from 'framer-motion'

export function Logo({
  variant = 'light',
  size = 'md',
  showWordmark = true,
  animate = false,
  className = '',
}) {
  const prefersReduced = useReducedMotion()
  const isNavySurface = variant === 'navy'
  const strokeColor = isNavySurface ? '#F6F7FB' : '#14213D'
  const paperFill = isNavySurface ? 'none' : '#FFFFFF'
  const marginRed = '#C23843'

  const sizes = {
    sm: { width: 20, height: 22.5, fontSize: 'var(--text-16)' },
    md: { width: 24, height: 27, fontSize: 'var(--text-20)' },
    lg: { width: 32, height: 36, fontSize: 'var(--text-24)' },
  }
  const dims = sizes[size] || sizes.md

  const shouldAnimate = animate && !prefersReduced

  return (
    <span
      className={`oc-logo oc-logo--${variant} oc-logo--${size} ${className}`}
      style={{ '--oc-logo-wordmark-size': dims.fontSize }}
    >
      <motion.svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 27"
        width={dims.width}
        height={dims.height}
        aria-hidden="true"
        className="oc-logo-mark"
        initial={shouldAnimate ? { opacity: 0, rotate: -10, scale: 0.88 } : false}
        animate={{ opacity: 1, rotate: -3, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <rect
          x="1.5"
          y="1.5"
          width="21"
          height="24"
          rx="2"
          fill={paperFill}
          stroke={strokeColor}
          strokeWidth="1.8"
        />
        <line
          x1="6"
          y1="2"
          x2="6"
          y2="25"
          stroke={marginRed}
          strokeWidth="1.5"
        />
        <motion.line
          x1="10"
          y1="9"
          x2="18"
          y2="9"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.28, delay: 0.12 }}
        />
        <motion.line
          x1="10"
          y1="13.5"
          x2="18"
          y2="13.5"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.28, delay: 0.22 }}
        />
        <motion.line
          x1="10"
          y1="18"
          x2="18"
          y2="18"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.28, delay: 0.32 }}
        />
      </motion.svg>
      {showWordmark && <span className="oc-logo-wordmark">studyai</span>}
    </span>
  )
}
