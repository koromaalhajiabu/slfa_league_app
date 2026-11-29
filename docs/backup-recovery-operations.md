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

The project is on Supabase's **Free** plan. Supabase's current documentation states that automatic daily database backups are provided on Pro, Team, and Enterprise plans; Free projects must arrange their own exports and off-site backups.

Therefore, automatic daily backup coverage is **not verified and must not be assumed**.

Recommended production option:
1. Upgrade the Supabase organization to Pro or above.
2. Open Supabase Dashboard → Database → Backups and confirm that recent daily backups are listed.
3. If the required recovery point is shorter than the daily backup interval, evaluate Point-in-Time Recovery (PITR) and its additional cost.
4. Keep a separate backup of Storage bucket objects. Database backups do not include the actual files stored through the Storage API.

Free-plan alternative — manual export required:

1. Use a controlled computer with the current Supabase CLI, Docker Desktop (required by the CLI dump container), PostgreSQL tools and a secure off-site destination. Do not put secrets in the public repository or GitHub logs.
2. Obtain the database connection string from Supabase Dashboard → Connect. Enter it interactively into a protected environment variable; do not paste it into a committed script or support chat.
3. Export roles, schema and data separately:

   ```bash
   supabase db dump --remote="$DATABASE_URL" --role-only --file backups/roles.sql
   supabase db dump --remote="$DATABASE_URL" --file backups/schema.sql
   supabase db dump --remote="$DATABASE_URL" --data-only --use-copy -x "storage.buckets_vectors" -x "storage.vector_indexes" --file backups/data.sql
   ```

   The standard CLI dump excludes Supabase-managed schemas such as `auth` and `storage`. The dump therefore does not back up Auth accounts, Storage bucket configuration or Storage file bytes.
4. Copy Storage objects for every bucket separately. For the two new institutional buckets, the CLI supports recursive remote-to-local copies:

   ```bash
   supabase storage cp --experimental --recursive --remote="$PROJECT_REF" ss:///nt-confidential-documents backups/storage/nt-confidential-documents
   supabase storage cp --experimental --recursive --remote="$PROJECT_REF" ss:///finance-private-documents backups/storage/finance-private-documents
   ```

   Repeat for every existing League App bucket. Record bucket settings and recreate bucket definitions/policies from reviewed migrations during recovery.
5. Encrypt the database and file exports before copying them to private off-site storage. Use a separate key-management system; never store the encryption key alongside the backup.
6. Verify file checksums, note the project ref and CLI version, and keep a timestamped backup inventory. Auth users and Auth provider settings must be re-provisioned or separately restored using the documented Supabase process; they are not included in the default CLI database dump.
7. Restore into an isolated recovery environment and verify schema, migration history, row counts, Auth onboarding, RLS and actual file access before declaring the backup usable.
Official guides:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/deployment/ci/backups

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
- Authenticated-executable `SECURITY DEFINER` functions: **65**.

The 11 anonymous endpoints include public league statistics, fan self-service operations protected by a high-entropy browser key, push-subscription preference operations bound to an unguessable push endpoint, the public push key, and bounded app-event logging. These endpoints were not blindly disabled because they support existing public features. The 65 authenticated functions also require function-by-function authorization review; a grant to `authenticated` alone is not proof of authorization. Several functions explicitly check `app_role()` or `auth.uid()`, but this inventory is not a substitute for testing every function with each role.

Security Advisor still needs a manual semantic review of the findings. Do not revoke execute privileges wholesale: doing so can break public fan features and staff workflows. The Developer Panel links directly to the Security Advisor for ongoing review.

## Deployment and verification notes

- The database migration is stored at `supabase/migrations/20261128232310_developer_operational_monitoring_snapshot.sql` and `supabase/migrations/20261128232445_move_developer_ops_snapshot_to_private_schema.sql`.
- The RPC was created in the live database. A direct SQL-editor call without a signed-in Developer identity is expected to be rejected; verify the dashboard by signing into the Developer portal and using **Refresh reliability checks**.
- The operational panel shows historical failed runs even when their cron job has since been unscheduled. The failure detail includes the job ID and last error so historical noise can be distinguished from active failures.
- The database function does not create or upload backups. It reports the verified state honestly; an off-site database export, Storage-object backup, and isolated restore drill remain outstanding.

## Outstanding items

- Confirm daily backup availability in Dashboard → Database → Backups after upgrading to a plan that includes automatic backups, or establish the Free-plan off-site export process.
- Establish separate Storage object backups.
- Complete and document an isolated restore drill.
- Review the Supabase Security Advisor warnings for exposed `SECURITY DEFINER` functions separately. Do not revoke them indiscriminately; verify each function's intended caller and authorization checks first.

## Current institutional release status — 29 November 2026

The National Teams / Finance database migration is installed, but no backup was performed as part of this release and no restore drill is recorded. The project remains on Supabase Free, so automatic daily database backup coverage is not available. Database exports and Storage object copies must be scheduled and stored off-site before real medical, travel or finance records are entered.

The Security Advisor reports leaked-password protection disabled. Supabase documents this feature as Pro-plan-and-above; no paid plan change was made. The current Security Advisor also reports 11 anonymous-executable and 66 authenticated-executable legacy SECURITY DEFINER functions that require individual review. Do not revoke them wholesale.

Current Supabase instructions (checked 29 November 2026): [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [CLI database dump flags](https://supabase.com/docs/reference/cli/global-flags), and [CLI Storage copy](https://supabase.com/docs/reference/cli/supabase-storage-cp).
