# Deploy the StudyAI API to Render

This deploys the Flask API as a Render web service, stores application data in
Firestore, and uses Firebase Hosting for the frontend. Cloud Run remains an
alternative in `DEPLOY_CLOUD_RUN.md`.

## 1. Connect the repository

Push the project to a Git provider supported by Render, making sure local
`.env` files, service-account JSON files, `backend/studyai-local.json`, and
build folders are excluded. In Render, choose **New → Web Service** and connect
the repository.

Set these service values:

| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Runtime | Python 3 |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 8 --timeout 120 'app:create_app()'` |
| Health Check Path | `/api/health` |

The backend includes `.python-version` set to Python 3.11. Render supplies the
`PORT` value. Gunicorn binds to that port on `0.0.0.0`.

## 2. Create a Firebase service identity

Render runs outside Google Cloud, so it cannot use Cloud Run's attached service
identity. Create a dedicated service account in the same project as Firestore
and grant it:

- `roles/datastore.user` for Firestore access.
- `roles/firebaseauth.admin` so account deletion can remove the student's
  Firebase Authentication identity.
- `roles/aiplatform.user` only if you enable Vertex AI.

Create a JSON key for this account, keep the downloaded file outside the repo,
and add it to the Render web service under **Environment → Secret Files** with
the filename `studyai-firebase.json`. Render makes runtime secret files
available under `/etc/secrets/`, so set
`FIREBASE_CREDENTIALS_PATH=/etc/secrets/studyai-firebase.json` below. Never
commit this file or copy it into a container image.

## 3. Set Render environment values

Set these values in the Render service's **Environment** page. Use your actual
Firebase project ID and Firebase Hosting origin:

```text
USE_LOCAL_DB=false
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_CREDENTIALS_PATH=/etc/secrets/studyai-firebase.json
AI_PROVIDER=groq
AI_VERTEX_FALLBACK=false
GROQ_MODEL=openai/gpt-oss-120b
MAX_UPLOAD_MB=10
AI_RATE_LIMIT=60
AI_RATE_WINDOW_SECONDS=3600
CORS_ORIGINS=https://your-firebase-project-id.web.app
```

Add `JWT_SECRET` with a randomly generated value of at least 32 bytes and
`GROQ_API_KEY` as secret environment variables. Do not add them to the repo or
to a `VITE_` frontend variable. `AI_VERTEX_FALLBACK=false` keeps this setup on
Groq only. To enable Vertex AI, grant the service account the Vertex role and
configure `AI_VERTEX_FALLBACK`, `VERTEXAI_PROJECT`, `VERTEXAI_LOCATION`, and
`VERTEXAI_MODEL`; also set `GOOGLE_APPLICATION_CREDENTIALS` to the secret file
path.

Save the environment and deploy the service. Check the service URL at
`https://YOUR_RENDER_SERVICE.onrender.com/api/health`; it should return
`{"status":"ok"}`.

## 4. Deploy the frontend to Firebase Hosting

Follow `../frontend/DEPLOY_FIREBASE_HOSTING.md`. Set `VITE_API_URL` to
`https://YOUR_RENDER_SERVICE.onrender.com/api`, then build and deploy the
frontend. After Firebase Hosting gives you the site URL, set the backend's
`CORS_ORIGINS` to that exact HTTPS origin and redeploy the backend. In Firebase
Console, make sure the Hosting domain is present in Authentication's authorized
domains.

## Render plan notes

Render's free web services spin down after 15 minutes without traffic, and the
first request after spin-down can take about a minute to start. The service
filesystem is ephemeral, so `USE_LOCAL_DB=false` and Firestore are required for
persistent user data. Review the current
[Render service limits](https://render.com/docs/faq) before choosing a plan.
