# StudyAI – AI-Powered Personalized Learning and Assessment Platform

## Project overview

StudyAI is a web-based AI study companion and quiz-generation platform. It helps students turn notes, textbooks, and other study materials into summaries, flashcards, quizzes, personalized study schedules, and performance analytics in one place. The application was developed as a practical college project focused on personalized learning, exam preparation, and intelligent scheduling.

## Problem statement

Students spend significant time turning study materials into summaries, revision notes, flashcards, quizzes, and study schedules. Managing these activities across separate tools makes exam preparation less organized and makes it difficult to identify weak topics. StudyAI addresses this challenge through an AI-powered platform that processes uploaded study materials into structured learning resources, interactive assessments, personalized study schedules, and performance analytics.

## Architecture

```mermaid
flowchart LR
  Student[Student browser] --> React[React 18 and Vite]
  React -->|REST and bearer JWT| Flask[Flask API]
  Flask --> Extractor[PDF, DOCX, TXT extraction]
  Flask --> DB{Database interface}
  DB --> Local[Local JSON or memory]
  DB --> Firestore[Firestore]
  Flask --> AI[Structured AI generation]
  AI --> Groq[Groq]
  AI -. optional provider or fallback .-> Vertex[Vertex AI]
```

The React frontend calls the Flask API through `frontend/src/api.js`. The Flask app configures CORS, authentication, error responses, and route blueprints. Authenticated requests use seven-day JWTs. A shared database interface supports LocalDB for development and Firestore for deployment. Uploaded PDF, DOCX, and TXT files are parsed by the extractor; document chunks are computed when building AI context. Groq generates structured summaries, flashcards, quizzes, and short-answer feedback, with optional Vertex AI selection or fallback. Analytics aggregates quiz attempts, and the scheduler allocates study time based on topic accuracy.

## Functional requirements

- Register and sign in with email and password or Google; retrieve the current user and delete account data.
- Upload PDF, DOCX, and TXT materials with file checks, text extraction, and per-user ownership controls.
- Generate and cache summaries and flashcards, with explicit forced regeneration.
- Generate multiple-choice, true/false, and short-answer quizzes; keep answer keys private, grade submissions, and save attempts.
- Show score trends, average performance, topic accuracy, and learning gaps.
- Generate exam-date study schedules weighted toward weaker topics, with revision days and completion tracking.
- Provide responsive, keyboard-accessible study pages, loading and error states, privacy information, and account controls.
- Support local development and optional live deployment with Render or Cloud Run, Firestore, and Firebase Hosting.

## Objectives and targeted skills

### 1. Analyse requirements and design an AI-powered learning architecture

Analyse student learning requirements and design the architecture of an AI-powered study companion. Understand how the React frontend, Flask backend, Firestore, and Groq AI service work together. Identify functional requirements for material processing, summarisation, flashcards, quizzes, scheduling, and analytics.

**Targeted skills:** AI Solution Design, Generative AI, Large Language Models (LLMs), Problem Solving.

**How the objective is met:** The architecture defines the frontend-to-API flow, JWT-protected endpoints, database interface, document extraction, AI provider boundary, scheduling, and analytics. The about page and architecture diagram explain the main components.

**Mapped files:** `docs/REPORT.md`, `frontend/src/AboutPage.jsx`, `frontend/src/api.js`, `backend/app.py`, `backend/config.py`, `backend/services/db.py`, `backend/services/groq_service.py`.

### 2. Develop AI-based study material processing and content generation

Process uploaded educational documents and integrate large language models to generate structured summaries and interactive flashcards. Apply document extraction, prompt construction, API integration, and structured AI response handling.

**Targeted skills:** Prompt Engineering, Natural Language Processing (NLP), Critical Thinking.

**How the objective is met:** Uploads are validated and extracted from PDF, DOCX, or TXT. The backend builds context from document text, prompts the configured model for structured JSON, validates generated content, and caches summaries and flashcards. Students are told to check AI-generated content against their source.

**Mapped files:** `backend/services/extractor.py`, `backend/services/groq_service.py`, `backend/routes/materials.py`, `frontend/src/StudyPages.jsx`, `frontend/src/styles.css`.

### 3. Design and implement intelligent quiz and assessment functionality

Generate different quiz formats, evaluate student answers, calculate scores, and identify weak topics. Use assessment results to support continuous learning improvement.

**Targeted skills:** Python Programming, Google Cloud Platform (GCP), Vertex AI, Cloud Computing, Machine Learning.

**How the objective is met:** Quiz generation validates question types and answer options, keeps answer keys out of client responses, grades objective answers, and uses AI-assisted short-answer grading with a keyword fallback. Attempts are stored and used to calculate topic accuracy. Groq is the primary AI provider; Vertex AI is an optional provider or fallback. Firestore and both Render and Cloud Run are documented deployment options.

**Mapped files:** `backend/routes/quiz.py`, `backend/services/groq_service.py`, `backend/services/analytics.py`, `backend/routes/analytics.py`, `frontend/src/QuizPages.jsx`, `backend/DEPLOY_CLOUD_RUN.md`.

### 4. Develop personalized study scheduling and learning analytics

Build adaptive study plans using uploaded materials, quiz performance, weak topics, and exam dates. Visualize progress, score trends, average performance, and learning gaps.

**Targeted skills:** AI Ethics and Governance, Critical Thinking, Generative AI.

**How the objective is met:** The scheduler weights topics by measured accuracy, distributes study slots, prioritizes weak topics during revision, and tracks completed sessions. Analytics summarizes attempts and topic accuracy, while the frontend charts score trends and marks learning gaps with text as well as color.

**Mapped files:** `backend/services/scheduler.py`, `backend/services/analytics.py`, `backend/routes/schedule.py`, `backend/routes/analytics.py`, `frontend/src/DataPages.jsx`.

### 5. Integrate, test, and deploy a full-stack AI learning application

Integrate the frontend, backend, AI services, and cloud storage. Test functionality and API communication, handle errors, configure environment variables, and support deployment through local services and optional ngrok tunnels.

**Targeted skills:** Communication, Business Acumen, Problem Solving.

**How the objective is met:** The React app communicates with Flask through a shared API module; the backend separates routes, services, and storage; provider errors have fallbacks and user-facing messages. Pytest coverage exercises core API behavior. Local run, ngrok, Render, Cloud Run, Firestore, Firebase Authentication, and Firebase Hosting instructions document integration and deployment paths.

**Mapped files:** `frontend/src/api.js`, `frontend/src/AuthContext.jsx`, `frontend/src/firebaseAuth.js`, `backend/app.py`, `backend/routes/`, `backend/services/`, `backend/tests/`, `backend/Dockerfile`, `backend/DEPLOY_RENDER.md`, `backend/DEPLOY_CLOUD_RUN.md`, `frontend/firebase.json`, `frontend/DEPLOY_FIREBASE_HOSTING.md`, `backend/README.md`, `frontend/README.md`.

## AI ethics and privacy notes

- AI outputs can omit details, invent facts, generate ambiguous questions, or judge short answers incorrectly. Students are asked to verify generated content against their source materials.
- Prompts ask the model to use only supplied material, but this does not guarantee factual accuracy or curricular alignment.
- When students request AI study content or grading, relevant extracted notes and answers are sent to the configured Groq or Vertex AI service. Operators should review each provider's current data-handling terms before using sensitive or regulated material.
- StudyAI stores account identity, extracted note text, generated study aids, quiz attempts, analytics data, and schedules. It does not retain the uploaded binary file after parsing. Account deletion removes the user's application records and associated Firebase Authentication account when Google sign-in is used.
- Passwords are stored as Werkzeug hashes. API access uses signed bearer tokens. The Cloud Run option uses an attached service identity; the Render option uses a service-account key stored as a Render secret file and kept out of source control and the application image.
- The in-memory AI rate limiter is per process and is a basic abuse control, not a deployment-wide quota or billing limit.

## Test results

The backend test suite was run on the current project tree with **23 passed**.

The existing suite covers authentication, upload validation and ownership, Unicode filenames and extracted-text size limits, JSON retry behavior, quiz validation and grading, provider-failure and rate-limit grading fallbacks, analytics, scheduler weights and revision days, past exam dates, and per-user AI rate limiting. Google sign-in ID-token verification and Firebase Auth account deletion do not yet have dedicated automated tests. AI calls are mocked; the suite does not contact live Groq or Vertex AI services.

## Limitations

- PDF extraction reads embedded text only. Scanned documents need OCR, which is not implemented.
- AI-generated summaries, questions, topics, and grading may be inaccurate. Schema validation cannot establish factual correctness.
- LocalDB is not suitable for concurrent production traffic. A live deployment should use Firestore.
- The in-memory AI limit resets on restart and applies separately to each backend process. A shared store is needed for a deployment-wide limit.
- On Render's free web-service plan, an idle service can spin down and the first following request can be delayed. Render's local filesystem is ephemeral, so production data must remain in Firestore rather than LocalDB.
- Vertex AI fallback needs a supported model, project access, and valid credentials. Provider availability, quotas, pricing, and model lifecycle can change.
- Firestore stores extracted text and generated content without an application-level retention policy or per-document encryption controls. Operators should configure access, backup, retention, and monitoring for their needs.
