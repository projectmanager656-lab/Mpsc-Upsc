# Backup and Recovery Runbook

This runbook covers backups for Cloud Firestore and the private PDF storage volume (`DOCUMENT_STORAGE_DIR`).

## What to Back Up

- **Cloud Firestore:** Enable scheduled Firestore managed exports in Google Cloud / Firebase Console to a restricted Cloud Storage bucket with appropriate retention.
- **Firebase Authentication:** Export auth users periodically via Firebase CLI (`firebase auth:export`) in a restricted operator session if needed.
- **PDF Storage Volume:** Back up the persistent `DOCUMENT_STORAGE_DIR` volume nightly using provider snapshots or encrypted archives. Metadata lives in Firestore `documents`; PDF bytes live on `DOCUMENT_STORAGE_DIR`.
- **Secrets & Environment Config:** Store `backend/.env` / service account keys in your host secret manager. Never commit secrets to Git.

## Restore Verification

1. Restore Firestore export into an isolated staging project or database and restore the matching `DOCUMENT_STORAGE_DIR` snapshot with `0700` directory / `0600` file permissions.
2. Redeploy `firestore.rules` and `firestore.indexes.json`.
3. Verify `/api/v1/health` returns `200`, verify published PDF preview/download, student sign-in, and admin workflow.
