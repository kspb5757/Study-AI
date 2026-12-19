import { createContext, useContext, useEffect, useState } from 'react'

const ToastContext = createContext(() => {})

export function ToastProvider({ children }) {
  const [toast, setToast] = useState('')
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
  return <ToastContext.Provider value={showToast}>
    {children}
    {toast && <div className="toast" role="status">{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}>×</button></div>}
  </ToastContext.Provider>
}

export function useToast() { return useContext(ToastContext) }
