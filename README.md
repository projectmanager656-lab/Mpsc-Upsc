# AASHA-SM MPSC / UPSC Free Study Hub

Student portal and content desk powered by React + Vite, Express.js, Firebase Authentication, Firebase Admin SDK, and Cloud Firestore.
This independent portal is not affiliated with MPSC or UPSC.

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- Firebase Project (`mpsc-upsc-studyhub`) with Firebase Authentication and Cloud Firestore enabled

## Install & Configure

From `Mpsc_Upsc_Development`:

```sh
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

- Set Firebase Web SDK public keys (`VITE_FIREBASE_*`) in `frontend/.env`.
- Set Firebase Admin SDK service-account credentials (`GOOGLE_APPLICATION_CREDENTIALS` or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) in `backend/.env`. Never commit `.env` or service-account JSON files.

## Run in development

Terminal 1:

```sh
npm run dev:backend
```

Terminal 2:

```sh
npm run dev:frontend
```

For local setup, open Vite at <http://127.0.0.1:5173>. The Express API uses port `5001` and exposes its health endpoint at <http://127.0.0.1:5001/api/v1/health>.

## Student routes

- `/` — Home
- `/exams/mpsc` and `/exams/upsc` — examination hubs (Prelims / Mains)
- `/previous-papers`, `/previous-papers/:id` — verified question papers
- `/answer-keys` — verified official answer keys
- `/syllabus` — structured syllabus by subject & topic
- `/practice/mcqs` — server-verified practice MCQs
- `/practice/sets`, `/practice/mock-tests` — practice sets & mock examinations
- `/practice/exam/:token` — live exam interface
- `/practice/history`, `/practice/history/:attemptId` — exam history & answer review
- `/progress` — submitted mock exam scores, subject/topic performance
- `/current-affairs`, `/current-affairs/:id` — daily briefs
- `/resources`, `/resources/:id` — study resources & official directory
- `/search` — full published content search with type, exam, subject, year, category, and language filters
- `/saved` — bookmarked items (synced with Cloud Firestore when signed in)
- `/login`, `/register`, `/forgot-password`, `/verify-email` — Firebase student authentication
- `/profile`, `/dashboard` — student dashboard & profile editor
- `/admin` — separate authenticated CMS content desk & dashboard

## Workspace

- `frontend/` — React, Vite, React Router, Tailwind CSS, Firebase Web SDK, Axios, Lucide
- `backend/` — Express API, Firebase Admin SDK, Cloud Firestore repositories (`backend/src/repositories/firestore/`), private PDF storage
- `firestore.rules` & `firestore.indexes.json` — Cloud Firestore security rules & composite indexes

## Verification

Run backend test suite:

```sh
npm test --workspace backend
```

Build frontend production bundle:

```sh
npm run build
```

Create an administrator account in Firestore:

```sh
npm run admin:create --workspace backend
```
