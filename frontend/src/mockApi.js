const pause = () => new Promise((resolve) => setTimeout(resolve, 400))

const VALID_MODES = new Set(['beginner', 'exam', 'deep'])
const MODE_LABELS = { beginner: 'Beginner mode', exam: 'Exam mode', deep: 'Deep mode' }

function currentMockUser() {
  try {
    const saved = JSON.parse(localStorage.getItem('studyai_user'))
    if (saved) return { ...saved, learningMode: VALID_MODES.has(saved.learningMode) ? saved.learningMode : 'beginner' }
  } catch { /* fallback to default mock user */ }
  return { id: 'mock-user', name: 'Alex Morgan', email: 'alex@example.com', learningMode: 'beginner' }
}

function resolveMockMode(payload) {
  if (payload?.mode !== undefined && payload?.mode !== null) {
    if (typeof payload.mode !== 'string' || !VALID_MODES.has(payload.mode)) {
      throw new Error('Choose a valid learning mode: beginner, exam, or deep.')
    }
    return payload.mode
  }
  return currentMockUser().learningMode || 'beginner'
}

const materials = [
  { id: 'photosynthesis', title: 'Photosynthesis', subject: 'Biology', filename: 'biology_chapter_4.pdf', createdAt: '2026-12-14T10:00:00.000Z', hasSummary: true, hasFlashcards: true },
  { id: 'operating-systems', title: 'Operating Systems', subject: 'Computer Science', filename: 'os_processes.pdf', createdAt: '2026-12-12T15:30:00.000Z', hasSummary: true, hasFlashcards: true },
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
  photosynthesis: { title: 'Photosynthesis, in brief', summary: 'Plants convert light energy into chemical energy through a linked set of reactions. The light-dependent reactions capture energy and split water; the Calvin cycle uses that stored energy to build sugars from carbon dioxide.', keyPoints: ['Chlorophyll captures light energy in chloroplasts.', 'The light reactions produce ATP and NADPH.', 'The Calvin cycle uses CO₂ to build sugars.'], topics: ['Light reactions', 'Calvin cycle'], mode: 'beginner' },
  'operating-systems': { title: 'Operating systems, in brief', summary: 'An operating system manages running programs and shares processor time between them. Processes hold a program’s state and resources; context switches let the processor move between tasks.', keyPoints: ['A process is a program in execution.', 'A context switch saves one process and restores another.', 'Scheduling determines which process runs next.'], topics: ['Processes', 'Scheduling'], mode: 'beginner' },
}
const summariesByMode = {
  photosynthesis: { beginner: summaries.photosynthesis },
  'operating-systems': { beginner: summaries['operating-systems'] },
}
const flashcardsByMaterial = {
  photosynthesis: { cards: cards.slice(0, 4), mode: 'beginner' },
  'operating-systems': { cards: cards.slice(4), mode: 'beginner' },
}
const flashcardsByMode = {
  photosynthesis: { beginner: flashcardsByMaterial.photosynthesis },
  'operating-systems': { beginner: flashcardsByMaterial['operating-systems'] },
}
const topicsByMaterial = {
  photosynthesis: summaries.photosynthesis.topics,
  'operating-systems': summaries['operating-systems'].topics,
}
try {
  const savedContent = JSON.parse(localStorage.getItem('studyai_mock_material_content')) || {}
  Object.assign(summaries, savedContent.summaries || {})
  Object.assign(summariesByMode, savedContent.summariesByMode || {})
  Object.assign(flashcardsByMaterial, savedContent.flashcards || {})
  Object.assign(flashcardsByMode, savedContent.flashcardsByMode || {})
  Object.assign(topicsByMaterial, savedContent.topicsByMaterial || {})
} catch { /* keep the built-in generated examples */ }

function persistMaterialData() {
  try {
    localStorage.setItem('studyai_mock_materials', JSON.stringify(materials))
    localStorage.setItem('studyai_mock_material_content', JSON.stringify({
      summaries, summariesByMode, flashcards: flashcardsByMaterial, flashcardsByMode, topicsByMaterial,
    }))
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
const conversations = new Map()
let latestExamPlan = null

export async function mockRequest(endpoint, payload = {}) {
  await pause()
  if (endpoint === 'POST /auth/register' || endpoint === 'POST /auth/login') {
    const user = { id: 'mock-user', name: payload.name || payload.email?.split('@')[0] || 'Student', email: payload.email, learningMode: 'beginner' }
    localStorage.setItem('studyai_user', JSON.stringify(user))
    return { token: 'studyai-demo-token', user }
  }
  if (endpoint === 'GET /auth/me') return { user: currentMockUser() }
  if (endpoint === 'PATCH /auth/me') {
    if (!VALID_MODES.has(payload.learningMode)) throw new Error('Choose a valid learning mode: beginner, exam, or deep.')
    const updated = { ...currentMockUser(), learningMode: payload.learningMode }
    localStorage.setItem('studyai_user', JSON.stringify(updated))
    return { user: updated }
  }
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
    const item = materials.find((material) => material.id === id)
    const title = item?.title || 'Study material'
    const subject = item?.subject || title
    const topics = topicsByMaterial[id] || []
    return {
      id,
      title,
      subject,
      text: `These notes introduce ${title.toLowerCase()} and its key ideas. Use the summary and flashcards to review the concepts, then test your recall with a short quiz.`,
      topics,
      summary: summaries[id] || null,
      summaries: summariesByMode[id] || {},
      flashcards: flashcardsByMaterial[id] || null,
      flashcardSets: flashcardsByMode[id] || {},
    }
  }
  if (endpoint.startsWith('PATCH /materials/')) {
    const id = endpoint.split('/').pop()
    const item = materials.find((material) => material.id === id)
    if (!item) throw new Error('Material not found.')
    const clean = String(payload.subject || '').trim()
    if (!clean) throw new Error('Enter a subject between 1 and 120 characters.')
    item.subject = clean
    persistMaterialData()
    return { ...item }
  }
  if (endpoint.startsWith('DELETE /materials/')) {
    const id = endpoint.split('/').pop()
    const index = materials.findIndex((material) => material.id === id)
    if (index >= 0) materials.splice(index, 1)
    delete summaries[id]
    delete summariesByMode[id]
    delete flashcardsByMaterial[id]
    delete flashcardsByMode[id]
    delete topicsByMaterial[id]
    persistMaterialData()
    return { success: true }
  }
  if (endpoint.startsWith('POST /materials/') && endpoint.endsWith('/summary')) {
    const id = endpoint.split('/')[2]
    const mode = resolveMockMode(payload)
    const modeMap = summariesByMode[id] || (summariesByMode[id] = {})
    if (modeMap[mode] && payload.force !== true) return modeMap[mode]
    const base = summaries[id] || summaries.photosynthesis
    const materialTitle = materials.find((material) => material.id === id)?.title || 'Study notes'
    const prefix = mode === 'exam' ? 'Exam focus: ' : mode === 'deep' ? 'Deep dive: ' : ''
    const generated = {
      ...base,
      title: `${materialTitle} (${MODE_LABELS[mode]})`,
      summary: `${prefix}${base.summary}`,
      keyPoints: [
        ...(base.keyPoints || []),
        'Review definitions and relationships in your own words.',
        'Connect each concept to concrete examples from class.',
        'Identify common mistakes before taking a timed check.',
        'Focus extra time on topics below 60% accuracy.',
        'Use active recall flashcards to reinforce key terms.',
      ].slice(0, 10),
      topicExplanations: (base.topics || []).map((t) => ({
        topic: t,
        explanation: `${t} is a core concept in ${materialTitle}; focus on how it connects to the main process.`,
      })),
      importantTerms: [
        { term: materialTitle, definition: `Primary subject covered in ${materialTitle}.` },
      ],
      mode,
    }
    modeMap[mode] = generated
    if (!summaries[id]) summaries[id] = generated
    if (!topicsByMaterial[id]) topicsByMaterial[id] = [...(generated.topics || ['Key concepts', 'Definitions', 'Review'])]
    const item = materials.find((material) => material.id === id)
    if (item) item.hasSummary = true
    persistMaterialData()
    return generated
  }
  if (endpoint.startsWith('POST /materials/') && endpoint.endsWith('/flashcards')) {
    const id = endpoint.split('/')[2]
    const mode = resolveMockMode(payload)
    const modeMap = flashcardsByMode[id] || (flashcardsByMode[id] = {})
    if (modeMap[mode] && payload.force !== true) return modeMap[mode]
    const baseCards = id === 'operating-systems' ? cards.slice(4) : id === 'photosynthesis' ? cards.slice(0, 4) : cards
    const generated = {
      mode,
      cards: baseCards.map((card) => ({
        ...card,
        front: mode === 'exam' ? `[Exam] ${card.front}` : mode === 'deep' ? `[Apply] ${card.front}` : card.front,
      })),
    }
    modeMap[mode] = generated
    if (!flashcardsByMaterial[id]) flashcardsByMaterial[id] = generated
    const item = materials.find((material) => material.id === id)
    if (item) item.hasFlashcards = true
    persistMaterialData()
    return generated
  }
  if (endpoint === 'POST /quiz/generate') {
    const mode = resolveMockMode(payload)
    const topic = String(payload.topic || '').toLowerCase()
    const materialTopics = topicsByMaterial[payload.materialId] || null
    let questions = topicQuestionBank.filter((question) => {
      const matchesTopic = !topic || question.topic.toLowerCase().includes(topic) || topic.includes(question.topic.toLowerCase())
      const matchesMaterial = !materialTopics || materialTopics.some((value) => value.toLowerCase().includes(question.topic.toLowerCase()) || question.topic.toLowerCase().includes(value.toLowerCase()))
      const matchesType = !payload.types?.length || payload.types.includes(question.type)
      return matchesTopic && matchesMaterial && matchesType
    })
    if (!questions.length) questions = topicQuestionBank.filter((question) => !payload.types?.length || payload.types.includes(question.type))
    if (mode === 'beginner') {
      questions = [...questions].sort((a, b) => Number(a.type === 'short_answer') - Number(b.type === 'short_answer'))
    } else if (mode === 'deep') {
      questions = [...questions].sort((a, b) => Number(b.type === 'short_answer') - Number(a.type === 'short_answer'))
    }
    questions = questions.slice(0, Number(payload.count) || 5)
    const requestedCount = Number(payload.count) || 5
    const created = { quizId: `quiz-${Date.now()}`, mode, title: topic ? `${payload.topic} practice` : payload.materialId ? `${materials.find((item) => item.id === payload.materialId)?.title || 'Study'} check-in` : quiz.title, requestedCount, questions }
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
  if (endpoint === 'GET /analytics') {
    const percents = attempts.map((a) => Number(a.percent) || 0)
    return {
      average: percents.length ? Math.round(percents.reduce((s, n) => s + n, 0) / percents.length) : 0,
      totalAttempts: attempts.length,
      quizzesTaken: attempts.length,
      bestScore: percents.length ? Math.max(...percents) : 0,
      latestScore: percents.length ? percents[0] : 0,
      materialsStudied: materials.length,
      attempts,
      topicAccuracy: [{ topic: 'Cell structure', percent: 84 }, { topic: 'Light reactions', percent: 71 }, { topic: 'Processes', percent: 66 }, { topic: 'Calvin cycle', percent: 54 }],
      weakTopics: [{ topic: 'Calvin cycle', percent: 54 }, { topic: 'Processes', percent: 66 }],
      strongTopics: [{ topic: 'Cell structure', percent: 84 }],
      materialAccuracy: materials.map((m, idx) => ({ materialId: m.id, title: m.title, percent: idx === 0 ? 74 : 68, attempts: 2 })),
    }
  }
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
  if (endpoint === 'POST /tutor/ask') {
    const material = materials.find((item) => item.id === payload.materialId)
    if (!material) throw new Error('Material not found.')
    const mode = resolveMockMode(payload)
    const pageKind = String(material.filename || '').toLowerCase().endsWith('.pdf') ? 'page' : 'section'
    const q = String(payload.question || '').trim()
    const convoId = payload.conversationId || `convo-${Date.now()}`
    const existing = conversations.get(convoId) || { id: convoId, materialId: material.id, pageKind, turns: [] }

    if (/generate.*questions?.*(?:page|section)\s+(\d+)/i.test(q)) {
      const pageNum = Number(q.match(/(?:page|section)\s+(\d+)/i)?.[1] || 1)
      const label = pageKind === 'section' ? `section ${pageNum}` : `p. ${pageNum}`
      const createdQuiz = {
        quizId: `quiz-tutor-${Date.now()}`,
        mode,
        title: `${material.title} · ${label}`,
        questions: quiz.questions.slice(0, 3),
      }
      quizzes.set(createdQuiz.quizId, createdQuiz)
      const response = {
        answer: `I generated a ${createdQuiz.questions.length}-question quiz from ${pageKind} ${pageNum} [${label}].`,
        citations: [{ page: pageNum, snippet: `Sample source text from ${pageKind} ${pageNum} of ${material.title}.` }],
        grounded: true,
        conversationId: convoId,
        pageKind,
        quiz: createdQuiz,
      }
      existing.turns = [...existing.turns, { question: q, ...response }].slice(-6)
      conversations.set(convoId, existing)
      return response
    }

    if (/quantum|mars|unrelated|not in/i.test(q)) {
      const answer = payload.allowGeneral
        ? 'This is not in your document: In general science, quantum effects govern atomic-scale behavior.'
        : 'This is not in your document.'
      const response = {
        answer,
        citations: [],
        grounded: false,
        conversationId: convoId,
        pageKind,
        ...(payload.style === 'spoken' ? { spokenText: answer } : {}),
      }
      existing.turns = [...existing.turns, { question: q, ...response }].slice(-6)
      conversations.set(convoId, existing)
      return response
    }

    const pageMatch = q.match(/(?:page|section)\s+(\d+)/i)
    const citedPage = pageMatch ? Number(pageMatch[1]) : 1
    const tag = pageKind === 'section' ? `section ${citedPage}` : `p. ${citedPage}`
    const snippet = `Excerpt from ${pageKind} ${citedPage} of ${material.title}: key ideas explaining ${q}.`
    const answer = `Based on your notes [${tag}], here is a ${MODE_LABELS[mode].toLowerCase()} explanation for "${q}".`
    const spokenText = `From ${pageKind} ${citedPage} of ${material.title}, here is a short ${mode} explanation for ${q}. Check the transcript below if you want the exact source quote.`
    const response = {
      answer,
      citations: [{ page: citedPage, snippet }],
      grounded: true,
      conversationId: convoId,
      pageKind,
      ...(payload.style === 'spoken' ? { spokenText } : {}),
    }
    existing.turns = [...existing.turns, { question: q, ...response }].slice(-6)
    conversations.set(convoId, existing)
    return response
  }
  if (endpoint.startsWith('GET /tutor/conversations/')) {
    const id = endpoint.split('/').pop()
    if (!conversations.has(id)) throw new Error('Conversation not found.')
    return conversations.get(id)
  }
  if (endpoint.startsWith('DELETE /tutor/conversations/')) {
    const id = endpoint.split('/').pop()
    conversations.delete(id)
    return null
  }
  if (endpoint === 'POST /exam/predict') {
    const completed = new Set((payload.completedTopics || []).map((t) => String(t).toLowerCase()))
    const today = new Date()
    const exam = new Date(`${payload.examDate}T12:00:00`)
    const daysRemaining = Math.max(1, Math.round((exam - today) / 86400000))
    const hoursAvailable = Math.round(daysRemaining * (Number(payload.hoursPerDay) || 1) * 10) / 10
    const subjectRows = materials.map((item, idx) => {
      const topics = topicsByMaterial[item.id] || []
      const perf = idx === 0 ? 63 : 74
      const cov = topics.length ? Math.round((topics.filter((t) => completed.has(t.toLowerCase())).length || 1) * 100 / topics.length) : 0
      const rev = 50
      return {
        subject: item.subject || item.title,
        topics,
        topicCount: topics.length,
        performance: perf,
        coverage: cov,
        revision: rev,
        readiness: Math.round(0.5 * perf + 0.3 * cov + 0.2 * rev),
        status: perf >= 80 ? 'Strong' : perf < 50 ? 'Weak' : 'Needs revision',
      }
    })
    const readiness = subjectRows.length ? Math.round(subjectRows.reduce((s, r) => s + r.readiness, 0) / subjectRows.length) : null
    const label = readiness == null ? 'Not enough data yet' : readiness < 40 ? 'Low' : readiness < 70 ? 'Moderate' : 'Good'
    const hoursNeeded = 3.5
    const timePressure = hoursAvailable >= hoursNeeded * 1.2 ? 'comfortable' : hoursAvailable >= hoursNeeded ? 'tight' : 'insufficient'
    latestExamPlan = {
      id: `exam-${Date.now()}`,
      createdAt: new Date().toISOString(),
      examDate: payload.examDate,
      hoursPerDay: Number(payload.hoursPerDay) || 1,
      completedTopics: payload.completedTopics || [],
      hasEnoughData: readiness != null,
      readiness,
      label,
      disclaimer: 'Estimated readiness based on your StudyAI activity. It is not a prediction of exam results.',
      components: { performance: 68, coverage: 50, revision: 50 },
      subjects: subjectRows,
      hoursNeeded,
      hoursAvailable,
      daysRemaining,
      timePressure,
      explanation: `Your estimated readiness is ${readiness}% (${label}), combining 68% performance, 50% coverage, and 50% revision. You have ${hoursAvailable} hours available versus roughly ${hoursNeeded} hours needed (${timePressure}).`,
      plan: [
        { date: today.toISOString().slice(0, 10), revision: false, sessions: [{ topic: 'Calvin cycle', minutes: 60, task: 'Review notes and practise recall', weak: true }] },
        { date: new Date(today.getTime() + 86400000).toISOString().slice(0, 10), revision: true, sessions: [{ topic: 'Light reactions', minutes: 30, task: 'Revise and redo missed questions', weak: false }] },
      ],
    }
    return latestExamPlan
  }
  if (endpoint === 'GET /exam/latest') return latestExamPlan
  throw new Error(`No mock response configured for ${endpoint}`)
}

export const mockFlashcards = cards
