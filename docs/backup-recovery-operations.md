# SLFA League App — Backup, Recovery and Operations Runbook

Last reviewed: 2026-11-29  
Supabase project: `ticcaervmjdzbprdpxxv`

## Current verified state

- Supabase organization plan: **Free**.
- Project status: **ACTIVE_HEALTHY**.
- Database size at review: **44 MB**.
- Database sessions at review: **26 total, 2 active**.
- Supabase health advisor: no health findings at review.
- Eight scheduled database jobs remain active after removal of one obsolete job.
- The obsolete job called `public.close_unassigned_viewers()`, which no longer exists. It was unscheduled after 96 failures in the preceding 24 hours.
- A saved Supabase notebook named **SLFA Operational Health Check** contains read-only checks for database capacity, scheduled-job failures, migration history, and recent service log activity.

## Institutional application data now in production

The National Teams and Finance migrations were applied to the live project on 29 November 2026. The current institutional schema contains:

- 9 National Teams tables, 11 Finance tables and 2 shared access/audit tables.
- RLS enabled on all 22 new tables.
- Private Storage buckets `nt-confidential-documents` and `finance-private-documents`.
- Both new buckets currently contain zero objects. This does not remove the need to back up the existing League App's other buckets.

The project still has one Auth user (Developer) and no SLFA operational accounts. Rollback-only role tests are not a backup or restore test.

## Backup status and required action

The project is on Supabase Free. Supabase-managed automatic daily database backups are not included on this plan, so the application uses a separately scheduled GitHub Actions export workflow.

The repository contains `.github/workflows/supabase-encrypted-backup.yml`, scheduled daily at **02:17 UTC**. It exports custom database roles, application schema and application data; recursively exports all Storage buckets and their object bytes; builds a manifest with SHA-256 object checksums; encrypts the combined archive with GPG AES-256; verifies decryption and archive integrity; and uploads only the encrypted archive and checksum as the GitHub Actions artifact.

The workflow is not a completed backup merely because its YAML file exists. It will fail until these three required GitHub Actions secrets are configured:

1. `SUPABASE_DB_URL` — Supabase Session Pooler connection string with SSL mode.
2. `SUPABASE_SERVICE_ROLE_KEY` — server-only Storage export key. It must never be put in browser code or the public repository.
3. `BACKUP_ENCRYPTION_PASSPHRASE` — unique high-entropy passphrase of at least 32 characters, stored separately in a password manager and emergency recovery location.

The workflow also supports an optional independent S3-compatible destination. Configure `BACKUP_S3_ENDPOINT_URL`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` together (with optional `BACKUP_S3_REGION`). It uploads only ciphertext and checksum, then checks the remote archive bytes. If this destination is not configured, the job warns that the GitHub artifact is only a temporary transport copy, not a durable off-site backup.

GitHub artifacts are configured for **90-day retention**, subject to the repository policy. The repository is public, so treat artifacts as publicly downloadable ciphertext. Do not store the encryption passphrase with the artifact. The durable copy must be kept in an independent, access-controlled storage account, not in another bucket on this same Supabase project.

The archive does not contain Supabase-managed Auth data, Auth password hashes/identities/provider settings, managed Storage schema or Storage RLS policies, Edge Function secrets, or project-level configuration. Those items must be re-created or restored using the approved Supabase process during recovery. Storage API objects and bucket metadata are included; the database policies and managed Storage catalog are not.

**Runbook:** [Supabase Backup and Recovery Runbook](supabase-backup-runbook.md). It contains exact secret setup, first-run verification and isolated restore instructions.

Before considering the backup control operational, confirm a successful workflow run, download or independently copy the encrypted artifact, verify its checksum, preserve the separate passphrase, and record the run ID, completion time and custodian. Do not enter real institutional records until the separate off-site copy and isolated restore drill have passed.

## Recovery procedure

Do not test a restore against the live production project.

1. Select a recent backup and create or designate a separate recovery project.
2. Restore the database to that isolated target using the official Supabase restore procedure.
3. Reconfigure project-specific items that are not included in a database-only restore, including Storage objects/settings, Edge Functions, secrets, Auth provider settings, redirect URLs, and external integrations.
4. Confirm the restored schema and migration history.
5. Verify row counts for core SLFA records: leagues, clubs, seasons, fixtures/matches, results, squads, match events, and audit records.
6. Test sign-in and role boundaries with separate test accounts for Super Admin, Referee, Match Commissioner, Media Officer, Team Official, and Match Data Operator.
7. Test public League Centre reads, staff portal writes, file/photo access, scheduled notifications, and audit logging.
8. Record recovery duration, missing data, and the latest successfully restored timestamp. Do not point the public app at the recovery project until acceptance checks pass.

A restore drill is **not yet recorded as completed**. A healthy database and a successful SQL export do not prove that a restore will work.

## Operational monitoring

Run the saved Supabase notebook **SLFA Operational Health Check** before releases and during incident response:
https://supabase.com/dashboard/project/ticcaervmjdzbprdpxxv/explorer/notebook/5349f5c8-56fe-4e6c-9f26-763cb4814c09

Review:
- Supabase project status and Health Advisor findings.
- Database size, sessions, active queries, and deadlocks.
- Scheduled job runs and failed executions over the last 24 hours.
- Recent migration history.
- Auth, Postgres, PostgREST, Edge Function, Storage, and Realtime logs.
- Supabase Reports for usage, database capacity, API latency, and service errors.

Operational targets:
- Check service health at least daily during active operations.
- Review failed scheduled jobs immediately; do not leave repeated failures running.
- Review security and performance advisors at least weekly and after database changes.
- Run a recovery drill at least quarterly and after major schema or infrastructure changes.
- Keep an incident record with the detection time, impact, action taken, recovery point, and outcome.

## Developer Panel operational monitoring

The Developer Panel now includes a **Production reliability & security** section backed by the role-gated RPC `public.developer_ops_snapshot()`.

The RPC:
- Requires the active `DEVELOPER` role via `public.app_role()`.
- Is executable by `authenticated` only; execution was revoked from `PUBLIC` and `anon`.
- Uses an empty pinned search path and schema-qualified objects.
- Reports database size, session counts, active scheduled jobs, successful/failed cron runs over 24 hours, recent failed job details, public tables without RLS, and counts of exposed `SECURITY DEFINER` functions.
- Explicitly reports database backup, Storage backup, and restore-drill states as incomplete rather than implying protection that has not been verified.

Snapshot from the implementation review:
- Public tables without RLS: **0**.
- Active scheduled jobs: **8**.
- Cron runs in the preceding 24 hours: **1,683 successful** and **96 failed**. All 96 failures belong to obsolete job 2, which called the missing `public.close_unassigned_viewers()` function. That job is now inactive/unscheduled; the failure rows remain in the historical 24-hour window.
- Public-schema `SECURITY DEFINER` functions: **164**; all 164 have a pinned `search_path`.
- Anon-executable `SECURITY DEFINER` functions: **11**.
- Authenticated-executable `SECURITY DEFINER` functions: **66** in the current review; the count can change as RPCs are added or grants change.

The 11 anonymous endpoints include public league statistics, fan self-service operations protected by a high-entropy browser key, push-subscription preference operations bound to an unguessable push endpoint, the public push key, and bounded app-event logging. These endpoints were not blindly disabled because they support existing public features. The 65 authenticated functions also require function-by-function authorization review; a grant to `authenticated` alone is not proof of authorization. Several functions explicitly check `app_role()` or `auth.uid()`, but this inventory is not a substitute for testing every function with each role.

Security Advisor still needs a manual semantic review of the findings. Do not revoke execute privileges wholesale: doing so can break public fan features and staff workflows. The Developer Panel links directly to the Security Advisor for ongoing review.

## Deployment and verification notes

- The database migration is stored at `supabase/migrations/20261128232310_developer_operational_monitoring_snapshot.sql` and `supabase/migrations/20261128232445_move_developer_ops_snapshot_to_private_schema.sql`.
- The RPC was created in the live database. A direct SQL-editor call without a signed-in Developer identity is expected to be rejected; verify the dashboard by signing into the Developer portal and using **Refresh reliability checks**.
- The operational panel shows historical failed runs even when their cron job has since been unscheduled. The failure detail includes the job ID and last error so historical noise can be distinguished from active failures.
- The database function does not create or upload backups or query GitHub Actions. It reports the state configured in the database; the scheduled encrypted export must be verified from GitHub Actions, the optional independent off-site copy must be checked separately, and an isolated restore drill remains outstanding.

## Outstanding items

- Confirm daily backup availability in Dashboard → Database → Backups after upgrading to a plan that includes automatic backups, or establish the Free-plan off-site export process.
- Establish separate Storage object backups.
- Complete and document an isolated restore drill.
- Review the Supabase Security Advisor warnings for exposed `SECURITY DEFINER` functions separately. Do not revoke them indiscriminately; verify each function's intended caller and authorization checks first.

## Current institutional release status — 29 November 2026

The National Teams / Finance database migration is installed, but no backup was performed as part of this release and no restore drill is recorded. The project remains on Supabase Free, so automatic daily database backup coverage is not available. Database exports and Storage object copies must be scheduled and stored off-site before real medical, travel or finance records are entered.

The Security Advisor reports leaked-password protection disabled. Supabase documents this feature as Pro-plan-and-above; no paid plan change was made. The current Security Advisor also reports 11 anonymous-executable and 66 authenticated-executable legacy SECURITY DEFINER functions that require individual review. Do not revoke them wholesale.

Current Supabase instructions (checked 29 November 2026): [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [CLI database dump flags](https://supabase.com/docs/reference/cli/global-flags), and [CLI Storage copy](https://supabase.com/docs/reference/cli/supabase-storage-cp).
