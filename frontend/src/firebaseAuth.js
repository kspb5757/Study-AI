import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

function getFirebaseAuth() {
  if (Object.values(config).some((value) => !value)) throw new Error('Google sign-in is not configured for this app yet.')
  const app = getApps().length ? getApp() : initializeApp(config)
  return getAuth(app)
}

export async function signInWithGoogle() {
  const auth = getFirebaseAuth()
  const provider = new GoogleAuthProvider()
  provider.addScope('https://www.googleapis.com/auth/userinfo.email')
  const result = await signInWithPopup(auth, provider)
  await result.user.reload()
  const user = auth.currentUser || result.user
  if (!user.email || !user.emailVerified) {
    await signOut(auth)
    throw new Error('Use a Google account with a verified email address.')
  }
  return { idToken: await user.getIdToken(true) }
}

export function signOutGoogle() {
  if (getApps().length) return signOut(getAuth(getApp()))
  return Promise.resolve()
}
