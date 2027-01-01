# Security Audit Checklist

Audit scope: repository configuration, backend authentication and content routes, Firebase Auth integration, Cloud Firestore security rules, document handling, API errors/logging, and the automated backend tests in `Mpsc_Upsc_Development`.

## Severity Summary

- **Critical:** None identified in reviewed code paths.
- **High — addressed in code:** Production configuration fails closed for missing HTTPS origin, missing Firebase Admin credentials, and missing explicit persistent document storage path; student endpoints verify Firebase ID tokens and reject admin tokens; protected admin requests verify CSRF tokens and active Firestore sessions and reject disabled accounts; external links require HTTPS without embedded credentials; document keys are constrained to generated UUID PDF names; admin login has brute-force rate limiting; structured logs omit secrets.
- **Medium — deployment action remains:** Live Firebase Console deployment (`firestore.rules`, `firestore.indexes.json`, authorized domains, Email/Password provider) and service account provisioning in `backend/.env` require Firebase project access; persistent volume snapshots for `DOCUMENT_STORAGE_DIR` and external rate-limit storage for multi-instance hosts must be provisioned before scaling.

## Controls Verified in Code & Automated Tests

- **Role Separation:** Student Firebase ID tokens (`Authorization: Bearer`) cannot access `/api/v1/admin/*`, and admin sessions (`aasha_admin` + `aasha_csrf`) remain separate from student Firebase accounts. Students cannot self-assign `role` or `status` via `/api/v1/student/profile` or Firestore client writes (`firestore.rules`).
- **Admin Sessions:** Admin passwords use `scrypt` salted hashes; session tokens are random Base64URL secrets stored as SHA-256 hashes in Firestore `adminSessions`, expire after 8 hours, and revoke on logout.
- **Exam Integrity:** Correct MCQ answers and explanations are omitted until server-side checking (`POST /api/v1/public/mcqs/:id/check`) or exam submission (`POST /api/v1/public/exams/:token/submit`). Submissions use Firestore transactions to prevent duplicate scoring and reject out-of-range answers.
- **PDF Storage:** Uploaded PDFs require admin session + CSRF, validate `application/pdf` MIME type and `%PDF-` header bytes (max 25 MB), and persist outside Firestore under `DOCUMENT_STORAGE_DIR` (`0700` dir, `0600` files). Path traversal keys are blocked.

## Required Before Public Launch

1. Configure `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (or `GOOGLE_APPLICATION_CREDENTIALS`) in host secrets / `backend/.env`.
2. Deploy `firestore.rules` and `firestore.indexes.json` via Firebase CLI.
3. Enable Email/Password sign-in and authorized domains in Firebase Authentication Console.
4. Run `npm run admin:create --workspace backend` to provision initial admin account(s).
5. Configure HTTPS, DNS, host backup snapshots for `DOCUMENT_STORAGE_DIR` and Cloud Firestore exports.
