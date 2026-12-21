# Deploy the StudyAI API to Cloud Run

The API container uses Gunicorn, Firestore through the Cloud Run service identity, and optional Gemini on Vertex AI. Keep the Cloud Run service, Firestore database, runtime service account, and Vertex AI calls in the same Google Cloud project.

## 1. Choose a project and enable services

Install and authenticate the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), then set your project and deployment region:

```bash
export PROJECT_ID="your-project-id"
export REGION="us-central1"
export FIRESTORE_LOCATION="nam5"
gcloud auth login
gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com firestore.googleapis.com aiplatform.googleapis.com secretmanager.googleapis.com identitytoolkit.googleapis.com --project="$PROJECT_ID"
```

Create a Firestore Native database in this same project if one does not already exist. Choose a database location that works for your users and data residency needs:

```bash
gcloud firestore databases create --database="(default)" --location="$FIRESTORE_LOCATION" --type=firestore-native --project="$PROJECT_ID"
```

If the default database already exists, keep using it; do not create a second database with the same ID.

## 2. Create the runtime identity

The Firebase Admin SDK uses Application Default Credentials in Cloud Run. Do not upload a service-account key to the container. Create a dedicated runtime service account and grant only the roles the service needs:

```bash
export RUNTIME_SA="studyai-api@$PROJECT_ID.iam.gserviceaccount.com"
gcloud iam service-accounts create studyai-api --project="$PROJECT_ID"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$RUNTIME_SA" --role="roles/datastore.user"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$RUNTIME_SA" --role="roles/aiplatform.user"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$RUNTIME_SA" --role="roles/firebaseauth.admin"
```

`roles/datastore.user` grants the API data access to Firestore. `roles/firebaseauth.admin` lets the API delete a Firebase Authentication user when the student deletes their StudyAI data. `roles/aiplatform.user` is needed when Vertex AI is enabled. Skip the Vertex role if the service will use Groq only.

## 3. Store secrets

Set a random JWT signing secret of at least 32 bytes. For Groq use, create
Secret Manager secrets and grant the runtime identity access. Enter secret
values at the prompts so they are not written into shell history:

```bash
read -rsp "JWT secret: " JWT_SECRET; printf '\n'
printf '%s' "$JWT_SECRET" | gcloud secrets create studyai-jwt-secret --data-file=- --project="$PROJECT_ID"
unset JWT_SECRET
read -rsp "Groq API key: " GROQ_API_KEY; printf '\n'
printf '%s' "$GROQ_API_KEY" | gcloud secrets create studyai-groq-api-key --data-file=- --project="$PROJECT_ID"
unset GROQ_API_KEY
gcloud secrets add-iam-policy-binding studyai-jwt-secret --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor --project="$PROJECT_ID"
gcloud secrets add-iam-policy-binding studyai-groq-api-key --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor --project="$PROJECT_ID"
```

For an existing secret, add a new version with `gcloud secrets versions add SECRET_NAME --data-file=FILE`. Keep any temporary secret file outside the repository and remove it after use.

## 4. Build and deploy

Run from the `backend` directory so the Docker build context contains the API files and excludes local credentials through `.dockerignore`. Create an Artifact Registry repository once, then submit the Docker build:

```bash
gcloud artifacts repositories create studyai \
  --repository-format=docker \
  --location="$REGION" \
  --project="$PROJECT_ID"

export IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/studyai/api:latest"
gcloud builds submit --tag "$IMAGE" --project="$PROJECT_ID"

gcloud run deploy studyai-api \
  --image "$IMAGE" \
  --region "$REGION" \
  --project "$PROJECT_ID" \
  --service-account "$RUNTIME_SA" \
  --allow-unauthenticated \
  --port 8080 \
  --memory 1Gi \
  --timeout 300 \
  --set-env-vars "AI_PROVIDER=groq,AI_VERTEX_FALLBACK=true,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,FIREBASE_PROJECT_ID=$PROJECT_ID,VERTEXAI_PROJECT=$PROJECT_ID,VERTEXAI_LOCATION=global,VERTEXAI_MODEL=gemini-3.8-flash,MAX_UPLOAD_MB=10" \
  --set-secrets "JWT_SECRET=studyai-jwt-secret:latest,GROQ_API_KEY=studyai-groq-api-key:latest"
```

Cloud Run's public invoker setting allows the browser to reach the API; application routes still require StudyAI bearer tokens. Keep `/api/health` public for health checks. If your project policy requires authenticated Cloud Run invocations, configure an authenticated gateway or proxy and update the frontend accordingly.

For Vertex-only operation, first run `python backend/scripts/list_vertex_models.py` with `VERTEXAI_PROJECT` and `VERTEXAI_LOCATION` set, then paste one printed model name into `VERTEXAI_MODEL`. Change `AI_PROVIDER=vertex` and omit the `GROQ_API_KEY` secret binding. For Groq with Vertex fallback, keep `AI_PROVIDER=groq`, `AI_VERTEX_FALLBACK=true`, set up both credentials, and grant the runtime identity Vertex AI access. Vertex calls use the Cloud Run identity and require no downloaded Firebase or Google service-account JSON.

## 5. Verify the service

Copy the Cloud Run service URL from the deployment output and check its health endpoint:

```bash
curl "https://YOUR_CLOUD_RUN_URL/api/health"
```

The API should respond with `{"status":"ok"}`. For browser access, set the frontend's `VITE_API_URL` to `https://YOUR_CLOUD_RUN_URL/api` and configure `CORS_ORIGINS` to the frontend origin. Deploy the frontend separately; do not place frontend origins in the API URL.

## 6. Deploy the frontend and configure CORS

Deploy the frontend to Firebase Hosting in the same project by following
[frontend/DEPLOY_FIREBASE_HOSTING.md](../frontend/DEPLOY_FIREBASE_HOSTING.md).
After Firebase Hosting prints the site URL, allow that exact origin on the API:

```bash
gcloud run services update studyai-api \
  --region "$REGION" \
  --project "$PROJECT_ID" \
  --update-env-vars "CORS_ORIGINS=https://$PROJECT_ID.web.app"
```

If you use a custom frontend domain, include its HTTPS origin in
`CORS_ORIGINS` as well. Rebuild the frontend with the Cloud Run API URL whenever
the API URL changes; Vite embeds it in the static build.

## Operational notes

- Firestore persistence is required; the application has no runtime local-database mode.
- The 60-per-hour AI limiter is in memory per process. It resets on instance restart and is not a global quota across Cloud Run instances. Use a shared store for a strict deployment-wide limit.
- Secret Manager values are exposed to the container as environment variables by Cloud Run. Rotate secrets through Secret Manager and deploy/restart revisions as required by your policy.

## Google Cloud references

- [Deploy container images to Cloud Run](https://cloud.google.com/run/docs/deploying)
- [Cloud Run secrets](https://cloud.google.com/run/docs/configuring/services/secrets)
- [Firestore IAM](https://firebase.google.com/docs/firestore/security/iam)
- [Google Gen AI SDK for Vertex AI](https://cloud.google.com/vertex-ai/generative-ai/docs/sdks/overview)
- [Gemini model versions and lifecycle](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/model-versions)
