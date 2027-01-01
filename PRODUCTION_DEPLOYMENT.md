# Production Deployment & Readiness Guide

This guide documents deployment readiness for **AASHA-SM MPSC / UPSC Study Hub** (React + Vite frontend, Express + Firebase Admin SDK backend, Cloud Firestore database, Firebase Authentication). It does not deploy the application automatically.

## Architecture

- **Frontend:** Static bundle (`frontend/dist`) connecting to Firebase Authentication and `/api/v1/*`.
- **Backend:** Express API (`backend/src/server.js`) verifying Firebase ID tokens (`Authorization: Bearer`) for students and HttpOnly CSRF-protected sessions for admins, reading/writing Cloud Firestore via `firebase-admin`.
- **Database & Auth:** Firebase Project `mpsc-upsc-studyhub` (Firebase Authentication + Cloud Firestore).
- **Documents:** PDF files are validated for MIME type and `%PDF-` signature (max 25 MB) and stored on a persistent private volume (`DOCUMENT_STORAGE_DIR`), while metadata and SHA-256 digests live in Cloud Firestore (`documents` collection).

## Build & Pre-Flight Checks

```sh
npm ci
npm test --workspace backend
npm run build
```

Configure static hosting to serve `index.html` for all SPA routes (`/login`, `/register`, `/profile`, `/practice/*`, `/admin`, etc.).

## Environment Variables

### Backend (`backend/.env` / Host Secret Manager)

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Assigned API port (default `5001` locally) |
| `CLIENT_ORIGIN` | Exact HTTPS frontend origin (e.g., `https://study.example.com`) |
| `DOCUMENT_STORAGE_DIR` | Absolute path to persistent private storage volume (outside web root) |
| `TRUST_PROXY_HOPS` | Number of trusted reverse-proxy hops (`0`-`5`) |
| `FIREBASE_PROJECT_ID` | `mpsc-upsc-studyhub` |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to Firebase service account JSON on host (or ADC identity) |
| `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Alternative inline service-account credentials in secret manager |

Never expose service-account credentials in `frontend/` or commit `.env` files.

### Frontend (`frontend/.env`)

- `VITE_API_BASE_URL` (`/api/v1` for same-origin reverse proxy, or `https://api.example.com/api/v1`)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`

## Firebase Console & Security Rules Setup

1. Deploy `firestore.rules` and `firestore.indexes.json` to Firebase Project `mpsc-upsc-studyhub`:
   ```sh
   firebase deploy --only firestore:rules,firestore:indexes
   ```
2. In Firebase Console -> **Authentication -> Sign-in method**, enable **Email/Password**.
3. In Firebase Console -> **Authentication -> Settings -> Authorized domains**, add your local (`127.0.0.1`, `localhost`) and production frontend domains.
4. Create the initial CMS administrator account via CLI (requires Firebase Admin credentials):
   ```sh
   npm run admin:create --workspace backend
   ```
5. Use `/api/v1/health` as the host readiness check (`200` when Firebase Admin SDK is configured).
