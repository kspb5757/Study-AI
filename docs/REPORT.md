# StudyAI – AI-Powered Personalized Learning and Assessment Platform

## Project overview

StudyAI is a web-based AI study companion and quiz-generation platform. It helps students turn notes, textbooks, and other study materials into summaries, flashcards, quizzes, personalized study schedules, document-grounded tutoring, exam readiness estimates, voice tutoring, and performance analytics in one place.

## Problem statement

Students spend significant time turning study materials into summaries, revision notes, flashcards, quizzes, and study schedules. Managing these activities across separate tools makes exam preparation less organized and makes it difficult to identify weak topics. StudyAI addresses this challenge through an AI-powered platform that processes uploaded study materials into structured learning resources, interactive assessments, grounded Q&A, exam readiness estimates, voice interaction, and performance analytics.

## Architecture

```mermaid
flowchart LR
  Student[Student browser] --> React[React 18 and Vite]
  React -->|Web Speech API| Speech[SpeechRecognition and speechSynthesis]
  React -->|REST and bearer JWT| Flask[Flask API]
  Flask --> Extractor[Paginated PDF, DOCX, TXT extraction]
  Extractor --> Store[materials_store and chunks]
  Store --> Retrieval[Pure-Python BM25 retrieval]
  Flask --> Readiness[Deterministic readiness estimator]
  Flask --> DB{Database interface}
  DB --> Local[Local JSON or memory]
  DB --> Firestore[Firestore]
  Flask --> AI[Structured AI generation]
  AI --> Groq[Groq]
  AI -. optional provider or fallback .-> Vertex[Vertex AI]
```

The React frontend calls the Flask API through `frontend/src/api.js`. The Flask app configures CORS, authentication, error responses, and route blueprints (`auth`, `materials`, `quiz`, `schedule`, `analytics`, `tutor`, `exam`). Authenticated requests use seven-day JWTs. A shared database interface supports `LocalDB` for development and `FirestoreDB` for deployment across collections: `users`, `materials`, `chunks`, `quizzes`, `attempts`, `schedules`, `remediations`, `conversations`, and `exam_plans`.

### Key architecture notes for the five features

1. **Chunked storage refactor (large textbooks & page references)**
   - `services/extractor.py`: `extract_text()` returns `[{"page": int, "text": str}]`. PDFs preserve 1-based real page numbers via `pypdf` (skipping empty pages). DOCX and TXT are split into ~3,000-character pseudo-pages via `split_into_pages()`, labelled `section N` (`pageKind: "section"`), while PDFs use `page N` (`pageKind: "page"`).
   - On upload (`routes/materials.py`), each page is chunked independently with `chunk_text()` so no chunk ever spans two pages. Chunks are stored in the `chunks` collection as `{userId, materialId, page, index, text}`. The `materials` document stores metadata, `subject` (defaulting to `title`), a 600-character `preview`, `pageCount`, and `pageKind`, without the full `text`.
   - Extracted-text cap is raised to **1,500,000 characters**. Deleting a material deletes its chunks; `DELETE /api/auth/me` deletes all collections in `COLLECTIONS`.
   - `services/materials_store.py` exposes `get_chunks()`, `get_pages(material_id, from_page, to_page)`, `full_text(material_id, max_chars)`, and `page_label()`. Legacy materials without chunk documents still work by lazily rebuilding pseudo-pages from their stored `text`. Same-page overlapping chunks are merged cleanly without duplicating overlap. `GET /api/materials/<id>` returns `text` capped at **200,000 characters**.

2. **Adaptive learning modes (`beginner`, `exam`, `deep`)**
   - `services/modes.py` defines `MODES = {"beginner", "exam", "deep"}`, `DEFAULT_MODE = "beginner"`, `mode_instructions(mode)`, and `quiz_mode_instructions(mode)`.
   - `PATCH /api/auth/me {learningMode}` persists the student's preferred mode and `public_user()` returns `learningMode` on auth responses.
   - Summary and flashcard results are cached per mode in `material.summaries[mode]` and `material.flashcardSets[mode]`, while `material.summary` and `material.flashcards` retain the first generated version.
   - **Topic immutability:** `material.topics` is written **only once** by the first summary so downstream quizzes, analytics, schedules, and readiness estimates always match consistent topic names.
   - Quizzes apply mode-specific rules: `beginner` prefers MCQ/true-false with hints in explanations; `exam` emphasizes concise exam-style questions including short answers; `deep` emphasizes application questions and more short answers.
   - Frontend provides a segmented 3-button `ModeSelector` in the app header and on the material page, plus `ModeBadge` labels (`Beginner mode`, `Exam mode`, `Deep mode`) on generated content.

3. **Ask your document (BM25 retrieval + grounded tutor)**
   - `services/retrieval.py` implements pure-Python BM25 (`k1=1.5`, `b=0.75`) over a material's chunks with lowercase alphanumeric tokenization and stop-word removal, returning the top 5 chunks plus query-centered snippets.
   - `routes/tutor.py` (`POST /api/tutor/ask`) runs intent shortcuts before BM25:
     - `"Generate questions from page N"` / `"pages M-N"` calls `create_quiz_from_context()` with only those pages' text and returns a `quiz` object openable in `/app/quiz/:quizId`.
     - `"page N"` / `"pages M-N"` (or `"section N"`) loads those pages directly (up to 10 pages).
     - `"chapter N"` scans line-start headings (`Chapter N` / `N. ...`) and loads up to 6 pages from there.
     - `"explain this topic"` / `"simplify"` reuses the previous turn's cited pages.
   - Prompt enforces document-only answers, labels passages `page N` (`[p. N]`) for PDFs or `section N` (`[section N]`) for DOCX/TXT, validates `citationPages` strictly against supplied passages (dropping invented pages), and returns `grounded=false` with no general-knowledge fill-in unless `allowGeneral: true` is passed (in which case the answer must start with `"This is not in your document:"`).
   - The last 6 turns are persisted per conversation in `conversations`, with `GET` and `DELETE` endpoints enforcing ownership.

4. **Exam Readiness Predictor (deterministic estimate)**
   - `services/readiness.py` computes all numbers deterministically with **no AI math**:
     - Materials are grouped by editable `subject` (`PATCH /api/materials/:id {subject}`, defaulting to `title`).
     - `performance` = mean accuracy of the subject's measured topics.
     - `coverage` = topics completed or attempted / total topics in the subject.
     - `revision` = done sessions / planned sessions up to today from the latest schedule (`0` if none).
     - **Readiness formula:** `readiness = round(0.5 * performance + 0.3 * coverage * 100 + 0.2 * revision * 100)`.
     - **Status rule order:** `performance >= 80` → `"Strong"`; `performance < 50` → `"Weak"`; latest two attempts average `>= 10` points above earlier ones → `"Improving"`; otherwise `"Needs revision"`. (Subjects/plans without activity return `"Not enough data yet"`.)
     - **Band labels:** `< 40` → `"Low"`, `40–69` → `"Moderate"`, `>= 70` → `"Good"`, no data → `"Not enough data yet"`.
     - **Time pressure:** `hoursNeeded = 1.0 * uncovered + 1.5 * weak` vs `hoursAvailable = daysRemaining * hoursPerDay` → `"comfortable"` (`hoursAvailable >= 1.2 * hoursNeeded` or `hoursNeeded == 0`), `"tight"` (`hoursAvailable >= hoursNeeded`), or `"insufficient"` (`hoursAvailable < hoursNeeded`).
     - Overall readiness is weighted by topic count across included subjects and always carries the disclaimer: `"Estimated readiness based on your StudyAI activity. It is not a prediction of exam results."`
     - Reuses `build_schedule()` so completed topics receive **only** revision slots.
   - `routes/exam.py` (`POST /api/exam/predict`, `GET /api/exam/latest`) persists plans in `exam_plans` and requests 2–3 plain-language explanation sentences constrained to the exact computed numbers (with deterministic fallback if AI fails).
   - **Limits of the readiness formula:** It reflects only activity recorded inside StudyAI (offline study, class attendance, prior mastery, and exam difficulty are unobserved). Equal weighting of topics ignores syllabus credit weights, the `1h`/`1.5h` study-hour heuristic is approximate, and `"Improving"` requires at least three chronological attempts touching the subject. It is strictly an estimate, never a guarantee of exam results.

5. **Voice Tutor (browser Web Speech API)**
   - Voice flow runs entirely in the browser with no extra backend services or API keys:
     1. User clicks push-to-talk (or types on unsupported browsers such as Firefox) in `/app/voice` (`VoiceTutorPage.jsx`) or clicks the **Mic** button in `/app/tutor` (`TutorPage.jsx`).
     2. `SpeechRecognition` / `webkitSpeechRecognition` captures speech in the chosen language (`en-IN`, `en-US`, `hi-IN`, `te-IN`) with live interim transcript and specific error messages (`not-allowed`, `no-speech`, `network`, `audio-capture`).
     3. Frontend sends `POST /api/tutor/ask` with `style: "spoken"`, reusing `conversationId` for follow-ups.
     4. Backend instructs 2–5 short plain-text sentences (no markdown, lists, tables, or symbols; numbers spelled for speech) and returns sanitized `spokenText`.
     5. `speechSynthesis` reads `spokenText` aloud with **Stop speaking**, speed control (`0.75x`–`1.75x`), language-filtered voice selection, and an optional hands-free toggle that restarts listening after playback ends.
     6. Full text transcript of both sides remains visible for deaf or hard-of-hearing users and noisy environments.

*(Note: The `remediations` collection is reserved in `services/db.py` for the Weak-Topic Coach feature, which is not yet implemented in this repository.)*

## API endpoints added or updated

| Method & Path | Purpose |
| --- | --- |
| `PATCH /api/auth/me` | Update user `learningMode` (`beginner`, `exam`, `deep`) |
| `PATCH /api/materials/:id` | Update editable `subject` on a material |
| `POST /api/materials/:id/summary` | Accepts optional `mode`; caches per mode, keeps `topics` immutable |
| `POST /api/materials/:id/flashcards` | Accepts optional `mode`; caches per mode |
| `POST /api/quiz/generate` | Accepts optional `mode`; applies mode-specific quiz guidance |
| `POST /api/tutor/ask` | Document-grounded Q&A (`style: "spoken"` returns `spokenText`, page-quiz shortcut returns `quiz`) |
| `GET /api/tutor/conversations/:id` | Retrieve a user's stored tutor conversation (last 6 turns) |
| `DELETE /api/tutor/conversations/:id` | Delete a user's stored tutor conversation |
| `POST /api/exam/predict` | Compute and save deterministic exam readiness estimate and plan |
| `GET /api/exam/latest` | Retrieve the user's most recent saved exam readiness plan |

## AI ethics and privacy notes

- AI outputs can omit details, invent facts, generate ambiguous questions, or judge short answers incorrectly. Students are asked to verify generated content against their source materials.
- Tutor prompts restrict answers to supplied passages, cite only validated page/section numbers, and refuse to fill gaps from general knowledge unless the student explicitly enables `allowGeneral`.
- Exam readiness explicitly labels every result as an estimate based on StudyAI activity, never a guarantee of exam results.
- **Voice tutor privacy:** In Chrome and Edge, browser speech recognition (`SpeechRecognition` / `webkitSpeechRecognition`) may send microphone audio to the browser vendor's servers to transcribe it. StudyAI itself receives, stores, and processes **only the resulting text transcript** and never records or stores audio. This disclosure is shown on both `/app/voice` and `/privacy`.
- When students request AI study content, tutoring, or grading, relevant extracted notes and answers are sent to the configured Groq or Vertex AI service.
- Account deletion (`DELETE /api/auth/me`) removes all collections listed in `COLLECTIONS` (`users`, `materials`, `chunks`, `quizzes`, `attempts`, `schedules`, `remediations`, `conversations`, `exam_plans`) and deletes the Firebase Authentication account when Google sign-in is used.
- Passwords are stored as Werkzeug hashes. API access uses signed bearer tokens. The in-memory AI rate limiter is per process, not a deployment-wide quota.

## Test results

The backend pytest suite passes with **43 passed** (`backend/tests/test_api.py`, `backend/tests/test_scheduler.py`, `backend/tests/test_tutor.py`, `backend/tests/test_readiness.py`):

- Storage refactor: PDF real page numbers vs TXT pseudo-pages, non-spanning chunks, metadata-only material storage, 1,500,000-char upload cap, 200,000-char `GET` cap, chunk cleanup on material delete and `DELETE /api/auth/me`, lazy fallback for legacy materials.
- Learning modes: `PATCH /api/auth/me` validation, per-mode caching for summaries and flashcards, `material.topics` immutability across modes (including `force: true`), first-summary/first-deck preservation, quiz mode prompt effects and default user mode.
- Ask your document & Voice backend: BM25 top-5 ranking, page/range shortcuts, chapter heading lookup (6-page cap), invented-citation filtering, `grounded=false` and `allowGeneral=true` prefix, follow-up history & 6-turn cap & delete, `materialId` ownership check, `section N` labels for TXT, page-quiz generation intent, and `style: "spoken"` sanitization (`spokenText`).
- Exam readiness: fixed-input formula verification, completed topics restricted to revision slots, status rule ordering, band edges (`39`/`40`/`69`/`70`), time pressure edges, no-data `"Not enough data yet"`, `PATCH /api/materials/:id` ownership & validation, and `POST /api/exam/predict` / `GET /api/exam/latest` with AI fallback.

Frontend production build passes cleanly via `npm --prefix frontend run build`.

## Not verified

- **Weak-topic Coach (`coach` / `remediations`):** Only the `remediations` collection entry in `services/db.py` exists so far; routes, service logic, and UI are not yet implemented.
- **Live Groq / Vertex AI responses:** All automated backend tests mock AI calls; real prompt adherence (including exact spoken-text style, grounding fidelity, and number preservation in readiness explanations) has not been verified against live models in this test run.
- **Live Firestore deployment of new features:** Changes were made and tested locally against `LocalDB`; the deployed Render backend and Firebase Hosting frontend have not yet been updated or verified against Firestore (including Firestore composite index needs or large-textbook chunk write latency).
- **Browser Web Speech API end-to-end:** `SpeechRecognition` and `speechSynthesis` behavior across Chrome, Edge, Safari, and Firefox (and `hi-IN` / `te-IN` voice availability) requires manual device testing with a microphone.
- **Google sign-in token verification & Firebase Auth deletion:** Still lack dedicated automated tests against Firebase Admin.
- **Accessibility & visual QA:** Manual keyboard-only and screen-reader walkthroughs of `/app/tutor`, `/app/voice`, and `/app/readiness` have not been run.

## Limitations

- PDF extraction reads embedded text only. Scanned documents need OCR, which is not implemented.
- AI-generated summaries, questions, topics, tutor answers, and grading may be inaccurate. Schema and citation-page validation cannot establish factual correctness.
- LocalDB is not suitable for concurrent production traffic; live deployments must use Firestore.
- The in-memory AI rate limiter resets on restart and applies per process.
- Writing many individual chunk documents sequentially to Firestore for a near-1.5M-character textbook may be slow without batched writes.
- Browser speech recognition depends on browser support and OS/vendor voice packs; Firefox lacks `SpeechRecognition` and relies on typed input + `speechSynthesis`.
