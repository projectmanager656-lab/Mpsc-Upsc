# AASHA-SM MPSC / UPSC Free Study Hub

Student portal for the public study hub, with a separate authenticated admin workspace.
The student interface does not require an account. This independent portal is not
affiliated with MPSC or UPSC.

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- MongoDB locally or a MongoDB Atlas URI

## Install

From the project directory:

```sh
npm install
cp backend/.env.example backend/.env
```

Set `MONGODB_URI` in `backend/.env` to a database you control. Do not commit that
file. The provided local URI is a configuration example, not a credential.

## Run in development

Terminal 1:

```sh
npm run dev:backend
```

Terminal 2:

```sh
npm run dev:frontend
```

For this local setup, open Vite at <http://127.0.0.1:5173>. The backend uses
port 5001; its health endpoint is <http://127.0.0.1:5001/api/v1/health>.

## Student routes

- `/` — Home
- `/exams/mpsc` and `/exams/upsc` — examination sections
- `/previous-papers`, `/answer-keys`, `/syllabus`, `/current-affairs`, and `/resources`
- `/practice/mcqs` — original question practice
- `/practice/sets` — practice sets and configured mock examinations
- `/practice/history` — prior mock examination results for this browser
- `/practice/history/:attemptId` — detailed answer review for a prior result
- `/progress` — submitted mock exam scores, subject/topic performance and local history
- `/search` — published content search with type, exam, subject, year, category and language filters
- `/saved` and `/about`
- `/admin` — authenticated content desk, dashboard and publishing workflow

Saved sections, practice sets, and original questions are stored in browser
local storage. Mock exam answers autosave to the backend and scores are
calculated server-side. Attempt history is associated with a random browser ID
stored locally; history is not synchronized across devices. English and Marathi
are available. Verified exam documents are
not seeded: paper, answer-key, syllabus, and current-affairs sections remain in
an explicit empty state until official content can be verified and connected.
The practice questions are original exercises and are not past examination
questions.

Search normalizes Unicode text, whitespace and punctuation-separated terms and
matches the published English or Marathi text as stored. It does not translate
official material. Results are ranked by title relevance, include published
metadata, and support “load more” pagination up to 200 results per query; larger
sets can be narrowed with filters. The mobile navigation supports
keyboard dismissal with Escape and exposes its expanded state to assistive
technology.

## Workspace

- `frontend/` — React, Vite, React Router, Tailwind CSS, Axios, and Lucide.
- `backend/` — Express API, Mongoose models, and database connection.

The API provides published-content reads at `/api/v1/public/*`, admin session
authentication at `/api/v1/auth/*`, and protected CMS endpoints at
`/api/v1/admin/*`. The health endpoint reports the actual MongoDB connection
state. The dashboard counts live database records; no educational records are
seeded. Papers, answer keys, syllabus, current affairs, resources and practice
sets appear publicly only after their source check and publication workflow.

Admin paper, answer-key, syllabus, and resource forms support PDF attachments.
Files are limited to 25 MB, checked for the PDF MIME type and `%PDF-` signature,
and stored outside MongoDB in `backend/storage/documents` by default. Set
`DOCUMENT_STORAGE_DIR` to a persistent, private mounted directory in deployment;
do not place it under `frontend/public`. Admin previews require a valid session
and CSRF token. Public download routes return a file only after the linked
record's publishing workflow marks it published. Uploaded file metadata and
SHA-256 digests are stored in MongoDB, not file contents.

## Backend administration

Copy `.env.example` to `backend/.env` (or set the variables in your process).
Set `MONGODB_URI` to the MongoDB Atlas URI for production; never commit the
URI. Start the API with `npm run dev:backend`. Create an administrator through
the interactive prompt with `npm run admin:create --workspace backend`; the
password is entered without echo and is stored as a scrypt hash. There is no
default account. Admin writes use the content workflow draft → preview → source
check → publish, and require an HTTPS source verified by an administrator.
Delete requests archive records.

For local development on this machine, set `PORT=5001` and the exact frontend
origin `http://127.0.0.1:5173` in `backend/.env`. Start Vite with
`VITE_API_PROXY_TARGET=http://127.0.0.1:5001 npm run dev:frontend`, then open
`http://127.0.0.1:5173/admin`. Origin validation is exact; `localhost` and
`127.0.0.1` are distinct origins.

Password reset email delivery is not configured. `/api/v1/auth/forgot` and
`/api/v1/auth/reset` return a service-unavailable response until an approved
email delivery integration is enabled. Run backend checks with
`npm test --workspace backend`.



## Production operations

See [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md) for environment and hosting requirements, and [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md) for a recovery procedure. The backup runbook is a procedure to configure; backups and restore drills are not provisioned by this repository. [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md) records the code audit findings and deployment checks.
