import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function ModalSheet({ open, onClose, title, children, className = '' }) {
  const sheetRef = useRef(null)
  const triggerRef = useRef(null)
  const prefersReduced = useReducedMotion()

  useEffect(() => {
    if (!open) return undefined
    triggerRef.current = document.activeElement
    const sheet = sheetRef.current
    const focusables = sheet ? Array.from(sheet.querySelectorAll(FOCUSABLE)) : []
    focusables[0]?.focus()

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Tab' && sheet) {
        const currentFocusables = Array.from(sheet.querySelectorAll(FOCUSABLE))
        if (!currentFocusables.length) return
        const first = currentFocusables[0]
        const last = currentFocusables[currentFocusables.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
        triggerRef.current.focus()
      }
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="oc-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose()
          }}
        >
          <motion.div
            ref={sheetRef}
            className={`oc-sheet ${className}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 36 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="oc-sheet-head">
              <h2>{title}</h2>
              <button type="button" className="oc-sheet-close" onClick={onClose} aria-label="Close menu">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="oc-sheet-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
