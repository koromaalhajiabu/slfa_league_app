# Supabase Backup and Recovery Runbook

**Scope:** SLFA League App, National Teams and Finance applications on the current Supabase project.  
**Project:** ticcaervmjdzbprdpxxv  
**Current plan:** Supabase Free  
**Backup workflow:** .github/workflows/supabase-encrypted-backup.yml

## Operational status

The repository contains a scheduled encrypted database-and-Storage export workflow plus tested Storage backup/restore utilities. The workflow runs daily at 02:17 UTC and can also be started manually. The workflow definition is not proof of a completed backup: do not report coverage until a successful Actions run, an encrypted artifact, the uploaded object manifest and an independently held passphrase have been verified. Missing required secrets deliberately fail the workflow rather than silently skipping the export.

## Required repository Actions secrets

In GitHub, open **Settings → Secrets and variables → Actions** and create:

1. **SUPABASE_DB_URL** — the database Session Pooler connection string from the Supabase dashboard's Connect panel. Include the required SSL mode. The workflow rejects a direct database URL because GitHub-hosted runners may not reach the direct IPv6 endpoint.
2. **SUPABASE_SERVICE_ROLE_KEY** — the project's service-role/secret server key used only by the Storage backup and restore scripts. This key bypasses normal RLS protections. Never place it in browser code, repository files, issues, logs or chat.
3. **BACKUP_ENCRYPTION_PASSPHRASE** — a unique high-entropy passphrase of at least 32 characters. Generate it locally, for example with openssl rand -base64 48. Store it in a password manager and a separate secure recovery location.

The public project API URL is deliberately set in the workflow as https://ticcaervmjdzbprdpxxv.supabase.co; it is not a secret. The workflow uses a pinned Supabase setup action and the CLI v3 maintenance line. It uses the current supabase db dump --remote=<connection-url> form rather than the deprecated --db-url flag.

### Optional independent off-site destination

For a durable second copy, configure an S3-compatible bucket in a separate storage account (for example, an independently administered Cloudflare R2 or AWS S3 account). Create a dedicated access key limited to writing objects into the SLFA backup prefix. Add these optional GitHub Actions secrets:

- `BACKUP_S3_ENDPOINT_URL` — HTTPS S3 API endpoint, without a path or query.
- `BACKUP_S3_BUCKET` — destination bucket name.
- `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` — the dedicated write key pair.
- `BACKUP_S3_REGION` — optional; use `auto` for providers that require it, such as R2, or the region assigned by the provider.

Configure all four core S3 secrets together or leave all four empty. The workflow uploads only the encrypted archive and checksum to `slfa-league-app/<workflow-run-id>/`, then verifies the remote archive bytes. A partial configuration fails the workflow. If no S3 destination is configured, the workflow emits a warning and retains only the temporary GitHub artifact; that is not an independent off-site backup. Keep the encryption passphrase separate from both storage accounts.

**Do not send secrets to anyone.** GitHub secrets can be created from the Settings screen without exposing their values in this conversation.

## What the backup contains

- Supabase custom roles, application schema and application data exported by the Supabase CLI.
- All Storage buckets returned by the Storage API, including bucket visibility, limits, object bytes, content types and SHA-256 checksums.
- A plaintext manifest inside the encrypted archive that identifies the source project, run, commit and included components.

The workflow writes temporary material with restrictive filesystem permissions, encrypts the combined archive with GPG AES-256, decrypts it again to verify byte-for-byte integrity, checks the TAR structure and uploads only the ciphertext plus its checksum file. Plaintext SQL, the Storage directory and the unencrypted archive are deleted before artifact upload. Temporary files are removed in an always-run cleanup step.

Storage export is recursive and paginated. It rejects traversal-like object names and enforces conservative object-count and file-size limits. If a limit is exceeded, the run fails instead of silently omitting files. The Storage restore utility verifies the local SHA-256 checksum and then downloads each restored object again to verify the restored bytes.

## What the backup does not contain

Supabase CLI database dumps exclude Supabase-managed schemas such as auth and storage. Therefore the encrypted archive does **not** contain Auth user password hashes, Auth identities, Auth provider settings, Edge Function secrets, project settings, DNS/custom-domain settings, or the managed Storage schema and its RLS policies.

The Storage API backup contains bucket definitions and file objects, but not the database policies on storage.objects. Reapply the reviewed application migrations/security policy definitions in the isolated restore project before using the restored buckets. Recreate or invite Auth users through the approved onboarding process; do not attempt to copy password hashes or use a live Developer account as a substitute for an SLFA account.

## Run and verify the first backup

1. Add all three secrets above.
2. Open [Encrypted Supabase backup](https://github.com/koromaalhajiabu/slfa_league_app/actions/workflows/supabase-encrypted-backup.yml).
3. Select **Run workflow** on the protected default branch.
4. Confirm every step completes successfully and an artifact named slfa-supabase-encrypted-backup-run-ID is present.
5. Download the artifact and verify the SHA-256 file before moving it to a secure off-site location.
6. Keep the passphrase separate from the archive and restrict who can download the artifact.
7. Record the backup run ID, UTC completion time, ciphertext SHA-256, off-site location and responsible custodian in the operational backup register.

GitHub Actions artifacts are temporary transport copies and are configured to expire after 90 days (subject to the repository's maximum-retention setting). They are not the long-term backup location. Because the repository is public, treat artifacts as publicly downloadable ciphertext; encryption strength and separate passphrase custody are essential. Use the optional independent S3-compatible destination for the durable copy. Do not rely on a second folder or bucket in the same Supabase project as the only off-site copy.

## Restore drill — mandatory before production

Perform the drill only in a separate, empty, isolated Supabase project. Never restore over the live SLFA project.

1. Download the encrypted artifact from GitHub and verify its published SHA-256 checksum.
2. Decrypt it locally using the separately stored passphrase. Never put the passphrase in shell history or a shared terminal.
3. Inspect the archive manifest and confirm the source project, run ID and expected components.
4. Prepare a fresh Supabase project and preserve the target project's default privileges safely. Before restoring the SQL, review the Supabase backup documentation's default-privilege warning and revoke unintended default grants to anon and authenticated.
5. Restore custom roles, then application schema and data, using the documented SQL restore commands and a trusted administrative connection.
6. Reapply the version-controlled application migrations and reviewed Storage RLS policies. Confirm both confidential buckets remain private.
7. Restore Storage objects from the storage/ directory with node scripts/supabase-storage-restore.mjs <storage-directory>, setting SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY only in the isolated restore environment.
8. Verify schema/migration history, row counts, bucket visibility, object counts and checksums. Recreate Auth accounts through approved invitations and confirm owner/developer separation.
9. Run public read-only checks and authenticated role-based tests. Capture the result, tester, date, project ref and unresolved differences in the restore register.
10. Destroy the isolated test project only after evidence has been retained and approved.

Example database restore sequence after extracting the archive and preparing a trusted Postgres client:

    psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -f roles.sql
    psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -f schema.sql
    psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -f data.sql

The restore operator must review the SQL dump and apply the documented privilege safeguards for the target Supabase version before running these commands. Do not restore into a populated target or overwrite an existing project.

## Retention and operating controls

- GitHub artifact retention is configured for 90 days as a temporary recovery convenience, subject to the repository's retention ceiling. It is not the durable copy.
- Configure and verify the independent S3-compatible destination, or manually move each successful encrypted artifact to a separate access-controlled storage account.
- Keep at least one recent encrypted copy and one older recovery copy, subject to the organisation's retention policy.
- Store the encryption passphrase separately from the artifact. Two custodians should be able to recover it under a documented emergency process.
- Test database and file restoration at least quarterly and after major schema/storage changes.
- Review backup workflow failures immediately. A failed or missing artifact means the backup objective was not met.
- This workflow does not provide point-in-time recovery. Supabase Free does not include automatic daily database backups; paid plans provide daily backups. Do not upgrade without explicit approval.
- The database project is currently shared by the League, National Teams and Finance products. Separate Supabase projects are still the correct isolation boundary when separately contracted and funded.

## Go-live gate

The applications must not receive real clinical records, passport/travel documents, financial records or official live-match data until all of the following are evidenced:

- At least one successful encrypted database-and-Storage backup.
- A separate off-site copy of that artifact and independently held passphrase.
- A successful isolated restore drill, including Storage file checksum verification.
- SLFA-authorised Super Admin and role-specific staff accounts.
- Role-based sign-in, cross-role denial, suspension/revocation and private-file tests.
- Approved clinical, finance, privacy, retention, ownership, hosting and support rules.
- Documented incident response, escalation contacts, operational training and acceptance sign-off.

**Current live verification (29 November 2026):** the Supabase project is healthy; 23 National Teams/Finance/module-control tables have RLS enabled and no direct anon SELECT privileges; both confidential buckets are private and currently contain zero objects; one Developer Auth account/profile exists; no SLFA operational accounts or module records exist. A simulated unassigned identity and the Developer profile were denied module access. These are database-level structural checks, not a substitute for real role accounts and browser acceptance tests.
