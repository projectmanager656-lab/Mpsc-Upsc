# Backup and recovery runbook

This runbook describes a procedure to configure with the selected MongoDB Atlas and hosting providers. Backups are not currently provisioned or verified by this repository.

## What to back up

- **MongoDB Atlas:** enable the backup/PITR plan appropriate to the Atlas tier and retention policy. A daily snapshot with 14–30 days of retention is a suggested starting point, not a configured policy.
- **PDF volume:** back up the persistent `DOCUMENT_STORAGE_DIR` volume nightly with provider snapshots or an encrypted backup job. MongoDB stores file metadata and digests; losing the volume loses the PDF bytes.
- **Source and configuration:** keep source in private version control. Store production secrets in the host secret manager, with a separately controlled encrypted recovery copy where policy allows. Do not place secrets in Git or a backup archive.

Set owners for backup alerts and document retention before launch. Suggested initial recovery objectives are a 24-hour recovery point and 4-hour recovery time; these are targets only and have not been measured.

## Logical MongoDB backup

Use a host secret manager to expose `MONGODB_URI` and `BACKUP_DIR` to the scheduled job. Do not put the URI in a checked-in script, command history, logs, or ticket. For a controlled shell session:

```sh
umask 077
mkdir -p "$BACKUP_DIR"
mongodump --uri="$MONGODB_URI" \
  --archive="$BACKUP_DIR/aasha-$(date -u +%Y%m%dT%H%M%SZ).archive.gz" \
  --gzip
```

Encrypt the resulting archive using the organization’s approved key management before copying it off-host. Restrict access and retention to the minimum required. Prefer Atlas managed backups when available.

## PDF volume backup

Use a provider volume snapshot or pause uploads and publishing while making a consistent backup. A simple archive for a mounted directory is:

```sh
umask 077
tar -czf "$BACKUP_DIR/aasha-documents-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" \
  -C "$DOCUMENT_STORAGE_DIR" .
shasum -a 256 "$BACKUP_DIR"/aasha-documents-*.tar.gz
```

Encrypt and copy the archive to protected storage. The backup destination must not be the only copy of the volume.

## Restore drill

1. Choose a restore point and record its UTC time. Restore to a fresh, isolated MongoDB database and a fresh document volume; do not overwrite production during a drill.
2. Decrypt the backups in a restricted environment. Restore the PDF volume with the original generated filenames and restrictive permissions.
3. Restore MongoDB from an Atlas snapshot/PITR or a `mongodump` archive. For a logical backup use `mongorestore --uri="$RESTORE_URI" --archive="$ARCHIVE_PATH" --gzip`; do not use `--drop` against an existing database.
4. Set the restored environment: `NODE_ENV=production`, the exact HTTPS `CLIENT_ORIGIN`, the restored Mongo URI, persistent `DOCUMENT_STORAGE_DIR`, and the correct `TRUST_PROXY_HOPS` for the host.
5. Run `npm run db:indexes --workspace backend` only if indexes are missing. This creates indexes; it does not drop them.
6. Start the API and check `/api/v1/health`. Verify a known published PDF download, its stored document metadata, admin login, public search and a mock exam using test records.
7. Record elapsed recovery time, missing data, backup timestamps, and corrective actions. Confirm restored DB metadata and PDF files come from compatible backup times.

## Recovery scenarios

- **Accidental content edit/archive:** restore a copy to an isolated database first and recover the record through an approved admin workflow. Keep the audit trail.
- **Missing or corrupt PDFs:** restore the matching document-volume snapshot; verify SHA-256 metadata where available and check published downloads.
- **Database loss:** restore Atlas snapshot/PITR or logical archive to a clean database, configure the API, and verify indexes and records.
- **Failed application release:** roll back the application artifact and compatible configuration. Avoid rolling back database data unless the recovery plan specifically requires it.
- **Lost environment secrets:** rotate affected credentials with their providers, update the host secret manager, and invalidate admin sessions if session-signing or related secrets were exposed.

Run a restore drill at least quarterly and after changing storage or backup providers. No automated schedule, provider integration, successful restore, or measured RPO/RTO is claimed yet.
