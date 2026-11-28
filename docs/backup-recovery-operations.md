# SLFA League App — Backup, Recovery and Operations Runbook

Last reviewed: 2026-11-28  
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

## Backup status and required action

The project is on Supabase's **Free** plan. Supabase's current documentation states that automatic daily database backups are provided on Pro, Team, and Enterprise plans; Free projects must arrange their own exports and off-site backups.

Therefore, automatic daily backup coverage is **not verified and must not be assumed**.

Recommended production option:
1. Upgrade the Supabase organization to Pro or above.
2. Open Supabase Dashboard → Database → Backups and confirm that recent daily backups are listed.
3. If the required recovery point is shorter than the daily backup interval, evaluate Point-in-Time Recovery (PITR) and its additional cost.
4. Keep a separate backup of Storage bucket objects. Database backups do not include the actual files stored through the Storage API.

Free-plan alternative:
1. Run Supabase CLI database exports on a controlled machine or private CI runner.
2. Export roles, schema, and data separately using the current CLI backup guide.
3. Encrypt the exports before sending them to private off-site object storage.
4. Keep credentials in a secret manager. Never commit database dumps, connection strings, access tokens, or service-role keys to this public repository.
5. Back up Storage bucket objects separately. The standard `supabase db dump` command excludes Supabase-managed schemas such as `auth` and `storage`; it is not a complete project backup by itself.
6. Record the backup timestamp, project ref, CLI version, file checksums, and completion status.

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

## Outstanding items

- Confirm daily backup availability in Dashboard → Database → Backups after upgrading to a plan that includes automatic backups, or establish the Free-plan off-site export process.
- Establish separate Storage object backups.
- Complete and document an isolated restore drill.
- Review the Supabase Security Advisor warnings for exposed `SECURITY DEFINER` functions separately. Do not revoke them indiscriminately; verify each function's intended caller and authorization checks first.
