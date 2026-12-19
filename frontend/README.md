# StudyAI frontend

## Run locally

From the `frontend` directory:

```sh
npm install
npm run dev
```

Mock API responses are enabled by default when `VITE_USE_MOCK=true`.
Mock requests wait 400 ms before returning.

## Connect to the real API

Create `frontend/.env.local` and set:

```dotenv
VITE_USE_MOCK=false
VITE_API_URL=http://localhost:5000/api
```

Replace the URL with the backend API base URL when it runs elsewhere. Restart
the Vite server after changing environment values. Requests include the saved
bearer token in the `Authorization` header.

For real API requests, `VITE_USE_MOCK=false` must be set in
`frontend/.env.local`. This file is local-only and should not be included when
sharing the project.

## Google sign-in

Enable **Google** under **Authentication → Sign-in method** in Firebase
Console, add a Firebase Web app, and copy its public web configuration into
`frontend/.env.local`:

```dotenv
VITE_FIREBASE_API_KEY=your-firebase-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-firebase-web-app-id
```

The Google button appears when these values are set and mock mode is off. The
Firebase web API key and app config are public client configuration; never put
Groq keys, JWT secrets, or service-account credentials in a `VITE_` variable.
The Flask backend verifies the Firebase ID token and returns a StudyAI session
token. For local backend verification, configure Firebase Admin credentials as
described in `backend/README.md`.
