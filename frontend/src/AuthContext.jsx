import { createContext, useContext, useEffect, useState } from 'react'
import { getMe, googleLogin as googleLoginRequest, login as loginRequest, register as registerRequest, updateMe } from './api.js'

const AuthContext = createContext(null)
export const googleSignInConfigured = Boolean(
  import.meta.env.VITE_USE_MOCK !== 'true'
  &&
  import.meta.env.VITE_FIREBASE_API_KEY
  && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
  && import.meta.env.VITE_FIREBASE_PROJECT_ID
  && import.meta.env.VITE_FIREBASE_APP_ID,
)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [connectionError, setConnectionError] = useState('')

  useEffect(() => {
    const token = localStorage.getItem('studyai_token')
    if (!token) { setLoading(false); return }
    try { setUser(JSON.parse(localStorage.getItem('studyai_user') || 'null')) } catch { /* no cached profile */ }
    getMe().then(({ user: currentUser }) => {
      localStorage.setItem('studyai_user', JSON.stringify(currentUser))
      setUser(currentUser)
      setConnectionError('')
    }).catch((error) => {
      if (error.message?.startsWith('Cannot reach the server')) setConnectionError(error.message)
      else { localStorage.removeItem('studyai_token'); localStorage.removeItem('studyai_user'); setUser(null) }
    }).finally(() => setLoading(false))
  }, [])

  async function retryConnection() {
    try { const { user: currentUser } = await getMe(); setUser(currentUser); setConnectionError(''); return true }
    catch (error) {
      if (error.message?.startsWith('Cannot reach the server')) setConnectionError(error.message)
      else { localStorage.removeItem('studyai_token'); localStorage.removeItem('studyai_user'); setUser(null); setConnectionError('') }
      return false
    }
  }

  async function authenticate(action, credentials) {
    const result = await action(credentials)
    localStorage.setItem('studyai_token', result.token)
    localStorage.setItem('studyai_user', JSON.stringify(result.user))
    setUser(result.user)
    setConnectionError('')
    return result.user
  }

  async function loginWithGoogle() {
    const { signInWithGoogle, signOutGoogle } = await import('./firebaseAuth.js')
    try {
      const credentials = await signInWithGoogle()
      return await authenticate(googleLoginRequest, credentials)
    } catch (error) {
      try { await signOutGoogle() } catch { /* retain the original sign-in error */ }
      throw error
    }
  }

  async function setLearningMode(mode) {
    const { user: updatedUser } = await updateMe({ learningMode: mode })
    localStorage.setItem('studyai_user', JSON.stringify(updatedUser))
    setUser(updatedUser)
    return updatedUser
  }

  function logout() {
    import('./firebaseAuth.js').then(({ signOutGoogle }) => signOutGoogle()).catch(() => {})
    localStorage.removeItem('studyai_token')
    localStorage.removeItem('studyai_user')
    setUser(null)
    setConnectionError('')
  }

  return <AuthContext.Provider value={{ user, learningMode: user?.learningMode || 'beginner', setLearningMode, loading, connectionError, retryConnection, login: (data) => authenticate(loginRequest, data), register: (data) => authenticate(registerRequest, data), loginWithGoogle, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
