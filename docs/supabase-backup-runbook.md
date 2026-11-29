# Supabase Backup Runbook

**Scope:** the existing SLFA League App Supabase project while it remains on the Free plan.

## What the workflow does

The workflow at `.github/workflows/supabase-encrypted-backup.yml` runs daily at 02:17 UTC and can also be started manually from GitHub Actions. It exports the Postgres roles, schema and data with the Supabase CLI, packages the files, encrypts the archive with GPG AES-256, verifies the encrypted archive can be decrypted, and uploads only the encrypted archive as a GitHub Actions artifact. The artifact is retained for 14 days.

The repository is public, so assume anyone can obtain a GitHub Actions artifact from it. Plaintext SQL files and unencrypted archives must never be committed or uploaded. The workflow deliberately runs only on a schedule or manual dispatch; it must not run on pull-request code. Encryption is the confidentiality boundary: use a unique, high-entropy passphrase and keep it outside GitHub.

## Required repository secrets

In the repository's **Settings → Secrets and variables → Actions**, add these secrets:

1. `SUPABASE_DB_URL`: use the Session Pooler connection string shown in the Supabase dashboard's Connect panel. Include SSL mode as required by the connection string. Do not use the direct database host; GitHub-hosted runners may not reach its IPv6 endpoint.
2. `BACKUP_ENCRYPTION_PASSPHRASE`: use a unique high-entropy passphrase of at least 32 characters. Generate it locally, for example with `openssl rand -base64 48`. Store it in a password manager and a separate secure recovery location. Never paste it into the repository, issue tracker, workflow, or chat.

When either secret is missing, the scheduled workflow records a warning and skips the export instead of producing a failed daily run. If both secrets are present but the passphrase is shorter than 32 characters, or the connection string is not a Session Pooler URL, the workflow fails before connecting. The database connection string is passed as an environment secret and is not written to the workflow log.

## Run and verify

After adding both secrets:

1. Open **Actions → Encrypted Supabase database backup**.
2. Select **Run workflow** once to perform the initial backup.
3. Confirm the job completes and produces an artifact named `slfa-supabase-encrypted-backup-<run-id>`.
4. Download the `.gpg` artifact and move it to an encrypted off-site location under the organisation's backup retention policy.
5. Keep the passphrase separately from the archive. Losing the passphrase makes the encrypted backup unrecoverable.

The workflow tests the archive's encryption/decryption integrity before upload. It does not prove that a full database can be restored. A restore drill into a separate empty Supabase/Postgres environment is still mandatory before production approval.

## Important exclusions and limitations

- **Storage objects are not included.** Supabase database exports contain database metadata but do not back up the actual files held by the Storage API. Back up private/public bucket objects separately, and verify they can be restored. See [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups).
- Edge Function deployment settings, Auth provider settings, DNS/custom-domain configuration and other project-level settings require their own secure configuration inventory and recovery procedure.
- This workflow is not performing backups until the two Actions secrets are configured and an initial scheduled/manual run succeeds. Before that, a scheduled run only reports that the backup was skipped.
- Actions artifacts expire after 14 days in this workflow. Download them off-site regularly; do not treat the artifact as the only retained copy.
- A database backup is sensitive because it may include staff details, player data, contact information and authentication records. Restrict access to the encryption passphrase and downloaded artifacts.
- The live project remains shared by the current League App and the proposed National Teams and Finance applications. Separate Supabase projects/databases are still the intended isolation boundary for independently deployed products.

## Release gate

Do not apply the National Teams / Finance migrations to the live database until:
- an encrypted database backup has completed and been downloaded off-site;
- Storage bucket objects have been separately backed up;
- the archive has been restored in an isolated environment and the restore verified;
- role-based Auth and private Storage tests have passed;
- the SLFA has approved the operational, privacy, clinical and financial controls.

**Current status:** workflow source added to the release candidate, but secrets are not configured, no automated artifact has been created, Storage backup and database restore drill are outstanding. This is not yet a completed backup control.
