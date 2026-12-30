# Security audit checklist

Audit scope: repository configuration, backend authentication and content routes, document handling, API errors/logging, and the automated backend tests in this workspace. A code audit and automated checks do not prove that a deployed host or MongoDB Atlas account is secure.

## Severity summary

- **Critical:** no critical issue was identified in the reviewed code paths. This is not a guarantee that the system is vulnerability-free.
- **High — addressed in code:** production configuration now fails closed for missing HTTPS origin, MongoDB URI, and explicit persistent document path; protected admin requests reject disabled accounts; stored external links require HTTPS and reject embedded credentials; document keys are constrained to generated UUID PDF names; admin login has a dedicated attempt limit; operational logs use structured fields and omit secrets.
- **Medium — deployment action remains:** Atlas backups and recovery are not configured here; persistent file storage must be provisioned; rate-limit state is in process memory; no PDF malware scanning is configured; external log forwarding/alerting and uptime checks are not configured; real DNS/TLS/Atlas access policies have not been checked.
- **Low / operational:** there is no configured password-reset mail provider; deployment is expected to use the existing supported session/cookie flow and HTTPS.

## Controls reviewed

- Admin passwords are stored as scrypt hashes; session tokens are random, only token hashes are stored, sessions expire, and logout revokes the session.
- Admin routes require a valid session and active administrator. Mutating admin requests use the existing CSRF protection. Session cookies use `HttpOnly`, `Secure` in production, and `SameSite=Strict`.
- Login attempts are rate limited. The limiter is process-local and needs a shared store or an upstream limiter if multiple API instances are deployed.
- Helmet and exact configured CORS origin are retained. JSON request size and PDF upload size are bounded.
- PDF uploads are validated by MIME type and `%PDF-` signature, use generated filenames, and are stored outside MongoDB documents. Admin previews require authentication and CSRF. Public downloads require a published linked record.
- Public content URLs are restricted to HTTPS and URL credentials are rejected. Generic server errors do not include stack traces or internal messages.
- Structured logs include request IDs and event names without password, cookie, session token, or database URI fields.
- Production environment validation rejects unsupported modes and unsafe/missing production settings. Proxy trust is explicitly bounded by `TRUST_PROXY_HOPS`.

## Required before public launch

- Configure Atlas least-privilege credentials, network allowlist, encryption, and automated backups/PITR according to the chosen plan.
- Provision a persistent private PDF volume, verify permissions and capacity, and configure backups. Do not serve the directory as static web content.
- Configure HTTPS and DNS with the selected host and verify secure cookies, exact CORS origin, and proxy hop settings.
- Configure external uptime checks, centralized protected logs, alerts, and a shared rate-limit store or equivalent edge protection for multi-instance deployments.
- Decide whether a PDF malware scanning service is required for the upload threat model.
- Perform and record a restore drill and manually exercise admin login/logout, CSRF-protected forms, preview/download/archive, mock examination submissions, and student browser flows.
- Review dependencies and host/container patching on the release cadence.

## Verification boundaries

Backend automated security tests cover selected session, login limiting, URL, and document-access behavior. They do not exercise deployed Atlas permissions, infrastructure TLS, reverse proxy configuration, filesystem backups, real browser accessibility, or multi-instance limiting. Those items require the listed deployment and manual checks.
