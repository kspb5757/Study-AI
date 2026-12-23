import { createContext, useContext, useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

const ToastContext = createContext(() => {})

export function ToastProvider({ children }) {
  const [toast, setToast] = useState('')
  const prefersReduced = useReducedMotion()

  useEffect(() => {
    let pending = ''
    try {
      pending = sessionStorage.getItem('studyai_pending_toast') || ''
      sessionStorage.removeItem('studyai_pending_toast')
    } catch { /* storage may be unavailable in restricted browsers */ }
    if (pending) showToast(pending)
    const onToast = (event) => showToast(event.detail)
    window.addEventListener('studyai:toast', onToast)
    return () => window.removeEventListener('studyai:toast', onToast)
  }, [])

  function showToast(message) {
    setToast(message)
    window.clearTimeout(showToast.timer)
    showToast.timer = window.setTimeout(() => setToast(''), 3600)
  }

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            className="oc-toast"
            role="status"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <span>{toast}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setToast('')}>×</button>
          </motion.div>
        )}
      </AnimatePresence>
    </ToastContext.Provider>
  )
}

export function useToast() { return useContext(ToastContext) }
