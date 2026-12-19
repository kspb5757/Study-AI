# Deploy the StudyAI frontend to Firebase Hosting

This guide deploys the Vite app as a static site. Deploy the Flask API first
(for example, to Render); its URL is embedded into the frontend at build time.

## Build the frontend for production

From the `frontend` directory, create `.env.production.local` with the deployed
backend API URL:

```dotenv
VITE_USE_MOCK=false
VITE_API_URL=https://YOUR_BACKEND_SERVICE_URL/api
VITE_FIREBASE_API_KEY=your-firebase-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-firebase-web-app-id
```

Then install dependencies and build the static site:

```bash
npm ci
npm run build
```

The production environment file is local-only and must not be committed. The
API URL and Firebase web app config are public client configuration. Never put
Groq keys, JWT secrets, or service-account credentials in a `VITE_` variable
because Vite includes those values in browser assets.

## Deploy to Firebase Hosting

Use the same Google Cloud/Firebase project as the API and Firestore. Install
the Firebase CLI, sign in, and deploy from `frontend`:

```bash
npm install --global firebase-tools
firebase login
firebase deploy --only hosting --project YOUR_PROJECT_ID
```

The included `firebase.json` serves `dist` and rewrites app routes to
`index.html`, so refreshing paths such as `/app/dashboard` works. Firebase
prints the Hosting URL after deployment, usually
`https://YOUR_PROJECT_ID.web.app`.

In Firebase Console, open **Authentication → Settings → Authorized domains**
and make sure the Hosting domain is listed. Add it if it is missing.

## Allow the hosted frontend to call the API

Set the backend's `CORS_ORIGINS` value to the exact Hosting origin. For Render,
set `CORS_ORIGINS=https://YOUR_PROJECT_ID.web.app` in the service environment
and redeploy. For Cloud Run, use the update command in
`backend/DEPLOY_CLOUD_RUN.md`.

For a custom domain, include its HTTPS origin too, separated by a comma. Then
rebuild and redeploy the frontend whenever `VITE_API_URL` changes.
