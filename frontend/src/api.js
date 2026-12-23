import { mockRequest } from './mockApi.js'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const aiInflight = new Map()
const aiPaths = ['/summary', '/flashcards', '/quiz/generate', '/ocr-page']

function materialIdFromPath(path) {
  const match = path.match(/^\/materials\/([^/]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

function safeDiagnosticBody(payload) {
  if (!payload || typeof payload !== 'object') return payload
  const blocked = new Set(['text', 'summary', 'summaries', 'flashcards', 'flashcardSets', 'preview'])
  return Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, blocked.has(key) ? '[redacted]' : value]))
}

function logApiFailure(method, path, status, body) {
  // Diagnostics intentionally contain no Authorization header or token. They
  // are useful in browser DevTools for tracing stale material IDs and routes.
  console.error('[StudyAI API failure]', {
    method,
    url: `${API_URL}${path}`,
    status,
    responseBody: safeDiagnosticBody(body),
    materialId: materialIdFromPath(path),
    authenticated: Boolean(localStorage.getItem('studyai_token')),
  })
}

function expireSession() {
  localStorage.removeItem('studyai_token')
  localStorage.removeItem('studyai_user')
  const message = 'Your session expired'
  try { sessionStorage.setItem('studyai_pending_toast', message) } catch { /* the redirect still clears the invalid session */ }
  window.dispatchEvent(new CustomEvent('studyai:toast', { detail: message }))
  if (window.location.pathname !== '/login') window.location.replace('/login')
  else {
    try { sessionStorage.removeItem('studyai_pending_toast') } catch { /* toast already dispatched */ }
  }
}

async function request(method, path, body) {
  const endpoint = `${method} ${path}`
  if (import.meta.env.VITE_USE_MOCK === 'true') return mockRequest(endpoint, body)

  const isAiRequest = method === 'POST' && aiPaths.some((item) => path.includes(item))
  const dedupeKey = isAiRequest ? `${endpoint}:${body instanceof FormData ? '' : JSON.stringify(body || {})}` : null
  if (dedupeKey && aiInflight.has(dedupeKey)) return aiInflight.get(dedupeKey)

  const token = localStorage.getItem('studyai_token')
  const isFormData = body instanceof FormData
  let response
  const execute = (async () => { try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: isFormData ? body : JSON.stringify(body) } : {}),
    })
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.')
  }
  if (!response.ok) {
    if (response.status === 401 && token && path !== '/auth/login' && path !== '/auth/register') expireSession()
    let message = `Request failed (${response.status})`
    let payload = null
    try {
      payload = await response.json()
      message = payload.message || payload.error || message
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After') || 0)
        if (seconds > 0) {
          message = `${message} Retry in ${seconds}s.`
          window.dispatchEvent(new CustomEvent('studyai:ai-rate-limit', { detail: { seconds } }))
        }
      }
    } catch { /* response has no JSON body */ }
    logApiFailure(method, path, response.status, payload)
    throw new Error(message)
  }
  if (response.status === 204) return null
  return response.json()
  })()
  if (dedupeKey) {
    aiInflight.set(dedupeKey, execute)
    try { return await execute } finally { aiInflight.delete(dedupeKey) }
  }
  return execute
}

export const register = (data) => request('POST', '/auth/register', data)
export const login = (data) => request('POST', '/auth/login', data)
export const googleLogin = (data) => request('POST', '/auth/google', data)
export const getMe = () => request('GET', '/auth/me')
export const updateMe = (data) => request('PATCH', '/auth/me', data)
export const deleteMe = () => request('DELETE', '/auth/me')
export const getMaterials = () => request('GET', '/materials')
export async function uploadMaterial(file, onProgress = () => {}) {
  const body = new FormData()
  body.append('file', file)
  if (import.meta.env.VITE_USE_MOCK === 'true') {
    let progress = 8
    onProgress(progress)
    const timer = window.setInterval(() => { progress = Math.min(92, progress + 17); onProgress(progress) }, 70)
    try {
      const result = await mockRequest('POST /materials/upload', { file })
      onProgress(100)
      return result
    } finally { window.clearInterval(timer) }
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_URL}/materials/upload`)
    const token = localStorage.getItem('studyai_token')
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        if (xhr.status === 401 && token) expireSession()
        let message = `Request failed (${xhr.status})`
        let payload = null
        try { payload = JSON.parse(xhr.responseText); message = payload.message || payload.error || message } catch { /* response has no JSON body */ }
        logApiFailure('POST', '/materials/upload', xhr.status, payload)
        reject(new Error(message))
        return
      }
      try { resolve(JSON.parse(xhr.responseText)) } catch { reject(new Error('The server returned an invalid upload response.')) }
    }
    xhr.onerror = () => reject(new Error('Cannot reach the server. Check your connection and try again.'))
    xhr.onabort = () => reject(new Error('Upload cancelled.'))
    xhr.send(body)
  })
}
export const getMaterial = (id) => request('GET', `/materials/${encodeURIComponent(id)}`)
export const getOcrPages = (id) => request('GET', `/materials/${encodeURIComponent(id)}/pages`)
export const getOcrStatus = (id) => request('GET', `/materials/${encodeURIComponent(id)}/ocr/status`)
export const correctOcrPage = (id, page, text) => request('PATCH', `/materials/${encodeURIComponent(id)}/pages/${page}`, { text })
export const finishOcr = (id) => request('POST', `/materials/${encodeURIComponent(id)}/ocr/finish`)
export const ocrPage = (id, page, image) => { const body = new FormData(); body.append('page', page); body.append('image', image, `page-${page}.jpg`); return request('POST', `/materials/${encodeURIComponent(id)}/ocr-page`, body) }
export const updateMaterial = (id, data) => request('PATCH', `/materials/${encodeURIComponent(id)}`, data)
export const deleteMaterial = (id) => request('DELETE', `/materials/${encodeURIComponent(id)}`)
export const generateSummary = (id, mode, options = {}) => request('POST', `/materials/${encodeURIComponent(id)}/summary`, { ...(mode ? { mode } : {}), ...(options.force ? { force: true } : {}) })
export const generateFlashcards = (id, mode) => request('POST', `/materials/${encodeURIComponent(id)}/flashcards`, mode ? { mode } : undefined)
export const generateQuiz = (data) => request('POST', '/quiz/generate', data)
export const getQuiz = (id) => request('GET', `/quiz/${encodeURIComponent(id)}`)
export const getQuizAttempts = () => request('GET', '/quiz/attempts')
export const submitQuiz = (id, answers) => request('POST', `/quiz/${encodeURIComponent(id)}/submit`, { answers })
export const getAnalytics = () => request('GET', '/analytics')
export const generateSchedule = (data) => request('POST', '/schedule/generate', data)
export const getSchedule = () => request('GET', '/schedule')
export const toggleScheduleSession = (id, data) => request('POST', `/schedule/${encodeURIComponent(id)}/toggle`, data)
export const askTutor = (data) => request('POST', '/tutor/ask', data)
export const getTutorConversation = (id) => request('GET', `/tutor/conversations/${encodeURIComponent(id)}`)
export const deleteTutorConversation = (id) => request('DELETE', `/tutor/conversations/${encodeURIComponent(id)}`)
export const predictExamReadiness = (data) => request('POST', '/exam/predict', data)
export const getLatestExamPlan = () => request('GET', '/exam/latest')
export const getIntelligenceOverview = () => request('GET', '/intelligence/overview')
export const createRemediation = (data) => request('POST', '/intelligence/remediate', data)
export const getRemediations = () => request('GET', '/intelligence/remediations')
export const getRemediation = (id) => request('GET', `/intelligence/remediations/${encodeURIComponent(id)}`)
