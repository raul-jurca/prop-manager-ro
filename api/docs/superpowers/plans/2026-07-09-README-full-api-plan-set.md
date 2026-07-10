# PMS Backend — Full API Implementation Plan Set

> Covers **every endpoint and the complete database schema** in `api/CLAUDE.md`, decomposed into
> independently-executable plans (writing-plans skill: one plan per subsystem). Each plan produces
> working, tested software on its own. Execute in the order below — later plans consume earlier ones.

**Already shipped (not re-planned here):** the auth login slice — `POST /api/auth/login`,
`/confirm-session-override`, `/refresh`, `/logout`, the global `JwtAccessGuard`, `CryptoService`,
`SessionService`, `TokenService`, the error-envelope filter, and the initial 4-model schema.
See `2026-07-08-auth-login-slice.md`.

## Execution order

| # | Plan | Scope | Depends on |
| - | ---- | ----- | ---------- |
| 00 | `2026-07-09-00-foundation-shared-infra.md` | Complete Prisma schema (all tables + relationships), migration, seed, env validation, tenant isolation (AsyncLocalStorage + Prisma extension + interceptor), RBAC (RolesGuard + CASL AbilityGuard), audit + envelope interceptors, pagination DTO | auth slice |
| 01 | `2026-07-09-01-organizations.md` | `/api/organizations/*` — sysadmin CRUD + Org-Admin own-org read/patch with `ORG_ADMIN_LOCKED_FIELDS` enforcement | 00 |
| 02 | `2026-07-09-02-users.md` | `/api/users/*` — list/get/invite/role/toggle-status/delete + transactional user-limit (`USER_LIMIT_REACHED`) | 00, 01 |
| 03 | `2026-07-09-03-properties.md` | `/api/properties/*` — CRUD, OWNER sees own | 00 |
| 04 | `2026-07-09-04-listings.md` | `/api/listings/*` — CRUD + state machine + checklist evaluator + child entities (photos/docs/amenities/pricing/calendar) | 00, 03 |
| 05 | `2026-07-09-05-approvals.md` | `/api/approvals/*` — queue/approve/return/suspend/publish (wraps state machine) | 04 |
| 06 | `2026-07-09-06-files.md` | `/api/files/*` — R2 presign-upload/download/commit + shared `StorageService` | 00 |
| 07 | `2026-07-09-07-branding.md` | `/api/branding/*` — get/patch + public `by-slug` | 00, 06 |
| 08 | `2026-07-09-08-sessions.md` | `/api/sessions/*` — sysadmin session admin + concurrent groups | 00, 09, 10 |
| 09 | `2026-07-09-09-notifications.md` | `/api/notifications/*` + `NotificationsService` | 00, 10 |
| 10 | `2026-07-09-10-realtime.md` | Socket.io `/ws` gateway + `RealtimeService` emit helpers | 00 |
| 11 | `2026-07-09-11-reports.md` | `/api/reports/revenue|occupancy` (derived from Booking) | 00 |
| 12 | `2026-07-09-12-audit.md` | `/api/audit/*` — paginated audit-log queries | 00 |
| 13 | `2026-07-09-13-ota.md` | `/api/ota/*` — channels/connect/resync/disconnect + BullMQ sync worker | 00, 04 |
| 14 | `2026-07-09-14-auth-completion.md` | `POST /api/auth/reset-password[/confirm]` + `MailService` + password-strength rules | auth slice, 00 |

## Cross-module services

- `RealtimeService` (plan 10) → consumed by 02, 04, 08, 09, 13.
- `MailService` (plan 14) → consumed by 02 (invite), 14 (reset).
- `StorageService` (plan 06) → consumed by 07 (branding assets), 04 (listing photos/docs via commit).
- `NotificationsService` (plan 09) → consumed by 04 (transition notifications).
- `ListingStateMachineService` (plan 04) → consumed by 05.

If you execute strictly top-to-bottom, plans 08/09 reference `RealtimeService` (plan 10) before it
exists. Two options: (a) run plan 10 right after 00, or (b) let 08/09 inject `RealtimeService` and
temporarily no-op the emit until 10 lands. Each dependent plan documents the guard.

**Recommended execution order** (satisfies dependencies without stand-ins): `00 → 10 → 14 → 06 →
01 → 02 → 03 → 04 → 05 → 13 → 07 → 08 → 09 → 11 → 12`. Running 10 (Realtime), 14 (Mail), and 06
(Storage) early means 02/04/07/08/09/13 consume the real services instead of the documented no-op
stand-ins.

---

## Reconciliation notes (post-authoring review)

The 14 module plans were authored in parallel; this review resolved the cross-plan overlaps. Apply
these when executing:

1. **CASL is centralized in Plan 00, Task 6.** Its `CaslAbilityFactory` now holds the complete,
   reconciled ability matrix (superset of every module's needs). Plans **01, 03, 04, 07, 09, 11**
   each contain a task/step that *extends* `CaslAbilityFactory` — **SKIP those**; the grants already
   exist in Plan 00. Their remaining tasks (DTOs, repository, service, controller, tests) execute
   normally. If a module's factory test now duplicates one in Plan 00, keep whichever you run first.

2. **§3 vs §6 authorization conflict — resolved toward §3.** CLAUDE.md §6 describes OWNER (and to a
   degree AGENT) as read-only, but §3's endpoint role-lists let OWNER/AGENT `POST`/`PATCH` properties
   and let all authenticated roles `GET` properties/listings/branding. Plan 00's factory grants the
   §3 access so declared endpoint roles actually work. **If you want strict §6 (OWNER read-only),
   tell me and I'll tighten Plan 00 + the property write endpoints instead.**

3. **Schema ownership.** Plan 00 owns the full schema. Plan 01 (Organizations) adds one extra column
   — `Organization.deletedAt` — via its own additive migration for soft-delete. Plan 14
   (Auth-completion) guards its `PasswordResetToken` model creation because Plan 00 already defines it
   (idempotent — no-op if run after 00).

4. **`@Audit` in Plan 14.** Its two reset endpoints carry `// TODO(foundation): @Audit(...)` comments
   written for standalone execution. Since Plan 00 runs first, replace them with the real
   `@Audit({ action: "auth.password_reset_requested" | "auth.password_reset_confirmed", entity: "User" })`.

5. **Deliberate no-op DI ports** (not defects): 02/04/08/09 inject `RealtimeService` and
   NotificationsService `@Optional()`; 05/13 use a no-op `OtaPublishQueue` token; 02 ships stand-in
   `RealtimeModule`/`MailModule`. Following the recommended order above makes most of these real.
