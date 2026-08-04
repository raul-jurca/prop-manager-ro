# PMS Backend — Architecture & Component Reference

A complete map of the NestJS backend (`api/`) built across the full-API plan set: every
controller, service, repository, module, DTO, guard, interceptor, filter, decorator, and
how they wire together — down to the database.

- **Stack:** NestJS 11 · Prisma 6 · PostgreSQL 15 · custom JWT auth (`@nestjs/jwt` + `passport-jwt`) ·
  BullMQ + Redis · Socket.io · Resend (email) · Cloudflare R2 (storage) · CASL (RBAC) ·
  `class-validator`/`class-transformer` · bcrypt.
- **Global prefix:** every route is under `/api` (`app.setGlobalPrefix("api")`).
- **Multi-tenant:** single Postgres DB, single schema; tenant isolation enforced at the
  application layer from the JWT's `organization_id` (never from body/URL/header).
- **Test posture:** 480 unit tests (Jest) + 84 e2e tests (Supertest) at time of writing.

---

## 1. Request lifecycle (how a call flows end-to-end)

```
HTTP request  →  /api/<route>
   │
   ▼
┌─────────────────────────────────────────────────────────────────────┐
│ GLOBAL GUARDS  (run in registration order — app.module.ts)            │
│   1. JwtAccessGuard   → authenticate: verify access JWT via the       │
│                          "jwt-access" Passport strategy, then confirm │
│                          the UserSession (payload.sid) is still active.│
│                          @Public() routes skip this entirely.         │
│   2. RolesGuard       → @Roles(...) allow-list; SYSTEM_ADMINISTRATOR   │
│                          always passes; else 403 FORBIDDEN.            │
│   3. AbilityGuard     → CASL @CheckAbilities({action,subject}); builds │
│                          the caller's ability set; else 403.          │
└─────────────────────────────────────────────────────────────────────┘
   │  (req.user = AccessTokenPayload is now populated)
   ▼
┌─────────────────────────────────────────────────────────────────────┐
│ GLOBAL INTERCEPTORS (pre-handler, in order)                           │
│   1. TenantInterceptor → derive the tenant scope from req.user and    │
│      open an AsyncLocalStorage (ALS) context for the whole handler.   │
│   2. AuditInterceptor  → (defers; acts on the response, see below)    │
│   3. EnvelopeInterceptor → (defers; acts on the response)             │
└─────────────────────────────────────────────────────────────────────┘
   │
   ▼
ValidationPipe (global)  → validate + transform the DTO; reject unknown
                           fields (whitelist + forbidNonWhitelisted).
   │
   ▼
Controller method  → thin: reads @CurrentUser()/@OrganizationId()/@Body()/
                     @Query()/@Param(), delegates to a Service.
   │
   ▼
Service  → business rules, authorization refinements, cross-module calls.
   │
   ▼
Repository  → the ONLY place that touches Prisma. Uses either
             `prisma.tenant.<model>` (tenant-guarded) or `prisma.<model>`
             (base client) depending on the model.
   │
   ▼
PostgreSQL (via Prisma Client, optionally $extends tenant guard)
   │
   ▲  response bubbles back up
┌─────────────────────────────────────────────────────────────────────┐
│ GLOBAL INTERCEPTORS (post-handler)                                    │
│   AuditInterceptor   → if the handler carries @Audit(...), write an   │
│                        AuditLog row (fire-and-forget) with actor/org/  │
│                        entityId extracted from the result.            │
│   EnvelopeInterceptor→ if the handler carries @UseEnvelope(), wrap the│
│                        result as { data }.                            │
└─────────────────────────────────────────────────────────────────────┘
   │  on any thrown HttpException:
   ▼
HttpExceptionFilter (global) → serialize to the standard error envelope
                               { statusCode, code, message, errors? }.
```

**Bootstrap (`src/main.ts`):** creates the app, mounts `cookie-parser` (refresh token is an
httpOnly cookie), sets the `/api` prefix, installs the global `ValidationPipe`, enables CORS
from `CORS_ORIGINS`, and listens on `PORT` (7003).

**Composition root (`src/app.module.ts`):** imports `ConfigModule` (with `validateEnv`),
`PrismaModule`, and all 15 feature modules; registers the three guards, three interceptors, and
the exception filter as global `APP_GUARD`/`APP_INTERCEPTOR`/`APP_FILTER` providers, plus the
`CaslAbilityFactory`.

---

## 2. Shared foundation (`src/common`, `src/prisma`, `src/config`)

### 2.1 Prisma layer (`src/prisma`)

| File | Role |
| --- | --- |
| `prisma.service.ts` | Extends `PrismaClient`; connects/disconnects on module lifecycle. Exposes **two clients**: the base client (`this.<model>`) and `this.tenant` (`this.$extends(tenantExtension)`) — the tenant-guarded client. |
| `prisma-tenant.extension.ts` | A Prisma client extension that, for every query on a **tenant-scoped model**, reads the ALS tenant store and (a) injects `organization_id` into the `where` of reads/`updateMany`/`deleteMany`, and (b) injects `organization_id` into `create`/`createMany` data. Exposes `TENANT_SCOPED_MODELS` (the set of `organization_id`-bearing models) and `buildTenantWhere`. |
| `tenant-context.ts` | The `AsyncLocalStorage<TenantStore>` itself. `TenantStore = { organizationId, isSysAdmin, bypass }`. Helpers: `runWithTenant`, `runWithBypass` (sysadmin cross-tenant escape hatch), `getTenantStore`. |
| `prisma.module.ts` | `@Global()` module exporting `PrismaService`, so every module can inject it without re-importing. |

**Why two clients:** platform-level tables (`Organization`, `User`, `UserSession`,
`RefreshToken`, `PasswordResetToken`, `AuditLog`) have **no** `organization_id` and are queried
via the **base** client. Business tables (Property, Listing + children, Booking, OtaSync,
Notification, TenantBranding, Message*) are queried via `prisma.tenant.<model>` so the extension
auto-scopes them. Tenant-scoped by-id lookups therefore use `findFirst`/`updateMany`/`deleteMany`
(never `findUnique`/`update`/`delete`), so the extension can inject the `where`.

### 2.2 Guards (`src/common/guards`, `src/modules/auth/guards`)

| Guard | Registered | Behavior |
| --- | --- | --- |
| `JwtAccessGuard` (auth module) | global `APP_GUARD` #1 | Extends `AuthGuard("jwt-access")`. Skips `@Public()` routes; otherwise delegates to the `JwtAccessStrategy`, which verifies the token **and** re-checks `UserSession.isActive` on every request (returns `401 { message: "SESSION_TERMINATED" }` if the session was killed). |
| `RolesGuard` | global `APP_GUARD` #2 | Reads `@Roles(...)`; no decorator ⇒ allow. `SYSTEM_ADMINISTRATOR` always passes. Otherwise the caller's role must be in the list, else `403 FORBIDDEN`. |
| `AbilityGuard` | global `APP_GUARD` #3 | Reads `@CheckAbilities(...)`; builds the caller's CASL ability via `CaslAbilityFactory` and requires every rule to pass, else `403`. |
| `WsJwtGuard` (realtime) | per-gateway | Authenticates the Socket.io handshake token. |

### 2.3 Interceptors (`src/common/interceptors`)

| Interceptor | Registered | Behavior |
| --- | --- | --- |
| `TenantInterceptor` | global #1 | Reads `req.user` and opens an ALS `TenantStore` for the handler: no user ⇒ `bypass` (public routes); `SYSTEM_ADMINISTRATOR` ⇒ scope from `?organizationId=` (or `bypass` if absent — sees all); everyone else ⇒ their JWT `organization_id`. This is what makes `prisma.tenant.*` scoping automatic. |
| `AuditInterceptor` | global #2 | Exports the `@Audit({action,entity})` decorator. On handlers carrying it, writes an `AuditLog` row after the response resolves (actor/org from `req.user`, `entityId` from `result.id`, plus IP + user-agent). Fire-and-forget. |
| `EnvelopeInterceptor` | global #3 | Exports the `@UseEnvelope()` decorator. Wraps the result as `{ data }` only for opted-in handlers (most endpoints build their own envelope explicitly). |

### 2.4 Filter (`src/common/filters/http-exception.filter.ts`)

Global `@Catch()` filter producing the standard error envelope
`{ statusCode, code, message, errors? }`. Maps status→code (`400→VALIDATION_ERROR`,
`401→UNAUTHENTICATED`, `403→FORBIDDEN`, `404→NOT_FOUND`, `409→CONFLICT`,
`422→CHECKLIST_INCOMPLETE`, else `INTERNAL_ERROR`). Two **raw pass-throughs** the frontend
matches verbatim: `401 { message: "SESSION_TERMINATED" }` and the login
`ACTIVE_SESSION_EXISTS` conflict body. Any exception payload that already carries a machine
`code` (e.g. `USER_LIMIT_REACHED`, `LOCKED_FIELD`) is preserved as-is.

### 2.5 Decorators (`src/common/decorators`)

| Decorator | Kind | Purpose |
| --- | --- | --- |
| `@Roles(...roles)` | metadata | Consumed by `RolesGuard`. |
| `@CheckAbilities(...rules)` | metadata | `{action, subject}[]` consumed by `AbilityGuard`. |
| `@Audit({action, entity})` | metadata | Consumed by `AuditInterceptor`. (Lives in `interceptors/audit.interceptor.ts`.) |
| `@UseEnvelope()` | metadata | Consumed by `EnvelopeInterceptor`. |
| `@Public()` | metadata | Marks a route to skip `JwtAccessGuard`. |
| `@CurrentUser()` | param | Returns `req.user` (`AccessTokenPayload`). |
| `@OrganizationId()` | param | Resolves the effective org id (JWT, or sysadmin's `?organizationId=`); **throws 400 if null**, which is how sysadmin endpoints force an explicit org. |

### 2.6 CASL (`src/common/casl`)

`CaslAbilityFactory.createForUser(user)` is the **single source of truth** for abilities
(reconciles CLAUDE.md §3 endpoint access with §6 role prose; §3 wins on conflict). Summary:

| Role | Abilities |
| --- | --- |
| `SYSTEM_ADMINISTRATOR` | `manage all` |
| `ORG_ADMIN` | `manage` Organization/User/Property/Listing/TenantBranding; `read` AuditLog/Report/Notification |
| `PUBLISHING_MANAGER` | `read` Property/Listing/TenantBranding/Notification; `update` Listing; `manage` OtaSync |
| `AGENT` | `read/create/update` Property & Listing; `read` TenantBranding/Notification |
| `OWNER` | `read/create/update` Property; `read` Listing/Report/TenantBranding/Notification |
| `DEVELOPER` | `read` Property/Listing/AuditLog/TenantBranding/Notification |

`ability.types.ts` defines `AppAbility`, `RequiredRule`, and the subject union.

### 2.7 Common services & DTO

| File | Role |
| --- | --- |
| `services/crypto.service.ts` | bcrypt hashing (passwords cost 12, tokens cost 10), signed-token helpers. |
| `services/password-policy.service.ts` + `common-passwords.blocklist.ts` | Enforces the password rules (≥10 chars, mixed case, digit, special, no 4× repeats, breach blocklist). |
| `services/storage.service.ts` | Cloudflare R2 presign (upload/download) + R2 key naming. |
| `dto/pagination-query.dto.ts` | Base `PaginationQueryDto` with `pageValue`/`limitValue`/`skip`/`wantsEnvelope` getters (clamps `1 ≤ page`, `1 ≤ limit ≤ 100`). Extended by list DTOs. |

### 2.8 Config (`src/config/env.validation.ts`)

`class-validator`-backed `validateEnv` run by `ConfigModule`; boot fails fast on missing/invalid
env. Validates `DATABASE_URL`, `JWT_*`, `REDIS_URL`, `CORS_ORIGINS`, `FRONTEND_URL`, `PORT`,
`NODE_ENV`, etc.

---

## 3. Database schema (`prisma/schema.prisma`)

**Enums:** `Role`, `UserStatus`, `MfaMethod`, `OrgStatus`, `OrgPlan`, `LegalForm`,
`BillingStatus`, `PropertyStatus`, `PropertyType`, `ListingStatus`, `OtaPlatform`,
`OtaSyncState`, `DeviceType`, `DocumentKind`, `NotificationType`.

**Models (21)** — platform-level tables carry no `organization_id`; business tables do
(and appear in `TENANT_SCOPED_MODELS`):

| Model | Scope | Notes / key relations |
| --- | --- | --- |
| `Organization` | platform | Tenant root. `plan`, `maxUsers`, denormalized `currentUserCount`, billing, `subdomain`, soft-delete (`deletedAt`, migration 3). |
| `TenantBranding` | tenant | 1-1 with Organization; `slug` (unique, public lookup), logo/login-image/colors. |
| `User` | platform | `passwordHash` (never returned), `role`, `status`; `organization_id` NULL for sysadmin. |
| `UserSession` | platform | Device/browser/IP; `isActive` re-checked every request; single-session policy. |
| `RefreshToken` | platform | Hashed; rotation chain (`replacedById`, `revokedAt`). |
| `PasswordResetToken` | platform | Hashed; single-use. |
| `Property` | tenant | `owner_id` → User; type/status/geo. |
| `Listing` | tenant | Core workflow entity; `status` (state machine), `assigned_agent_id`, readiness fields. |
| `ListingPhoto` / `ListingDocument` / `ListingAmenity` / `ListingPricing` / `ListingCalendarBlock` | tenant | Listing children feeding the checklist. |
| `ListingStatusTransition` | tenant | Append-only transition log. |
| `Booking` | tenant | Feeds Reports (revenue/occupancy). |
| `OtaSync` | tenant | Per (listing, platform) channel state `PENDING→SYNCING→SYNCED/FAILED`. |
| `MessageThread` / `MessageThreadParticipant` / `Message` | tenant | Messaging (schema only in this phase). |
| `Notification` | tenant | Per-user inbox; `readAt`; `type`. |
| `AuditLog` | platform | Append-only; written by `AuditInterceptor`; `before`/`after` JSON. |

**Migrations:** `init_auth` → `add_business_schema` → `organization_soft_delete`.
`prisma/seed.ts` seeds the `demo` org + one user per role (`Password123!`) + demo branding.

---

## 4. Feature modules

Each module follows the same shape: **Controller** (thin HTTP) → **Service** (business logic)
→ **Repository** (Prisma). DTOs validate input; mappers shape output to the frontend contract.

### 4.1 Auth (`/api/auth`)
- **Controller:** `POST login` · `confirm-session-override` · `refresh` · `logout` ·
  `reset-password` · `reset-password/confirm` (all `@Public()` except `logout`).
- **Services:** `AuthService` (login/override/refresh/logout/reset orchestration),
  `TokenService` (`signAccess`/refresh issuance + rotation; returns `AuthSession {token, expiresAt}`),
  `SessionService` (`UserSession` lifecycle: `create`, `isActive`, `findActiveByUser`,
  `deactivateOne`, `deactivateAllForUser`; also UA parsing → device/browser/OS).
- **Strategy/Guard:** `JwtAccessStrategy` ("jwt-access") validates token + live session;
  `JwtAccessGuard` is the global authenticator.
- **DTOs:** login, confirm-override, reset-password, confirm-reset.
- **Contract highlights:** single active session per user → login returns **409
  `ACTIVE_SESSION_EXISTS`** with a `confirmToken`; override revokes prior sessions and emits
  `session:terminated`. Refresh token is an httpOnly cookie; rotation revokes the old row.
- **Exports:** `SessionService`, `PasswordPolicyService` (consumed by Sessions & Users).

### 4.2 Organizations (`/api/organizations`)
- **Controller:** `GET /` (sysadmin) · `GET /:id` · `POST /` · `PATCH /:id` · `PUT /:id` · `DELETE /:id`.
- **Service/Repository/Mapper/Types:** CRUD + `SystemOrganization` mapping.
- **Key rule:** `organizations.locked-fields.ts` — `ORG_ADMIN` `PATCH` rejects any
  `ORG_ADMIN_LOCKED_FIELDS` (plan, limits, billing, cui, subdomain, …) with **403 `LOCKED_FIELD`**.
  Base client (platform table).

### 4.3 Users (`/api/users`)
- **Controller:** `GET /` · `GET /:id` · `POST /invite` · `PATCH /:id/role` ·
  `POST /:id/toggle-status` · `DELETE /:id` (`ORG_ADMIN`; sysadmin passes RolesGuard).
- **Service:** owns the **user-limit transaction** — invite/activate re-check
  `currentUserCount >= maxUsers` (**403 `USER_LIMIT_REACHED`**) and increment/decrement
  `Organization.currentUserCount` in the same `$transaction`; emits `org:user-count-changed`
  and invite email via `MailService`.
- **Mapper:** strips `passwordHash`.

### 4.4 Properties (`/api/properties`)
- **Controller:** `GET /` · `GET /:id` (all roles) · `POST /` · `PATCH /:id`
  (`ORG_ADMIN`/`AGENT`/`OWNER`).
- **Service/Repository/Mapper:** tenant-scoped; `OWNER` sees only own (`owner_id`); maps
  `PropertyType` diacritics (`Vilă`/`Cameră`) at the boundary. New properties seed to `ONBOARDING`.

### 4.5 Listings (`/api/listings`) — the workflow core
- **Controller:** `GET /` · `GET /:id` · `POST /` · `PATCH /:id` (status field rejected here) ·
  `POST /:id/transition` · `GET /:id/checklist`.
- **State machine (`state-machine/`):**
  - `valid-transitions.ts` — `VALID_TRANSITIONS` map + role×transition matrix.
  - `checklist.evaluator.ts` — the 7-section gate (general/photos/amenities/pricing/rules/
    calendar/documents) that must pass before `IN_PROGRESS → READY_FOR_APPROVAL`.
  - `listing-state-machine.service.ts` — the **only** writer of `Listing.status`. Every
    transition enforces: legal edge, role, tenant match, reason lengths, checklist re-eval;
    then in one `$transaction` writes the Listing + `ListingStatusTransition` + `AuditLog`;
    then emits `listing:status-changed` and creates `Notification` rows. Returns
    `ListingResponse` (mapper shape).
- **Mapper:** `toListingResponse` / `toListingDetailResponse`.
- **Exports:** `ListingStateMachineService`, `ChecklistEvaluator` (consumed by Approvals).

### 4.6 Approvals (`/api/approvals`) — manager-intent wrapper over the state machine
- **Controller (`@Roles(PUBLISHING_MANAGER)`):** `GET /queue` · `POST /:id/approve` ·
  `/return` · `/suspend` · `/publish` (each `@CheckAbilities` + `@Audit`).
- **Service:** delegates each intent to `ListingStateMachineService.transition(...)`
  (`approve→APPROVED`, `return→RETURNED_TO_AGENT` reason ≥20, `suspend→SUSPENDED` reason ≥10,
  `publish→LIVE`). `publish` then calls `OtaPublishQueue.enqueuePublish(...)` **only after** a
  successful transition.
- **Repository:** `findQueue()` — listings in `READY_FOR_APPROVAL`/`PENDING_APPROVAL`.
- **DTOs:** `ReturnListingDto` (≥20), `SuspendListingDto` (≥10).
- **Port:** `OTA_PUBLISH_QUEUE` token + `OtaPublishQueue` interface. The module provides the real
  OTA queue by importing `ListingsModule`; the OTA push runs through `OtaService.enqueuePublish`.

### 4.7 OTA (`/api/ota`) — channel sync via BullMQ
- **Controller (`@Roles(PUBLISHING_MANAGER)`, subject `OtaSync`):** `GET /channels` ·
  `POST /listings/:id/connect` (201) · `POST /listings/:id/resync` · `DELETE /listings/:id/:platform` (204).
- **Service:** `getChannels` (groups `OtaSync` rows by listing), `connect`/`resync`
  (upsert PENDING + enqueue a job; 404 if listing/channel missing), `disconnect`,
  `enqueuePublish` (one job per platform). **Security:** credentials are validated then
  **discarded** — never persisted, never placed in the Redis payload.
- **Processor (`OtaSyncProcessor`, BullMQ `WorkerHost`):** consumes the `ota-sync` queue and
  walks `PENDING→SYNCING→SYNCED` (or `→FAILED` + rethrow), emitting `ota:sync-state` after each
  state write. Runs with **no** ALS context, so it writes via `OtaRepository.setState(...)` on the
  **base client** with an explicit `organization_id` filter.
- **Repository:** tenant reads (`listForOrg`/`findChannel`/`findListing`/`upsertPending`/
  `deleteChannel`) + worker-path `setState`.
- **Module:** configures the BullMQ root connection from `REDIS_URL` and registers the
  `ota-sync` queue; wires `OTA_REALTIME` → the real `RealtimeService`. **Exports `OtaService`.**

### 4.8 Branding (`/api/branding`)
- **Controller:** `GET /:orgId` (any authenticated role, own org) · `PATCH /:orgId`
  (`ORG_ADMIN`/sysadmin, `@Audit`) · `GET /by-slug/:slug` (**`@Public()`** — pre-login logo lookup).
- **Service:** own-org-or-sysadmin access (403 otherwise); 404 if no row; 409 if `slug` belongs
  to another org; public `getBySlug` returns `DEFAULT_BRANDING` for unknown slugs.
- **Repository:** `findByOrgId`/`updateByOrgId` (tenant client) + `findBySlug` (**base** client —
  the public route has no tenant context).
- **Types/Mapper:** `TenantBrandingResponse` (camelCase, no timestamps) + `DEFAULT_BRANDING`.
- **Responses are raw** (no envelope), matching the frontend `TenantBranding` type.

### 4.9 Sessions (`/api/sessions`)
- **Controller:** `GET /` · `GET /concurrent` (sysadmin) · `DELETE /:sessionId`
  (**self OR sysadmin**, row-level — no `@Roles`) · `DELETE /user/:userId` · `POST /user/:userId/notify`
  (sysadmin). Mutations `@Audit` + 204.
- **Service:** `list`/`concurrentGroups` (maps rows + resolves org names), `terminate`
  (404/403 checks, deactivate in `$transaction` via auth `SessionService`, emit
  `session:terminated`), `terminateAllForUser`, `notifyUser` (creates a `GENERIC` Notification,
  never touches sessions).
- **Repository:** base client (`UserSession` platform table) + a second `Organization` name lookup
  (no relation exists on `UserSession`).
- **Utils (pure, unit-tested):** `toUserSessionDto`, `groupConcurrentSessions` (≥2 sessions,
  `isFlagged` if any suspicious), `assertCanTerminateSession` (self-or-sysadmin).
- **Raw array responses.** Imports Auth + Realtime + Notifications modules.

### 4.10 Notifications (`/api/notifications`)
- **Controller (auth-only — personal inbox, no role gate):** `GET /` (`{data,meta}`) ·
  `POST /:id/read` (200, raw row, `@Audit`) · `POST /read-all` (204) · `DELETE /:id` (204).
- **Service:** `create` (the **cross-module producer** — Listings/Sessions call it; writes the row
  and emits `notification:new` via an `@Optional()` `RealtimeService`), `listForUser`
  (unread filter + pagination + `{data,meta}`), `markRead`/`remove` (404 if missing/not-owned),
  `markAllRead`. Every query scoped by `user_id = jwt.sub`.
- **Repository:** tenant client; `create`/`findManyForUser`/`countForUser`/`markRead`/
  `markAllRead`/`remove`.
- **Exports `NotificationsService`.**

### 4.11 Reports (`/api/reports`) — computed from `Booking`, not stored
- **Controller (`@Roles(OWNER, ORG_ADMIN, SYSTEM_ADMINISTRATOR)`, subject `Report`):**
  `GET /revenue` · `GET /occupancy`. `@OrganizationId()` forces sysadmin to pass `?organizationId=`.
- **Service:** resolves the `[from,to]` window, scopes `OWNER` to own properties, aggregates via
  pure utils, returns raw `RevenueReport {total,currency:"RON",series}` / `OccupancyReport
  {averagePct,series}` (matches `ui/src/types/report.types.ts`).
- **Repository:** tenant-scoped `findBookingsOverlappingRange` + `countProperties`.
- **Utils (pure):** `resolveDateRange` (trailing-30-day default, ≤366-day guard, 400 on `from>to`),
  `enumerateDays`, `computeRevenueSeries` (checkIn-day attribution, zero-filled),
  `computeOccupancySeries` (nightly `checkIn ≤ D < checkOut`).

### 4.12 Audit (`/api/audit`) — read-only trail
- **Controller (`@Roles(SYSTEM_ADMINISTRATOR, ORG_ADMIN)`, subject `AuditLog`):**
  `GET /` (`{data,meta}`) · `GET /:id` (`{data}`).
- **Service:** resolves effective org (sysadmin: all or `?organizationId=`; ORG_ADMIN: forced to
  own org — never widened); `findOne` 404s cross-tenant. Maps `actor→actorId`, `from`/`to`.
- **Repository:** **base client** (`AuditLog` is platform-level, not tenant-scoped) with a pure
  `buildAuditWhere` filter builder (`organization_id`/`entity`/`actor_id`/`created_at` range).
- Rows are **written** elsewhere (the `AuditInterceptor`); this module only reads.

### 4.13 Files (`/api/files`) — R2 presigned uploads
- **Controller:** `POST /presign-upload` · `POST /presign-download` · `POST /commit`.
- **Service:** presign via `StorageService` (validates MIME/size per type, builds R2 keys);
  `commit` writes the DB row (listing photo/document, branding logo, avatar).
- **Repository:** tenant client for listing children.

### 4.14 Realtime (`/api/ws`) — Socket.io
- **Gateway (`realtime.gateway.ts`):** Socket.io server at `/ws`; `WsJwtGuard` authenticates the
  handshake token; joins `user:{userId}` and `org:{organizationId}` rooms.
- **Service (`realtime.service.ts`):** emit helpers used across modules —
  `emitSessionTerminated`, `emitNotificationNew`, `emitListingStatusChanged`,
  `emitSessionUpdated`, `emitUserCountChanged`, `emitOtaSyncState`. **Exports `RealtimeService`.**

### 4.15 Mail (`src/mail`)
- **`MailService`** (Resend wrapper) + templates: invite, listing-returned, password-reset.
  Consumed by Users (invite) and Auth (reset).

---

## 5. Cross-module communication map

```
Auth ──exports SessionService──────────────► Sessions
Auth ──exports PasswordPolicyService───────► Users, Auth(reset)
Realtime ──exports RealtimeService─────────► Notifications, Sessions, OTA, Listings(SM)
Notifications ──exports NotificationsService► Listings(SM), Sessions
Listings ──exports ListingStateMachineService► Approvals
OTA ──exports OtaService (OTA_PUBLISH_QUEUE)► Approvals(publish) / Listings(SM publish)
Mail ──exports MailService─────────────────► Users(invite), Auth(reset)
Storage/Crypto/Password (common) ──────────► used app-wide
PrismaService (@Global) ───────────────────► every repository
```

**Realtime event catalog** (server → client, consumed by the frontend):

| Event | Room | Emitted by |
| --- | --- | --- |
| `session:terminated` | `user:{id}` | Auth override, Sessions terminate/terminate-all |
| `notification:new` | `user:{id}` | `NotificationsService.create` |
| `listing:status-changed` | `org:{id}` | `ListingStateMachineService.transition` |
| `session:updated` | user/org | session lifecycle |
| `org:user-count-changed` | `org:{id}` | Users invite/toggle/delete |
| `ota:sync-state` | `org:{id}` | `OtaSyncProcessor` |

---

## 6. Response & error conventions

- **Collections:** `{ data: T[], meta: { total, page, limit } }` (Notifications, Audit).
- **Single resource / opt-in:** `{ data: T }` (via `@UseEnvelope()` or built explicitly).
- **Raw (no envelope), per CLAUDE.md §9:** Auth (`AuthSession`), Branding (`TenantBranding`),
  Sessions (`UserSession[]`/`ConcurrentSessionGroup[]`), Reports (`RevenueReport`/`OccupancyReport`),
  and the collection getters of Organizations/Users/Properties/Listings.
- **Errors:** `{ statusCode, code, message, errors? }` with machine `code`s
  (`VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`,
  `USER_LIMIT_REACHED`, `LOCKED_FIELD`, `CHECKLIST_INCOMPLETE`, `INVALID_TRANSITION`,
  `ACTIVE_SESSION_EXISTS`, `SESSION_TERMINATED`, `INTERNAL_ERROR`).

---

## 7. Module → endpoint quick index

| Module | Base path | Endpoints |
| --- | --- | --- |
| Auth | `/api/auth` | login, confirm-session-override, refresh, logout, reset-password(+/confirm) |
| Organizations | `/api/organizations` | GET, GET/:id, POST, PATCH/:id, PUT/:id, DELETE/:id |
| Users | `/api/users` | GET, GET/:id, POST/invite, PATCH/:id/role, POST/:id/toggle-status, DELETE/:id |
| Properties | `/api/properties` | GET, GET/:id, POST, PATCH/:id |
| Listings | `/api/listings` | GET, GET/:id, POST, PATCH/:id, POST/:id/transition, GET/:id/checklist |
| Approvals | `/api/approvals` | GET/queue, POST/:id/{approve,return,suspend,publish} |
| OTA | `/api/ota` | GET/channels, POST/listings/:id/{connect,resync}, DELETE/listings/:id/:platform |
| Branding | `/api/branding` | GET/:orgId, PATCH/:orgId, GET/by-slug/:slug (public) |
| Sessions | `/api/sessions` | GET, GET/concurrent, DELETE/:sessionId, DELETE/user/:userId, POST/user/:userId/notify |
| Notifications | `/api/notifications` | GET, POST/:id/read, POST/read-all, DELETE/:id |
| Reports | `/api/reports` | GET/revenue, GET/occupancy |
| Audit | `/api/audit` | GET, GET/:id |
| Files | `/api/files` | POST/presign-upload, POST/presign-download, POST/commit |
| Realtime | `/ws` | Socket.io gateway (events above) |

---

*Generated from the implemented backend. Authoritative contract lives in `api/CLAUDE.md`; this
document describes how that contract is realized in code.*
