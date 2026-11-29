# SLFA Institutional Systems — Implementation and Release Notes

## Current implementation status

Two separate application frontends and one additive database migration have been prepared on the Git branch:

- Branch: \`feature/slfa-national-teams-finance\`
- National Teams Operations: \`national-teams.html\`
- Finance & Project Management: \`finance-management.html\`
- Database migration: \`supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql\`

These changes are **not merged into \`main\`, not deployed through GitHub Pages, and the database migration has not been applied to Supabase production**. The existing League App remains unchanged on its main branch.

## Architecture

The two applications reuse the existing SLFA Supabase project and its authentication identities, but have separate frontends, application roles, database tables, navigation and access checks.

The existing public League App schema remains the source for competition, club and domestic player records. New National Teams player records can link to an existing domestic player through \`domestic_player_id\` and to a club through \`current_club_id\`. Foreign-based or otherwise unregistered players can still be recorded in the National Teams registry.

The new tables use distinct prefixes and restrictive Row Level Security (RLS). New tables receive explicit authenticated grants and no anonymous table access. The private document buckets are:

- \`nt-confidential-documents\`
- \`finance-private-documents\`

This is **application-level separation and database RLS inside one Supabase project**, not physical infrastructure isolation. If the SLFA requires a separately controlled database, billing account, or stronger operational isolation for finance, that should be implemented as a separate Supabase project after a cost and data-governance decision.

## National Teams Operations

The application modules are:

1. National team register (senior men, senior women, age groups and other selections).
2. Player registry, with links to existing domestic registration records.
3. Technical and support staff.
4. Camps, tournaments, friendlies and international events.
5. Player call-ups and response status.
6. Travel, itinerary and visa tracking.
7. Medical clearance status and restricted supporting documents.
8. Equipment inventory.
9. Super Admin-controlled application access.

Application roles:

- \`NT_SYSTEM_ADMIN\`
- \`NT_TEAM_MANAGER\`
- \`NT_COACH\`
- \`NT_MEDICAL_OFFICER\`
- \`NT_LOGISTICS_OFFICER\`
- \`NT_EQUIPMENT_OFFICER\`

Medical clearance data is limited to the National Teams Administrator and Medical Officer. Travel details and private travel documents are limited to the National Teams Administrator and Logistics Officer. Existing domestic player identifiers are not copied into public-facing views by this application.

This is an operations and clearance register, not a clinical electronic medical record or a substitute for a licensed medical-record system.

## Finance & Project Management

The application modules are:

1. Chart of accounts.
2. Departmental budgets and budget lines.
3. Supplier register and contract document references.
4. Procurement requests and item specifications.
5. Development projects and milestones.
6. Double-entry journal preparation, supporting vouchers and posting.
7. Finance audit trail.
8. Super Admin-controlled finance access.

Application roles:

- \`FINANCE_ADMIN\`
- \`ACCOUNTANT\`
- \`PROCUREMENT_OFFICER\`
- \`PROJECT_MANAGER\`
- \`INTERNAL_AUDITOR\`
- \`EXECUTIVE_APPROVER\`

The database design separates preparer and approver permissions for submitted budgets, procurement requests and accounting journals. A journal must contain at least two lines, have non-zero and equal debit and credit totals, and be posted by an authorised user other than its preparer.

This first implementation is a finance and project-control foundation. It is not yet a complete statutory accounting package: bank reconciliation, tax/VAT reporting, payroll, fixed-asset depreciation, multi-currency revaluation, chart-of-account approval rules, payment gateway/bank integrations, and formal audit export requirements need SLFA finance review before being represented as supported capabilities.

## Audit and access control

- Existing Supabase Auth identities are reused.
- The existing \`user_profiles\` table remains the master identity/SLFA staff directory.
- Module-specific roles are held in \`slfa_module_access\`, one role per user per application.
- The SLFA Super Admin assigns application roles. Developer accounts are explicitly excluded from module role assignment.
- The Developer frontend mode displays only labelled fictional preview rows. It must not read or write operational, medical or financial application records.
- All new application tables use RLS.
- Application audit events are written to \`slfa_module_audit_log\`; trigger functions are placed in the existing private schema and are not callable as public client RPCs.
- The two new Storage buckets are private and use folder-based role policies.
- The finance journal posting function uses invoker rights and relies on table RLS for the separate-approver boundary.

RLS and Storage policies are defence in depth. They still require role-by-role tests using separate authenticated test accounts before production use.

Finance Admins can assign a project manager by using the account UUID shown in the Finance access register. The database rejects a project assignment unless that UUID belongs to an active SLFA account with an active `PROJECT_MANAGER` Finance role.

## Current verification and release blockers

The initial read-only database inspection found:

- Supabase project status: active and healthy.
- PostgreSQL: version 17.
- Database size at audit: approximately 44 MB.
- 95 existing public tables; all had RLS enabled at the time of inspection.
- The existing project was on the Free plan.
- The only registered profile at that point was a Developer account. There were no active SLFA Super Admin, finance, or national-team users available for end-to-end role testing.
- Existing competition tables already cover electronic team sheets, referee submissions, Match Commissioner reports, officials, clubs and domestic players. These systems are not duplicated by the two new applications.

Before production deployment:

1. Validate the complete migration against an isolated development database. Do not use production as the first migration test.
2. Run Supabase Security and Performance Advisors after migration and inspect each new policy, trigger and function.
3. Add separate test users for Super Admin, every National Teams role and every Finance role. Verify allowed and denied reads, inserts, updates, deletes and Storage downloads.
4. Test that the Developer account sees fictional preview data only and cannot obtain a module role or read real records.
5. Configure the required backup plan, separately back up Storage objects, and complete a documented isolated restore drill.
6. Confirm Data API schema exposure and explicit grants for the new tables.
7. Confirm SLFA approval workflows, financial approval thresholds, currency rules, document retention, privacy notices, medical-data handling, and records ownership.
8. Obtain SLFA acceptance of the user manuals, training, support and incident-response arrangements.
9. Merge the reviewed branch to \`main\` and verify GitHub Pages publication only after the database migration and production checks are complete.

The Supabase organisation was on the Free plan at the time of the audit. Automatic daily database backups are not provided on that plan, and database backups do not include Storage objects. An isolated restore drill had not been documented. Therefore, real confidential financial, travel or medical records should not be entered into production until backup and recovery controls are established.

## Development and deployment links

- [Development branch](https://github.com/koromaalhajiabu/slfa_league_app/tree/feature/slfa-national-teams-finance)
- [National Teams application source](https://github.com/koromaalhajiabu/slfa_league_app/blob/feature/slfa-national-teams-finance/national-teams.html)
- [Finance application source](https://github.com/koromaalhajiabu/slfa_league_app/blob/feature/slfa-national-teams-finance/finance-management.html)
- [Database migration source](https://github.com/koromaalhajiabu/slfa_league_app/blob/feature/slfa-national-teams-finance/supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql)
- [Super Admin launch-link source](https://github.com/koromaalhajiabu/slfa_league_app/blob/feature/slfa-national-teams-finance/super-admin.html)

The application pages are currently development-branch source files only. Their public GitHub Pages URLs should not be treated as production endpoints until the branch is reviewed, merged, the migration is applied and role tests pass.
