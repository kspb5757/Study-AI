import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

function getFirebaseAuth() {
  if (Object.values(config).some((value) => !value)) {
    throw new Error('Google sign-in is not configured for this app yet.')
  }
  const app = getApps().length ? getApp() : initializeApp(config)
  return getAuth(app)
}

export async function signInWithGoogle() {
  const auth = getFirebaseAuth()
  const result = await signInWithPopup(auth, new GoogleAuthProvider())
  const providerData = (result.user.providerData || []).map((provider) => ({
    providerId: provider.providerId,
    uid: provider.uid,
    email: provider.email,
  }))
  console.info('[StudyAI Google auth]', {
    email: result.user.email,
    emailVerified: result.user.emailVerified,
    providerData,
  })
  if (!result.user.emailVerified) {
    await signOut(auth)
    throw new Error('Use a Google account with a verified email address.')
  }
  return { idToken: await result.user.getIdToken(true) }
}

export async function signOutGoogle() {
  if (!getApps().length) return
  await signOut(getAuth(getApp()))
}
