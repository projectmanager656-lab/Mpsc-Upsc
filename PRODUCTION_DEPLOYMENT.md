# Production deployment guide

This guide prepares the existing React/Vite and Express/MongoDB project for a
deployment. It does not deploy the application or create cloud resources.

## Recommended arrangement

Use a static host for `frontend/dist`, a Node host for the Express API, MongoDB
Atlas for MongoDB, and a persistent private volume mounted on the API host for
PDFs. Put the student site and API on the same site, for example
`study.example.com` and `api.example.com`. The admin cookies use
`SameSite=Strict`; unrelated frontend and API domains will not work reliably
with these cookies.

For the simplest cookie and CORS setup, put a reverse proxy in front of both:
serve the static frontend at `/` and proxy `/api/*` to Express on the same
origin. Keep the Node port private behind that proxy.

## Requirements and build

- Node.js 20.19+ or 22.12+ and npm.
- A MongoDB Atlas cluster and a database user restricted to this application’s
  database.
- A private persistent writable volume for uploaded PDFs.
- A domain is optional for staging, but public production should use a domain
  with HTTPS.

From a clean checkout:

```sh
npm ci
npm test --workspace backend
npm run build
```

The static frontend output is `frontend/dist`. Configure the host to serve
`index.html` for frontend routes such as `/practice/history` and `/progress`.

## Backend environment

Copy `backend/.env.example` to `backend/.env` for local setup. For production,
set these values in the hosting provider’s secret/environment settings; do not
upload or commit `.env` files.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Port assigned by the API host |
| `CLIENT_ORIGIN` | Exact HTTPS frontend origin, such as `https://study.example.com` |
| `MONGODB_URI` | Atlas URI from the provider’s secret store |
| `DOCUMENT_STORAGE_DIR` | Absolute path to the persistent private volume mount |
| `TRUST_PROXY_HOPS` | `0` unless the API is behind a known proxy; then set the exact trusted hop count |

Production startup rejects a non-HTTPS client origin, a missing/invalid MongoDB
URI, or a missing document storage path. `DOCUMENT_STORAGE_DIR` is created if
needed and set to owner-only permissions (0700); uploaded files are owner-only
(0600). The API rejects the filesystem root and symlink storage directories.
Set the volume owner to the API process user so it can read and write the mount.

The API’s MongoDB connection timeout is 8 seconds. `/api/v1/health` returns 200
only while MongoDB is connected and 503 otherwise. Use it as the host’s
readiness check. Do not send Atlas credentials in health-check URLs.

## Frontend API URL and CORS

`frontend/.env.example` uses `VITE_API_BASE_URL=/api/v1`, suitable when a
same-origin proxy routes `/api` to Express. For separate same-site subdomains,
set the frontend build variable to the full API prefix, such as
`https://api.example.com/api/v1`, and set backend `CLIENT_ORIGIN` to the exact
frontend origin. Vite exposes `VITE_*` values in the browser bundle; put only
public URLs there, never secrets.

The API allows the configured origin with credentials. Do not use `*` for
credentialed CORS. Secure, HttpOnly, SameSite Strict admin cookies are enabled
when `NODE_ENV=production`. Terminate TLS at a trusted proxy and prevent direct
public access to the backend port. If the API sits behind a proxy, set
`TRUST_PROXY_HOPS` to its exact hop count; do not blindly trust forwarded client
IP headers.

The built-in rate limiters use in-memory per-process counters. Run a single API
instance or add an upstream/shared rate-limit service before scaling to multiple
instances; otherwise each instance has its own allowance.

## Persistent PDF storage

Mount the persistent volume at the exact `DOCUMENT_STORAGE_DIR` path. Keep it
outside the frontend directory and outside any web server’s static root. The
application serves a file only when its document metadata is published and its
storage key matches the generated UUID filename pattern. Admin preview requires
an active admin session and CSRF token.

Container restarts preserve files only if the path is backed by a persistent
volume. If the host uses ephemeral storage, redeployment can remove uploaded
PDFs while MongoDB still retains their metadata. The API then cannot stream
those files. Back up the volume separately from MongoDB; see
[BACKUP_RECOVERY.md](BACKUP_RECOVERY.md).

## Database indexes

Production disables automatic index creation. After configuring the production
URI and before sending traffic, run the additive index setup command:

```sh
npm run db:indexes --workspace backend
```

It calls `createIndexes()` for the Mongoose models and does not drop indexes.
The command can fail if existing data violates a unique index; inspect and
resolve such conflicts through a planned data migration rather than deleting
records automatically.

## Domain and HTTPS

1. Choose a domain through a registrar if you do not already own one.
2. Add the DNS records supplied by the frontend and API hosts. These are
   commonly an `A`/`AAAA` record for an apex domain and a `CNAME` for a
   subdomain, but use the host’s exact values.
3. If using `study.example.com` and `api.example.com`, configure both names and
   ensure they are served over HTTPS under the same registrable domain.
4. Enable the host’s TLS certificate, wait for it to become active, then set
   `CLIENT_ORIGIN` and `VITE_API_BASE_URL` to the final HTTPS URLs.
5. Confirm the API session cookie contains `Secure`, `HttpOnly`, `SameSite=Strict`
   and `Path=/api/v1` in a browser’s network tools.

Do not publish DNS records with guessed IP addresses. DNS targets and TLS
provisioning depend on the host selected by the project owner.

## Deploy and verify

1. Provision Atlas network access for the API host and use a least-privilege
   database user. Do not allow all source IPs unless that is an explicit,
   reviewed Atlas policy.
2. Create the persistent private PDF volume and configure the environment.
3. Build and test the frontend/backend with the commands above.
4. Run the additive index command.
5. Start the API with `npm run start:backend` and serve `frontend/dist`.
6. Confirm `/api/v1/health` reports `ok: true` and the database is connected.
7. Check the browser network tab for API requests, CORS and secure cookies.
8. Manually verify admin sign-in/out, a draft-to-publish flow, PDF preview and
   public access withdrawal, and student mock exam/result/history flows using
   non-production test records.
9. Confirm logs contain request IDs but no passwords, cookies, tokens or
   database URI. Check that uploaded PDFs are not reachable as static files.
10. Confirm a database and document-volume backup exists and perform a restore
    drill before public launch.

The application does not currently configure an external uptime monitor,
centralized log service, managed rate-limit store, Atlas backup policy, domain,
or TLS certificate. Configure and verify those with the selected providers.
