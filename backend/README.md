# StudyAI backend

StudyAI's Flask API requires Python 3.11 or newer and uses Firestore for persistence.

## Set up and run locally

From the `backend` directory:

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python app.py
```

The API runs at `http://localhost:5000`; check `http://localhost:5000/api/health`. Set a private `JWT_SECRET` and Firebase/Google credentials in `.env` before starting the API.

Firestore index requirements: the application currently uses only single-field equality filters, so no composite indexes are required. If a future query combines filters or adds ordering, create the composite index suggested by the Firestore error before deploying.

## Configure Groq

1. Create or sign in to an account at [console.groq.com](https://console.groq.com/).
2. Open the API keys page in the console and create a key.
3. Put the key in `GROQ_API_KEY` in `backend/.env`. Keep the key private; do not commit `.env`.
4. Optionally set `GROQ_MODEL`. The default is `openai/gpt-oss-120b`.

AI requests are limited to 60 per user per rolling hour by default. Adjust `AI_RATE_LIMIT` and `AI_RATE_WINDOW_SECONDS` for local development if needed.

## Use Vertex AI locally

Install and authenticate the Google Cloud CLI, enable Vertex AI in your project, and use Application Default Credentials (`gcloud auth application-default login`). Set `AI_PROVIDER=vertex`, `VERTEXAI_PROJECT`, `VERTEXAI_LOCATION`, and `VERTEXAI_MODEL` in `.env`. The default model is `gemini-3.8-flash`. With `AI_PROVIDER=groq`, setting a Vertex project enables Vertex fallback when Groq fails; `AI_VERTEX_FALLBACK=false` disables that fallback.

## Configure Firebase Firestore

1. In the [Firebase console](https://console.firebase.google.com/), create or select a project and enable Firestore.
2. Open **Project settings → Service accounts** and generate a new private key.
3. Save the downloaded JSON outside source control, for example as `backend/credentials/studyai-firebase.json`. The repository `.gitignore` excludes Firebase and service-account JSON files and the credentials directory.
4. In `backend/.env`, set:

   ```dotenv
   FIREBASE_CREDENTIALS_PATH=./credentials/studyai-firebase.json
   ```

The path is resolved relative to the backend process working directory. Treat the JSON key as a secret and revoke it in Firebase if it is exposed.

## Enable Google sign-in

1. In Firebase Console, open **Authentication → Sign-in method**, enable
   **Google**, choose a support email, and save.
2. Add a Firebase **Web app** from Project settings and copy its web config.
3. For local backend verification, either authenticate Application Default
   Credentials with `gcloud auth application-default login`, or set
   `FIREBASE_CREDENTIALS_PATH` to a private service-account JSON file. Set
   `FIREBASE_PROJECT_ID` to the same project ID. Never commit the JSON key.

The frontend sends its Firebase ID token to `POST /api/auth/google`. The API
verifies it with Firebase Admin and then issues the regular StudyAI session
token. Google-authenticated accounts are also removed from Firebase Auth when
the student deletes their StudyAI data. On Cloud Run, use the runtime service
account described in the deployment guide; do not upload a service-account key.

## Run the frontend

In a second terminal, from `frontend`:

```powershell
npm install
npm run dev
```

The Vite development server normally uses `http://localhost:5173`. To use the real API, set `VITE_USE_MOCK=false` and `VITE_API_URL=http://localhost:5000/api` in the frontend environment, then restart Vite. The backend allows `http://localhost:5173` by default.

## Run both apps through ngrok

This exposes the local development servers over HTTPS. Keep credentials and test data private when using public tunnels.

1. Start Flask on port `5000` and Vite on port `5173` as above.
2. In two additional terminals, start one tunnel for each server:

   ```powershell
   ngrok http 5000
   ngrok http 5173
   ```

3. Copy the public HTTPS URL for the backend tunnel and set the frontend environment (for example `frontend/.env.local`):

   ```dotenv
   VITE_USE_MOCK=false
   VITE_API_URL=https://your-backend-tunnel.ngrok-free.app/api
   ```

4. Set `CORS_ORIGINS` in `backend/.env` to the public HTTPS **frontend** origin (no path), for example:

   ```dotenv
   CORS_ORIGINS=https://your-frontend-tunnel.ngrok-free.app
   ```

5. Restart both Vite and Flask so they read the updated environment, then open the frontend tunnel URL. If ngrok assigns different URLs later, update both settings.

## Run tests

From the `backend` directory, install requirements and run:

```powershell
python -m pip install -r requirements.txt
pytest
```

## Package the project as a zip

From the repository root, run:

```powershell
.\scripts\package.ps1
```

This creates `StudyAI-package.zip` and excludes `.venv`, `node_modules`, `dist`, `__pycache__`, `.git`, and local secret files. Use `-OutputPath` to choose another name or `-Force` to replace an existing archive.

## Deploy to Cloud Run

See [DEPLOY_CLOUD_RUN.md](DEPLOY_CLOUD_RUN.md) for the Docker/Gunicorn deployment, Firestore runtime identity, Secret Manager configuration, and optional Vertex AI setup.

## Deploy to Render

See [DEPLOY_RENDER.md](DEPLOY_RENDER.md) for the Flask API deployment on Render, Firestore credentials through a Render secret file, and Firebase Hosting frontend configuration. Render is the documented default for a simpler split-host deployment; Cloud Run remains available when you prefer a GCP-native runtime identity.
