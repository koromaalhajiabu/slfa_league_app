# SLFA League App — Production Readiness and Acceptance Gates

**Prepared:** 27 November 2026  
**Developer:** Koroma Leone Tech  
**Repository:** [koromaalhajiabu/slfa_league_app](https://github.com/koromaalhajiabu/slfa_league_app)  
**Public demonstration:** https://koromaalhajiabu.github.io/slfa_league_app/

## Current verified position

The application is a public competition-information and match-operations platform. It is not a replacement for FIFA Connect, Noda Score or an SLFA registration system.

The current architecture includes separate public and staff workspaces, competition and season administration, division movement controls, electronic team sheets, referee match-record submissions, commissioner reports, matchday operational checks, integrity alerts, result-history controls and public publication workflows.

The current Supabase project was reachable and reported a healthy project status during this review. Public fan-data retrieval and deletion now require a versioned 256-bit browser token generated through the Web Crypto API; the old weak Math.random fallback has been removed from the browser flow. The related fan-data tables were empty when this control was deployed. The public schema contained **93 application tables**, with RLS enabled on all 93.

A final access-denial migration was applied on 27 November 2026. The same review also corrected the public past-season statistics RPC so that only match events with a non-null publication timestamp contribute to public scorers and assists. Verification confirmed that the RPC returns a JSON object and that both goal and assist queries apply the publication filter. No match data was present to expose during this test. Before that migration, 41 RLS-enabled tables had no policies and no direct table grants for `anon` or `authenticated`. The migration added one restrictive `USING (false) / WITH CHECK (false)` policy to each. This makes the intended API denial explicit and keeps those tables blocked if a permissive policy is added later. It did not insert, update or delete application records.

The following operational tables contained no records at the time of review:

| Operational record type | Rows |
|---|---:|
| Matches | 0 |
| Electronic team sheets | 0 |
| Referee match-record submissions | 0 |
| Match Commissioner reports | 0 |
| Integrity alerts | 0 |
| Integrity alert history | 0 |

This means the architecture and UI workflows exist, but the system has not yet demonstrated a complete end-to-end real-match operation.

## Security review findings still open

Supabase advisors returned these findings at the time of review:

| Finding | Count | Interpretation |
|---|---:|---|
| SECURITY DEFINER functions executable by anon | 10 | Review each function's purpose, validation and data exposure. Some are intentionally public, such as a public key or public competition statistics. |
| SECURITY DEFINER functions executable by authenticated users | 64 | Review each function's in-body role and ownership checks. An authenticated grant is not by itself proof of a vulnerability. |
| Leaked-password protection | 1 | Enable and verify in Supabase Auth settings. |
| Multiple permissive RLS policies | 29 | Review policy overlap; do not merge policies without preserving the intended role matrix. |
| Unindexed foreign keys | 85 | Prioritise hot paths and high-volume relations, then add indexes based on measured workload. |
| Unused indexes | 43 | Do not drop automatically; low-volume and new tables may not yet have usage statistics. |

The 41 RLS-without-policy informational findings were addressed by explicit restrictive deny policies and should no longer appear as no-policy findings. Re-run the advisors after this migration to verify the final counts.

**Do not blanket-revoke function execution.** The system relies on role-guarded `SECURITY DEFINER` functions for sensitive actions such as staff invitations, role assignment, result submission, team-sheet submission and approved division movement. Review definitions and their execution grants individually. Do not change a function until its legitimate callers and protections are documented.

Supabase's guidance explains that RLS policies and grants work together, and that `SECURITY DEFINER` functions run with their owner's privileges. See [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Supabase Advisors](https://supabase.com/docs/guides/observability/advisors).

## Required acceptance tests before production use

Use a dedicated staging project with synthetic accounts and fixtures. Do not create test matches or test player records in the live SLFA database.

| Test | Scenario | Expected result |
|---|---|---|
| AT-01 | Public visitor opens competition pages | Only approved public information is visible. |
| AT-02 | Team Official A signs in | Can submit only for the assigned active club and its own fixture. |
| AT-03 | Team Official A attempts another club's fixture | Database rejects the submission. |
| AT-04 | A team sheet is approved | The team official cannot silently change it; a formal return/correction process is required. |
| AT-05 | Main Referee submits a final score | Only the assigned active Main Referee can submit or amend the official result; amendments require a reason and history. |
| AT-06 | Assistant Referee or Match Data Operator attempts to submit a final score | Database rejects the action. |
| AT-07 | Assigned Match Commissioner submits a report | Report is private to the assigned commissioner and association reviewers until authorised publication, if publication is permitted. |
| AT-08 | OCR reads a photographed handwritten form | Extracted text remains unverified until a human checks the original image and saves the corrected text. |
| AT-09 | Super Admin opens the Matchday Command Centre | Missing reports, unresolved score differences and other exceptions are visible; the board does not itself change official records. |
| AT-10 | An authorised result amendment is made | Previous and new values, actor, time and reason are preserved. |
| AT-11 | A player is transferred between divisions | Only an eligible, approved movement can be applied; season history remains intact. |
| AT-12 | Two club users attempt cross-club access | Each can access only permitted records for their own club. |
| AT-13 | Staff account is suspended or role revoked | New privileged actions are denied; session/token revocation behaviour is verified. |
| AT-14 | Network disconnects during referee entry | Local pending entries are not lost; reconnection does not create duplicate submissions. |
| AT-15 | Backup is restored into an isolated project | Database and private evidence files are recoverable and cross-checked. |\n| AT-16 | A short, malformed or legacy fan-data token is submitted | The database rejects access and deletion; only the versioned cryptographic token format is accepted. |
| AT-17 | Referee or Match Commissioner submits accreditation evidence | The submission is owned by the signed-in official, the document remains private, and unrelated officials cannot read it. |
| AT-18 | Super Admin reviews accreditation | Verify/reject/expiry decisions are authorised, rejection requires a reason, and review history receives a decision record. |
| AT-19 | Team Official submits a fixture team sheet | Head Coach and Team Manager are mandatory, optional bench staff are persisted, and the names appear in the inbox, CSV and printable team sheet. |
| AT-20 | Team Official attempts the legacy team-sheet RPC | The database denies the legacy call; the secured bench-staff RPC is required. |

Record the tester, account role, fixture identifier, expected result, actual result, evidence and pass/fail status for every test. Do not use production personal data for this test cycle.

## Pilot exit criteria

A supervised pilot should begin only after the SLFA approves the scope and nominates accountable users. Recommended pilot gates:

1. SLFA approves the competition rules, role matrix, data classifications and official-record authority.
2. All critical security findings are reviewed and dispositioned; Auth leaked-password protection is enabled.
3. All acceptance tests AT-01 to AT-15 pass in staging, or every exception has a formally accepted mitigation.
4. Backup and restore is demonstrated, including private report photographs and publication files.
5. Staff receive role-specific training and a documented support/escalation route.
6. A pilot runbook defines match-day contacts, incident handling, report deadlines, data corrections and rollback.
7. SLFA signs off on data ownership, privacy, retention, hosting, support, maintenance and exit arrangements.

A 30–60 day supervised pilot is a reasonable proposed starting period. The SLFA should decide its duration and scope.

## Operational ownership and safeguards

- The SLFA should retain ownership and control of official competition data under a written agreement.
- Koroma Leone Tech provides the software and technical maintenance; it does not make footballing decisions or certify competition results.
- Only the designated SLFA authority should approve official results, disciplinary decisions and public releases.
- OCR is an assistance tool, not an authority. The original photograph and human verification remain the evidence standard.
- No integration with FIFA Connect or Noda Score should be claimed. Any future integration requires written authorisation, a documented interface and acceptance testing.
- No independent security audit or production certification is claimed by this document.

## Repeatable engineering checks

The repository includes a Node.js built-in test suite and GitHub Actions workflow. It checks required portal files, critical governance modules, local HTML dependencies, service-worker precache coverage and JavaScript syntax. These are static repository checks; they do not replace browser-based role tests, penetration testing, database permission tests or SLFA acceptance.

The read-only SQL review at `supabase/audits/read-only-security-audit.sql` provides repeatable visibility into RLS, direct grants, privileged functions, views, storage bucket visibility and current match-operation record counts.

## Release status update — 29 November 2026

This section supersedes earlier statements in this document about the National Teams and Finance schema not yet being installed.

### Verified deployment and database state

- National Teams and Finance portal front ends are included in the GitHub Pages build from main commit `4351a5c0a62f42abcf841bba420de1753ca724a9`. The latest Pages build/deployment after the encrypted-backup workflow merge completed successfully for main commit `ece67a7eb6b565180e2f6ebddcee271c16695e1a`.
- The repository Platform Quality Gate passed for both commits. These automated checks parse JavaScript and check required files/assets/cache declarations; they are not a substitute for signed-in browser acceptance tests.
- Supabase migration history now records the Pending-profile repair and the National Teams/Finance platform migration as applied.
- Read-only live inspection found 22 institutional tables including `slfa_module_access`; RLS is enabled on all 22. No `anon` table privileges were present on these institutional tables. Authenticated actions are subject to their role/ownership policies.
- Both document buckets are private: `nt-confidential-documents` and `finance-private-documents`. Storage object policies exist for read, insert, update and delete in each bucket.
- The live project currently contains one Auth user and one profile: the Developer account. No operational SLFA Super Admin, National Teams or Finance accounts have been provisioned. Actual role-based sign-in, cross-role browser tests and private-file download tests remain outstanding.
- Supabase Health Advisor returned no findings in the latest review.

### Security and operating limitations

- The latest Security Advisor still reports 11 anonymous-executable and 66 authenticated-executable `SECURITY DEFINER` function warnings in the project. These include legacy League App RPCs and must be reviewed function by function; blanket revocation could break legitimate match, invitation, public-data and administration workflows.
- Leaked-password protection is disabled. Supabase documents that this control is available on Pro and above, so it cannot be enabled on the current Free plan. Configure the strongest password length/complexity available on the current plan, use confirmed email invitations and keep staff account provisioning restricted; reassess this control if the hosting plan changes.
- The current Free plan does not provide automatic daily database backups. An encrypted scheduled database-export workflow is now merged at `.github/workflows/supabase-encrypted-backup.yml`. It does not perform a backup until the repository Actions secrets `SUPABASE_DB_URL` (Session Pooler connection string) and `BACKUP_ENCRYPTION_PASSPHRASE` (unique high-entropy 32+ character passphrase) have been set. It uploads only a GPG AES-256 encrypted artifact; the passphrase must be held separately. Artifacts expire after 14 days and must be downloaded to secure off-site storage under an approved retention policy.
- The database export does not back up Storage API file objects. A separate private object backup, a restore drill into an isolated database, and verification of documents after restoration remain mandatory.
- The three products currently share the same Supabase project/database. Separate Supabase projects, Storage configuration and deployment ownership are still required when each product is independently procured and funded.
- Medical clearance and clinical-note scope, team/event boundaries, financial policies, approval limits, records retention, incident response and data ownership require written SLFA approval.

### Release decision

**Status: deployed development applications — not yet approved for live institutional operations.**

Do not enter real clinical, passport/travel, budget, procurement or accounting information until an authorised SLFA Super Admin and required staff accounts exist, role and private-storage browser acceptance tests pass, Auth controls are reviewed, encrypted database and Storage backups are verified off-site, and a restore drill plus SLFA operational sign-off are complete.


## Governance and recovery hardening update — 30 November 2026

The repository has been updated with the following controls:

- The daily encrypted backup workflow now exports the application database and Storage API objects, verifies its local encrypted archive, and keeps the temporary GitHub artifact for up to 90 days (subject to repository retention settings).
- The workflow supports an optional S3-compatible destination in a separate storage account. When configured, it uploads only ciphertext and its checksum and verifies the remote size, SHA-256 digest and checksum sidecar. If no independent destination is configured, the workflow emits a warning; the GitHub artifact alone is not a durable off-site backup.
- The Developer Panel now links directly to the backup workflow and accurately states that a successful run, off-site copy and isolated restore drill must be verified separately.
- The Audit Trail front-end access list now matches the database feed function: active Developer and Super Admin accounts only. The audit feed remains read-only.
- Automated repository tests now check the backup workflow structure, encryption and off-site verification steps, the Developer monitoring messages, and the Audit Trail role allowlist.

### Actions still required before declaring disaster recovery operational

Configure the three required GitHub Actions secrets: `SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `BACKUP_ENCRYPTION_PASSPHRASE`. For an independent durable copy, also configure all four optional S3 destination secrets described in `docs/supabase-backup-runbook.md`. Never send these values in chat or commit them to the public repository.

Then run the encrypted backup workflow manually, confirm that it completes, verify the artifact and (when configured) the independent object copy, and perform a restore into a separate empty Supabase project. Check application rows, Storage object checksums, private bucket access, Auth onboarding, role permissions and audit history before recording the drill as passed. No restore drill is claimed by this update.

### Remaining security and governance controls

The latest Supabase Security Advisor review returned no critical findings, but it still reports warnings for anonymous- and authenticated-executable `SECURITY DEFINER` functions, overlapping permissive policies, and disabled leaked-password protection. These must be assessed function by function; blanket privilege revocation could break legitimate public or staff workflows. Leaked-password protection remains a plan-dependent dashboard setting and was not enabled by this repository update.

Multi-factor authentication has not been forced on the Developer or future SLFA administrators in this change. Enrol the authorised accounts first, confirm recovery methods, and then approve an MFA requirement for privileged actions so that administrators are not locked out before they can complete enrolment.

The SLFA must still appoint its authorised Super Admin, verify role-specific access with separate accounts, approve data ownership and retention rules, and sign off the operational handover. Repository tests and a green GitHub Pages deployment do not constitute independent penetration testing, restore certification, or formal SLFA production approval.
