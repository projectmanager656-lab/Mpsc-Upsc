# Development status

## UI/UX redesign pass — premium student and admin experience

**Status: implemented; automated build and backend checks passed.**

- Kept the existing React routes, API client calls, exam flow, saved-item behavior, browser identity, admin authentication, CMS publishing workflow and PDF access intact.
- Added prominent, bilingual homepage actions for study material and practice, and set the document language to English or Marathi as the user switches languages.
- Updated live admin sign-in and dashboard copy, added a password visibility control, and corrected the old placeholder description that said admin features were still planned.
- Added Marathi translations for admin content form fields, select options, syllabus subject/topic controls, answer key fields, practice-set settings, upload states and PDF preview labels. The translated UI labels do not alter record values or official educational content.
- Added responsive refinements for dense admin forms and records, progress tables, exam question palettes, and narrow header layouts within the existing navy, royal-blue and neutral design system.
- Replaced the generic study-library marker with section-specific icons for exam hubs, papers, answer keys, syllabus, current affairs, resources and practice, improving the homepage quick-access hierarchy without adding dependencies.

Page coverage:

- Homepage: hero actions, MPSC/UPSC entry cards, study library, API-backed latest content and footer retain the current design and behavior.
- Student content: papers, answer keys, syllabus, current affairs, resources, practice sets, saved items and search use the shared card, filter, button and empty/error states.
- Mock exam and result review: existing timer, question palette, response controls and review panels retain their functionality; small-screen controls received responsive refinements.
- Progress: existing real-data summary, chart, recommendations and history table remain; table now has deliberate horizontal scrolling on narrow screens.
- Admin: login/dashboard copy and password visibility are improved; form labels and upload/preview controls now switch to Marathi; admin panels received tighter mobile/tablet layouts.

Verification: `npm run build` — passed; `npm test --workspace backend` — 27 passed. A final Chrome headless visual pass captured the homepage at 360, 390, 430, 768, 1024, 1280 and 1440 CSS px, and captured the MPSC, UPSC, papers, answer keys, syllabus, MCQs, practice sets, history, progress, current affairs, resources, saved items, search and admin login routes at 360 and 1440 CSS px. Selected screenshots were inspected. Checks found and fixed clipped desktop navigation at 1440 px and oversized stacked homepage actions at 360 px. The route captures had no document-level horizontal overflow. See the final local integration note below for updated API and admin-access results. Evidence screenshots are in `/private/tmp/aasha-check-*.png` and `/private/tmp/aasha-home-final-360.png`.

## Local development stability and final integration check — 2026-12-29

- Port 5000 is owned by macOS AirPlay (PID 820); it was left untouched. Removed two stale project backend processes (PIDs 3893 and 58074) after confirming they had no HTTP listener and were retaining MongoDB connections. Kept one backend on 5001 and one Vite frontend on 5173.
- The backend listens on 5001 (PID 16248). Vite listens on 5173 (PID 25323), launched with `VITE_API_PROXY_TARGET=http://127.0.0.1:5001`. Direct backend health, frontend loading, proxied health and public resource requests returned 200. Unauthenticated session and admin dashboard requests returned 401.
- Empty-project MongoDB counts: admins 0, adminSessions 0, auditLogs 0, examinations 0, papers 0, syllabus 0, mcqs 0, practiceSets 0, currentAffairs 0, resources 0, categories 0, settings 0, documents 0, examAttempts 0. No records were added.
- Backend suite: 27 passed, 0 failed when run sequentially with the spec reporter and a 60-second timeout. Concurrent/repeated Node processes had caused earlier test retries to stall before reporting cases.
- Build investigation found the `lucide-react` package barrel caused Rollup to traverse 1,664 modules, opening icon files across the package. The five frontend files now import only their used icon modules directly. `npm run build` completed successfully in 51.24 seconds with 147 modules transformed.
- There is no default admin account. The owner can create one locally with `npm run admin:create --workspace backend`; the interactive prompt hides the password and stores a scrypt hash. Admin login requires `MONGODB_URI` configured in `backend/.env`. Do not create placeholder educational content; add genuine official-source material through draft, preview, source check and publish.
- Student content and exam flows remain untestable with zero published records. Authenticated admin screens, publishing and PDF workflows remain untested because there is no admin account/session in this database.

## Phase 1 — Admin forms and document uploads

**Status: implemented and verified.**

- Replaced the JSON textarea editor with module-specific forms for papers, answer keys, syllabus, MCQs, practice sets, current affairs and resources. Existing examination, category and website settings screens remain available.
- Practice sets can select published MCQs; resources can select active categories. Answer keys are managed on their owning paper.
- Added admin-only PDF upload and preview, public PDF preview/download after publication, and a metadata-only MongoDB `Document` model. File bytes stay outside MongoDB and outside the frontend static directory.
- Uploads are limited to 25 MB, require `application/pdf`, are checked for the `%PDF-` signature, get a SHA-256 digest, use generated storage keys, and are rate limited. Upload and admin preview require session and CSRF protection.
- `DOCUMENT_STORAGE_DIR` configures storage. Deployments must mount a persistent private directory there; the local default is `backend/storage/documents`.

Verification: `npm test --workspace backend` — 10 passed; `npm run build` — passed.

## Phase 2 — Online mock examinations

**Status: implemented and verified.**

- Practice sets support subject/topic, question count, duration, marks, negative marking and question/option randomization.
- Server-owned attempts snapshot published questions only. Active exam responses hide correct answers and explanations; submissions are validated and scored server-side, with duplicate-submission protection.
- Added timed exam UI with autosave, refresh recovery, navigation palette, review marks, response clearing, manual confirmation and timer-triggered submission.
- Results include correct/incorrect/unanswered counts, marks, accuracy, elapsed time, subject analysis and explanations.
- History uses a random browser-local identifier stored only as a SHA-256 digest; it is not synchronized across devices.

Verification at Phase 2: 16 backend tests passed; build passed.

## Phase 3 — Student progress dashboard

**Status: implemented and verified.**

- Added `/progress` with submitted-exam totals, score/accuracy trend, answer distribution, subject/topic breakdowns, recommendations and recent history with detailed result-review links.
- Progress excludes in-progress and expired attempts. Subject labels require results in at least 2 exams and an attempted question; topic labels require at least 3 attempted questions.
- Recommendations use links from published syllabus and resource records. Progress and result detail endpoints are scoped to the hashed browser ID.
- Added English and Marathi dashboard text, mobile layouts and accessible chart labels.

Verification at Phase 3: 19 backend tests passed; build passed.

## Phase 4 — Advanced search, bilingual experience and mobile optimization

**Status: implemented and verified.**

- Global search covers published papers, published answer keys, syllabus, practice sets, current affairs and resources. It uses Unicode-preserving normalization, whitespace cleanup, punctuation-separated terms, case-insensitive partial matching and title relevance ranking. English and Marathi source text are searched directly; official content is not translated.
- Added type, examination, subject, year, category and language filters; publication/category/subject metadata; query/filter/pagination validation; compact public result projections; and load-more pagination capped at 200 results per browser query. Published-status and publication-date indexes support these queries.
- Debounced query-to-URL updates and API calls preserve the query and selected filters for browser back navigation. Loading, error, empty and paginated states are available.
- Reviewed responsive styles for home, content sections, practice/MCQ, mock exams/results/history, saved items, progress and search. Improved small-screen search filters/results and header search sizing. Added Escape-to-close navigation, `aria-controls`, expanded state, nested-route active states and visible keyboard focus styles.
- Added backend tests for English/Marathi tokenization, punctuation, subject/type/category filters, relevant-first ordering, pagination, validation and published-only results. Existing exam and browser-ID tests remain enabled.
- Reviewed responsive CSS breakpoints at 380, 560, 620, 700, 800, 900 and 1000 px. Automated browser viewport testing is not configured in this project.

Verification:

- `npm test --workspace backend` — 21 passed, 0 failed.
- `npm run build` — passed.

## Phase 5 — Production readiness, security audit and deployment preparation

**Status: code and operational documentation updated; production infrastructure remains unconfigured.**

- Added production environment validation for HTTPS origin, valid MongoDB URI and explicit private persistent document storage; proxy trust is bounded by `TRUST_PROXY_HOPS`.
- Added request IDs and structured operational/security event logs that omit credentials. Added login attempt limiting, active-admin checks on protected requests, safer external URL handling, generated PDF storage-key validation and private storage permissions.
- Added security regression coverage for password hashing, expired/disabled sessions, login rate limiting, secure cookies/logout/audit, unsafe URLs, admin PDF preview and published-only public downloads.
- Added deployment, security audit and backup/recovery runbooks. Added an additive database index command and frontend/backend environment examples. Updated setup instructions.

Verification:

- `npm test --workspace backend` — 27 passed, 0 failed.
- `npm run build` — passed (Vite production build).
- `npm audit --omit=dev --offline` — 0 production dependency vulnerabilities reported from the local npm audit data.

Production DNS/TLS, MongoDB Atlas access policy, persistent storage, backup schedule, restore drill, external monitoring/log forwarding, multi-instance rate-limit storage and browser-based manual flows remain unconfigured or unverified. See [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md), [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md), and [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md). Do not treat this code update as a production deployment approval.

## Admin account setup and CMS workflow verification — 2026-12-29

- Inspected `backend/.env` without printing the URI or credentials. It is development configuration targeting loopback MongoDB at `127.0.0.1:27017`, database `aasha_study_hub`; `CLIENT_ORIGIN` is the local Vite origin. The backend process uses `PORT=5001` as a local process override; the `.env` file's default port remains 5000.
- Confirmed the local collections for admins, examinations, papers, syllabus, MCQs, practice sets, current affairs, resources, categories and documents are empty. Answer keys are embedded in papers rather than a separate collection. No account or content was created.
- Confirmed unauthenticated requests to the admin session, dashboard, examinations, papers, syllabus, MCQs, practice sets, current affairs, resources and categories endpoints return 401.
- The supported owner command is `npm run admin:create --workspace backend`. It reads `backend/.env`, prompts for name and email, accepts the password without echo, requires at least 12 characters, and stores a scrypt hash. There is no default admin account.
- Pending: owner-created admin login/logout and authenticated dashboard/CMS checks; CRUD and draft → preview → source check → publish/archive checks; PDF upload, admin preview and public access restrictions. These require a real authorized account and genuine verified content. Do not seed placeholder content or weaken authentication.

## Local admin origin rejection — 2026-12-29

- Root cause: Vite is bound at `127.0.0.1:5173`, so the browser sends `Origin: http://127.0.0.1:5173`. The backend origin guard uses an exact string comparison. The previous local `CLIENT_ORIGIN=http://localhost:5173` therefore rejected login requests from the actual frontend origin; these hostnames are distinct origins.
- Updated local development configuration to `CLIENT_ORIGIN=http://127.0.0.1:5173` and `PORT=5001`. Updated `.env.example` and local README instructions to show the same exact origin and backend target. No CORS, CSRF, cookie, authentication, or production settings were changed. AirPlay on port 5000 (PID 820) was left untouched.
- Before the correction, credential-free probes confirmed the mismatch: origin `127.0.0.1:5173` was rejected with `ORIGIN_REJECTED`, while `localhost:5173` passed the origin gate and reached CSRF validation. A valid transient CSRF probe with the actual frontend origin reached the login handler and returned its expected input validation response for an empty body.
- Post-correction restart is **not verified**. `npm run dev:backend` emitted `api.starting` but did not emit `http.application.loaded` or bind port 5001 within 30 seconds; it was stopped with SIGINT. Health and post-fix authentication-handler probes could not be run without a backend listener. The frontend was observed on 5173 before that check but is no longer confirmed running. Port 5000 remains AirPlay-owned.
- No admin account exists, so authenticated login remains unverified. Start the backend with `npm run dev:backend`, start Vite with `VITE_API_PROXY_TARGET=http://127.0.0.1:5001 npm run dev:frontend`, then open exactly `http://127.0.0.1:5173/admin`. After the backend starts, confirm `http://127.0.0.1:5001/api/v1/health`. The owner can create an authorized local account interactively with `npm run admin:create --workspace backend`; the password is hidden at the prompt and must not be shared in chat.

## Backend startup diagnosis — 2026-12-29

- Startup order is: log `api.starting`; load `app.js`, `config/env.js`, and `config/database.js` in parallel; validate environment during `env.js` import; await those module imports; bind the HTTP server; then start the MongoDB connection asynchronously. Models are registered synchronously as part of the route imports. MongoDB has an 8-second server-selection timeout. There is no awaited database operation before `server.listen()`.
- Cold dependency loading was the reason the initial sandbox run did not emit `http.application.loaded` within 30 seconds. An isolated Mongoose import exceeded 60 seconds; a process sample showed Node spending most sampled time reading dependency source files, and `lsof` showed it progressing through Mongoose modules. The import later completed. Once the OS file cache was warm, `http.application.loaded` followed `api.starting` in about 240 ms. This was dependency/file-read startup delay, not a stuck Mongoose connection or application-level await.
- In the restricted command sandbox, the warmed backend reached `http.application.loaded`, then failed to bind with `EPERM`; MongoDB access also failed with `MongooseServerSelectionError`. These are host permission restrictions. With the approved normal host permissions, the unchanged backend started successfully: `api.starting`, `http.application.loaded`, `http.server.listening` on port 5001, `database.connected`.
- Confirmed no project process occupied port 5001 before startup. MongoDB was listening on loopback port 27017; the `mongosh` ping returned `1`. Port 5000 remains AirPlay PID 820. Frontend PID 25323 is listening at 127.0.0.1:5173; backend PID 41948 is listening at port 5001.
- Direct and Vite-proxied `/api/v1/health` both returned `{"ok":true,"service":"aasha-sm-study-hub-api","database":"connected"}`; `/admin` returned HTTP 200. Direct and proxied CSRF-protected POST probes to `/api/v1/auth/login`, with `Origin: http://127.0.0.1:5173` and an intentionally empty JSON body, each returned HTTP 400 `INVALID_INPUT`. This confirms exact-origin and CSRF checks passed and the request reached the login handler. No credentials were sent and no admin account was created.
- No backend source changes were needed. Local `PORT=5001` and `CLIENT_ORIGIN=http://127.0.0.1:5173` remain unchanged. Authenticated login with an authorized account remains unverified.
