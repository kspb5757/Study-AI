# StudyAI

StudyAI is an AI study companion with a React frontend (Vite) and a Flask API. It supports chunked PDF/DOCX/TXT notes, learning modes (`beginner`, `exam`, `deep`), document-grounded tutoring with BM25 retrieval, deterministic exam readiness estimates, browser Web Speech voice tutoring, adaptive schedules, and quiz analytics.

Its Bayesian learner model is a simple statistical model for estimating topic mastery, not deep learning.

## Quick start (local)

- **Backend:** see [backend/README.md](backend/README.md) (`python app.py` on `http://localhost:5000`).
- **Frontend:** `cd frontend`, `npm install`, `npm run dev` (on `http://localhost:5173`).
- **Tests:** `& ".\backend\.venv\Scripts\pytest.exe" backend\tests -v`
- **Smoke test:** `.\scripts\smoke_test.ps1 -BaseUrl "http://localhost:5000/api"`

## API endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | No | Health check (`{"status":"ok"}`) |
| `POST /api/auth/register` | No | Create account and issue bearer JWT |
| `POST /api/auth/login` | No | Sign in with email and password |
| `POST /api/auth/google` | No | Verify Firebase ID token and sign in |
| `GET /api/auth/me` | Yes | Return current user including `learningMode` |
| `PATCH /api/auth/me` | Yes | Update `learningMode` (`beginner`, `exam`, `deep`) |
| `DELETE /api/auth/me` | Yes | Delete user and all associated collections (incl. `chunks`, `conversations`, `exam_plans`, `remediations`) |
| `GET /api/materials` | Yes | List user's materials (includes `subject`) |
| `POST /api/materials/upload` | Yes | Upload PDF/DOCX/TXT (up to 1.5M extracted chars); stores chunks per page |
| `GET /api/materials/:id` | Yes | Fetch material metadata, reconstructed `text` (capped at 200k), `summary`/`summaries`, `flashcards`/`flashcardSets` |
| `PATCH /api/materials/:id` | Yes | Update editable `subject` on a material |
| `DELETE /api/materials/:id` | Yes | Delete material and its chunks |
| `POST /api/materials/:id/summary` | Yes | Generate/return cached summary for optional `mode` (topics set once) |
| `POST /api/materials/:id/flashcards` | Yes | Generate/return cached flashcards for optional `mode` |
| `POST /api/quiz/generate` | Yes | Generate quiz with optional `mode` (`beginner`, `exam`, `deep`) |
| `GET /api/quiz/:id` | Yes | Fetch quiz without answer keys |
| `POST /api/quiz/:id/submit` | Yes | Submit and grade quiz attempt |
| `GET /api/quiz/attempts` | Yes | List user's quiz attempts |
| `GET /api/analytics` | Yes | Score trends, topic accuracy, and weak topics |
| `GET /api/intelligence/overview` | Yes | Topic mastery, status, trends, and behaviour summary |
| `POST /api/intelligence/remediate` | Yes | Create a grounded explanation and five-question remediation quiz |
| `GET /api/intelligence/remediations` | Yes | List the current user's remediation records |
| `GET /api/intelligence/remediations/:id` | Yes | Retrieve one owned remediation record |
| `POST /api/schedule/generate` | Yes | Generate adaptive study schedule |
| `GET /api/schedule` | Yes | Return latest saved schedule |
| `POST /api/schedule/:id/toggle` | Yes | Toggle a scheduled session's `done` flag |
| `POST /api/tutor/ask` | Yes | Document-grounded Q&A (`{materialId, question, mode?, conversationId?, style?, allowGeneral?}`); `style:"spoken"` returns `spokenText` |
| `GET /api/tutor/conversations/:id` | Yes | Get saved tutor conversation (last 6 turns) |
| `DELETE /api/tutor/conversations/:id` | Yes | Delete saved tutor conversation |
| `POST /api/exam/predict` | Yes | Compute deterministic exam readiness estimate and personalised plan; save to `exam_plans` |
| `GET /api/exam/latest` | Yes | Retrieve latest saved exam readiness plan |

*(Note: Weak-topic Coach routes are not yet implemented; the `remediations` collection is reserved in `backend/services/db.py`.)*

## Before you share this project

1. Rotate the Groq, JWT, Firebase, and any other credentials used locally.
2. Remove any local credentials or exported data files before sharing.
3. Run `scripts/package.ps1` to create and verify a shareable ZIP archive.
4. Check the printed archive entry list and size; confirm no local secrets, credentials, databases, or generated dependencies are present.

## Deployment

- Deploy the Flask API to Render with Firestore using [backend/DEPLOY_RENDER.md](backend/DEPLOY_RENDER.md).
- Deploy the Vite frontend to Firebase Hosting using [frontend/DEPLOY_FIREBASE_HOSTING.md](frontend/DEPLOY_FIREBASE_HOSTING.md).
- Cloud Run remains an alternative backend deployment in [backend/DEPLOY_CLOUD_RUN.md](backend/DEPLOY_CLOUD_RUN.md).
