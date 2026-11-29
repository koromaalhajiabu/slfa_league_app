# Koroma Leone Tech — SLFA Independent Product Portfolio

**Commercial positioning:** Three independently procurable software products. The SLFA may assess, purchase, deploy and support each product separately. Buying one does not require buying the others.

## Product catalogue

| Product | Primary buyer | Primary outcome | Product status |
|---|---|---|---|
| SLFA League Management & Engagement System | Competitions / League Department | Competition information, match administration workflows, club/player visibility and supporter engagement | Existing application; production deployment and acceptance must be assessed separately |
| SLFA National Teams Operations Management System | National Teams Department | Organised call-ups, camps, staff, travel, restricted clearance and equipment workflows | Development preview; not production approved |
| SLFA Finance & Development Project Management System | Finance / Administration / Development | Budget, procurement, supplier, project and financial-control workflows | Development preview; not production approved |

## Independent procurement rule

Each product receives its own:
- discovery and requirements record;
- product demonstration and acceptance plan;
- scope of work and implementation schedule;
- commercial quotation and payment milestones;
- licence / subscription agreement;
- data-processing, ownership, export and retention terms;
- hosting, backup, recovery and security schedule;
- training, support and maintenance plan;
- change-control and exit / handover provisions.

No product is a prerequisite for purchasing another. A combined package may be quoted only when the SLFA explicitly asks for it.

## Product 1 — SLFA League Management & Engagement System

**Purpose:** Support league competition information, operational match workflows, club/player visibility and public engagement.

**Current documented capabilities include:**
- public fixtures, confirmed results, standings, club and player information and media;
- club electronic team-sheet submission and approval workflow;
- referee result and match-record submission workflows;
- Match Commissioner reporting and supporting evidence;
- match-official appointment and accreditation workflows;
- Super Admin matchday oversight and audit history;
- public club/player engagement features and match alerts.

**Boundary:** The product is not represented as a replacement for FIFA Connect, FIFA CMS, DTMS, CAF platforms or other SLFA systems. Any integrations or data imports require SLFA authorisation and technical approval. The existing system's feature set must be demonstrated in the target deployment and tested with SLFA users.

**Buyer:** Competitions / League Department, with executive and ICT oversight.

## Product 2 — SLFA National Teams Operations Management System

**Purpose:** Manage the operational lifecycle of national team assignments.

**Proposed scope:**
- national team and squad workspaces;
- player selection, call-ups, invitations and responses;
- technical and support staff records;
- camps, tournaments, training schedules and event tasks;
- travel itineraries and logistics status;
- restricted medical-clearance workflow and document references;
- equipment inventory and issue/return records;
- role-based access, action history and operational reports.

**Boundary:** The system is not a medical-record platform or clinical system. It should store only the minimum clearance and operational information required by SLFA policy. Clinical records should remain in an appropriately governed health system. Player records should reference approved existing player identifiers where legally and technically authorised. It must not create an unauthorised duplicate player-registration authority.

**Buyer:** National Teams Department / Team Operations, with Medical and ICT input.

## Product 3 — SLFA Finance & Development Project Management System

**Purpose:** Provide controlled workflows for budgets, procurement, suppliers, projects, milestones and financial records.

**Proposed scope:**
- chart of accounts and budget planning;
- budget lines, submissions and approvals;
- supplier and procurement request records;
- procurement-item specifications and supporting documents;
- development-project registers, milestones and evidence;
- accounting journal preparation and controlled posting;
- separation of duties, approval history and audit reporting.

**Boundary:** The application is not automatically a certified statutory accounting, payroll, banking or tax system. Accounting rules, approval thresholds, chart of accounts, reporting formats and external audit requirements must be signed off by the SLFA and its finance advisers. Payments are not initiated unless a separately approved payment integration is specified.

**Buyer:** Finance / Administration / Development, with Internal Audit and ICT input.

## Commercial model

Use a separate quotation for each product. A quotation should itemise:
1. Discovery and requirements confirmation.
2. Configuration and implementation.
3. Data migration / import (where authorised and scoped).
4. Hosting and infrastructure.
5. Security review, backup and recovery.
6. Training and onboarding.
7. Warranty / hypercare period.
8. Annual licence, support and maintenance.
9. Optional integrations and change requests.

Do not publish a fixed price until the buyer, user count, deployment model, data migration, integrations, support hours, recovery objectives and acceptance criteria are known. Quote in the currency and tax treatment agreed with the SLFA. Never imply that a quotation has been approved by the Association.

## Standalone deployment choices

The preferred long-term option is a dedicated Supabase project/database for each separately procured product, under an SLFA-controlled ownership and billing arrangement. A shared development backend is only a temporary development convenience; it must not be described as physical database isolation or an approved production multi-tenant architecture.

Each product must be provisioned with its own:
- project/database and backups;
- authentication configuration and administrator accounts;
- private storage buckets and access policies;
- secrets and environment configuration;
- deployment workflow and release controls;
- export and offboarding process.

Do not move sensitive institutional data into an untested environment. Do not use a production database to trial a new migration.

## Mandatory pre-contract discovery

Before a final offer is made, confirm:
- current SLFA systems, licences, workflows and procurement constraints;
- which capabilities already exist in FIFA / CAF / SLFA systems;
- data controller, data owner, data residency and retention requirements;
- lawful basis and consent/notice for player, staff and medical-related data;
- role matrix and approval authority;
- system integrations and permitted exports;
- expected availability, recovery point and recovery time;
- hosting and ongoing operating budget;
- acceptance tests and SLFA sign-off authority.

## Sales principle

Sell operational outcomes, not feature counts. Demonstrate the exact workflow, quantify the time or control improvement, acknowledge existing systems, and show where the proposed product complements rather than duplicates them.

**Prepared by Koroma Leone Tech.**