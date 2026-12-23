# StudyAI: AI-Powered Personalized Learning and Assessment Platform

StudyAI is a web-based study companion. Upload your notes or textbooks and it turns them into summaries, flashcards, quizzes, study plans and a tutor that answers from your own documents.

## Problem

Students spend a lot of time making revision notes, flashcards, quizzes and timetables, often across separate tools. That makes it hard to stay organised and to spot weak topics. StudyAI brings these steps into one place.

## Features

- **Document upload:** PDF, DOCX and TXT, with page or section references.
- **OCR:** reads scanned PDF pages using a vision model, with progress status and retry.
- **Summaries and flashcards:** generated from your material and cached.
- **Learning modes:** Beginner, Exam and Deep change how content is written.
- **Quizzes:** multiple choice, true/false and short answer, with attempt history.
- **Ask your document:** a tutor that answers from your material and cites pages.
- **Voice tutor:** speak your question and hear the answer (English, Hindi, Telugu).
- **Coach:** topic mastery, plus an explanation and a practice quiz for weak topics.
- **Study schedule:** gives more time to weaker topics.
- **Exam readiness:** an estimate calculated from your activity.
- **Analytics:** score trends, topic accuracy and weak topics.
- **Accounts:** email or Google sign-in, and account deletion with your data.

## Workflow

```text
Sign in
   |
Upload PDF / DOCX / TXT
   |
Text readable?
   |-- Yes --> Extract text
   |-- No  --> OCR (scanned pages)
   |
Split into chunks and store
   |
   |--> Summaries and flashcards
   |--> Text and voice tutor
   |--> Quizzes
           |
        Analytics and topic mastery
           |
        Coach, study schedule, exam readiness
```

## Architecture

```text
Browser (React + Vite)
   |-- Web Speech API     (voice input and output)
   |-- Firebase Auth      (Google sign-in)
   |
   |  REST API + JWT
   v
Flask API
   |-- Cloud Firestore        (database)
   |-- Private file storage   (scanned documents)
   |-- Groq                   (AI, default)
   |-- Vertex AI              (optional fallback)

OCR worker (separate process)
   |-- Cloud Firestore
   |-- Private file storage
   |-- AI vision model
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, React Router, Recharts, Framer Motion, Lucide icons, PDF.js |
| Backend | Python 3.11, Flask, Flask-CORS, Gunicorn |
| AI | Groq (default), Google Vertex AI (optional or fallback) |
| Documents | pypdf, python-docx, PyMuPDF, Pillow |
| Search | BM25 written in pure Python |
| Database | Cloud Firestore |
| Authentication | Firebase Authentication, JWT |
| Voice | Browser Web Speech API |
| Testing | pytest |
| Deployment | Firebase Hosting (frontend), Render or Cloud Run (backend), Docker |

## How it works

- **Grounded answers:** BM25 picks the most relevant chunks of your document, and the AI answers from those passages with page citations.
- **Topic mastery:** a simple Bayesian estimate in which recent attempts count more (14-day half-life).
- **Exam readiness:** `50% performance + 30% topic coverage + 20% revision`. It is an estimate, not a prediction of exam results.

## Project structure

```
Study-AI/
├── backend/
│   ├── app.py          # Flask entry point
│   ├── config.py       # Environment settings
│   ├── worker.py       # Background OCR worker
│   ├── routes/         # API endpoints
│   ├── services/       # AI, OCR, retrieval, scheduling, database
│   └── tests/
├── frontend/
│   └── src/            # Pages, components, styles
├── docs/REPORT.md      # Project report
└── scripts/            # Packaging and smoke test
```

## Getting started

You need Python 3.11+, Node.js 22+, a Firebase project (Firestore and Authentication) and a Groq API key.

### 1. Clone

```bash
git clone https://github.com/kspb5757/Study-AI.git
cd Study-AI
```

### 2. Backend (Windows PowerShell)

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env`. Replace every `<...>` placeholder you use, and delete the lines you don't need. The main settings are:

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Groq API key |
| `GROQ_MODEL` | Text model |
| `OCR_MODEL` | Vision model for scanned pages |
| `JWT_SECRET` | Random secret, at least 32 characters |
| `FIREBASE_PROJECT_ID` | Your Firebase project ID |
| `FIREBASE_CREDENTIALS_PATH` | Path to your service account JSON file |

```powershell
python app.py
```

The API runs at `http://localhost:5000`. For background OCR jobs, run `python worker.py` in a second terminal.

### 3. Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Set `VITE_USE_MOCK=false`, `VITE_API_URL=http://localhost:5000/api` and your `VITE_FIREBASE_*` values in `frontend/.env`. Then open `http://localhost:5173`.

## API overview

| Route | Purpose |
| --- | --- |
| `/api/auth` | Register, login, Google sign-in, profile |
| `/api/materials` | Upload, OCR, summaries, flashcards |
| `/api/quiz` | Generate, submit, history |
| `/api/tutor` | Questions and conversations |
| `/api/intelligence` | Mastery and remediation |
| `/api/schedule` | Study schedule |
| `/api/exam` | Exam readiness |
| `/api/analytics` | Performance data |
| `/api/health` | Health check |

## Tests

```powershell
cd backend
pytest
```

## Deployment

- [Backend on Render](backend/DEPLOY_RENDER.md)
- [Backend on Cloud Run](backend/DEPLOY_CLOUD_RUN.md)
- [Frontend on Firebase Hosting](frontend/DEPLOY_FIREBASE_HOSTING.md)

## Author

Keentgara Sasi Praneeth Bhushan, B.Tech Data Science
