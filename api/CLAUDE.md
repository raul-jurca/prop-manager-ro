# CLAUDE.md — NestJS Backend (`api/`)

Reference document for Claude Code (and any AI agent) building the **NestJS backend** that serves the PMS frontend in this repository.

Read this **before** writing backend code. Every contract here is derived from `src/services/*`, `src/types/*`, `src/data/*`, `src/lib/api-client.ts`, `src/lib/auth-context.tsx`, `src/lib/permissions.ts`, and `src/lib/roles.ts` as they exist in this frontend.

> **Monorepo note.** This is the **backend** reference. It lives at `api/CLAUDE.md` and Claude Code loads it automatically when you work on files in `api/`. Backend code lives under `api/src/...`; run backend commands from `api/` (`cd api && npm run start:dev`). Every `src/...` path in this document that refers to the *frontend* means **`../ui/src/...`** (e.g. `src/services/auth.service.ts` → `../ui/src/services/auth.service.ts`). See [`../README.md`](../README.md) for the repo map, [`./README.md`](./README.md) to run the current scaffold, and [`../ui/CLAUDE.md`](../ui/CLAUDE.md) for the frontend reference.

---

## SECTION 1 — PROJECT OVERVIEW

### What the backend does
A **Property Management System API** for short-term rentals. It serves the React/TanStack-Start frontend in this repo and orchestrates four user types working on the same listings: Owners list properties; Agents prepare listings; Publishing Managers approve and push to OTA channels; Org Admins and System Admins manage tenants, users, branding and billing.

### Stack (fixed — do NOT substitute)
| Concern        | Library/Service |
| -------------- | --------------- |
| Framework      | **NestJS** (Node.js + TypeScript) |
| ORM            | **Prisma** |
| Database       | **PostgreSQL** (direct connection, NOT Supabase) |
| Auth           | **Custom JWT** — `@nestjs/jwt` + `passport-jwt` (no Supabase / Auth0 / Clerk) |
| Object storage | **Cloudflare R2** via AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`) |
| Queue          | **BullMQ** + Redis |
| Email          | **Resend** (`resend` npm) |
| WebSockets     | **Socket.io** (`@nestjs/websockets` + `@nestjs/platform-socket.io`) |
| RBAC           | **CASL.js** (`@casl/ability`) |
| Validation     | `class-validator` + `class-transformer` |
| Hashing        | `bcrypt` (12 rounds for passwords, 10 for tokens) |

### Multi-tenant architecture
- **Single PostgreSQL database, single schema.**
- Tenant isolation is enforced at the **application layer** via mandatory `organization_id` filter on every Prisma query touching business data.
- The active `organization_id` is **derived from the JWT payload**, never from the request body or URL (except System Admin endpoints).
- `SYSTEM_ADMINISTRATOR` users have `organization_id = null` in the JWT and may bypass the tenant filter via an explicit `?organizationId=…` query parameter.
- Subdomain → organization resolution still happens client-side (`src/lib/tenant-host.ts`), but the server trusts only the JWT.

### Current phase
**Phase 2 live — every module is implemented.** The frontend `src/services/*.ts` files call these endpoints from their non-mock branches; with `VITE_USE_MOCKS=false` and `VITE_API_URL=<backend-url>` the whole UI runs on this API except a few placeholder screens (`ui/CLAUDE.md` §12). OTA pushes and inbound webhooks go through per-platform channel adapters (§3 OTA); only the **sandbox** adapter exists (`OTA_ADAPTER=sandbox`, the default — nothing reaches a real channel). Known gaps: no rate limiter (rate-limit `/api/ota/webhooks/*` at the edge), no live OTA connector or credential storage, the bookings list sorts ascending only, upload follow-ups (§7); the full list is `ui/CLAUDE.md` §12 "Follow-ups". The options for a live connector (direct Booking.com / Expedia partner programmes, Airbnb closed to new partners, or a channel-manager API such as Channex behind one adapter) and their costs are in the root README "Going to production" (not decided yet). The README's Mermaid diagrams mirror §3 OTA, §4, §5 and §6: update them with any change to those sections.

### Wire-format basics
- **Base URL:** every endpoint is prefixed with `/api` (Nest `app.setGlobalPrefix('api')`).
- **Auth header:** `Authorization: Bearer <access-token>` on every authenticated request. Already attached by `src/lib/api-client.ts`.
- **Tenant header:** the UI does **not** send `X-Organization-Id` (the demo-only header was removed). Tenant scoping is the JWT `organization_id` claim plus `?organizationId=` for sysadmin queries. If a future client sends the header, the backend MAY read it for logging / impersonation, but MUST NOT use it for authorization.
- **Content type:** `application/json` for all bodies except multipart uploads (which are not used — uploads go through R2 presigned URLs).
- **CORS:** allow the frontend origin(s) from `CORS_ORIGINS` env, with credentials.

---

## SECTION 2 — COMPLETE PRISMA SCHEMA

> Source of truth in the frontend: `src/data/mockData.ts`, `src/data/mock-system-organizations.ts`, `src/data/mock-branding.ts`, `src/data/mock-sessions.ts`, and the matching `src/types/*.ts`.
>
> Convention for all business-data models:
> ```
> id              String   @id @default(cuid())
> organization_id String
> created_at      DateTime @default(now())
> updated_at      DateTime @updatedAt
> @@index([organization_id])
> ```
> Platform-level tables (`Organization`, `SystemAuditLog`) do not carry `organization_id`.

```prisma
// schema.prisma

generator client { provider = "prisma-client-js" }
datasource db    { provider = "postgresql"; url = env("DATABASE_URL") }

// ─────────────────────────────────────────────────────────────
// ENUMS — values must match frontend string literals EXACTLY
// ─────────────────────────────────────────────────────────────

enum Role {
  SYSTEM_ADMINISTRATOR
  ORG_ADMIN
  PUBLISHING_MANAGER
  AGENT
  OWNER
  DEVELOPER
}

enum UserStatus    { ACTIVE  INACTIVE  INVITED  REMOVED }
enum MfaMethod     { email   phone }

enum OrgStatus     { ACTIVE  SUSPENDED  PENDING }
enum OrgPlan       { Basic   Pro        Enterprise }
enum LegalForm     { SRL  SA  PFA  SNC  RA  Other }
enum BillingStatus { UP_TO_DATE  OVERDUE  SUSPENDED }

enum PropertyStatus { ACTIVE  INACTIVE  ONBOARDING }
enum PropertyType   { Apartament  Vila  Camera }   // frontend uses "Vilă"/"Cameră"; map at boundary

enum ListingStatus {
  DRAFT
  IN_PROGRESS
  READY_FOR_APPROVAL
  PENDING_APPROVAL
  APPROVED
  LIVE
  RETURNED_TO_AGENT
  SUSPENDED
  ARCHIVED
}

enum OtaPlatform   { Booking  Airbnb  VRBO  Expedia }
enum BookingStatus { CONFIRMED  CANCELLED }
enum OtaSyncState  { PENDING  SYNCING  SYNCED  FAILED }
enum OtaWebhookEventStatus { PROCESSING  PROCESSED  IGNORED  FAILED }

enum DeviceType    { desktop  tablet  mobile }
enum DocumentKind  { contract autorizatie energetic buletin iban asigurare poze_pro }

enum NotificationType {
  LISTING_RETURNED  LISTING_APPROVED  LISTING_PUBLISHED
  USER_INVITED      USER_REMOVED
  SESSION_TERMINATED
  ORG_LIMIT_REACHED
  GENERIC
}

// ─────────────────────────────────────────────────────────────
// PLATFORM-LEVEL (no organization_id)
// ─────────────────────────────────────────────────────────────

/// Maps to src/data/mock-system-organizations.ts → SystemOrganization
/// + src/data/mockData.ts → Organization (lightweight view).
model Organization {
  id                      String        @id @default(cuid())
  name                    String
  cui                     String        @unique
  legalForm               LegalForm
  registrationNumber      String
  address                 String
  city                    String
  county                  String
  contactEmail            String
  contactPhone            String
  website                 String
  subdomain               String        @unique
  plan                    OrgPlan       @default(Basic)
  maxUsers                Int           @default(100)   // Basic=100 Pro=300 Enterprise=1000
  currentUserCount        Int           @default(0)     // denormalized — updated transactionally
  maxProperties           Int           @default(-1)    // -1 = unlimited
  maxListingsPerProperty  Int           @default(50)
  status                  OrgStatus     @default(PENDING)
  billingEmail            String
  renewalDate             DateTime
  billingStatus           BillingStatus @default(UP_TO_DATE)
  internalNotes           String        @default("")

  created_at              DateTime      @default(now())
  updated_at              DateTime      @updatedAt

  branding                TenantBranding?
  users                   User[]
  properties              Property[]
  listings                Listing[]
  bookings                Booking[]
  auditLogs               AuditLog[]
  notifications           Notification[]
  messageThreads          MessageThread[]

  @@index([subdomain])
  @@index([status])
}

/// Maps to src/types/tenant-branding.types.ts → TenantBranding.
/// One-to-one with Organization; per-org override of branding.
model TenantBranding {
  organization_id String       @id
  slug            String       @unique
  organizationName String
  logoUrl         String?
  logoAltText     String
  loginImageUrl   String
  loginImageAlt   String
  tagline         String
  primaryColor    String       // hex like "#4F46E5"
  faviconUrl      String?
  created_at      DateTime     @default(now())
  updated_at      DateTime     @updatedAt
  organization    Organization @relation(fields: [organization_id], references: [id], onDelete: Cascade)
}

// ─────────────────────────────────────────────────────────────
// USERS / AUTH
// ─────────────────────────────────────────────────────────────

/// Maps to src/data/mockData.ts → User and src/types/user.types.ts.
/// SYSTEM_ADMINISTRATOR rows have organization_id = NULL.
model User {
  id              String     @id @default(cuid())
  email           String     @unique
  passwordHash    String     // bcrypt, 12 rounds — NEVER returned in any response
  firstName       String
  lastName        String
  phone           String?
  avatarUrl       String?
  avatarInitials  String     // 2-char fallback ("MI")
  role            Role
  status          UserStatus @default(INVITED)
  mfaMethod       MfaMethod  @default(email)
  lastLoginAt     DateTime?
  lastActivityAt  DateTime?

  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id], onDelete: Cascade)

  created_at      DateTime   @default(now())
  updated_at      DateTime   @updatedAt

  sessions             UserSession[]
  refreshTokens        RefreshToken[]
  passwordResetTokens  PasswordResetToken[]
  assignedListings     Listing[]      @relation("AgentListings")
  ownedProperties      Property[]     @relation("OwnerProperties")
  auditLogs            AuditLog[]
  notifications        Notification[]
  messagesSent         Message[]      @relation("MessagesFrom")
  messageParticipants  MessageThreadParticipant[]

  @@index([organization_id])
  @@index([role])
  @@index([status])
}

/// Maps to src/types/session.types.ts → UserSession + ConcurrentSessionGroup.
model UserSession {
  id              String     @id @default(cuid())
  user_id         String
  user            User       @relation(fields: [user_id], references: [id], onDelete: Cascade)
  organization_id String?
  deviceType      DeviceType
  browser         String
  os              String
  ipAddress       String
  location        String
  isSuspicious    Boolean    @default(false)
  suspiciousReason String?
  isActive        Boolean    @default(true)     // checked on every request
  loginAt         DateTime   @default(now())
  lastActivityAt  DateTime   @default(now())
  terminatedAt    DateTime?

  @@index([user_id])
  @@index([organization_id])
  @@index([isActive])
}

model RefreshToken {
  id          String   @id @default(cuid())
  user_id     String
  user        User     @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash   String   @unique           // bcrypt of the refresh token
  expiresAt   DateTime
  revokedAt   DateTime?
  replacedById String?
  ipAddress   String?
  userAgent   String?
  created_at  DateTime @default(now())

  @@index([user_id])
  @@index([tokenHash])
}

model PasswordResetToken {
  id         String   @id @default(cuid())
  user_id    String
  user       User     @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash  String   @unique
  expiresAt  DateTime
  usedAt     DateTime?
  created_at DateTime @default(now())
  @@index([user_id])
}

// ─────────────────────────────────────────────────────────────
// PROPERTIES / LISTINGS
// ─────────────────────────────────────────────────────────────

/// Maps to src/data/mockData.ts → Property and src/types/property.types.ts.
model Property {
  id              String         @id @default(cuid())
  organization_id String
  organization    Organization   @relation(fields: [organization_id], references: [id], onDelete: Cascade)
  owner_id        String
  owner           User           @relation("OwnerProperties", fields: [owner_id], references: [id])

  name            String
  address         String
  city            String
  county          String
  status          PropertyStatus @default(ONBOARDING)
  thumbnailUrl    String
  propertyType    PropertyType
  rooms           Int?
  bathrooms       Int?
  maxGuests       Int?
  floorArea       Int?

  created_at      DateTime       @default(now())
  updated_at      DateTime       @updatedAt

  listings        Listing[]
  bookings        Booking[]
  messageThreads  MessageThread[]

  @@index([organization_id])
  @@index([owner_id])
}

/// Maps to src/data/mockData.ts → Listing + src/types/listing.types.ts.
model Listing {
  id                  String         @id @default(cuid())
  organization_id     String
  organization        Organization   @relation(fields: [organization_id], references: [id], onDelete: Cascade)
  property_id         String
  property            Property       @relation(fields: [property_id], references: [id], onDelete: Cascade)
  assigned_agent_id   String
  assignedAgent       User           @relation("AgentListings", fields: [assigned_agent_id], references: [id])

  title               String
  description         String         @default("")
  status              ListingStatus  @default(DRAFT)
  otaPlatforms        OtaPlatform[]
  returnReason        String?
  suspendReason       String?

  // Submission readiness (mirrors src/routes/listings.$id.edit.tsx)
  houseRules          String         @default("")
  defaultAvailability String?
  checkinInfo         String         @default("")
  checkinDays         String[]       @default([])

  created_at          DateTime       @default(now())
  updated_at          DateTime       @updatedAt

  photos              ListingPhoto[]
  documents           ListingDocument[]
  amenities           ListingAmenity[]
  pricing             ListingPricing?
  calendarBlocks      ListingCalendarBlock[]
  bookings            Booking[]
  otaSyncs            OtaSync[]
  statusTransitions   ListingStatusTransition[]

  @@index([organization_id])
  @@index([property_id])
  @@index([assigned_agent_id])
  @@index([status])
}

model ListingPhoto {
  id              String   @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing  @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  r2Key           String   // {orgId}/listings/{listingId}/photos/{uuid}.jpg
  url             String   // public R2 URL
  caption         String?
  width           Int?
  height          Int?
  position        Int      @default(0)
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([organization_id])
  @@index([listing_id])
}

model ListingDocument {
  id              String        @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing       @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  kind            DocumentKind  // matches REQUIRED_DOCS keys in listings.$id.edit.tsx
  r2Key           String        // private bucket path
  fileName        String
  mimeType        String
  sizeBytes       Int
  created_at      DateTime      @default(now())
  updated_at      DateTime      @updatedAt
  @@unique([listing_id, kind])
  @@index([organization_id])
}

model ListingAmenity {
  id              String   @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing  @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  key             String   // e.g. "wifi" | "parking" | "kitchen" — closed vocab in code
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@unique([listing_id, key])
  @@index([organization_id])
}

model ListingPricing {
  listing_id      String   @id
  listing         Listing  @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  organization_id String
  currency        String   @default("RON")
  minPrice        Int      // RON, integers
  defaultPrice    Int
  cleaningFee     Int
  cityTax         Int
  weekendUplift   Int      @default(0)
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([organization_id])
}

model ListingCalendarBlock {
  id              String   @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing  @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  startDate       DateTime
  endDate         DateTime
  reason          String?
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([organization_id])
  @@index([listing_id, startDate])
}

/// Append-only log of every transition produced by ListingStateMachineService.
model ListingStatusTransition {
  id              String        @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing       @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  fromStatus      ListingStatus
  toStatus        ListingStatus
  actor_id        String
  reason          String?
  created_at      DateTime      @default(now())
  updated_at      DateTime      @updatedAt
  @@index([organization_id])
  @@index([listing_id])
}

model Booking {
  id              String   @id @default(cuid())
  organization_id String
  organization    Organization @relation(fields: [organization_id], references: [id])
  property_id     String
  property        Property @relation(fields: [property_id], references: [id])
  listing_id      String?
  listing         Listing? @relation(fields: [listing_id], references: [id])
  guestName       String
  guestEmail      String?
  checkIn         DateTime
  checkOut        DateTime
  totalAmount     Int
  currency        String   @default("RON")
  source          OtaPlatform?
  externalRef     String?
  status          BookingStatus @default(CONFIRMED) // cancel = status change, never a delete
  cancelledAt     DateTime?
  cancelReason    String?
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@unique([organization_id, source, externalRef]) // channel import idempotency; NULLs never collide
  @@index([organization_id])
  @@index([property_id, checkIn])
  @@index([organization_id, status])
}

model OtaSync {
  id              String        @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing       @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  platform        OtaPlatform
  externalId      String?
  state           OtaSyncState  @default(PENDING)
  lastSyncAt      DateTime?
  lastError       String?
  created_at      DateTime      @default(now())
  updated_at      DateTime      @updatedAt
  @@unique([listing_id, platform])
  @@unique([platform, externalId])        // a webhook finds its channel by the channel's listing id
  @@index([organization_id])
}

/// One inbound OTA webhook event: dedupe on (platform, eventId) + processing log.
/// The raw payload is NOT stored (guest PII). organization_id is null until the channel resolves.
model OtaWebhookEvent {
  id              String                @id @default(cuid())
  platform        OtaPlatform
  eventId         String
  type            String                // normalised type: booking.upsert | booking.cancel | channel.status
  organization_id String?
  status          OtaWebhookEventStatus @default(PROCESSING)
  error           String?
  bookingId       String?
  receivedAt      DateTime              @default(now())   // also the claim time (re-claim after 5 min)
  processedAt     DateTime?
  @@unique([platform, eventId])
  @@index([organization_id, receivedAt])
}

// ─────────────────────────────────────────────────────────────
// MESSAGING / NOTIFICATIONS / AUDIT
// ─────────────────────────────────────────────────────────────

/// Replaces the old UI-only PropertyMessage (ui/src/services/messages.service.ts).
model MessageThread {
  id              String   @id @default(cuid())
  organization_id String
  organization    Organization @relation(fields: [organization_id], references: [id])
  property_id     String?
  property        Property? @relation(fields: [property_id], references: [id])
  subject         String
  lastMessageAt   DateTime @default(now())
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt

  messages        Message[]
  participants    MessageThreadParticipant[]
  @@index([organization_id])
  @@index([property_id])
}

model MessageThreadParticipant {
  id          String   @id @default(cuid())
  thread_id   String
  thread      MessageThread @relation(fields: [thread_id], references: [id], onDelete: Cascade)
  user_id     String
  user        User          @relation(fields: [user_id], references: [id], onDelete: Cascade)
  lastReadAt  DateTime?
  @@unique([thread_id, user_id])
  @@index([user_id])        // thread lists filter by participant
}

model Message {
  id              String   @id @default(cuid())
  organization_id String
  thread_id       String
  thread          MessageThread @relation(fields: [thread_id], references: [id], onDelete: Cascade)
  from_user_id    String
  fromUser        User     @relation("MessagesFrom", fields: [from_user_id], references: [id])
  body            String
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([organization_id])
  @@index([thread_id, created_at])
}

model Notification {
  id              String   @id @default(cuid())
  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id])
  user_id         String
  user            User     @relation(fields: [user_id], references: [id], onDelete: Cascade)
  type            NotificationType
  title           String
  body            String
  payload         Json?
  readAt          DateTime?
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([user_id, readAt])
  @@index([organization_id])
}

/// Append-only audit log. Written by AuditInterceptor on every mutation.
model AuditLog {
  id              String   @id @default(cuid())
  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id])
  actor_id        String?
  actor           User?    @relation(fields: [actor_id], references: [id])
  action          String   // "listing.transition", "user.invite", ...
  entity          String   // "Listing" | "User" | "Organization" | ...
  entityId        String?
  before          Json?
  after           Json?
  ipAddress       String?
  userAgent       String?
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([organization_id, created_at])
  @@index([entity, entityId])
}
```

### Frontend → Prisma model mapping (cheat sheet)

| Frontend type / interface (file) | Prisma model |
| --- | --- |
| `Role` (`src/lib/roles.ts`) | `enum Role` |
| `Organization` (`src/data/mockData.ts`) + `SystemOrganization` (`src/data/mock-system-organizations.ts`) | `Organization` |
| `TenantBranding` (`src/types/tenant-branding.types.ts`) | `TenantBranding` |
| `User` (`src/data/mockData.ts` / `src/types/user.types.ts`) | `User` |
| `UserSession` (`src/types/session.types.ts`) | `UserSession` |
| `Property`, `PropertyType`, `PropertyStatus` (`src/data/mockData.ts`) | `Property` |
| `Listing`, `ListingStatus` (`src/data/mockData.ts`) | `Listing` + child tables |
| `REQUIRED_DOCS` (`src/routes/listings.$id.edit.tsx`) | `ListingDocument` (`kind`) |
| `ChecklistItem` (`src/types/listing.types.ts`) | derived from `Listing` + children (NOT stored) |
| `PropertyMessage` (removed from `src/data/mockData.ts` in step 5.5) | replaced by `MessageThread` / `MessageThreadParticipant` / `Message` (Messages module), consumed via `ui/src/services/messages.service.ts` |
| `RevenueReport`, `OccupancyReport` (`src/types/report.types.ts`) | derived from `CONFIRMED` `Booking` rows (NOT stored) |

---

## SECTION 3 — ALL API ENDPOINTS

All endpoints under `/api`. All authenticated endpoints require `Authorization: Bearer <access>`. "Tenant scoped: yes" means the service MUST add `where: { organization_id: jwt.organization_id }` to every Prisma query unless the caller is `SYSTEM_ADMINISTRATOR`.

Standard error envelope (see Section 9) applies to every endpoint.

### AUTH MODULE — `/api/auth/*`
*Frontend caller: `src/services/auth.service.ts` and `src/lib/api-client.ts`.*

#### `POST /api/auth/login`
- Description: authenticate with email + password.
- Auth required: **no**.
- Roles allowed: any.
- Tenant scoped: no.
- Body: `{ email: string; password: string }`
- Response (200): `{ token: string; expiresAt: string /* ISO */ }` — shape **must equal** `AuthSession` in `src/services/auth.service.ts`.
- Response (409 conflict, single active session exists):
  ```ts
  {
    code: "ACTIVE_SESSION_EXISTS",
    confirmToken: string,
    existingSession: {
      device: string,      // "Chrome on Windows · Desktop"
      location: string,    // "Bucharest, Romania"
      lastActivity: string,// ISO
      loginAt: string      // ISO
    }
  }
  ```
  Exact shape consumed by `ActiveSessionDialog`. The 409 response body MUST be returned as the JSON body with HTTP status **409** so the frontend's `apiClient` propagates it as `ApiError`.
- Status codes: `200` ok • `400` invalid body • `401` bad credentials • `409` active session conflict • `423` account locked / suspended.

#### `POST /api/auth/confirm-session-override`
- Description: take over the active session after the user confirms in `ActiveSessionDialog`.
- Body: `{ confirmToken: string }`
- Response (200): `AuthSession` (same shape as login).
- Side effect: revoke all prior `UserSession` rows for that user (set `isActive=false`); after the commit, emit Socket.io `session:terminated` (`OVERRIDDEN`) for each displaced session (whose sockets are then dropped) plus `session:updated` (Section 8). The HTTP body stays `AuthSession`.
- Status codes: `200` • `400` • `401 invalid/expired confirmToken`.

#### `POST /api/auth/logout`
- Auth: yes.
- Body: `{}`
- Response (204): empty.
- Side effect: deactivate current `UserSession` + revoke current refresh token; emits `session:terminated` (`LOGOUT`) + `session:updated` when the session was still active.

#### `POST /api/auth/refresh`
- Auth: the httpOnly `refresh_token` cookie (set by login / confirm-session-override / refresh; `path=/api/auth`, `sameSite=lax`, `secure` in production). No `Authorization` header needed.
- Body: `{}` — the refresh token is **never** sent in the body. Browser clients must call with `credentials: "include"` so the cookie is sent (CORS allows credentials, see `src/cors.ts`).
- Response (200): `AuthSession` + a rotated `refresh_token` cookie. Rotate: revoke old, issue new, set `replacedById`.
- Status codes: `200` • `401` `{ message: "SESSION_TERMINATED" }` when the cookie was revoked **without** a successor (its session was ended on purpose: override, logout, password reset) — nothing else is revoked • `401` `UNAUTHENTICATED` "Refresh token reuse detected" when an already-**rotated** cookie is replayed (theft: every session and refresh token of the user is revoked; the victim's own cookie then answers `SESSION_TERMINATED`, just as its access token does on the next request) • `401` `UNAUTHENTICATED` missing/invalid/expired cookie.

#### `GET /api/auth/me`
- Description: the caller's own profile and organization (used by the UI to derive `currentUser` / `role` / `organization`).
- Auth: yes (any role). Not tenant filtered beyond the caller's own row. Raw response (no envelope).
- Response (200):
  ```ts
  {
    user: User,                    // UsersMapper.toResponse — no passwordHash; organization_id "" for sysadmin
    organization: {
      id: string; name: string; cui: string; city: string;
      subdomain: string; plan: "Basic" | "Pro" | "Enterprise";
      status: "ACTIVE" | "SUSPENDED" | "PENDING";
    } | null                       // null for SYSTEM_ADMINISTRATOR
  }
  ```
- Status codes: `200` • `401` `UNAUTHENTICATED` (missing/invalid token or unknown user) • `401` `{ message: "SESSION_TERMINATED" }` (session deactivated) • `423` `LOCKED` (user INACTIVE/REMOVED or organization SUSPENDED — same check as login).

#### `POST /api/auth/reset-password`
- Description: send reset email via Resend.
- Body: `{ email: string }`
- Response (204). **Always 204**, even if email unknown (do not leak existence).

#### `POST /api/auth/reset-password/confirm`
- Body: `{ token: string; newPassword: string }`
- Response (204). Validates token, hashes new password, invalidates all sessions + refresh tokens for the user (old access tokens and refresh cookies then answer `401 SESSION_TERMINATED`); emits `session:terminated` (`PASSWORD_RESET`) + `session:updated` per ended session. Weak password → `400 VALIDATION_ERROR` (token stays unused); a used / expired token → `401`.

---

### ORGANIZATIONS MODULE — `/api/organizations/*`
*Frontend caller: `src/services/organizations.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET    | `/api/organizations`            | yes | `SYSTEM_ADMINISTRATOR` only | no  | Returns `SystemOrganization[]`. |
| GET    | `/api/organizations/:id`        | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (own org only) | partial | 403 if `ORG_ADMIN` and id≠jwt.organization_id. |
| POST   | `/api/organizations`            | yes | `SYSTEM_ADMINISTRATOR` | no | Body: `CreateOrganizationDto` (see `src/types/organization.types.ts`). |
| PATCH  | `/api/organizations/:id`        | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (own org, **locked fields enforced — Section 6**) | partial | Body: `Partial<CreateOrganizationDto>`. |
| PUT    | `/api/organizations/:id`        | yes | `SYSTEM_ADMINISTRATOR` | no | Full replace (`organizationsService.upsert`). |
| DELETE | `/api/organizations/:id`        | yes | `SYSTEM_ADMINISTRATOR` | no | Soft delete preferred. Cascades branding. |

All responses use the type from `src/data/mock-system-organizations.ts` (`SystemOrganization`).

Status codes: `200/201` • `400` • `401` • `403` (incl. locked field write by Org Admin) • `404`.

---

### USERS MODULE — `/api/users/*`
*Frontend caller: `src/services/users.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET    | `/api/users?organizationId=` | yes | `SYSTEM_ADMINISTRATOR` (all), `ORG_ADMIN` (own org) | yes | Returns `User[]` (without `passwordHash`). |
| GET    | `/api/users/:id` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (same org) | yes | 404 if not in tenant. |
| POST   | `/api/users/invite` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` | yes | Body: `InviteUserDto` (`{ name, email, role, organization_id }`). **Enforce user-limit, Section 6**. Emails invite via Resend. |
| PATCH  | `/api/users/:id/role` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` | yes | Body: `{ role: Role }`. Org Admin cannot create another `SYSTEM_ADMINISTRATOR`. |
| POST   | `/api/users/:id/toggle-status` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` | yes | Toggles `ACTIVE`⇄`INACTIVE`. Increments/decrements `Organization.currentUserCount` accordingly inside a transaction. |
| PATCH  | `/api/users/:id` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (same org) | yes | Profile edit. Body: `UpdateUserDto` (`{ name?: string (1..200, trimmed); phone?: string \| null (blank ⇒ null); mfaMethod?: "email" \| "phone" }`); 400 `VALIDATION_ERROR` when the resulting `mfaMethod` is `phone` without a phone. `name` is split into `firstName`/`lastName` and `avatarInitials` recomputed. Email, role, status and org are **not** editable here (role → `PATCH /:id/role`). Returns `User`. Audit `user.update`. |
| POST   | `/api/users/:id/resend-invite` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (same org) | yes | **200** `{ ok: true }`. `INVITED` users only (else **409** `CONFLICT`). Deletes the user's unused `PasswordResetToken`s (also a pending self-service reset — the newest link wins), creates a fresh one and re-sends the invite email. Invite links (invite and resend) carry the same signed `password-reset` JWT as `POST /auth/reset-password` (row id = `jti`, redeemed by `POST /auth/reset-password/confirm`) but with a **7-day** lifetime instead of 1 h. Audit `user.resend-invite`. |
| POST   | `/api/users/:id/restore` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` (same org) | yes | **200** `User`. `REMOVED` users only (else **409** `CONFLICT`). Transaction: take a seat (**403** `USER_LIMIT_REACHED`, same body as invite) → `status=ACTIVE` (409 if a concurrent request already moved the user); emits `org:user-count-changed`. Always restores to `ACTIVE` — a user removed while still `INVITED` can set a password with "forgot password". Audit `user.restore`. |
| DELETE | `/api/users/:id` | yes | `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN` | yes | Sets `status=REMOVED`; decrements `currentUserCount` **only** when the previous status was `ACTIVE` or `INVITED` (an `INACTIVE` user was already decremented on deactivation). 409 if already `REMOVED`. |

Every `:id` route answers **404** (not 403) for a user in another org (non-sysadmin callers).

Limit-exceeded response (HTTP **403**):
```ts
{ statusCode: 403, code: "USER_LIMIT_REACHED", message: "...", maxUsers: number, currentCount: number }
```

---

### PROPERTIES MODULE — `/api/properties/*`
*Frontend caller: `src/services/properties.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET    | `/api/properties?organizationId=` | yes | all authenticated | yes | Returns `Property[]`. OWNER sees only their own (`owner_id = me`). |
| GET    | `/api/properties/:id` | yes | all in org | yes | |
| POST   | `/api/properties` | yes | `ORG_ADMIN`, `AGENT`, `OWNER` | yes | Body: `CreatePropertyDto`. Status seeds to `ONBOARDING`. |
| PATCH  | `/api/properties/:id` | yes | `ORG_ADMIN`, `AGENT`, `OWNER` (own) | yes | Body: `UpdatePropertyDto`. |

---

### LISTINGS MODULE — `/api/listings/*`
*Frontend caller: `src/services/listings.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET    | `/api/listings?organizationId=` | yes | all | yes | Returns `ListingListItem[]` = `ListingResponse` + `assigned_agent_name` and `owner_name` (`"First Last"`, trimmed — dashboards resolve names without calling the ORG_ADMIN-only `/users`). `OWNER` sees only listings of their own properties. Every other listing endpoint still returns the plain `ListingResponse` / `ListingDetailResponse`. |
| GET    | `/api/listings/:id` | yes | all in org | yes | `ListingDetailResponse` = `ListingResponse` + `assigned_agent_name` (`"First Last"`, trimmed — non-admins cannot call `/users`), the editable content `description`, `houseRules`, `defaultAvailability` (nullable), `checkinInfo`, `checkinDays`, and `photos` (`{ id, url, caption, position }`, by position), `documents` (`{ id, kind, key /* r2Key — what presign-download takes */, fileName, mimeType, sizeBytes, uploadedAt /* updated_at ISO */ }`), `amenities`, `pricing`, `calendarBlocks`. |
| POST   | `/api/listings` | yes | `AGENT`, `ORG_ADMIN` | yes | Body: `CreateListingDto`. Status defaults to `DRAFT`. |
| PATCH  | `/api/listings/:id` | yes | `AGENT` (assigned), `ORG_ADMIN` | yes | Body: `UpdateListingDto`. **Status changes via `/transition` only — reject `status` field here**. Edit policy = `assertCanEditListing` (`listings/listing-edit-policy.ts`): sysadmin / `ORG_ADMIN` always, `AGENT` only when assigned and the status is not in `AGENT_LOCKED_STATUSES` (`APPROVED`, `LIVE`, `SUSPENDED`, `ARCHIVED`), anyone else 403 — shared with the photo delete and the files endpoints. |
| DELETE | `/api/listings/:id/photos/:photoId` | yes | `AGENT` (assigned), `ORG_ADMIN` | yes | **204**. Resolves `@OrganizationId()` (sysadmin must pass `?organizationId=`). Same edit policy; listing outside the tenant or photo not on that listing → 404. The row is deleted first, then the object best effort (`StorageService.deleteObject`; skipped with a warning when storage is off, and only for a key `isKeyOf` reads as a photo of this listing in this org — seeded rows point at nothing). Remaining photos keep their positions. Audit `listing.photo_delete` (entity `ListingPhoto`, id = `:photoId`). |
| POST   | `/api/listings/:id/transition` | yes | role per Section 4 | yes | Body: `{ status: ListingStatus; reason?: string }`. Goes through `ListingStateMachineService`. |
| GET    | `/api/listings/:id/checklist` | yes | all in org | yes | Returns `ChecklistItem[]` (Section 4). |

---

### APPROVALS MODULE — `/api/approvals/*`
Thin wrapper over the listing state machine, exists because the manager UI groups actions by intent.

| Method | Path | Roles | Body | Net effect |
| --- | --- | --- | --- | --- |
| GET  | `/api/approvals/queue` | `PUBLISHING_MANAGER` | — | Listings where `status ∈ {READY_FOR_APPROVAL, PENDING_APPROVAL}` for the org, newest `updated_at` first, as `ApprovalQueueItem[]` = `ListingResponse & { agent_name: string; property: { id, name, city, thumbnail_url } }` (bare array, snake_case, ISO `updated_at`; mapper `approvals/approval-queue.mapper.ts`). |
| POST | `/api/approvals/:listingId/approve` | `PUBLISHING_MANAGER` | `{}` | `PENDING_APPROVAL → APPROVED`. |
| POST | `/api/approvals/:listingId/return`  | `PUBLISHING_MANAGER` | `{ reason: string /* ≥20 chars */ }` | `PENDING_APPROVAL → RETURNED_TO_AGENT`. |
| POST | `/api/approvals/:listingId/suspend` | `PUBLISHING_MANAGER` | `{ reason: string /* ≥10 chars */ }` | `APPROVED|LIVE → SUSPENDED`. |
| POST | `/api/approvals/:listingId/publish` | `PUBLISHING_MANAGER` | `{}` | `APPROVED → LIVE`. The OTA push is queued by the state machine (see OTA module). |

All four call the same state-machine service internally (see Section 4). `ApprovalsService` has no OTA dependency: **every** transition into `LIVE` — this endpoint or the generic `POST /api/listings/:id/transition` (e.g. by an `ORG_ADMIN`) — queues the push inside `ListingStateMachineService`. Approve does not push.

---

### CHECKLIST MODULE — `/api/listings/:id/checklist`
*Server-side mirror of the 7-section gate in `src/routes/listings.$id.edit.tsx`.*

Response: `ChecklistItem[]` where `id ∈ { "general" | "photos" | "amenities" | "pricing" | "rules" | "calendar" | "documents" }`.

```ts
type ChecklistItem = { id: string; label: string; done: boolean };
```

Each `done` is derived using **exactly** the rules in Section 4. The same evaluation is run as a precondition inside `POST /api/listings/:id/transition` when transitioning into `READY_FOR_APPROVAL`.

---

### FILES MODULE — `/api/files/*`
*Frontend caller: `src/services/files.service.ts` (validate → presign → plain `fetch` PUT → commit, `presignDownload`, `deleteListingPhoto`) + `src/hooks/queries/use-files.ts`; client rules in `src/lib/upload-rules.ts` (keep identical to `UPLOAD_RULES`). Used by the listing editor (`/listings/$id/edit`: photo upload / delete, document upload / download) the manager review page (document download), the branding editor `OrgBrandingSection` (`/org/details` and the sysadmin `/admin/settings/branding`, which sends `?organizationId=`: logo + login image, committed at once) and `/settings/profile` (the signed-in user's avatar).* Raw (non-enveloped) responses. Roles on every route: `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`, `OWNER` (`DEVELOPER` → 403). Authorization per kind / entity is in `FilesService` (no `@CheckAbilities` — see §6).

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/api/files/presign-upload` (200) | `{ kind: "photo"\|"document"\|"logo"\|"avatar"\|"login-image"; listingId?: string; documentKind?: DocumentKind; entityId?: string /* avatar: the user, default the caller */; mimeType: string; sizeBytes: number; fileName: string }` | `{ key, url, method: "PUT", headers, expiresAt, publicUrl? /* public kinds */ }` |
| POST | `/api/files/presign-download` (200) | `{ key: string }` | `{ url, expiresAt }` — committed listing documents only. |
| POST | `/api/files/commit` (201) | `{ key: string; entity: "listing-photo"\|"listing-document"\|"branding-logo"\|"branding-login-image"\|"avatar"; entityId: string; meta?: object }` | `{ key, url }` — photo / branding / avatar: the public URL; document: a 5-min signed download URL. |

`listingId` / `entityId` must match `^[A-Za-z0-9_-]{1,64}$` (`@IsKeyId()` from `file-keys.ts` — they end up inside keys; 400 otherwise).

**Who may upload / commit** (checked at presign **and** commit — no URL is handed out for something the caller cannot change):

| Kind / entity | Rule | Failure |
| --- | --- | --- |
| photo / `listing-photo`, document / `listing-document` | listing in the tenant + the `PATCH /listings/:id` edit policy (`assertCanEditListing`) | 404 outside the tenant, 403 otherwise (unassigned / locked agent, PM, OWNER) |
| logo / `branding-logo`, login-image / `branding-login-image` | `ORG_ADMIN` of the org, or sysadmin with `?organizationId=`; commit `entityId` must equal the organization id | 403; 400 (field `entityId`) |
| avatar / `avatar` | self (any role, a sysadmin without an org included), `ORG_ADMIN` for a user of the same org, sysadmin for anyone | 403 same org, 404 unknown / other org |
| `presign-download` | `ListingDocument` row with that `r2Key` in the tenant; an `OWNER` only for own properties (`GET /listings/:id` visibility) | 404 `NOT_FOUND`; object missing in storage → 404 `FILE_NOT_FOUND` (e.g. seeded rows) |

Only the avatar routes work without an organization: `presign-upload` / `commit` read the org with `@OptionalOrganizationId()` (null for a sysadmin without `?organizationId=`) and every non-avatar kind then answers 400 `VALIDATION_ERROR`; the avatar key uses the **target user's** org (`_user` when none). `presign-download` uses `@OrganizationId()` (sysadmin must pass `?organizationId=`).

**Commit verifies, then writes.** (1) `parseKey(key)` must match the entity — kind, org segment = the organization (or the avatar target's org / `_user`), the photo / document listing = `entityId`, the document kind = `meta.kind`, the avatar user = `entityId` — else 400 `VALIDATION_ERROR` field `key`. (2) `headObject(key)`: missing → 400 `FILE_NOT_UPLOADED`; real `Content-Type` (parameters / case ignored) not allowed for the kind, or size 0 / over the §7 limit → the object is deleted (best effort) and 400 `VALIDATION_ERROR` (fields `mimeType` / `sizeBytes`). (3) The row is written:
A **repeat commit of a key that is already live** (the photo row, the document row, the current logo / login image / avatar URL) returns the same response without re-verifying, rewriting or deleting anything — a retried commit can never delete a live object.
- `listing-photo` — idempotent on `r2Key` (also re-checked inside the transaction); otherwise max 50 per listing (400 field `entityId`) and `position = max(position) + 1` (`meta.position` ignored); `meta.caption` / integer `meta.width` / `meta.height` are stored. Runs in one `$transaction` that first locks the listing row `FOR UPDATE` (`lockTenantListing`), so concurrent commits never exceed the limit or share a position.
- `listing-document` — `meta: { kind: DocumentKind; fileName: string }` required (400 field `meta`); upsert by `(listing_id, kind)` (same listing lock); stored `mimeType` / `sizeBytes` are the **HeadObject** values.
- `branding-logo` / `branding-login-image` — `TenantBranding.logoUrl` / `loginImageUrl` (404 when the org has no branding row).
- `avatar` — `User.avatarUrl`.

Branding and avatar updates read the URL they replace on the row locked `FOR UPDATE` in the same transaction, so two overlapping commits each delete only what they really replaced.

After a document replace or a logo / login image / avatar change the previous object is deleted best effort, but only when it is a different key issued for the same owner (`isKeyOf` in `file-keys.ts` — same kind and org segment, and the same user for avatars) (external URLs and seeded keys are never touched). Audit: `file.commit` (entity `File`, no id) and `file.download` (entity `ListingDocument`, id = the document — attached to the response as a non-enumerable `id` via `withAuditId`, so the wire shape stays `{ url, expiresAt }`).

When object storage is not configured (no `R2_*` credentials) all three routes answer **503** `{ statusCode: 503, code: "STORAGE_NOT_CONFIGURED", message }` before any validation or DB access. Keys and size / format rules: §7.

---

### OTA MODULE — `/api/ota/*`
Backs `/manager/ota` and the `LIVE` transition.

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET    | `/api/ota/channels` | `PUBLISHING_MANAGER` | List `OtaSync` rows for the org, grouped by listing. |
| GET    | `/api/ota/adapter`  | `PUBLISHING_MANAGER` | `{ data: { mode: "sandbox" \| "live" \| "mixed"; webhooksEnabled: boolean; platforms: OtaPlatform[] } }` (`@CheckAbilities read OtaSync`, declared before the `:param` routes). The UI uses it for a "Sandbox" badge (step 7.4). |
| POST   | `/api/ota/listings/:id/connect`    | `PUBLISHING_MANAGER` | Body: `{ platform: OtaPlatform; credentials: object }`. Queues a BullMQ sync job. |
| POST   | `/api/ota/listings/:id/resync`     | `PUBLISHING_MANAGER` | Body: `{ platform: OtaPlatform }`. |
| POST   | `/api/ota/webhooks/:platform`      | **public** (signature) | Inbound channel webhook — see "Webhooks" below. |
| DELETE | `/api/ota/listings/:id/:platform`  | `PUBLISHING_MANAGER` | **204**. Disconnect channel: when the row has an `externalId`, `adapter.unpublishListing({ externalId, organizationId: row.organization_id })` is called first, **best effort** (a failure is logged and never blocks), then the row is deleted. 404 when not connected. A push still in flight unpublishes its own result when its SYNCED write finds the row gone. |

**Publish queue.** `OtaModule` provides and exports `OTA_PUBLISH_QUEUE` (`src/modules/ota/ota-publish-queue.ts`: `OtaPublishQueueInput { listingId, organizationId, platforms }`, `OtaPublishQueue`, `BullOtaPublishQueue` → `OtaService.enqueuePublish`, a no-op when `platforms` is empty). `ListingsModule` imports `OtaModule`; after a successful `applyTransition` to `LIVE` (and after the notifications), `ListingStateMachineService` calls it with `listing.otaPlatforms`. `OtaService.enqueuePublish` first upserts every `OtaSync` row to `PENDING` (with an explicit `organization_id`, so a sysadmin bypass context works too), then adds one `ota-sync` job (trigger `"publish"`) per channel, each bounded by `OTA_ENQUEUE_TIMEOUT_MS` (5 s — the BullMQ connection retries forever while Redis is down). A channel whose job could not be queued is set to `FAILED` with `lastError`, and the call rejects; the state machine logs that and does **not** fail the request — the transition is committed and the channel can be resynced from `/manager/ota`. `OtaSyncProcessor` pushes through the channel adapters (below).

**Channel adapters** (`src/modules/ota/adapters/`). Every channel call goes through the `OtaChannelAdapter` interface (`ota-channel-adapter.ts`): `platform`, `mode` (`"sandbox" | "live"`), `webhooksEnabled`, `pushListing({ otaSyncId, trigger, externalId, listing: OtaListingSnapshot }) → { externalId }`, `unpublishListing({ externalId, organizationId })` (best effort, never throws for "already gone"), `verifyWebhook(req)` (timing-safe, never throws) and `parseWebhook(req) → OtaWebhookEvent[]` (`booking.upsert` / `booking.cancel` / `channel.status`; throws `OtaWebhookPayloadError`) — the two webhook methods are used by the receiver ("Webhooks" below). Failures are `OtaAdapterError(message, { retryable })`. Amounts are whole currency units (the adapter converts). `OtaAdapterRegistry` (`ota-adapter.registry.ts`) is built from the DI token `OTA_ADAPTERS` (`OtaChannelAdapter[]`, factory `otaAdaptersProvider` / `buildOtaAdapters` in `ota-adapters.provider.ts` on `ConfigService`); `get(platform)` throws a non-retryable `OtaAdapterError("No adapter for <platform>")`, `list()`, `mode()` (`"mixed"` when sandbox and live adapters coexist). Today `OTA_ADAPTER` accepts only `sandbox` (default) → one `SandboxOtaAdapter` per platform; a production boot on it logs `OTA adapters run in SANDBOX mode — nothing is sent to the channels` (boot does not fail: there is no live adapter yet).

**Processor flow** (`ota-sync.processor.ts`; the job payload `OtaSyncJobData` is unchanged and credential-free): (1) `setState(SYNCING)` + `ota:sync-state` — the returned row gives the stored `externalId`; no row (disconnected meanwhile) → return with no further read or write; (2) `repo.findListingSnapshot(listingId, organizationId)` (base client + explicit org: title, description, property name / city, `pricing.defaultPrice` + currency, photo URLs by `position`, amenity keys) — missing → `FAILED "Listing not found"`, job discarded; (3) `registry.get(platform).pushListing(...)`; (4) `setState(SYNCED, { lastSyncAt, lastError: null, externalId })` + emit (`setState` = `updateMany` + `findFirst`, both filtered by `{ id, organization_id }`); no row any more (disconnected during the push) → `unpublishListing` of the just-pushed `externalId`, best effort. On any error: a non-retryable one discards the job, then `setState(FAILED, { lastError /* ≤ 500 chars */ })` + emit (a failing FAILED write is logged, never replaces the error), then the original error is rethrown — a retryable error (or any non-`OtaAdapterError`) is retried by BullMQ (3 attempts, exponential 2 s); discarded non-retryable ones (validation / configuration) are not. Jobs are added with `deduplication: { id: otaSyncId, keepLastIfActive: true }`: at most one job per channel runs at a time, and a connect / resync / publish requested meanwhile runs once after it (with the `externalId` the first one stored).

**Sandbox adapter** (`sandbox-ota.adapter.ts`, no network, deterministic):
- *Push* waits `OTA_SANDBOX_LATENCY_MS`; a platform listed in `OTA_SANDBOX_FAIL_PLATFORMS` throws a **retryable** `Sandbox: <platform> rejected the listing`; a snapshot without a title or without photos throws a **non-retryable** `Sandbox: listing has no title/photos` (mimics partner validation); otherwise `externalId = input.externalId ?? "sbx-<platform lowercase>-<listingId>"` (stable across resyncs).
- *Unpublish*: no-op + debug log.
- *Webhook signature* (`sandbox-signature.ts`): header `X-Ota-Signature: t=<unix seconds>,v1=<hex>`, `v1 = HMAC-SHA256(OTA_SANDBOX_WEBHOOK_SECRET, "<t>.<rawBody>")`; rejected when the header is missing / malformed, `|now − t| > 300 s`, or the hex lengths differ; compared with `crypto.timingSafeEqual`. `signSandboxPayload(secret, body, t?)` builds the header (tests, dev script). Without a secret `webhooksEnabled` is false and every request fails verification.
- *Webhook payload* (JSON, ≤ 50 events): `{ "events": [ { "id", "type": "booking.created" | "booking.modified" | "booking.cancelled" | "listing.status", "listing_id": "<externalId>", "reservation": { "id", "guest": { "name", "email"? }, "arrival": "YYYY-MM-DD", "departure": "YYYY-MM-DD", "total": 123.45, "currency": "RON" }, "reason"?, "status": "active" | "error", "message"? } ] }`. `created` / `modified` → `booking.upsert` (total rounded to an integer), `cancelled` → `booking.cancel` (only `reservation.id` needed), `listing.status` → `channel.status` (`active` → `SYNCED`, `error` → `FAILED`). Hand-written guards (strict real dates, `^[A-Z]{3}$` currency, total ≥ 0); anything else throws `OtaWebhookPayloadError`.

**Webhooks** (`ota-webhooks.controller.ts` / `.service.ts` / `.repository.ts`). `POST /api/ota/webhooks/:platform` (`ParseEnumPipe(OtaPlatform)`, unknown → 400) is `@Public()` with no `@Roles` / `@Audit` (§6 exception) and reads only `req.rawBody` (`NestFactory.create(AppModule, { rawBody: true })` in `main.ts` — every e2e app hitting it must pass `{ rawBody: true }` too); the parsed `@Body()` is never used. Checks, in order: (1) the platform's adapter has `webhooksEnabled` (sandbox: `OTA_SANDBOX_WEBHOOK_SECRET` set) else **503** `{ code: "OTA_WEBHOOKS_DISABLED" }`; (2) a raw JSON body is present else **400** `VALIDATION_ERROR` (a non-JSON content type leaves `rawBody` unset; unparseable JSON is rejected by the body parser; > 100 kb → 413); (3) `verifyWebhook` else **401** `{ code: "INVALID_SIGNATURE" }` (only the platform and IP are logged); (4) `parseWebhook` — an `OtaWebhookPayloadError` → **400** `VALIDATION_ERROR` with its message. Then every event is handled **on its own, in order**:
- *Dedupe*: `claimEvent` inserts `OtaWebhookEvent { platform, eventId, type, status: PROCESSING }`. On a unique violation: a finished row (`PROCESSED` / `IGNORED` / `FAILED`) → `duplicate` (skipped, acknowledged); a `PROCESSING` row older than 5 minutes (its process died) is re-claimed atomically (`updateMany` moving `receivedAt` forward); a younger `PROCESSING` row means another request is handling it → the request answers **409** `{ code: "OTA_EVENT_IN_PROGRESS" }`, so the channel retries instead of the event being acknowledged before it is done.
- *Channel*: `findChannelByExternalId(platform, externalListingId)` (unique `(platform, externalId)`, base client) gives the organization, listing and its property; none → `IGNORED "Unknown listing"` (no audit).
- *`booking.upsert`* → `BookingsService.importFromChannel` (BOOKINGS "Channel import"): `created` / `updated` → `PROCESSED`, channel `lastSyncAt = now`; `ignored` (the booking is cancelled) → `IGNORED`; `overlap` / `invalid` → `FAILED`, and the channel's `lastError` = the message (`Imported booking <ref> overlaps booking <id>`) with its **state unchanged** — an overbooking is never stored, it shows on `/manager/ota` (decision: reject-and-flag).
- *`booking.cancel`* → `BookingsService.cancelFromChannel`: unknown / already cancelled → `IGNORED`; else `PROCESSED` (`cancelReason` = the channel's reason or `Cancelled on <platform>`), channel `lastSyncAt = now`.
- *`channel.status`* → `SYNCED { lastSyncAt: now, lastError: null }` or `FAILED { lastError: message ?? "<platform> reported an error" }`.
- Every channel write goes through `OtaRepository.updateChannel` (base client + `{ id, organization_id }`; `setState` delegates to it; it cuts `lastError` to `OTA_LAST_ERROR_MAX` = 500 chars for every caller) and emits `ota:sync-state`; booking writes emit `booking:changed` from `BookingsService`.
- The event row then gets `status` / `error` / `organization_id` / `bookingId` / `processedAt`. A `PROCESSED` or `FAILED` event writes one **explicit** audit row (the interceptor cannot attribute a public route): `organization_id` = the channel's org, `actor_id` null, action `ota.webhook.booking_import` | `ota.webhook.booking_cancel` | `ota.webhook.channel_status`, entity `Booking` (id = the booking, or the conflicting one for an overlap) / `OtaSync`, `after: { platform, eventId, result }` — never guest name / email; IP and user agent from the request. A failed audit write is logged only.
- An unexpected error (DB down, bug) **releases** the claim (`releaseEvent` deletes the still-`PROCESSING` row) and the request answers **500**: the channel's retry processes the event again (an import is idempotent on `(source, externalRef)`); events already finished in that request are duplicates on retry.
- *Concurrent deliveries of one reservation* (e.g. `created` and `modified` in parallel): the second `createChecked` sees the first's booking as an overlap (or hits the unique index); `importFromChannel` then re-reads `(source, externalRef)` and takes the update path, so only a real overlap with **another** stay fails.
- `lastError` of an overbooking is **not** cleared by later successful imports (the conflict still exists); a `channel.status` `active` event, a resync or a disconnect clears it. `lastSyncAt` is the last successful exchange with the channel in either direction, so a successful import moves it even on a `FAILED` channel (state and `lastError` unchanged).

**Migration `ota_webhooks`** (additive): the `OtaWebhookEvent` table + enum and the unique indexes `Booking (organization_id, source, externalRef)` / `OtaSync (platform, externalId)`. Before `prisma migrate deploy` on a database with data, check for rows that would violate them — `SELECT organization_id, source, "externalRef", count(*) FROM "Booking" WHERE "externalRef" IS NOT NULL GROUP BY 1,2,3 HAVING count(*) > 1;` and `SELECT platform, "externalId", count(*) FROM "OtaSync" WHERE "externalId" IS NOT NULL GROUP BY 1,2 HAVING count(*) > 1;` — and resolve any by hand first (the migration does not rewrite data).

Response **200** for every authentic, well-formed request, even when events failed (the channel must not retry what cannot succeed): `{ data: { received, processed, duplicates, ignored, failed, results: { eventId, status: "processed" | "duplicate" | "ignored" | "failed", bookingId?, message? }[] } }`. Abuse defences: HMAC + 300 s timestamp window + per-event dedupe + the 100 kb body limit + ≤ 50 events per request; there is no rate limiter in the app — production must rate-limit `/api/ota/webhooks/*` at the edge.

*Dev script*: `npm run ota:webhook -- --platform Booking --listing <externalId> --type booking.created|booking.modified|booking.cancelled|listing.status [--ref R-100] [--arrival YYYY-MM-DD] [--departure …] [--total 900] [--currency RON] [--guest …] [--email …] [--reason …] [--status active|error] [--message …] [--event-id …] [--secret …] [--url http://localhost:7003/api]` (`scripts/ota-sandbox-webhook.ts`, ts-node, excluded from the Nest build and from `lint:ci`) builds one sandbox event, signs it with `OTA_SANDBOX_WEBHOOK_SECRET` from `api/.env` (or `--secret`) and POSTs it to the local API.

**Plugging in a real connector.** (1) Implement `OtaChannelAdapter` for the platform in `adapters/<platform>.adapter.ts` with `mode: "live"`, converting the snapshot to the partner's format and amounts to whole units; throw `OtaAdapterError` with `retryable: false` for validation / credential errors. `pushListing` must be **idempotent** (e.g. keyed on `otaSyncId` / `listingId`): if the SYNCED write fails after a successful push, the retry runs with `externalId: null` again. (2) Read its own `OTA_<PLATFORM>_*` env vars, validated in `env.validation.ts`. (3) Add `"live"` to `OTA_ADAPTER`'s `@IsIn` and return the live adapter from `buildOtaAdapters` for that platform (the registry allows mixing sandbox and live per platform). (4) Credential storage is still a TODO: `connect` validates and discards `credentials` — they need encrypted per-channel storage before a connector can use them (never in Postgres plaintext, Redis job payloads or logs). (5) Copy the contract tests from `sandbox-ota.adapter.spec.ts` (push / unpublish / verify / parse).

---

### SESSIONS MODULE — `/api/sessions/*`
*Frontend caller: `src/services/sessions.service.ts`.*

| Method | Path | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET    | `/api/sessions` | yes | `SYSTEM_ADMINISTRATOR` | Returns `UserSession[]` (typed exactly as in `src/types/session.types.ts`). |
| GET    | `/api/sessions/concurrent` | yes | `SYSTEM_ADMINISTRATOR` | Returns `ConcurrentSessionGroup[]`. |
| DELETE | `/api/sessions/:sessionId` | yes | `SYSTEM_ADMINISTRATOR` (or self) | Marks `isActive=false`, emits `session:terminated`. |
| DELETE | `/api/sessions/user/:userId` | yes | `SYSTEM_ADMINISTRATOR` | Terminates all sessions for a user. |
| POST   | `/api/sessions/user/:userId/notify` | yes | `SYSTEM_ADMINISTRATOR` | Sends a notification (no termination). |

---

### BRANDING MODULE — `/api/branding/*`
*Frontend caller: `src/services/branding.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET   | `/api/branding/:orgId` | yes | any (subdomain resolution requires unauthenticated read — see exception below) | partial | Returns `TenantBranding`. |
| PATCH | `/api/branding/:orgId` | yes | `ORG_ADMIN` (own org), `SYSTEM_ADMINISTRATOR` | yes | Body: `Partial<TenantBranding>`. |

Exception: `GET /api/branding/by-slug/:slug` is **public** (no auth) — used by the login screen to render the right logo before the user has a token.

---

### NOTIFICATIONS MODULE — `/api/notifications/*`
Used by `NotificationsBell` and `/notifications`.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET    | `/api/notifications?unread=1&read=1&type=A,B&page=1&limit=20` | yes | `{ data: Notification[] /* raw rows, newest first */, meta: { total, page, limit, unread } }` for `jwt.sub`. `unread=1` → unread only, `read=1` → read only (both `1` together → **400** `VALIDATION_ERROR`); `type=` is a comma-separated `NotificationType` list (`type IN (...)`, unknown value → 400, an empty `type=` = no filter). `total` counts the filtered rows; `meta.unread` is the caller's unread count **regardless of the filters** (one request feeds both the list and the bell badge). |
| POST   | `/api/notifications/:id/read` | yes | Marks read; returns the raw row. 404 if missing / not the caller's. Audit `notification.mark_read`. |
| POST   | `/api/notifications/read-all` | yes | 204. Audit `notification.mark_all_read`. |
| DELETE | `/api/notifications/read` | yes | 204. Deletes **the caller's** read rows (`readAt IS NOT NULL`); unread rows and other users' rows are untouched. Declared before `DELETE /:id`. Audit `notification.delete_read`. |
| DELETE | `/api/notifications/:id` | yes | 204. 404 if missing / not the caller's. Audit `notification.delete`. |

**Payload conventions** (`Notification.payload`, JSON, optional — clients must tolerate `null` / unknown keys):
- Listing notifications from `ListingStateMachineService` (`LISTING_RETURNED`, `LISTING_APPROVED`, `LISTING_PUBLISHED`, `GENERIC` on suspend): `{ listingId: string; status: ListingStatus /* the status it moved to */ }` — the UI routes a click to the listing.
- Security notice from `POST /api/sessions/user/:userId/notify` (`GENERIC`): `{ kind: "security" }`.

---

### REPORTS MODULE — `/api/reports/*`
*Frontend caller: `src/services/reports.service.ts`.*

| Method | Path | Auth | Roles | Tenant | Notes |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/reports/revenue?organizationId=&from=&to=` | yes | `OWNER`, `ORG_ADMIN`, `SYSTEM_ADMINISTRATOR` | yes | Returns `RevenueReport`. |
| GET | `/api/reports/occupancy?organizationId=&from=&to=` | yes | same | yes | Returns `OccupancyReport`. |

Both response shapes must match `src/types/report.types.ts` exactly (incl. `currency: "RON"`, `series: { date: "YYYY-MM-DD"; value: number }[]`).

Only **`CONFIRMED`** bookings count (`ReportsRepository.findBookingsOverlappingRange` filters `status: "CONFIRMED"`) — a cancelled booking adds neither revenue nor occupancy. Revenue is attributed to the check-in day; occupancy on day D = properties with a stay `checkIn ≤ D < checkOut` / property count (OWNER: own properties only). `from` / `to` default to the trailing 30 days; `from > to` or a span > 366 days → **400** `VALIDATION_ERROR`. Covered by `test/reports.e2e-spec.ts`.

---

### BOOKINGS MODULE — `/api/bookings/*`
*Frontend caller: `ui/src/services/bookings.service.ts` + `ui/src/hooks/queries/use-bookings.ts` — `/owner/calendar` (`GET /bookings/calendar`) and `/owner/reports` (`GET /bookings`); no staff booking screen yet.* Every route resolves `@OrganizationId()` (SYSTEM_ADMINISTRATOR must pass `?organizationId=`, **400** otherwise). **Reads** = `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`, `OWNER` (`@CheckAbilities read Booking`; an `OWNER` only sees bookings of properties they own — anything else is **404**). **Writes** = `SYSTEM_ADMINISTRATOR`, `ORG_ADMIN`, `PUBLISHING_MANAGER` (`create` / `update Booking`); AGENT / OWNER → **403**. Handlers return their own envelope (no `@UseEnvelope`).

| Method | Path | Roles | Response |
| --- | --- | --- | --- |
| GET | `/api/bookings?propertyId&listingId&from&to&status&page&limit&organizationId` | reads | `{ data: BookingResponse[], meta: { total, page, limit } }`, ordered `checkIn` asc, then `created_at`. `from` / `to` (date-only or ISO, UTC day) select stays **overlapping** `[from, to]`; `from > to` → 400; `status` = `CONFIRMED` \| `CANCELLED`. |
| GET | `/api/bookings/calendar?from&to&propertyId&organizationId` | reads | `{ data: { bookings: BookingResponse[] /* CONFIRMED only, unpaginated */, blocks: CalendarBlockResponse[] /* blocks of listings of the in-scope properties overlapping the range */ } }`. `from` / `to` required, `from ≤ to`, span ≤ 366 days, else **400** `VALIDATION_ERROR`. Declared before `/:id`. |
| GET | `/api/bookings/:id` | reads | `{ data: BookingResponse }`; 404 outside the tenant / not the OWNER's. |
| POST | `/api/bookings` | writes | **201** `{ data: BookingResponse }`. Body `{ propertyId, listingId?, guestName (1..200, trimmed), guestEmail?, checkIn, checkOut, totalAmount (int ≥ 0), currency? (^[A-Z]{3}$, default RON), source? (OtaPlatform), externalRef? (≤ 200) }`. Property not in the tenant → **404**; `listingId` not on that property → **400** `VALIDATION_ERROR` (field `listingId`); overlap → **409** `{ code: "BOOKING_OVERLAP", message, conflictingBookingId }`; a `(source, externalRef)` another booking of the org already has → **409** `{ code: "BOOKING_EXTERNAL_REF_TAKEN" }` (unique index; also on PATCH). Audit `booking.create` (entityId = the new id). |
| PATCH | `/api/bookings/:id` | writes | `{ data }`. Body = the create fields minus `propertyId`, all optional; `listingId` / `guestEmail` / `source` / `externalRef` accept `null` to clear. A partial stay is merged with the stored one inside the property-locked transaction (after re-reading the row) and re-validated; when the days move, the overlap is re-checked excluding the booking itself (editing other fields never re-checks overlap). A `CANCELLED` booking → **409** `CONFLICT`. Audit `booking.update`. |
| POST | `/api/bookings/:id/cancel` | writes | **200** `{ data }`, body `{ reason?: string ≤ 500 }`. `BookingsRepository.cancel(organizationId, …)` = `updateMany where { id, organization_id, status: CONFIRMED }` on the base client (shared with the OTA webhook cancel) → sets `status`, `cancelledAt`, `cancelReason`; an already cancelled booking → **409** `CONFLICT`, unknown → 404. Audit `booking.cancel`. |

**Dates.** `checkIn` / `checkOut` are stored as UTC midnight of the calendar day; on the wire they are date-only `"YYYY-MM-DD"` (`check_in`, `check_out`), `check_out` **exclusive** (the departure day). Bodies accept only strict `YYYY-MM-DD` real dates with `checkOut > checkIn` and at most 365 nights. Calendar blocks are date-only too, `end_date` **inclusive** (listing-editor semantics).

**Overlap rule.** A `CONFIRMED` stay may not overlap another `CONFIRMED` stay of the same property (`a.checkIn < b.checkOut AND a.checkOut > b.checkIn`; back-to-back stays are fine). `BookingsRepository.createChecked` / `updateChecked` run the check and the write in one `$transaction` that first locks the property row (`SELECT id FROM "Property" WHERE id = $1 AND organization_id = $2 FOR UPDATE`), so concurrent writes for one property serialise. Cancelled bookings never block; calendar blocks are shown, not enforced.

**Wire shapes** (`bookings/booking.mapper.ts`):
```ts
BookingResponse = { id, organization_id, property_id, property_name, listing_id: string | null,
  guest_name, guest_email: string | null, check_in, check_out, nights,
  total_amount /* integer, whole currency units */, currency, source: OtaPlatform | null,
  external_ref: string | null, status: "CONFIRMED" | "CANCELLED", cancelled_at: string | null,
  cancel_reason: string | null, created_at, updated_at }
CalendarBlockResponse = { id, listing_id, listing_title, property_id, start_date, end_date,
  reason: string | null }
```

**Channel import** (OTA webhooks, no tenant context — the organization comes from the resolved channel; `BookingsModule` exports `BookingsService`, `OtaModule` imports `BookingsModule`, never the reverse). `BookingsService.importFromChannel({ organizationId, propertyId, listingId, source, externalRef, guestName, guestEmail, checkIn, checkOut, totalAmount, currency })` validates the stay (`stayError` → `invalid`), looks the booking up by `(organization_id, source, externalRef)` (`BookingsRepository.findByExternalRef`, base client): none → `createChecked` (a concurrent insert of the same ref — P2002 — falls back to the update path); found → `updateChecked` with the new stay and guest / amount fields (the listing only when the booking is on the channel's property), whose `cancelled` outcome (a `CANCELLED` booking) → `ignored`. Returns `{ result: "created" | "updated", booking } | { result: "ignored" | "invalid", message } | { result: "overlap", conflictingBookingId, message }` — never throws for a business outcome. `cancelFromChannel({ organizationId, source, externalRef, reason })` → the same `BookingsRepository.cancel(orgId, id, reason, at)` as the HTTP route (base client, explicit org, `status: CONFIRMED` guard) → `{ result: "cancelled", booking } | { result: "ignored", message }`. Both emit `booking:changed` on success.

Every successful create / update / cancel — HTTP or channel import — emits `booking:changed` (§8). Covered by `test/bookings.e2e-spec.ts` and `test/ota-webhooks.e2e-spec.ts`.

---

### MESSAGES MODULE — `/api/messages/*`
*Frontend caller: `ui/src/services/messages.service.ts` + `ui/src/hooks/queries/use-messages.ts` — `/owner/messages` (threads, messages, send, read), the owner nav badge (`GET /messages/threads?page=1&limit=1` → `meta.unread`) and the two contact dialogs (`POST /messages/threads` without `recipientId`).* Two-party threads about a property. **Roles** = `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`, `OWNER` (`@Roles` on the controller + `@CheckAbilities read|create|update MessageThread` per route). Messaging always runs in the **JWT's** organization — the routes do not resolve `@OrganizationId()`, and a `SYSTEM_ADMINISTRATOR` (who passes `RolesGuard` everywhere) gets **403** `FORBIDDEN` from the service, even with `?organizationId=` (on the two GET list routes, whose query DTOs do not declare `organizationId`, that parameter is rejected first with **400**). A thread is visible **only to its participants**: everyone else (org admins included, other orgs) gets **404**. Handlers return their own envelope.

| Method | Path | Ability | Response |
| --- | --- | --- | --- |
| GET | `/api/messages/threads?propertyId&page&limit` | read | `{ data: ThreadSummary[], meta: { total, page, limit, unread } }` — the caller's threads, `lastMessageAt` desc. `meta.unread` = number of the caller's threads with `unread_count > 0`, **independent of filters / paging** (feeds the nav badge). |
| POST | `/api/messages/threads` | create | **201** `{ data: ThreadSummary }`. Body `{ propertyId, recipientId?, subject? (trimmed 1..200, default = property name; only used when a thread is created), body (trimmed 1..4000) }`. **Finds or creates** the property's thread whose participants are exactly `{ caller, recipient }`, then appends `body` — one transaction that first locks the property row `FOR UPDATE` (concurrent starts for one pair never create two threads). Property not in the tenant, or an `OWNER` on a property they do not own → **404**. Audit `message.thread_start` (entityId = thread id) — written for every successful call, also when an existing thread was reused. |
| GET | `/api/messages/threads/:id` | read | `{ data: ThreadSummary }`; 404 for non-participants / other org. |
| GET | `/api/messages/threads/:id/messages?page&limit` | read | `{ data: MessageResponse[] /* newest first */, meta: { total, page, limit } }`, default `limit` 50 (max 100). |
| POST | `/api/messages/threads/:id/messages` | update | **201** `{ data: MessageResponse }`, body `{ body }` (trimmed 1..4000). Transaction: create the message, move the thread's `lastMessageAt` and the **sender's** `lastReadAt` forward to its `created_at` (never backwards — concurrent sends; own messages never count as unread). Audit `message.send` (entityId = message id). |
| POST | `/api/messages/threads/:id/read` | update | **200** `{ data: { threadId, lastReadAt } }` — sets the caller's `lastReadAt` to `max(now, newest message created_at)`. Audit `message.mark_read` (entityId = thread id). |

**Recipient rules.** An explicit `recipientId` must be an `ACTIVE` user of the caller's organization, not the caller, and related to the property — its owner, the assigned agent of one of its listings, or an `ORG_ADMIN` / `PUBLISHING_MANAGER` — else **400** `VALIDATION_ERROR` (field `recipientId`). Without `recipientId`: an `OWNER` caller writes to the assigned agent of the property's most recently updated listing whose agent is `ACTIVE`, anyone else to the property owner when `ACTIVE`; nobody found (or it would be the caller) → **422** `{ code: "NO_RECIPIENT" }`.

**Unread.** `unread_count` = messages of the thread with `from_user_id ≠ caller` and `created_at > coalesce(caller.lastReadAt, -∞)`. `MessagesRepository.countUnreadByThread` / `countUnreadThreads` compute it with `$queryRaw` (the participant table is not tenant scoped, so the SQL passes `organization_id` explicitly); every other participant query goes through a tenant-filtered thread.

**Wire shapes** (`messages/messages.mapper.ts`):
```ts
MessageParticipant = { id, name /* "First Last", trimmed */, initials /* User.avatarInitials */, role }
MessageResponse = { id, thread_id, from_user: MessageParticipant, body, created_at }
ThreadSummary = { id, subject, property: { id, name } | null,
  participants: MessageParticipant[] /* both, incl. the caller */, last_message: MessageResponse | null,
  last_message_at, unread_count, created_at }
```

Sends emit `message:new`, mark read emits `message:read` (§8), after the transaction commits. No `Notification` row per message. Covered by `test/messages.e2e-spec.ts`.

---

### AUDIT MODULE — `/api/audit/*`
Backs `/admin/audit-log` and `/system/audit` (UI: `ui/src/services/audit.service.ts` → `useAuditLog`; it sends `page`, `limit=20`, `action`, `role`, `from` = the picked day's local midnight and `to` = the end of the picked local day as ISO, and `organizationId` from the `/system/audit` organization filter).

| Method | Path | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/audit?page=&limit=&entity=&actor=&action=&role=&from=&to=&organizationId=` | yes | `SYSTEM_ADMINISTRATOR` (all; `organizationId` narrows), `ORG_ADMIN` (always forced to own org) | `{ data: AuditLogRow[], meta: { total, page, limit } }`, newest first. |
| GET | `/api/audit/:id` | yes | same | `{ data: AuditLogRow }` (incl. `before`/`after`); 404 for another org's row (non-sysadmin). |

`AuditLogRow` (`audit.repository.ts`) = the raw `AuditLog` row + `actor: { id, name /* "First Last", trimmed */, email, role } | null` + `organization: { id, name } | null` (`null` actor = a system write).

Filters: `entity` (exact), `actor` (user id), `action` (exact action string), `role` (a `Role` value → the actor's **current** `User.role` — the role is not stored on the row, so a user's older rows follow a role change; or `SYSTEM` → rows without an actor, `actor_id IS NULL`, which also covers anonymous actions such as `auth.password_reset_requested`; unknown → 400), `from` / `to` (ISO, inclusive on `created_at`). A non-sysadmin token without an `organization_id` gets **403** (never an unscoped list).

Action strings written today:
- `AuditInterceptor` (`@Audit({ action, entity })`, written after a successful response — fire-and-forget, a failed write is logged and never fails the request; `organization_id` / `actor_id` come from the caller's JWT (a sysadmin's writes have `organization_id` null, so org admins do not see them); `entityId` = the returned row's `id` — top-level `result.id`, or `result.data.id` for routes that opt in with `@Audit({ …, enveloped: true })` because they return their own `{ data: row }` envelope (bookings, messages) — else the `:id` route param, or the param named by `@Audit({ …, idParam })` (e.g. `photoId`); a handler may attach a non-enumerable id with `withAuditId(result, id)` when its wire shape has none): `auth.password_reset_requested`, `auth.password_reset_confirmed`, `organization.create|update|replace|delete`, `user.invite|update|role-change|toggle-status|remove|restore|resend-invite`, `property.create|update`, `listing.create|update`, `listing.photo_delete` (entity `ListingPhoto`), `listing.approve|return|suspend|publish` (approvals endpoints), `branding.update`, `session.terminate|terminateAll|notify`, `ota.connect|resync|disconnect`, `file.commit`, `file.download` (entity `ListingDocument`), `notification.mark_read|mark_all_read|delete|delete_read`, `booking.create|update|cancel`, `message.thread_start` (entity `MessageThread`), `message.send` (entity `Message`), `message.mark_read` (entity `MessageThread`, route id). The decorator values in each controller are the source of truth.
- `OtaWebhooksService` (explicitly, base client, `actor_id` null, `organization_id` = the channel's org): `ota.webhook.booking_import` / `ota.webhook.booking_cancel` (entity `Booking`), `ota.webhook.channel_status` (entity `OtaSync`), `after: { platform, eventId, result }` (§3 OTA "Webhooks").
- `ListingsRepository.applyTransition` (inside the transition's transaction, with `before`/`after` `{ status }`): `listing.transition` — for **every** status change, whichever endpoint caused it (generic transition, approvals, the derived `DRAFT → IN_PROGRESS` on the first PATCH). The `POST /api/listings/:id/transition` handler therefore has no `@Audit` (it would write a second, empty row).

---

## SECTION 4 — LISTING STATE MACHINE CONTRACT

The state machine is the single source of truth for any `Listing.status` change. **All transitions go through `ListingStateMachineService.transition(listingId, toStatus, ctx)`** — never write `status` directly from a repository.

### Status values (`ListingStatus`)
| Value | Meaning |
| --- | --- |
| `DRAFT` | Newly created listing, nothing filled in. |
| `IN_PROGRESS` | Agent is actively filling sections; checklist < 100%. |
| `READY_FOR_APPROVAL` | All 7 checklist sections satisfied; agent has not yet pressed submit. |
| `PENDING_APPROVAL` | Agent submitted; awaiting Publishing Manager. |
| `APPROVED` | Manager approved; not yet pushed to OTAs. |
| `LIVE` | Published to at least one OTA. |
| `RETURNED_TO_AGENT` | Manager rejected; `returnReason` populated. |
| `SUSPENDED` | Manager pulled it from publishing; `suspendReason` populated. |
| `ARCHIVED` | Terminal; soft-deleted. |

### `VALID_TRANSITIONS` (must mirror frontend exactly)

```ts
export const VALID_TRANSITIONS: Record<ListingStatus, ListingStatus[]> = {
  DRAFT:              ["IN_PROGRESS", "ARCHIVED"],
  IN_PROGRESS:        ["READY_FOR_APPROVAL", "DRAFT", "ARCHIVED"],
  READY_FOR_APPROVAL: ["PENDING_APPROVAL", "IN_PROGRESS"],
  PENDING_APPROVAL:   ["APPROVED", "RETURNED_TO_AGENT"],
  APPROVED:           ["LIVE", "SUSPENDED", "RETURNED_TO_AGENT"],
  LIVE:               ["SUSPENDED", "ARCHIVED"],
  RETURNED_TO_AGENT:  ["IN_PROGRESS"],
  SUSPENDED:          ["APPROVED", "ARCHIVED"],
  ARCHIVED:           [],
};
```

### Transition matrix (role × endpoint)
| From → To | Allowed role | Endpoint |
| --- | --- | --- |
| `DRAFT|IN_PROGRESS → IN_PROGRESS/DRAFT` (autosave) | `AGENT` (assigned) | `PATCH /api/listings/:id` (status not allowed via PATCH; backend derives `DRAFT→IN_PROGRESS` on first field write) |
| `IN_PROGRESS → READY_FOR_APPROVAL` | `AGENT` | `POST /api/listings/:id/transition` (server re-runs full checklist) |
| `READY_FOR_APPROVAL → PENDING_APPROVAL` | `AGENT` | `POST /api/listings/:id/transition` |
| `RETURNED_TO_AGENT → IN_PROGRESS` | `AGENT` | `POST /api/listings/:id/transition` |
| `PENDING_APPROVAL → APPROVED` | `PUBLISHING_MANAGER` | `POST /api/approvals/:id/approve` |
| `PENDING_APPROVAL → RETURNED_TO_AGENT` | `PUBLISHING_MANAGER` | `POST /api/approvals/:id/return` — `reason ≥ 20 chars` required |
| `APPROVED → LIVE` | `PUBLISHING_MANAGER` | `POST /api/approvals/:id/publish` (queues OTA jobs) |
| `APPROVED|LIVE → SUSPENDED` | `PUBLISHING_MANAGER` | `POST /api/approvals/:id/suspend` — `reason ≥ 10 chars` required |
| `* → ARCHIVED` | `ORG_ADMIN` | `POST /api/listings/:id/transition` |

### Checklist rules enforced server-side
Server-side `ChecklistEvaluator.evaluate(listing)` MUST return `{ id, label, done }[]` and MUST gate any `IN_PROGRESS → READY_FOR_APPROVAL` transition (reject with `400 CHECKLIST_INCOMPLETE` + array of failing items).

| Section id | `done` when |
| --- | --- |
| `general`   | `title` non-empty AND `description.trim().length >= 200` |
| `photos`    | `photos.length >= 10` (`REQUIRED_PHOTOS = 10`) |
| `amenities` | `amenities.length >= 3` |
| `pricing`   | `pricing` row exists AND `minPrice > 0` AND `defaultPrice > 0` AND `cleaningFee != null` AND `cityTax != null` |
| `rules`     | `houseRules.trim().length > 20` |
| `calendar`  | `defaultAvailability != null` AND `checkinDays.length >= 1` AND `checkinInfo.trim().length >= 20` |
| `documents` | All five required `DocumentKind` rows present: `contract`, `autorizatie`, `energetic`, `buletin`, `iban` (`asigurare`, `poze_pro` are optional) |

### Mandatory server-side enforcement on every transition
1. Checklist re-evaluation when entering `READY_FOR_APPROVAL`.
2. Role authorization (the `Roles allowed` column above).
3. Organization isolation: caller's `jwt.organization_id` MUST match `listing.organization_id` (System Admin exempt).
4. `returnReason` required (`≥20`) for `→ RETURNED_TO_AGENT`; `suspendReason` required (`≥10`) for `→ SUSPENDED`.
5. Write `ListingStatusTransition` row inside the same `prisma.$transaction` as the listing update.
6. Write `AuditLog` entry (`action: "listing.transition"`, `before`/`after` JSON).
7. Emit Socket.io `listing:status-changed` (Section 8) and create `Notification` rows for: assigned agent (on return/approve/suspend/publish) and property owner (on publish/suspend).
8. On `→ LIVE` (any caller), enqueue the OTA push through `OTA_PUBLISH_QUEUE` with the listing's `otaPlatforms`; an enqueue failure is logged, never rethrown (see OTA module).

**Seed listings** (`prisma/seed.ts`, idempotent `upsert` with `update: {}` — re-running never fails and never resets a listing advanced by manual testing; all on `seed-property-1`, assigned to `agent@demo.ro`):

| id | status | content |
| --- | --- | --- |
| `seed-listing-1` | `DRAFT` | title only (checklist incomplete) |
| `seed-listing-ready` | `IN_PROGRESS` | complete (all 7 checklist sections done), `otaPlatforms: [Booking, Airbnb]` — agent submit → manager approve → publish → `/manager/ota` flow |
| `seed-listing-pending` | `PENDING_APPROVAL` | complete — manager review / approve / return |
| `seed-listing-approved` | `APPROVED` | complete, `otaPlatforms: [Booking, Airbnb]` — `POST /api/approvals/seed-listing-approved/publish` as `manager@demo.ro` creates two `OtaSync` rows that reach `SYNCED` (Redis required) |

Photos/documents have no objects behind them: photo URLs are `https://picsum.photos/seed/<listing>-<n>/1200/800` placeholders with keys `{org}/listings/{listing}/photos/seed-<n>.jpg`, document keys are `{org}/listings/{listing}/documents/{kind}/seed.pdf` (no uuid, so `parseKey` rejects them and a replace / delete never deletes an object; downloading one answers 404 `FILE_NOT_FOUND`). Re-seeding rewrites only the pre-step-6 legacy values (`…/photo/…` keys with `cdn.staymanager.app/demo` URLs, `…/document/…` keys) with idempotent `updateMany`s and logs how many it fixed. The seed writes the status directly, so these listings have no `ListingStatusTransition` / `AuditLog` history.

**Seed bookings** (dates **relative to the seed run**; stable ids upserted with an `update` that refreshes dates / status, so re-seeding keeps the demo current): a second owner property `seed-property-2` ("Vilă Brașov", no listing); `seed-booking-1..42` = 3 `CONFIRMED` stays per property and month (days 2–5, 15–19, 23–26) from month −5 to month +1 (the first stay of each `seed-property-1` month on `seed-listing-approved`); `seed-booking-cancelled` (`seed-property-1`, days 7–10 of the current month, `CANCELLED`); calendar block `seed-block-1` on `seed-listing-approved` (days 12–13 of the current month, reason "Maintenance"). None overlap.

**Seed message threads** (stable ids `seed-thread-<n>` / `seed-message-<n>`, times relative to the run and refreshed on re-seed): `seed-thread-1` `owner@demo.ro` ↔ `agent@demo.ro` on `seed-property-1` (subject = property name, 5 messages over the last 2 days, the last one from the agent and unread by the owner); `seed-thread-2` `owner@demo.ro` ↔ `admin@demo.ro` on `seed-property-2` (2 messages, all read).

---

## SECTION 5 — AUTHENTICATION CONTRACT

### Access token (JWT)
- Secret: `JWT_ACCESS_SECRET`.
- TTL: **15 minutes** (`JWT_ACCESS_EXPIRES=15m`).
- Header: `Authorization: Bearer <token>` (already attached by `src/lib/api-client.ts`).
- Payload:
  ```ts
  interface AccessTokenPayload {
    sub: string;              // user id
    email: string;
    role: Role;               // matches Role enum exactly
    organization_id: string | null; // null only for SYSTEM_ADMINISTRATOR
    sid: string;              // UserSession.id  ← used by JwtAccessGuard to check isActive
    type: "access";
    iat: number; exp: number;
  }
  ```

### Refresh token (JWT)
- Secret: `JWT_REFRESH_SECRET`.
- TTL: **7 days** (`JWT_REFRESH_EXPIRES=7d`).
- Stored hashed (bcrypt 10) in `RefreshToken.tokenHash`.
- Rotation: every `/api/auth/refresh` revokes the old row (`revokedAt = now`, `replacedById = newId`) and returns a new pair. Reuse of a **rotated** token (`replacedById` set) MUST revoke the entire chain (token-theft protection) and emit `session:terminated` (`TOKEN_REUSE`) + `session:updated` for every session it ended. A token revoked without a successor (override, logout, password reset) is not theft: answer `401 { message: "SESSION_TERMINATED" }` and leave the user's other sessions alone — otherwise the tab displaced by an override would, once its access token expires, kill the session that took over.
- Transport: the httpOnly cookie `refresh_token` (`path=/api/auth`, `sameSite=lax`, `secure` in production) — never in a request body (`POST /api/auth/refresh` takes `{}`). Clients must send `credentials: "include"`; CORS is configured with `credentials: true` via `buildCorsOptions()` in `src/cors.ts`.

### Single-session policy
- A successful login that detects an existing active `UserSession` for the user returns **HTTP 409** with the `ACTIVE_SESSION_EXISTS` body (Section 3). It does NOT log the user in yet.
- The frontend `ActiveSessionDialog` lets the user confirm; the client then calls `POST /api/auth/confirm-session-override` with the `confirmToken`. Only then are prior sessions revoked and the new session created.
- `JwtAccessGuard` MUST look up `UserSession` by `payload.sid` on every request. If `isActive=false`, respond **HTTP 401** with body `{ "message": "SESSION_TERMINATED" }` — the exact string the frontend's `SessionTerminatedOverlay` listens for via `session-events`.
- The override is **pushed**, not only discovered on the next request: once the override transaction commits, `AuthService.confirmOverride` emits `session:terminated { sessionId, reason: "OVERRIDDEN" }` for every displaced session (collected before deactivating) and force-disconnects that session's sockets (Section 8). The socket handshake applies the same active-session check, so a displaced tab's still-valid access token cannot reconnect.

### Frontend HTTP-status handling (must match)
The frontend (`src/lib/api-client.ts`) reads these response shapes. Backend MUST conform.

| Status | Body | Frontend behavior |
| --- | --- | --- |
| `200/201/204` | per endpoint | success |
| `400` | `{ statusCode:400, code:"VALIDATION_ERROR", message, errors:[{field,message}] }` | toast `errors.invalid` |
| `401` + body `{ message: "SESSION_TERMINATED" }` | as shown | `SessionTerminatedOverlay` shown (full-screen blocker) |
| `401` (anything else) | `{ statusCode:401, code:"UNAUTHENTICATED", message }` | redirect to `/login?reason=session_expired` |
| `403` | `{ statusCode:403, code:"FORBIDDEN" \| "USER_LIMIT_REACHED" \| "LOCKED_FIELD", message, ... }` | inline error / toast |
| `404` | standard envelope | inline 404 page |
| `409` (login) | `ACTIVE_SESSION_EXISTS` body | `ActiveSessionDialog` opens |
| `409` (resource conflict) | `{ statusCode:409, code:"CONFLICT", message }` | toast |
| `422` | `{ statusCode:422, code:"CHECKLIST_INCOMPLETE", items:[{id,label}] }` | listings editor shows blockers |
| `5xx` | standard envelope | toast `errors.generic` |

### Password requirements
The frontend's `validated-input` strength indicator enforces these — the backend MUST validate identically on `/api/auth/reset-password/confirm`, `/api/users/invite` (initial password set), and any password-change endpoint:

- Min length: **10 characters**
- At least one uppercase letter (A–Z)
- At least one lowercase letter (a–z)
- At least one digit (0–9)
- At least one special character from `!@#$%^&*()_+-=[]{};':"\\|,.<>/?`
- No 4+ consecutive identical chars (`aaaa` rejected)
- Not in a basic breach blocklist (top 10k common passwords)

Hashing: **bcrypt cost 12** for passwords, **bcrypt cost 10** for refresh / reset tokens. Never store plaintext.

---

## SECTION 6 — MULTI-TENANT RULES

### Tenant isolation
1. Every Prisma call against a model that carries `organization_id` MUST include `where: { organization_id: ctx.organizationId }` — `ctx.organizationId` comes from `req.user.organization_id` (JWT), never from body / query / header.
2. `SYSTEM_ADMINISTRATOR` is the only role allowed to pass `?organizationId=<other>` to scope queries to another org.
3. Implement a `TenantInterceptor` that attaches `ctx.organizationId` from the JWT, and a `PrismaTenantExtension` (Prisma client extension) that — for every find/update/delete — asserts the model's `organization_id` matches `ctx.organizationId` unless an explicit `bypassTenantGuard()` token is set in the call site (used only by sysadmin services).
4. Cross-tenant joins are forbidden. To compose data across orgs (sysadmin-only), do separate queries.

### User-limit enforcement (mirrors `useOrganizationLimits`)
Source: `src/hooks/use-organization-limits.ts`.

- `Organization.maxUsers` is set by System Admin via `PATCH /api/organizations/:id`. Plan defaults: `Basic=100`, `Pro=300`, `Enterprise=1000`.
- `Organization.currentUserCount` is **denormalized** and updated transactionally on every user create/activate/deactivate/delete.
- Every seat-taking path (`POST /api/users/invite`, reactivate via toggle-status, `POST /api/users/:id/restore`) takes the seat with **increment-then-check** inside one transaction (`takeSeat` in `users.repository.ts`): the `UPDATE` row-locks the organization, so concurrent seat-takers serialise and can never overshoot `maxUsers`:
  ```ts
  await prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({ where: { id }, data: { currentUserCount: { increment: 1 } } });
    if (org.currentUserCount > org.maxUsers) {
      throw new ForbiddenException({          // rolls the increment back
        statusCode: 403, code: "USER_LIMIT_REACHED",
        message: "Organization has reached its user limit.",
        maxUsers: org.maxUsers, currentCount: org.currentUserCount - 1,
      });
    }
    await tx.user.create({ data: { ... } });  // or the guarded status change below
  });
  ```
- Status changes that move a seat are **guarded by the status the service read** (`updateMany({ where: { id, status: from } })`; 0 rows ⇒ `409 CONFLICT`), so a double-clicked restore/remove/toggle can never take or free a seat twice.
- Seats are held by `ACTIVE` and `INVITED` users. Toggling `INACTIVE → ACTIVE` and restoring a `REMOVED` user (`POST /api/users/:id/restore`) re-check the limit (same 403 body) and increment. Toggling `ACTIVE → INACTIVE` decrements; deleting decrements only when the user was `ACTIVE` or `INVITED` (deleting an `INACTIVE` user leaves the count unchanged — it was already freed).
- Near-limit thresholds (`>= 90%`) are computed client-side only; backend exposes raw counts.

### Role hierarchy → CASL
From `src/lib/permissions.ts`:
```
SYSTEM_ADMINISTRATOR=100  ORG_ADMIN=80  PUBLISHING_MANAGER=40  AGENT=20  OWNER=15  DEVELOPER=10
```

Define abilities in `CaslAbilityFactory.createForUser(user)`:

| Role | Can |
| --- | --- |
| `SYSTEM_ADMINISTRATOR` | `manage` `all` (no tenant filter). |
| `ORG_ADMIN` | `manage` `Organization` (own, locked fields excluded), `manage` `User` (own org), `manage` `Property`, `manage` `Listing`, `manage` `TenantBranding`, `read` `AuditLog`, `read` `Report`, `manage` `Booking`, `manage` `MessageThread`. Cannot `manage` `UserSession` of others. |
| `PUBLISHING_MANAGER` | `read,update` `Listing` where `status ∈ {READY_FOR_APPROVAL, PENDING_APPROVAL, APPROVED, LIVE, SUSPENDED}`. `manage` `OtaSync`. `manage` `Booking`, `manage` `MessageThread`. Cannot edit listing content fields (use field-level conditions). |
| `AGENT` | `read,update` `Listing` where `assigned_agent_id = user.id`, status NOT in `{APPROVED, LIVE, SUSPENDED, ARCHIVED}`. `manage` `ListingPhoto/Document/Amenity/Pricing/CalendarBlock` for those listings. `read` `Property` (own org). `read` `Booking`, `manage` `MessageThread`. |
| `OWNER`  | `read` `Property` where `owner_id = user.id`. `read` `Listing` for own properties. `read` `Booking` (service narrows to own properties), `read` `Report`, `manage` `MessageThread` (own threads). |
| `DEVELOPER` | `read` `AuditLog`, system logs. No business mutations. No `Booking` / `MessageThread`. |

Apply via `@CheckAbilities({ action: 'update', subject: 'Listing' })` decorator + `AbilityGuard`.

**Deliberate exception — `POST /api/ota/webhooks/:platform`:** `@Public()`, no `@Roles` / `@CheckAbilities` / `@Audit`. The caller is a channel, authenticated by the adapter's signature; there is no JWT and therefore no tenant context (`TenantInterceptor` sets `bypass: true`), so every query of that path uses the **base** client with an explicit `organization_id` taken from the channel the event names (`OtaWebhooksRepository`, `OtaRepository.updateChannel`, `BookingsRepository.findByExternalRef` / `cancel` / the checked writes), and audit rows are written explicitly.

**Deliberate exception — `/api/files/*`:** `@Roles` only, no `@CheckAbilities`. CASL has no `File` subject and the subject depends on the body (a listing, the org branding or a user), so `FilesService` authorizes per kind (§3 FILES): the shared listing edit policy, branding admin, avatar self / admin.

### Org Admin locked fields
Frontend reference: an Org Admin editing `/org/details` cannot edit the same fields the System Admin manages on `/system/organizations`. The backend MUST reject (`403 LOCKED_FIELD`) any `PATCH /api/organizations/:id` from an Org Admin that includes a field in this list:

```ts
const ORG_ADMIN_LOCKED_FIELDS = [
  "plan",
  "maxUsers",
  "maxProperties",
  "maxListingsPerProperty",
  "status",
  "billingStatus",
  "billingEmail",
  "renewalDate",
  "cui",
  "legalForm",
  "registrationNumber",
  "subdomain",        // subdomain change requires sysadmin
  "internalNotes",
  "currentUserCount", // denormalized, never settable
] as const;
```

Org Admin MAY update: `name`, `address`, `city`, `county`, `contactEmail`, `contactPhone`, `website`, plus the entire `TenantBranding` record via `/api/branding/:orgId`.

---

## SECTION 7 — FILE UPLOAD CONTRACT

All uploads go through R2 via presigned PUT URLs. Frontend pattern:
1. `POST /api/files/presign-upload` → get `{ key, url, headers }`.
2. `fetch(url, { method: "PUT", headers, body: file })` straight to R2.
3. `POST /api/files/commit` → backend writes the DB row, returns `{ key, url }`.

| Upload type | Accepted MIME | Max size | Count limit | R2 path | Visibility | Presign expiry |
| --- | --- | --- | --- | --- | --- | --- |
| **Listing photo** | `image/jpeg`, `image/png`, `image/webp` | **10 MB** | min **10** for submission, max 50 per listing | `{orgId}/listings/{listingId}/photos/{uuid}.{ext}` | **public** (CDN URL) | 5 min upload |
| **Listing document** | `application/pdf`, `image/jpeg`, `image/png` | **20 MB** | per `DocumentKind` (5 required + 2 optional) | `{orgId}/listings/{listingId}/documents/{kind}/{uuid}.{ext}` | **private** | 5 min upload / 5 min download |
| **Branding logo** | `image/svg+xml`, `image/png`, `image/webp` | **2 MB** | 1 per org | `{orgId}/branding/logo-{uuid}.{ext}` | public | 5 min |
| **Branding login image** | `image/jpeg`, `image/png`, `image/webp` | **5 MB** | 1 per org | `{orgId}/branding/login-{uuid}.{ext}` | public | 5 min |
| **Avatar** | `image/jpeg`, `image/png`, `image/webp` | **2 MB** | 1 per user | `{orgId|"_user"}/avatars/{userId}-{uuid}.{ext}` | public | 5 min |

Every key carries a uuid, so a re-upload never overwrites the live object and CDN / browser caches stay correct. `_user` is the org segment for an avatar of a user without an organization (a `SYSTEM_ADMINISTRATOR`); it is not valid for any other kind. `StorageService.buildKey` issues keys; `parseKey(key)` (`modules/files/file-keys.ts`) parses them back to `{ orgSegment, kind, listingId?, documentKind?, userId? }` and returns `null` for anything else (unknown shape, `..` / empty segments, ids outside `[A-Za-z0-9_-]`, unknown extension or `DocumentKind`, legacy fixed keys) — use it instead of substring checks. `commit` uses it to tie the key to the committed entity and `headObject` to verify the real type / size (§3 FILES); `presign-download` resolves the `ListingDocument` row by key instead.

`R2_PUBLIC_URL` (e.g. `https://cdn.staymanager.app`) is prepended to public keys when forming the URL returned to the client.

**Storage configuration** (`common/services/storage.service.ts`). One S3 client talks to storage from the API (`headObject` → `{ contentType, contentLength } | null` on 404, other errors rethrown; `deleteObject` — best effort, logs and never throws, skipped with a warning when storage is off), a second one only signs browser URLs (`R2_PRESIGN_ENDPOINT`, no network). Both send body checksums only when an operation requires them (`requestChecksumCalculation: "WHEN_REQUIRED"`) — the SDK default would sign a CRC32 into presigned PUT URLs that a browser upload cannot match. `isConfigured()` = access key, secret, bucket and an endpoint (`R2_ENDPOINT`, or derived from a non-empty `R2_ACCOUNT_ID`) are all set; `assertConfigured()` throws the 503 `STORAGE_NOT_CONFIGURED`. Boot never fails on missing storage — the service logs one warning and the files endpoints answer 503 (CI runs without storage).

**Local dev = MinIO** (`docker-compose.yml` `minio` + one-shot `minio-init`, started by `npm run db:up`; S3 API `localhost:7004`, console `localhost:7005`, dev-only credentials `pms-dev` / `pms-dev-secret`, images `pgsty/minio` / `pgsty/mc` pinned — the official `minio/*` images are no longer published). `minio-init` creates bucket `pms-assets` and applies `docker/minio/bucket-policy.json`: anonymous `s3:GetObject` on `pms-assets/*` with an explicit **Deny** on `pms-assets/*/listings/*/documents/*`, so documents stay private (presigned download only). CORS for the UI origins comes from `MINIO_API_CORS_ALLOW_ORIGIN`. Use the commented "Local MinIO" block of `.env.example`; a containerised API gets `R2_ENDPOINT=http://minio:9000`, `R2_PRESIGN_ENDPOINT=http://localhost:7004` and `R2_FORCE_PATH_STYLE=true` from `.env.docker`.

**Production R2** (not automated): the bucket needs a CORS rule allowing `PUT` and `GET` from the UI origins with header `Content-Type`. **Documents are private only by convention on R2**: visibility is bucket-level, so if `R2_PUBLIC_URL` is a public custom domain on the same bucket a document is reachable by anyone who knows its uuid key — block `/*/listings/*/documents/*` on that domain (Cloudflare WAF / transform rule) or move documents to a separate private bucket.

The presigned PUT binds the `Content-Type` but not the size: commit's `headObject` check rejects (and deletes) an oversize or wrong-type object. Abandoned uploads and objects whose best-effort delete failed stay as orphans (a cleanup job is out of scope). **Known risk:** logos accept `image/svg+xml` and are served from the public CDN as uploaded — an SVG with script runs if its URL is opened directly; sanitise SVGs or serve them with `Content-Disposition: attachment` / a restrictive CSP on the CDN domain before production.

Frontend always expects responses of the shape `{ key: string; url: string }` after commit.

---

## SECTION 8 — WEBSOCKET / REAL-TIME EVENTS

Mount Socket.io under `/ws`. Authenticate the connection with the same access token (passed in `auth.token` on `io.connect`; an `Authorization: Bearer` handshake header is accepted as a fallback).

**Handshake** (`realtime/ws-jwt.guard.ts` + `realtime.gateway.ts`): the JWT must verify against `JWT_ACCESS_SECRET` with `type: "access"`, **and** its `sid` must be an active `UserSession` (`isActive`, `terminatedAt IS NULL` — same rule as HTTP). A rejected socket receives `error { message: "UNAUTHENTICATED" | "SESSION_TERMINATED" }` and is disconnected by the server (client `disconnect` reason `"io server disconnect"`). After joining its rooms the gateway checks the session once more, so a session ended while the handshake was in flight (its `disconnectSession` ran before the socket was in `session:{sid}`) is still dropped. Sockets are authenticated at handshake only — an open socket is not re-checked when its access token expires (out of scope for Phase 2).

**Rooms** joined on a successful handshake: `user:{sub}`, `session:{sid}` (used only to force-disconnect a terminated session's sockets via `RealtimeService.disconnectSession`), `org:{organization_id}` when the token has one, and `system` for `SYSTEM_ADMINISTRATOR`.

| Event | Direction | Payload | Recipients | Triggered by | Frontend handler |
| --- | --- | --- | --- | --- | --- |
| `session:terminated` | server → client | `{ sessionId: string; reason: "OVERRIDDEN"\|"ADMIN"\|"LOGOUT"\|"PASSWORD_RESET"\|"TOKEN_REUSE" }` | `user:{userId}` of the ended session (a client acts only when `sessionId` is its own `sid`); right after the emit the server disconnects every socket in `session:{sessionId}` | `POST /api/auth/confirm-session-override` (`OVERRIDDEN`, per displaced session), `DELETE /api/sessions/:id` + `DELETE /api/sessions/user/:id` (`ADMIN`), `POST /api/auth/logout` (`LOGOUT`), `POST /api/auth/reset-password/confirm` (`PASSWORD_RESET`, per session), `POST /api/auth/refresh` replaying a rotated cookie (`TOKEN_REUSE`, per session — theft revokes them all) — always after the DB change committed; the ended sessions are exactly the rows `SessionService.deactivateAllForUser` deactivated (`updateManyAndReturn`), and an admin terminate that updated 0 rows (ended concurrently) emits nothing | `ui/src/lib/realtime/realtime-events.ts` (own `sid` only, `LOGOUT` ignored) → `clearAuthToken()` + `emitSessionTerminated()` (`ui/src/components/realtime/realtime-provider.tsx`) → `session-terminated-overlay.tsx` |
| `notification:new` | server → client | `Notification` row | `user:{userId}` | every `Notification` insert | `realtime-events.ts`: invalidates `["notifications"]` + sonner toast of `title` |
| `listing:status-changed` | server → client | `{ listingId: string; from: ListingStatus; to: ListingStatus; reason?: string }` | `org:{organizationId}` | `ListingStateMachineService.transition` | `realtime-events.ts`: invalidates `["listings"]`, `["approvals"]` (+ `["ota"]` when `from`/`to` is `LIVE`) |
| `session:updated` | server → client | `SessionUpdatedPayload` = `{ sessionId: string; userId: string; organizationId: string \| null; isActive: boolean }` (clients only re-fetch) | `system` (every SYSTEM_ADMINISTRATOR socket) | login + override (`isActive: true` for the new session), every `session:terminated` above (`isActive: false`) | `realtime-events.ts`: invalidates `["sessions"]` (`/system/sessions`) |
| `org:user-count-changed` | server → client | `{ organizationId: string; currentUserCount: number; maxUsers: number }` | `org:{organizationId}` | user invite / toggle / delete (when a seat is freed) / restore | `realtime-events.ts`: patches `orgKeys.limits(organizationId)`, invalidates `["organizations"]`, `["users"]` (`useOrganizationLimits` / `<UserLimitBar />`) |
| `ota:sync-state` | server → client | `OtaSync` | `org:{organizationId}` | BullMQ OTA worker progress; OTA webhooks (channel `lastSyncAt` / `lastError` / status writes) | `realtime-events.ts`: invalidates `["ota"]` (`/manager/ota`) |
| `booking:changed` | server → client | `BookingChangedPayload` = `{ bookingId: string; propertyId: string; action: "created" \| "updated" \| "cancelled" }` (ids only — clients refetch) | `org:{organizationId}` | `POST /api/bookings`, `PATCH /api/bookings/:id`, `POST /api/bookings/:id/cancel`, OTA webhook imports / cancels — after the write succeeded (`RealtimeService.emitBookingChanged`) | `handleRealtimeEvent`: invalidate `["bookings"]`, `["reports"]` (`/owner/calendar`, `/owner/reports`) |
| `message:new` | server → client | `MessageNewPayload` = `{ threadId: string; message: MessageResponse }` | `user:{id}` of **every** participant (the sender's other tabs too) | `POST /api/messages/threads`, `POST /api/messages/threads/:id/messages` — after the transaction committed (`RealtimeService.emitMessageNew`) | `handleRealtimeEvent`: `invalidateMessageThread` — thread lists, nav badge, that thread (+ its messages on `message:new`); `/owner/messages` re-marks an open thread read when new unread messages arrive |
| `message:read` | server → client | `MessageReadPayload` = `{ threadId: string; userId: string; lastReadAt: string }` | `user:{caller}` only (syncs the reader's other tabs / badge) | `POST /api/messages/threads/:id/read` (`RealtimeService.emitMessageRead`) | `handleRealtimeEvent`: `invalidateMessageThread` — thread lists, nav badge, that thread (+ its messages on `message:new`); `/owner/messages` re-marks an open thread read when new unread messages arrive |

Client→server events are not needed for Phase 2 (heartbeat is implicit on activity).

**Frontend client** (`ui/`, real mode only): one socket per authenticated tab, owned by `RealtimeProvider` → `RealtimeConnection` (`ui/src/lib/realtime/realtime-connection.ts`): `io(origin, { path: "/ws", transports: ["websocket"], auth: cb => cb({ token }) })` with the current access token, reconnect on token change, disconnect on clear, one `POST /api/auth/refresh` per stale token after a refused handshake (`error` event + server disconnect); a server disconnect without `error` (ended session) never refreshes. See `ui/CLAUDE.md` §5 "Realtime".

Emit helpers live in `realtime/realtime.service.ts` (`emitToUser`, `emitToOrg`, `emitToSystem`, `disconnectSession`, `emitSessionStarted`, `emitSessionEnded(ref, reason)` = `session:terminated` + inactive `session:updated`, …). `AuthModule` and `SessionsModule` import `RealtimeModule`; `RealtimeModule` imports only `JwtModule` (it provides its own stateless `SessionService` for the handshake check, backed by the global `PrismaService`), so there is no module cycle. Covered end to end by `test/realtime.e2e-spec.ts`.

---

## SECTION 9 — RESPONSE SHAPES

### Standard envelopes
```ts
// Collection
{ data: T[], meta: { total: number, page: number, limit: number } }

// Single resource
{ data: T }

// Error (all errors)
{
  statusCode: number,
  code: string,                              // machine code, see table below
  message: string,                           // human-readable, never i18n-formatted
  errors?: { field: string, message: string }[],
  // optional, code-specific extras:
  maxUsers?: number, currentCount?: number,  // USER_LIMIT_REACHED
  confirmToken?: string, existingSession?: {...}, // login conflict (returned with HTTP 409)
  items?: { id: string, label: string }[],   // CHECKLIST_INCOMPLETE
}
```

### Pagination query params (default)
```
?page=1&limit=20&sort=created_at&order=desc
```
Backend MUST clamp: `1 ≤ page`, `1 ≤ limit ≤ 100`. `PaginationQueryDto` (`common/dto/pagination-query.dto.ts`) does this; its default `limit` is the static `DEFAULT_LIMIT` (20; `MessagesQueryDto` overrides it to 50), and its derived getters (`pageValue`, `limitValue`, `skip`, `wantsEnvelope`) are `@Exclude`d from transformation, so a query key with one of those names is ignored instead of crashing the pipe.

### Endpoints that deviate from the envelope
The following return the bare object/array (no `data:` wrapper) because the frontend services consume them directly today. Keep this shape:

- `POST /api/auth/login` → `AuthSession` or `ActiveSessionConflict` (raw object).
- `POST /api/auth/confirm-session-override` → `AuthSession`.
- `POST /api/auth/refresh` → `AuthSession`.
- `GET /api/auth/me` → `{ user, organization }` (`AuthMeResponse` in `src/modules/auth/auth.types.ts`).
- `GET /api/approvals/queue` → `ApprovalQueueItem[]`; the other `/api/approvals/*` actions → `ListingResponse`.
- All `branding.service.ts` calls — return `TenantBranding` directly.
- All `sessions.service.ts` calls — return `UserSession[]` / `ConcurrentSessionGroup[]` directly.
- All `reports.service.ts` calls — return `RevenueReport` / `OccupancyReport` directly.
- All `properties.service.ts`, `listings.service.ts`, `organizations.service.ts`, `users.service.ts` collection getters today return arrays directly (no envelope). Phase 2: keep arrays for backward compat, OR add envelope and update the service files in the same PR. **Default: keep arrays, add `?envelope=1` for opt-in paginated calls.**

Codes used by `code:` field: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `ACTIVE_SESSION_EXISTS`, `USER_LIMIT_REACHED`, `LOCKED_FIELD`, `CHECKLIST_INCOMPLETE`, `INVALID_TRANSITION`, `BOOKING_OVERLAP` (409), `BOOKING_EXTERNAL_REF_TAKEN` (409, bookings — `(source, externalRef)` already used in the org), `INVALID_SIGNATURE` (401, OTA webhooks), `OTA_EVENT_IN_PROGRESS` (409, OTA webhooks — the event is being processed by another request; retry), `OTA_WEBHOOKS_DISABLED` (503, OTA webhooks — no webhook secret configured), `NO_RECIPIENT` (422, messages), `STORAGE_NOT_CONFIGURED` (503, files — no object storage configured), `FILE_NOT_UPLOADED` (400, files commit — no object at the key), `FILE_NOT_FOUND` (404, files presign-download — the document row exists but its object does not), `SESSION_TERMINATED`, `INTERNAL_ERROR`.

---

## SECTION 10 — BACKEND MODULE STRUCTURE

```
api/                                     # backend package (repo root: /api)
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                          # demo org, 5 users (Password123!), seed-property-1/2, listings, bookings + block, message threads
├── src/
│   ├── main.ts                          # bootstrap (rawBody: true for the OTA webhook HMAC), CORS, global pipes/filters
│   ├── cors.ts                          # buildCorsOptions(CORS_ORIGINS) — allowlist + credentials
│   ├── app.module.ts
│   ├── config/
│   │   ├── env.validation.ts            # Zod/Joi validation of process.env
│   │   └── configuration.ts
│   │
│   ├── prisma/
│   │   ├── prisma.module.ts
│   │   ├── prisma.service.ts            # extends PrismaClient
│   │   ├── prisma-tenant.extension.ts   # auto-injects organization_id where clause
│   │   ├── prisma-errors.ts             # isUniqueViolation(err, field?) — P2002 checks
│   │   └── lock-tenant-property.ts      # SELECT … FOR UPDATE on a tenant property (bookings, messages) / listing (files)
│   │
│   ├── common/
│   │   ├── decorators/
│   │   │   ├── current-user.decorator.ts
│   │   │   ├── organization-id.decorator.ts  # @OrganizationId() + @OptionalOrganizationId() (files avatar flow)
│   │   │   ├── roles.decorator.ts        # @Roles(Role.AGENT, ...)
│   │   │   ├── check-abilities.decorator.ts
│   │   │   └── public.decorator.ts
│   │   ├── guards/
│   │   │   ├── jwt-access.guard.ts       # global; checks UserSession.isActive
│   │   │   ├── jwt-refresh.guard.ts
│   │   │   ├── roles.guard.ts
│   │   │   ├── tenant.guard.ts           # asserts org isolation
│   │   │   └── ability.guard.ts          # CASL
│   │   ├── interceptors/
│   │   │   ├── audit.interceptor.ts      # writes AuditLog on mutations
│   │   │   ├── tenant.interceptor.ts     # attaches ctx.organizationId
│   │   │   └── envelope.interceptor.ts   # optional response wrapping
│   │   ├── filters/
│   │   │   └── http-exception.filter.ts  # produces the standard error envelope
│   │   ├── casl/
│   │   │   ├── casl-ability.factory.ts
│   │   │   └── ability.types.ts
│   │   ├── pipes/
│   │   │   └── validation.pipe.ts        # class-validator wrapper
│   │   ├── services/
│   │   │   ├── crypto.service.ts         # bcrypt, signed tokens, password rules
│   │   │   └── storage.service.ts        # R2 / S3 (MinIO) presign, head, delete, key naming, isConfigured
│   │   └── utils/
│   │       ├── date-only.ts              # UTC-day parse/format, addDays, assertDateRange (reports + bookings)
│   │       └── trim.ts                   # @Transform(trim) for DTO strings (bookings + messages)
│   │
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── token.service.ts          # access/refresh issuance + rotation
│   │   │   ├── session.service.ts        # UserSession lifecycle
│   │   │   ├── strategies/
│   │   │   │   ├── jwt-access.strategy.ts
│   │   │   │   └── jwt-refresh.strategy.ts
│   │   │   └── dto/
│   │   │       ├── login.dto.ts
│   │   │       ├── confirm-override.dto.ts
│   │   │       ├── refresh.dto.ts
│   │   │       ├── reset-password.dto.ts
│   │   │       └── confirm-reset.dto.ts
│   │   │
│   │   ├── organizations/
│   │   │   ├── organizations.controller.ts
│   │   │   ├── organizations.service.ts
│   │   │   ├── organizations.repository.ts
│   │   │   └── dto/{create,update,query}.dto.ts
│   │   │   # Enforces ORG_ADMIN_LOCKED_FIELDS at service layer.
│   │   │
│   │   ├── users/
│   │   │   ├── users.controller.ts
│   │   │   ├── users.service.ts          # owns user-limit transactional check
│   │   │   ├── users.repository.ts
│   │   │   └── dto/{invite,update-role,toggle-status,query}.dto.ts
│   │   │
│   │   ├── properties/   { controller, service, repository, dto/ }
│   │   ├── listings/
│   │   │   ├── listings.controller.ts
│   │   │   ├── listings.service.ts
│   │   │   ├── listings.repository.ts
│   │   │   ├── listing-edit-policy.ts            # assertCanEditListing (PATCH, photo delete, files)
│   │   │   ├── state-machine/
│   │   │   │   ├── listing-state-machine.service.ts
│   │   │   │   ├── valid-transitions.ts          # mirrors frontend
│   │   │   │   └── checklist.evaluator.ts        # mirrors src/routes/listings.$id.edit.tsx
│   │   │   └── dto/{create,update,transition}.dto.ts
│   │   │
│   │   ├── checklist/    { controller, service }
│   │   ├── approvals/    { controller, service }   # thin wrapper on state machine
│   │   ├── files/        { controller, service, repository, file-keys (parseKey), dto/ }   # provides + exports StorageService (ListingsModule imports it)
│   │   ├── ota/          { controller, service, repository, ota-sync.processor, ota-publish-queue, ota-webhooks.{controller,service,repository}, dto/ }
│   │   │   └── adapters/
│   │   │       ├── ota-channel-adapter.ts    # OtaChannelAdapter contract, OtaAdapterError, OtaWebhookPayloadError
│   │   │       ├── ota-adapter.registry.ts   # OTA_ADAPTERS token + OtaAdapterRegistry (get / list / mode)
│   │   │       ├── ota-adapters.provider.ts  # factory on ConfigService (OTA_ADAPTER, OTA_SANDBOX_*)
│   │   │       ├── ota-platform-list.ts      # isOtaPlatform / splitPlatformList (env validation + factory)
│   │   │       ├── sandbox-ota.adapter.ts    # deterministic, network-free adapter
│   │   │       └── sandbox-signature.ts      # signSandboxPayload / parseSignatureHeader / verifySandboxSignature
│   │   ├── sessions/     { controller, service, repository, dto/ }
│   │   ├── branding/     { controller, service, repository, dto/ }
│   │   ├── notifications/{ controller, service, repository, dto/ }
│   │   ├── reports/      { controller, service, repository, dto/ }
│   │   ├── bookings/     { controller, service, repository, booking.mapper, bookings.util, dto/ }
│   │   ├── messages/     { controller, service, repository, messages.mapper, dto/ }
│   │   ├── audit/        { controller, service, repository, dto/ }
│   │   │
│   │   └── realtime/
│   │       ├── realtime.gateway.ts       # Socket.io gateway under /ws
│   │       ├── realtime.service.ts       # emit helpers used by other modules
│   │       └── ws-jwt.guard.ts
│   │
│   ├── queue/
│   │   ├── queue.module.ts               # BullMQ bootstrap
│   │   ├── email.processor.ts            # Resend transactional emails
│   │   └── audit-flush.processor.ts
│   │
│   └── mail/
│       ├── mail.module.ts
│       ├── mail.service.ts               # Resend wrapper
│       └── templates/                    # invite, reset-password, return-to-agent
├── scripts/
│   └── ota-sandbox-webhook.ts           # npm run ota:webhook — signed sandbox webhook to the local API (not built)
└── test/
```

`JwtAccessGuard` is registered as a global guard. Endpoints opt out with `@Public()`. `RolesGuard` and `AbilityGuard` run after authentication.

---

## SECTION 11 — ENVIRONMENT VARIABLES

| Variable | Required | Description | Example |
| --- | :-: | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. | `postgresql://pms:pass@db.internal:5432/pms?schema=public` |
| `JWT_ACCESS_SECRET` | yes | HMAC secret for access tokens (≥64 chars). | `change-me-very-long-string` |
| `JWT_REFRESH_SECRET` | yes | HMAC secret for refresh tokens (≥64 chars, ≠ access). | `another-long-string` |
| `JWT_ACCESS_EXPIRES` | yes | TTL string. | `15m` |
| `JWT_REFRESH_EXPIRES` | yes | TTL string. | `7d` |
| `R2_ACCOUNT_ID` | for uploads (R2) | Cloudflare account id; derives the default endpoint. Not needed when `R2_ENDPOINT` is set. | `abc123...` |
| `R2_ACCESS_KEY_ID` | for uploads | R2 / S3 access key (MinIO: `pms-dev`). | `aaa...` |
| `R2_SECRET_ACCESS_KEY` | for uploads | R2 / S3 secret (MinIO: `pms-dev-secret`). | `sss...` |
| `R2_BUCKET_NAME` | for uploads | Bucket name. | `pms-assets` |
| `R2_PUBLIC_URL` | for uploads | CDN base URL for public objects (MinIO: `http://localhost:7004/pms-assets`). | `https://cdn.staymanager.app` |
| `R2_ENDPOINT` | no | S3 endpoint the API talks to. Default `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`. | `http://localhost:7004` |
| `R2_PRESIGN_ENDPOINT` | no | Endpoint used only to sign browser URLs. Default = `R2_ENDPOINT`. | `http://localhost:7004` |
| `R2_FORCE_PATH_STYLE` | no | `"true"` for MinIO (path-style URLs). Default `false`. | `true` |
| `REDIS_URL` | yes | Redis for BullMQ. | `redis://default:pass@redis.internal:6379` |
| `RESEND_API_KEY` | yes | Resend API key. | `re_xxx...` |
| `RESEND_FROM_EMAIL` | yes | Verified sender. | `StayManager <no-reply@staymanager.app>` |
| `PORT` | yes | HTTP port (3000 is taken by another local Docker stack). | `7003` |
| `NODE_ENV` | yes | `development` \| `production` \| `test`. | `production` |
| `FRONTEND_URL` | yes | Used in email links and password-reset CTA. | `https://app.staymanager.app` |
| `CORS_ORIGINS` | yes | Comma-separated allowlist of exact origins (no wildcards; `buildCorsOptions` in `src/cors.ts`). Must contain the UI origin for real auth (credentials mode). | `https://app.staymanager.app,http://localhost:8080` |
| `PASSWORD_BCRYPT_ROUNDS` | no | Default 12. | `12` |
| `LOG_LEVEL` | no | `debug` \| `info` \| `warn` \| `error`. | `info` |
| `OTA_ADAPTER` | no | Channel adapter set. Only `sandbox` (default) is accepted today; anything else fails boot. Production on the sandbox logs a warning. | `sandbox` |
| `OTA_SANDBOX_WEBHOOK_SECRET` | no | HMAC secret of sandbox webhooks (≥ 16 chars when set). Unset / empty → `POST /api/ota/webhooks/*` answers 503 `OTA_WEBHOOKS_DISABLED`. `.env.example` ships the dev-only `sandbox-dev-secret-change-me`. | `sandbox-dev-secret-change-me` |
| `OTA_SANDBOX_FAIL_PLATFORMS` | no | Comma-separated `OtaPlatform` values whose sandbox push fails (retryable). Unknown values fail boot. Default empty. | `Airbnb,VRBO` |
| `OTA_SANDBOX_LATENCY_MS` | no | Simulated push latency, integer 0..10000. Default `0`. | `500` |

Every `OTA_*` variable is optional (an empty value counts as unset): the API boots with none of them. None of the `R2_*` variables is validated at boot (`env.validation.ts`): without storage the API starts, logs a warning and the files endpoints answer 503 `STORAGE_NOT_CONFIGURED`.

---

## SECTION 12 — CRITICAL RULES FOR CLAUDE CODE

### ALWAYS
- Include the `organization_id` filter on every Prisma query touching business data. Use the `PrismaTenantExtension` so it's automatic; raw queries must still pass `ctx.organizationId`.
- Read `organization_id` from `req.user` (JWT), never from the request body, URL, or `X-Organization-Id` header (except for sysadmin impersonation logging).
- Route every `Listing.status` change through `ListingStateMachineService.transition(...)`.
- Re-evaluate the checklist server-side before any `→ READY_FOR_APPROVAL` transition.
- Write an `AuditLog` row (via `AuditInterceptor` or explicitly in the service) for every mutation.
- Hash all passwords (bcrypt 12) and all refresh / reset tokens (bcrypt 10) before storing.
- Wrap multi-table mutations in `prisma.$transaction` — especially user create + `currentUserCount` increment, listing transition + transition log + audit, refresh-token rotation.
- Return `{ data: T }` for single resources, `{ data: T[], meta }` for collections (except the listed deviations in Section 9).
- Validate every request body with a `class-validator` DTO. Reject unknown fields (`whitelist: true, forbidNonWhitelisted: true`).
- Apply `@Roles(...)` AND `@CheckAbilities(...)` on every protected route. Default-deny.
- Update `Organization.currentUserCount` inside the same transaction as any change to a user's `status` or row existence.
- Emit the matching Socket.io event for every state change listed in Section 8.

### NEVER
- Query without `organization_id` filter (System Admin is the only exempt path, and even then call `bypassTenantGuard()` explicitly).
- Store plaintext passwords, refresh tokens, reset tokens, or OTA credentials.
- Mutate `Listing.status` outside the state machine.
- Let `ORG_ADMIN` write any field in `ORG_ADMIN_LOCKED_FIELDS` (Section 6).
- Allow `POST /api/users/invite` (or `toggle-status → ACTIVE`) when `currentUserCount >= maxUsers`.
- Return `passwordHash`, `tokenHash`, or any internal token in API responses.
- Use the `any` TypeScript type — use `unknown` + narrowing.
- Modify the DB outside `prisma migrate dev` / `prisma migrate deploy`.
- Put business logic in controllers (controllers only orchestrate DTO → service → response).
- Put raw Prisma calls in services — they belong in repositories (`*.repository.ts`).
- Trust the `X-Organization-Id` header for authorization.
- Introduce Supabase, Auth0, Clerk, Drizzle, TypeORM, Mongoose, or any other ORM/auth provider.

### SESSION RULES
- One active session per user. New login with an existing active session returns **HTTP 409** + `ACTIVE_SESSION_EXISTS` body. Override requires `POST /api/auth/confirm-session-override` with the `confirmToken`.
- `JwtAccessGuard` re-checks `UserSession.isActive` (and `terminatedAt IS NULL`) on **every** request — do not cache.
- Refresh-token rotation: every successful refresh revokes the old row and issues a new one. Reuse of a rotated token revokes the entire chain; a token revoked without a successor answers `SESSION_TERMINATED` without revoking anything else.
- `SESSION_TERMINATED` response is exactly: **HTTP 401** with body `{ "message": "SESSION_TERMINATED" }`. No envelope, no extra fields — the frontend matches on `message === "SESSION_TERMINATED"`.
- Every path that ends a session (override, logout, password reset, admin terminate, refresh-token reuse) emits `session:terminated` + `session:updated` **after** its transaction commits, never inside it (a rolled-back change must not be announced). The socket handshake re-checks the session like `JwtAccessGuard`.

### E2E SUITE
- `npm run test:e2e` needs Postgres + Redis (`npm run db:up`) and is **not** run in CI. Specs in `test/`: `app, approvals, audit, auth, bookings, branding, files, listings, messages, notifications, organizations, ota-publish, ota-webhooks, password-reset, properties, realtime, reports, sessions, users`. Each spec uses its own org subdomain / email suffix.
- `realtime.e2e-spec.ts` starts the app with `app.listen(0)` and connects with `socket.io-client` (devDependency) through `test/realtime-helpers.ts` (`connectAuthed` waits until the gateway joined the socket's rooms). It covers handshake rejection (no / bad token, logged-out and overridden sessions → `SESSION_TERMINATED`), the override push (`OVERRIDDEN` + server disconnect), `session:updated` to the `system` room only, `notification:new`, `org:user-count-changed` and `listing:status-changed`.
- `password-reset.e2e-spec.ts` spies on `MailService.sendPasswordReset` to capture the link: unknown email (204, no mail), weak password (400, token kept), confirm (204) ends the old access token / refresh cookie (`SESSION_TERMINATED`) and pushes `PASSWORD_RESET` to a connected socket, new password logs in and the old one does not, token reuse → 401.
- `bookings.e2e-spec.ts` (org `e2e-bookings` + `e2e-bookings-other`): create + `booking.create` audit row with the new id, `BOOKING_OVERLAP` 409, back-to-back stay, list filters / pagination, OWNER scoping (404 for another owner's booking), AGENT / OWNER writes 403, other org 404, PATCH, cancel 200 then 409, a cancelled stay no longer blocks, calendar (bookings + blocks, validation), sysadmin `?organizationId=`, `booking:changed` on an org member's socket. `reports.e2e-spec.ts` (org `e2e-reports`): revenue total + per-day series, occupancy, OWNER vs ORG_ADMIN scope, cancelled bookings excluded, 400 for `from > to` / > 366 days, AGENT 403, sysadmin `?organizationId=`.
- `messages.e2e-spec.ts` (org `e2e-messages` + `e2e-messages-other`): an agent starts without `recipientId` → the owner (`message.thread_start` audit row with the thread id, `message:new` on the owner's socket, nothing on a non-participant's); the owner's `unread_count` / `meta.unread`; a second start by the same pair → same thread; mark read → 0 + `message:read` + `message.mark_read` audit; the owner starts without `recipientId` → the assigned agent's (same) thread; reply → `message:new` to the agent + `message.send` audit with the message id; messages paged newest first; non-participants (unassigned agent, org admin, other org) 404 on get / messages / send / read; OWNER on another owner's property 404; unrelated / other-org `recipientId` 400, org admin recipient → new thread, no recipient 422 `NO_RECIPIENT`; blank body / unknown field 400; `propertyId` filter; sysadmin 403 (also with `?organizationId=`).
- `files.e2e-spec.ts` (org `e2e-files` + `e2e-files-other`, users `*@e2e-files.ro`): the full app with `StorageService` overridden by an in-memory `FakeStorage` (real key building; presign → `https://fake-storage/<key>`; `put()` stands in for the browser PUT; `headObject` / `deleteObject` read / write its map; an `enabled` flag for the 503 case). Covers: assigned agent presign → put → commit photo (idempotent repeat, server positions, checklist photos done at 10); presign 403 for an unassigned agent / OWNER / PM, 404 for another org, 400 for an odd `listingId`; commit of another org's key 400, without upload `FILE_NOT_UPLOADED`, oversize 400 + object removed; photo delete 204 (object gone, `listing.photo_delete` audit with the photo id) then 404, locked listing 403; document commit → `documents[].key` / `uploadedAt`, download 200 for ORG_ADMIN / assigned agent / owning OWNER, 404 for another OWNER / org, `file.commit` + `file.download` audit rows, missing object `FILE_NOT_FOUND`, replace deletes the previous object; logo (replace deletes the old object), AGENT 403, login image, sysadmin `?organizationId=` logo; sysadmin `_user/` avatar, OWNER own avatar / another user's 403; 503 `STORAGE_NOT_CONFIGURED`.
- `ota-publish.e2e-spec.ts` (org `e2e-ota-*`) overrides `OTA_ADAPTERS` with the real `buildOtaAdapters` fed `OTA_SANDBOX_FAIL_PLATFORMS=VRBO` and gives its BullMQ queues their own `prefix` (override of `getSharedConfigToken()` built from `bullRootOptions`), so no other worker on the same Redis (another spec, a running dev API / container) takes its jobs; `afterAll` obliterates that queue. Covers: approvals queue shape, publish → every channel `SYNCED` with `externalId` `sbx-<platform>-<listing>`, a `[Booking, VRBO]` listing → Booking `SYNCED`, VRBO `FAILED` (`Sandbox: VRBO rejected the listing`) after 3 attempts, `GET /api/ota/adapter` (PM 200, agent 403), channels list, disconnect 204 then 404.
- `ota-webhooks.e2e-spec.ts` (org `e2e-ota-webhooks` + `e2e-ota-webhooks-other`) creates its app with `{ rawBody: true }`, the real `buildOtaAdapters` fed a webhook secret and its own BullMQ prefix, and a `SYNCED` Airbnb channel whose `externalId` is set directly. Covers: signed `booking.created` → 200 `processed: 1`, visible on `GET /bookings` with `source` / `external_ref`, `booking:changed` + `ota:sync-state` on the admin's socket; the `ota.webhook.booking_import` audit row (org id, no guest data); the same event id → `duplicates: 1`, one booking; `booking.modified` moves the dates; an overlapping import → `failed: 1`, nothing stored, channel `lastError` set with the state unchanged; `POST /bookings` with a taken `(source, externalRef)` → 409 `BOOKING_EXTERNAL_REF_TAKEN`; `booking.cancelled` → `CANCELLED` with the reason; a modification of the cancelled booking and an unknown `listing_id` → ignored; `listing.status` error → channel `FAILED`; bad signature / stale timestamp → 401 with nothing written; malformed payload / unknown platform → 400; the other org's booking with the same ref untouched; a second app without a secret → 503. Cleanup deletes the `OtaWebhookEvent` rows by org and by this run's event-id prefix.
- Known flake: a full e2e run can 401 intermittently (single-session policy across specs) — re-run the single spec before treating it as a regression.

---

## SECTION 13 — PHASE TRANSITION NOTES

### Per service-file mapping

| Frontend file | Mock behavior (demo mode) | Notes | Real endpoints it hits |
| --- | --- | --- | --- |
| `src/services/auth.service.ts` | `mock_${btoa(email)}_${Date.now()}` token, conflict path triggered by `demo.conflict@viloana.ro` | none — real branch done: stores the token, maps the 409 conflict, `logout` always clears, `me()` | `POST /api/auth/login`, `POST /api/auth/confirm-session-override`, `POST /api/auth/logout`, `POST /api/auth/refresh` (cookie, `credentials: "include"`), `POST /api/auth/reset-password`, `GET /api/auth/me` |
| `src/services/organizations.service.ts` | in-memory array in `mock-system-organizations.ts` | none | `GET/POST/PATCH/PUT/DELETE /api/organizations[/:id]` |
| `src/services/users.service.ts` | mutates `users` array (mirrors the API seat and status rules) | none | `GET /api/users`, `POST /api/users/invite`, `PATCH /api/users/:id`, `PATCH /api/users/:id/role`, `POST /api/users/:id/toggle-status`, `DELETE /api/users/:id`, `POST /api/users/:id/restore`, `POST /api/users/:id/resend-invite` |
| `src/services/properties.service.ts` | mutates `properties` array | none | `GET/POST/PATCH /api/properties` |
| `src/services/listings.service.ts` | mutates `listings` array, static checklist | none — `transitionStatus` already maps to `POST /listings/:id/transition` | `GET/POST/PATCH /api/listings`, `POST /api/listings/:id/transition`, `GET /api/listings/:id/checklist` |
| `src/services/branding.service.ts` | `mock-branding.ts` store (overrides persisted in localStorage) | none — also `GET /api/branding/by-slug/:slug` pre-login | `GET/PATCH /api/branding/:orgId` |
| `src/services/sessions.service.ts` | `buildMockSessions()` cache | none | `GET /api/sessions`, `GET /api/sessions/concurrent`, `DELETE /api/sessions/:id`, `DELETE /api/sessions/user/:id`, `POST /api/sessions/user/:id/notify` |
| `src/services/reports.service.ts` | deterministic `Math.sin` series | none | `GET /api/reports/revenue`, `GET /api/reports/occupancy` |
| `src/services/ota.service.ts` | in-memory channel store from `data/mock-ota.ts`; adapter info = sandbox, webhooks off | none — used by `/manager/ota` (channel grid + the "Sandbox" badge from `getAdapterInfo`, step 7.4) | `GET /api/ota/adapter`, `GET /api/ota/channels`, `POST /api/ota/listings/:id/connect`, `POST /api/ota/listings/:id/resync`, `DELETE /api/ota/listings/:id/:platform` |
| `src/services/bookings.service.ts` | in-memory store from `data/mock-bookings.ts` | none — used by `/owner/calendar`, `/owner/reports` | `GET /api/bookings`, `GET /api/bookings/calendar`, `GET /api/bookings/:id`, `POST /api/bookings`, `PATCH /api/bookings/:id`, `POST /api/bookings/:id/cancel` |
| `src/services/messages.service.ts` | in-memory store from `data/mock-messages.ts` (`addPropertyMessage` / `propertyMessages` removed) | none — used by `/owner/messages`, the nav badge, the contact dialogs | `GET/POST /api/messages/threads`, `GET /api/messages/threads/:id`, `GET/POST /api/messages/threads/:id/messages`, `POST /api/messages/threads/:id/read` |
| `src/services/files.service.ts` | object URLs in `data/mock-files.ts` (same client validation, no network) | none — added in step 6.3 (validate → presign → plain `fetch` PUT to the presigned URL → commit; document download; photo delete); used by the listing editor and the manager review page (6.4), the branding editor (logo / login image) and the profile avatar (6.5) | `POST /api/files/presign-upload`, `POST /api/files/commit`, `POST /api/files/presign-download`, `DELETE /api/listings/:id/photos/:photoId` |
| `src/services/approvals.service.ts` | `READY_FOR_APPROVAL\|PENDING_APPROVAL` mock listings; actions go through `listingsService.transitionStatus` | none — used by `/aprobari` and the manager review page | `GET /api/approvals/queue`, `POST /api/approvals/:id/{approve,return,suspend,publish}` |
| `src/services/notifications.service.ts` | one in-memory feed from `mock-notifications.ts` | none — the bell and `/notifications` | `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`, `DELETE /api/notifications/:id`, `DELETE /api/notifications/read` |
| `src/services/audit.service.ts` | filters / paginates `mock-audit.ts` | none — `/admin/audit-log`, `/system/audit` | `GET /api/audit`, `GET /api/audit/:id` |

To flip the entire app to the real backend: set in the frontend `.env`:
```
VITE_USE_MOCKS=false
VITE_API_URL=https://api.staymanager.app/api
```

### `src/lib/api-client.ts` — what's already done
- Reads the access token via `getAuthToken()` (`src/lib/auth-token.ts`, key `auth-token`) and attaches `Authorization: Bearer <token>`.
- Sends no tenant header (`X-Organization-Id` was removed; the API scopes by the JWT and `?organizationId=`).
- Sends every request with `credentials: "include"` so the httpOnly `refresh_token` cookie travels (done).
- Throws `ApiError(status, message, { code?, body? })` on non-2xx — `code` / `body` expose the backend error code and the parsed JSON (e.g. the 409 `ACTIVE_SESSION_EXISTS` body).
- `401 { message: "SESSION_TERMINATED" }` ⇒ clears the token and calls `emitSessionTerminated()`, no refresh (done).
- Any other 401 ⇒ single-flight, cross-tab-locked `POST /api/auth/refresh` (body `{}`, cookie; skipped when another tab already rotated the token), stores the new token and retries the original request once; a failed refresh clears the token and calls `emitUnauthenticated()` (or `emitSessionTerminated()` when the refresh answers `SESSION_TERMINATED`). Auth endpoints (`login`, `refresh`, `confirm-session-override`, `logout`, `reset-password*`) never refresh (done).

### Realtime client — done
- `RealtimeProvider` connects Socket.io with the access token for every signed-in tab and handles `session:terminated` (→ `emitSessionTerminated()`) and the other §8 events (`ui/CLAUDE.md` §5 "Realtime").

### What the frontend does NOT need to change
- Component code — all data flows through hooks, never raw service calls.
- TanStack Query hooks under `src/hooks/queries/*` — keys, `staleTime`, and mutation signatures stay identical.
- TypeScript types in `src/types/*` — they are the contract the backend must match (Section 2).
- Routing, role-based navigation (`ROLE_NAV`), and `useAuth()`/`useRole()` — `role` and `organization_id` come from the JWT exactly as they came from `localStorage["demo-role"]` before.
- i18n (`src/locales/*`) — purely client-side.
- Tenant resolution priority in `useTenantBranding()` — host → user.org → localStorage → default. The backend just needs to expose `GET /api/branding/by-slug/:slug` publicly so the host-based lookup works pre-login.

---

**End of `api/CLAUDE.md` (backend reference).** Any change to a frontend type in `../ui/src/types/*`, the state machine in the listing editor, or the role hierarchy in `../ui/src/lib/permissions.ts` MUST be reflected here and in the corresponding Prisma model / service before backend code is written.
