const pause = () => new Promise((resolve) => setTimeout(resolve, 400))

function currentMockUser() {
  try { return JSON.parse(localStorage.getItem('studyai_user')) || { name: 'Alex Morgan', email: 'alex@example.com' } }
  catch { return { name: 'Alex Morgan', email: 'alex@example.com' } }
}

const materials = [
  { id: 'photosynthesis', title: 'Photosynthesis', filename: 'biology_chapter_4.pdf', createdAt: '2026-12-14T10:00:00.000Z', hasSummary: true, hasFlashcards: true },
  { id: 'operating-systems', title: 'Operating Systems', filename: 'os_processes.pdf', createdAt: '2026-12-12T15:30:00.000Z', hasSummary: true, hasFlashcards: true },
]
try {
  const savedMaterials = JSON.parse(localStorage.getItem('studyai_mock_materials'))
  if (Array.isArray(savedMaterials)) materials.splice(0, materials.length, ...savedMaterials)
} catch { /* keep the built-in sample materials */ }

const cards = [
  { front: 'Where in a plant cell does photosynthesis take place?', back: 'In the chloroplasts. The light-dependent reactions happen in the thylakoid membranes.', topic: 'Photosynthesis' },
  { front: 'What is the role of chlorophyll?', back: 'It absorbs light energy, especially in the blue and red wavelengths.', topic: 'Light reactions' },
  { front: 'What are the products of the light-dependent reactions?', back: 'ATP, NADPH, and oxygen. Oxygen is released when water molecules split.', topic: 'Light reactions' },
  { front: 'What does the Calvin cycle use to build sugar?', back: 'Carbon dioxide, ATP, and NADPH. It takes place in the chloroplast stroma.', topic: 'Calvin cycle' },
  { front: 'What is a process in an operating system?', back: 'A program in execution, together with its current state and allocated resources.', topic: 'Processes' },
  { front: 'What does a context switch do?', back: 'Saves the state of one process and restores another so the CPU can switch tasks.', topic: 'Scheduling' },
]

const summaries = {
  photosynthesis: { title: 'Photosynthesis, in brief', summary: 'Plants convert light energy into chemical energy through a linked set of reactions. The light-dependent reactions capture energy and split water; the Calvin cycle uses that stored energy to build sugars from carbon dioxide.', keyPoints: ['Chlorophyll captures light energy in chloroplasts.', 'The light reactions produce ATP and NADPH.', 'The Calvin cycle uses CO₂ to build sugars.'], topics: ['Light reactions', 'Calvin cycle'] },
  'operating-systems': { title: 'Operating systems, in brief', summary: 'An operating system manages running programs and shares processor time between them. Processes hold a program’s state and resources; context switches let the processor move between tasks.', keyPoints: ['A process is a program in execution.', 'A context switch saves one process and restores another.', 'Scheduling determines which process runs next.'], topics: ['Processes', 'Scheduling'] },
}
const flashcardsByMaterial = { photosynthesis: cards.slice(0, 4), 'operating-systems': cards.slice(4) }
try {
  const savedContent = JSON.parse(localStorage.getItem('studyai_mock_material_content')) || {}
  Object.assign(summaries, savedContent.summaries || {})
  Object.assign(flashcardsByMaterial, savedContent.flashcards || {})
} catch { /* keep the built-in generated examples */ }

function persistMaterialData() {
  try {
    localStorage.setItem('studyai_mock_materials', JSON.stringify(materials))
    localStorage.setItem('studyai_mock_material_content', JSON.stringify({ summaries, flashcards: flashcardsByMaterial }))
  } catch { /* mock data stays available for this page session */ }
}

const quiz = {
  quizId: 'quiz-photosynthesis-1',
  title: 'Photosynthesis check-in',
  questions: [
    { id: 'q1', type: 'mcq', question: 'Where does the Calvin cycle take place?', options: ['Thylakoid membrane', 'Stroma', 'Cytoplasm', 'Mitochondrial matrix'], topic: 'Calvin cycle' },
    { id: 'q2', type: 'true_false', question: 'Oxygen released during photosynthesis comes from carbon dioxide.', options: ['True', 'False'], topic: 'Light reactions' },
    { id: 'q3', type: 'short_answer', question: 'Name the two energy-carrying molecules made in the light-dependent reactions.', options: [], topic: 'Light reactions' },
    { id: 'q4', type: 'mcq', question: 'Which pigment absorbs light energy for photosynthesis?', options: ['Keratin', 'Chlorophyll', 'Hemoglobin', 'Melanin'], topic: 'Light reactions' },
    { id: 'q5', type: 'true_false', question: 'The Calvin cycle uses carbon dioxide to help form sugars.', options: ['True', 'False'], topic: 'Calvin cycle' },
    { id: 'q6', type: 'short_answer', question: 'What gas is released as a by-product of the light reactions?', options: [], topic: 'Light reactions' },
  ],
}
const topicQuestionBank = [
  ...quiz.questions,
  { id: 'q7', type: 'mcq', question: 'What does an operating system process represent?', options: ['A program in execution', 'A stored file', 'A network connection', 'A hardware interrupt'], topic: 'Processes' },
  { id: 'q8', type: 'true_false', question: 'A context switch saves the current process state before another runs.', options: ['True', 'False'], topic: 'Scheduling' },
]

let schedule = null
try { schedule = JSON.parse(localStorage.getItem('studyai_mock_schedule')) || null } catch { /* no saved mock schedule */ }
let attempts = [
  { quizId: 'history-1', date: '2026-12-18', title: 'Cell structure review', percent: 82 },
  { quizId: 'history-2', date: '2026-12-16', title: 'Photosynthesis check-in', percent: 67 },
  { quizId: 'history-3', date: '2026-12-13', title: 'Operating systems basics', percent: 74 },
  { quizId: 'history-4', date: '2026-12-10', title: 'Cell structure review', percent: 91 },
  { quizId: 'history-5', date: '2026-12-08', title: 'Photosynthesis check-in', percent: 58 },
]
const quizzes = new Map([[quiz.quizId, quiz]])

export async function mockRequest(endpoint, payload = {}) {
  await pause()
  if (endpoint === 'POST /auth/register' || endpoint === 'POST /auth/login') {
    return { token: 'studyai-demo-token', user: { name: payload.name || payload.email?.split('@')[0] || 'Student', email: payload.email } }
  }
  if (endpoint === 'GET /auth/me') return { user: currentMockUser() }
  if (endpoint === 'DELETE /auth/me') {
    localStorage.removeItem('studyai_user')
    materials.splice(0, materials.length)
    attempts = []
    schedule = null
    localStorage.removeItem('studyai_mock_schedule')
    localStorage.removeItem('studyai_mock_materials')
    localStorage.removeItem('studyai_mock_material_content')
    return { success: true }
  }
  if (endpoint === 'GET /materials') return materials
  if (endpoint === 'POST /materials/upload') {
    const item = { id: `material-${Date.now()}`, title: payload.file?.name?.replace(/\.[^.]+$/, '') || 'New study notes' }
    materials.unshift({ ...item, filename: payload.file?.name || 'notes.pdf', createdAt: new Date().toISOString(), hasSummary: false, hasFlashcards: false })
    persistMaterialData()
    return item
  }
  if (endpoint.startsWith('GET /materials/')) {
    const id = endpoint.split('/').pop()
    const title = materials.find((material) => material.id === id)?.title || 'Study material'
    const topics = id === 'photosynthesis' ? summaries.photosynthesis.topics : id === 'operating-systems' ? summaries['operating-systems'].topics : ['Key concepts', 'Definitions', 'Review']
    return { id, title, text: `These notes introduce ${title.toLowerCase()} and its key ideas. Use the summary and flashcards to review the concepts, then test your recall with a short quiz.`, topics, summary: summaries[id] || null, flashcards: flashcardsByMaterial[id] || null }
  }
  if (endpoint.startsWith('DELETE /materials/')) {
    const id = endpoint.split('/').pop()
    const index = materials.findIndex((material) => material.id === id)
    if (index >= 0) materials.splice(index, 1)
    delete summaries[id]
    delete flashcardsByMaterial[id]
    persistMaterialData()
    return { success: true }
  }
  if (endpoint.startsWith('POST /materials/') && endpoint.endsWith('/summary')) {
    const id = endpoint.split('/')[2]
    if (!summaries[id]) summaries[id] = { ...summaries.photosynthesis, title: `${materials.find((material) => material.id === id)?.title || 'Study notes'}, in brief` }
    const item = materials.find((material) => material.id === id)
    if (item) item.hasSummary = true
    persistMaterialData()
    return summaries[id]
  }
  if (endpoint.startsWith('POST /materials/') && endpoint.endsWith('/flashcards')) {
    const id = endpoint.split('/')[2]
    if (!flashcardsByMaterial[id]) flashcardsByMaterial[id] = cards
    const item = materials.find((material) => material.id === id)
    if (item) item.hasFlashcards = true
    persistMaterialData()
    return { cards: flashcardsByMaterial[id] }
  }
  if (endpoint === 'POST /quiz/generate') {
    const topic = String(payload.topic || '').toLowerCase()
    const materialTopics = payload.materialId === 'photosynthesis' ? summaries.photosynthesis.topics : payload.materialId === 'operating-systems' ? summaries['operating-systems'].topics : null
    let questions = topicQuestionBank.filter((question) => {
      const matchesTopic = !topic || question.topic.toLowerCase().includes(topic) || topic.includes(question.topic.toLowerCase())
      const matchesMaterial = !materialTopics || materialTopics.some((value) => value.toLowerCase().includes(question.topic.toLowerCase()) || question.topic.toLowerCase().includes(value.toLowerCase()))
      const matchesType = !payload.types?.length || payload.types.includes(question.type)
      return matchesTopic && matchesMaterial && matchesType
    })
    if (!questions.length) questions = topicQuestionBank.filter((question) => !payload.types?.length || payload.types.includes(question.type))
    questions = questions.slice(0, Number(payload.count) || 5)
    const created = { quizId: `quiz-${Date.now()}`, title: topic ? `${payload.topic} practice` : payload.materialId ? `${materials.find((item) => item.id === payload.materialId)?.title || 'Study'} check-in` : quiz.title, questions }
    quizzes.set(created.quizId, created)
    return created
  }
  if (endpoint.startsWith('GET /quiz/') && !endpoint.endsWith('/attempts')) {
    const id = endpoint.split('/').pop()
    if (quizzes.has(id)) return quizzes.get(id)
    try {
      const stored = JSON.parse(sessionStorage.getItem(`studyai_quiz_${id}`))
      if (stored?.quizId === id) return stored
    } catch { /* no saved quiz in this browser session */ }
    const previousAttempt = attempts.find((attempt) => attempt.quizId === id)
    if (previousAttempt) return { quizId: id, title: previousAttempt.title, questions: quiz.questions }
    throw new Error('This quiz could not be found.')
  }
  if (endpoint === 'GET /quiz/attempts') return attempts
  if (endpoint.startsWith('POST /quiz/') && endpoint.endsWith('/submit')) {
    const quizId = endpoint.split('/')[2]
    const activeQuiz = quizzes.get(quizId) || quiz
    const answerKey = { q1: 'Stroma', q2: 'False', q3: 'ATP and NADPH', q4: 'Chlorophyll', q5: 'True', q6: 'Oxygen', q7: 'A program in execution', q8: 'True' }
    const results = activeQuiz.questions.map((question) => {
      const given = payload.answers?.[question.id] ?? ''
      const correctAnswer = answerKey[question.id]
      const correct = String(given).trim().toLowerCase() === correctAnswer.toLowerCase() || (question.id === 'q3' && /atp.*nadph|nadph.*atp/i.test(String(given)))
      return { questionId: question.id, correct, correctAnswer, explanation: `Review ${question.topic.toLowerCase()} in your notes.`, feedback: correct ? 'You have this one.' : 'Take another look at this idea.' }
    })
    const score = results.filter((result) => result.correct).length
    const percent = Math.round((score / results.length) * 100)
    attempts.unshift({ quizId, date: new Date().toISOString().slice(0, 10), title: activeQuiz.title, percent })
    const perTopic = [...new Set(activeQuiz.questions.map((question) => question.topic))].map((topic) => {
      const group = results.filter((result) => activeQuiz.questions.find((question) => question.id === result.questionId)?.topic === topic)
      return { topic, correct: group.filter((result) => result.correct).length, total: group.length }
    })
    return { score, total: results.length, percent, perTopic, results }
  }
  if (endpoint === 'GET /analytics') return { average: 74, attempts, topicAccuracy: [{ topic: 'Cell structure', percent: 84 }, { topic: 'Light reactions', percent: 71 }, { topic: 'Processes', percent: 66 }, { topic: 'Calvin cycle', percent: 54 }], weakTopics: [{ topic: 'Calvin cycle', percent: 54 }, { topic: 'Processes', percent: 66 }] }
  if (endpoint === 'POST /schedule/generate') {
    const start = new Date()
    const days = Array.from({ length: 5 }, (_, index) => {
      const date = new Date(start)
      date.setDate(date.getDate() + index)
      return { date: date.toISOString().slice(0, 10), revision: index >= 3, sessions: [{ topic: index % 2 ? 'Operating systems' : 'Photosynthesis', minutes: 35, task: index % 2 ? 'Review process scheduling' : 'Recall the light reactions', done: false, weak: index === 1 }, { topic: 'Active recall', minutes: 15, task: 'Run through your flashcards', done: false, weak: false }] }
    })
    schedule = { id: 'schedule-demo', days }
    localStorage.setItem('studyai_mock_schedule', JSON.stringify(schedule))
    return schedule
  }
  if (endpoint === 'GET /schedule') return schedule
  if (endpoint.startsWith('POST /schedule/') && endpoint.endsWith('/toggle')) {
    const session = schedule?.days?.[payload.dayIndex]?.sessions?.[payload.sessionIndex]
    if (session) session.done = !session.done
    if (schedule) localStorage.setItem('studyai_mock_schedule', JSON.stringify(schedule))
    return { done: Boolean(session?.done) }
  }
  throw new Error(`No mock response configured for ${endpoint}`)
}

export const mockFlashcards = cards
