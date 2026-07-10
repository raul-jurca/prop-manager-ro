# Foundation & Shared Infrastructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the existing auth slice to the **complete** PMS database schema (every table + relationship from `api/CLAUDE.md` §2) and build the cross-cutting request pipeline (tenant isolation, RBAC via CASL, audit logging, response envelope, pagination) that every business module depends on.

**Architecture:** One Prisma schema holds all models in a single Postgres database; tenant isolation is enforced at the application layer. A request flows through: global `JwtAccessGuard` (already built) → `RolesGuard` (coarse role check) → `AbilityGuard` (CASL fine-grained check) → `TenantInterceptor` (stores `{ organizationId, isSysAdmin }` in `AsyncLocalStorage`) → controller → service → repository → `PrismaService` (extended so every tenant-scoped query auto-filters by `organization_id`). `AuditInterceptor` records mutations; `EnvelopeInterceptor` wraps responses in `{ data, meta }` on opt-in.

**Tech Stack:** NestJS 11, Prisma 6 + PostgreSQL (Docker), `@casl/ability`, `class-validator` + `class-transformer`, `AsyncLocalStorage` (Node `async_hooks`), Jest.

## Global Constraints

- Every route is under global prefix `/api` (set in `src/main.ts`). Controller path `x` ⇒ `/api/x`.
- **Never** query a tenant-scoped model without an `organization_id` filter. The `PrismaTenantExtension` makes this automatic; `SYSTEM_ADMINISTRATOR` is the only role that may bypass, via an explicit `runWithBypass()` call. Source: `api/CLAUDE.md` §6, §12.
- `organization_id` is read from `req.user` (JWT `AccessTokenPayload.organization_id`), **never** from body, URL, or `X-Organization-Id` header — except `SYSTEM_ADMINISTRATOR` impersonation, which may scope via `?organizationId=`. Source: §1, §6, §12.
- Enum string values must match `api/CLAUDE.md` §2 **verbatim** (`PropertyType` stores `Apartament|Vila|Camera`; the frontend's `Vilă`/`Cameră` are mapped at the boundary — not in the DB).
- Role hierarchy (numeric weights, from `../ui/src/lib/permissions.ts`): `SYSTEM_ADMINISTRATOR=100, ORG_ADMIN=80, PUBLISHING_MANAGER=40, AGENT=20, OWNER=15, DEVELOPER=10`.
- Standard error envelope (from the global `HttpExceptionFilter`, already built): `{ statusCode, code, message, errors?, ... }`. Machine codes: `VALIDATION_ERROR, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, ACTIVE_SESSION_EXISTS, USER_LIMIT_REACHED, LOCKED_FIELD, CHECKLIST_INCOMPLETE, INVALID_TRANSITION, SESSION_TERMINATED, INTERNAL_ERROR`. Source: §9.
- Collection envelope: `{ data: T[], meta: { total, page, limit } }`. Single-resource: `{ data: T }`. **Deviations that stay raw** (no wrapper): all `auth`, `branding`, `sessions`, `reports` responses, and the existing array-returning collection getters (`properties`, `listings`, `organizations`, `users`) — opt into paginated envelope with `?envelope=1`. Source: §9.
- Pagination query defaults: `?page=1&limit=20&sort=created_at&order=desc`; clamp `1 ≤ page`, `1 ≤ limit ≤ 100`. Source: §9.
- No `any` — use `unknown` + narrowing. Validate all DTOs with `class-validator`; the global `ValidationPipe` (added in Task 10) runs `whitelist: true, forbidNonWhitelisted: true`.
- DB changes **only** via `prisma migrate`. Multi-row mutations wrapped in `prisma.$transaction`.
- Business-data models carry: `id String @id @default(cuid())`, `organization_id String`, `created_at`, `updated_at`, `@@index([organization_id])`. Platform tables (`Organization`, `AuditLog`) do not carry `organization_id`.

---

## File Structure

```
api/
├── package.json                                        # Task 1 (modify: deps)
├── prisma/
│   ├── schema.prisma                                   # Task 2 (replace: full schema)
│   ├── migrations/                                     # Task 2 (generated)
│   └── seed.ts                                          # Task 3 (extend)
├── src/
│   ├── app.module.ts                                   # Task 10 (modify: global providers)
│   ├── config/
│   │   └── env.validation.ts                           # Task 4 (create)
│   ├── prisma/
│   │   ├── prisma.service.ts                           # Task 8 (modify: apply extension)
│   │   ├── prisma-tenant.extension.ts                  # Task 8 (create)
│   │   └── tenant-context.ts                           # Task 7 (create)
│   └── common/
│       ├── decorators/
│       │   ├── roles.decorator.ts                      # Task 5 (create)
│       │   ├── organization-id.decorator.ts            # Task 7 (create)
│       │   └── check-abilities.decorator.ts            # Task 6 (create)
│       ├── guards/
│       │   ├── roles.guard.ts                          # Task 5 (create)
│       │   └── ability.guard.ts                        # Task 6 (create)
│       ├── casl/
│       │   ├── ability.types.ts                        # Task 6 (create)
│       │   └── casl-ability.factory.ts                 # Task 6 (create)
│       ├── interceptors/
│       │   ├── tenant.interceptor.ts                   # Task 7 (create)
│       │   ├── audit.interceptor.ts                    # Task 9 (create)
│       │   └── envelope.interceptor.ts                 # Task 9 (create)
│       └── dto/
│           └── pagination-query.dto.ts                 # Task 9 (create)
```

---

## Task 1: Install remaining dependencies

**Files:**
- Modify: `api/package.json` (dependencies)

**Interfaces:**
- Produces: `@casl/ability`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `bullmq`, `@nestjs/bullmq`, `resend`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` available for later module plans.

- [ ] **Step 1: Install runtime dependencies**

Run:
```bash
npm install @casl/ability @aws-sdk/client-s3 @aws-sdk/s3-request-presigner bullmq @nestjs/bullmq resend @nestjs/websockets @nestjs/platform-socket.io socket.io
```
Expected: installs succeed; `package.json` gains the packages.

- [ ] **Step 2: Verify the app still builds**

Run: `npm run build`
Expected: build succeeds, no type errors.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(api): add CASL, R2, BullMQ, Socket.io, and Resend deps"
```

---

## Task 2: Complete Prisma schema + migration

**Files:**
- Modify: `api/prisma/schema.prisma` (replace with the full schema below)
- Create: `api/prisma/migrations/<ts>_add_business_schema/` (generated)

**Interfaces:**
- Produces: all Prisma models and enums from `api/CLAUDE.md` §2. Business models: `TenantBranding`, `PasswordResetToken`, `Property`, `Listing`, `ListingPhoto`, `ListingDocument`, `ListingAmenity`, `ListingPricing`, `ListingCalendarBlock`, `ListingStatusTransition`, `Booking`, `OtaSync`, `MessageThread`, `MessageThreadParticipant`, `Message`, `Notification`, `AuditLog`. New enums: `PropertyStatus`, `PropertyType`, `ListingStatus`, `OtaPlatform`, `OtaSyncState`, `DocumentKind`, `NotificationType`. Existing models (`Organization`, `User`, `UserSession`, `RefreshToken`) gain their back-relations.

- [ ] **Step 1: Replace the schema file**

Replace the entire contents of `api/prisma/schema.prisma` with:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─────────────────────────────────────────────────────────────
// ENUMS
// ─────────────────────────────────────────────────────────────

enum Role {
  SYSTEM_ADMINISTRATOR
  ORG_ADMIN
  PUBLISHING_MANAGER
  AGENT
  OWNER
  DEVELOPER
}

enum UserStatus {
  ACTIVE
  INACTIVE
  INVITED
  REMOVED
}

enum MfaMethod {
  email
  phone
}

enum OrgStatus {
  ACTIVE
  SUSPENDED
  PENDING
}

enum OrgPlan {
  Basic
  Pro
  Enterprise
}

enum LegalForm {
  SRL
  SA
  PFA
  SNC
  RA
  Other
}

enum BillingStatus {
  UP_TO_DATE
  OVERDUE
  SUSPENDED
}

enum PropertyStatus {
  ACTIVE
  INACTIVE
  ONBOARDING
}

enum PropertyType {
  Apartament
  Vila
  Camera
}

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

enum OtaPlatform {
  Booking
  Airbnb
  VRBO
  Expedia
}

enum OtaSyncState {
  PENDING
  SYNCING
  SYNCED
  FAILED
}

enum DeviceType {
  desktop
  tablet
  mobile
}

enum DocumentKind {
  contract
  autorizatie
  energetic
  buletin
  iban
  asigurare
  poze_pro
}

enum NotificationType {
  LISTING_RETURNED
  LISTING_APPROVED
  LISTING_PUBLISHED
  USER_INVITED
  USER_REMOVED
  SESSION_TERMINATED
  ORG_LIMIT_REACHED
  GENERIC
}

// ─────────────────────────────────────────────────────────────
// PLATFORM-LEVEL (no organization_id)
// ─────────────────────────────────────────────────────────────

model Organization {
  id                     String        @id @default(cuid())
  name                   String
  cui                    String        @unique
  legalForm              LegalForm
  registrationNumber     String
  address                String
  city                   String
  county                 String
  contactEmail           String
  contactPhone           String
  website                String
  subdomain              String        @unique
  plan                   OrgPlan       @default(Basic)
  maxUsers               Int           @default(100)
  currentUserCount       Int           @default(0)
  maxProperties          Int           @default(-1)
  maxListingsPerProperty Int           @default(50)
  status                 OrgStatus     @default(PENDING)
  billingEmail           String
  renewalDate            DateTime
  billingStatus          BillingStatus @default(UP_TO_DATE)
  internalNotes          String        @default("")
  created_at             DateTime      @default(now())
  updated_at             DateTime      @updatedAt

  branding       TenantBranding?
  users          User[]
  properties     Property[]
  listings       Listing[]
  bookings       Booking[]
  auditLogs      AuditLog[]
  notifications  Notification[]
  messageThreads MessageThread[]

  @@index([subdomain])
  @@index([status])
}

model TenantBranding {
  organization_id  String   @id
  slug             String   @unique
  organizationName String
  logoUrl          String?
  logoAltText      String
  loginImageUrl    String
  loginImageAlt    String
  tagline          String
  primaryColor     String
  faviconUrl       String?
  created_at       DateTime @default(now())
  updated_at       DateTime @updatedAt

  organization Organization @relation(fields: [organization_id], references: [id], onDelete: Cascade)
}

// ─────────────────────────────────────────────────────────────
// USERS / AUTH
// ─────────────────────────────────────────────────────────────

model User {
  id             String     @id @default(cuid())
  email          String     @unique
  passwordHash   String
  firstName      String
  lastName       String
  phone          String?
  avatarUrl      String?
  avatarInitials String
  role           Role
  status         UserStatus @default(INVITED)
  mfaMethod      MfaMethod  @default(email)
  lastLoginAt    DateTime?
  lastActivityAt DateTime?

  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id], onDelete: Cascade)

  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  sessions            UserSession[]
  refreshTokens       RefreshToken[]
  passwordResetTokens PasswordResetToken[]
  assignedListings    Listing[]                  @relation("AgentListings")
  ownedProperties     Property[]                 @relation("OwnerProperties")
  auditLogs           AuditLog[]
  notifications       Notification[]
  messagesSent        Message[]                  @relation("MessagesFrom")
  messageParticipants MessageThreadParticipant[]

  @@index([organization_id])
  @@index([role])
  @@index([status])
}

model UserSession {
  id               String     @id @default(cuid())
  user_id          String
  user             User       @relation(fields: [user_id], references: [id], onDelete: Cascade)
  organization_id  String?
  deviceType       DeviceType
  browser          String
  os               String
  ipAddress        String
  location         String
  isSuspicious     Boolean    @default(false)
  suspiciousReason String?
  isActive         Boolean    @default(true)
  loginAt          DateTime   @default(now())
  lastActivityAt   DateTime   @default(now())
  terminatedAt     DateTime?

  @@index([user_id])
  @@index([organization_id])
  @@index([isActive])
}

model RefreshToken {
  id           String    @id @default(cuid())
  user_id      String
  user         User      @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash    String    @unique
  expiresAt    DateTime
  revokedAt    DateTime?
  replacedById String?
  ipAddress    String?
  userAgent    String?
  created_at   DateTime  @default(now())

  @@index([user_id])
  @@index([tokenHash])
}

model PasswordResetToken {
  id         String    @id @default(cuid())
  user_id    String
  user       User      @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash  String    @unique
  expiresAt  DateTime
  usedAt     DateTime?
  created_at DateTime  @default(now())

  @@index([user_id])
}

// ─────────────────────────────────────────────────────────────
// PROPERTIES / LISTINGS
// ─────────────────────────────────────────────────────────────

model Property {
  id              String         @id @default(cuid())
  organization_id String
  organization    Organization   @relation(fields: [organization_id], references: [id], onDelete: Cascade)
  owner_id        String
  owner           User           @relation("OwnerProperties", fields: [owner_id], references: [id])

  name         String
  address      String
  city         String
  county       String
  status       PropertyStatus @default(ONBOARDING)
  thumbnailUrl String
  propertyType PropertyType
  rooms        Int?
  bathrooms    Int?
  maxGuests    Int?
  floorArea    Int?

  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  listings       Listing[]
  bookings       Booking[]
  messageThreads MessageThread[]

  @@index([organization_id])
  @@index([owner_id])
}

model Listing {
  id                String        @id @default(cuid())
  organization_id   String
  organization      Organization  @relation(fields: [organization_id], references: [id], onDelete: Cascade)
  property_id       String
  property          Property      @relation(fields: [property_id], references: [id], onDelete: Cascade)
  assigned_agent_id String
  assignedAgent     User          @relation("AgentListings", fields: [assigned_agent_id], references: [id])

  title        String
  description  String        @default("")
  status       ListingStatus @default(DRAFT)
  otaPlatforms OtaPlatform[]
  returnReason String?
  suspendReason String?

  houseRules          String   @default("")
  defaultAvailability String?
  checkinInfo         String   @default("")
  checkinDays         String[] @default([])

  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  photos            ListingPhoto[]
  documents         ListingDocument[]
  amenities         ListingAmenity[]
  pricing           ListingPricing?
  calendarBlocks    ListingCalendarBlock[]
  bookings          Booking[]
  otaSyncs          OtaSync[]
  statusTransitions ListingStatusTransition[]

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
  r2Key           String
  url             String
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
  id              String       @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing      @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  kind            DocumentKind
  r2Key           String
  fileName        String
  mimeType        String
  sizeBytes       Int
  created_at      DateTime     @default(now())
  updated_at      DateTime     @updatedAt

  @@unique([listing_id, kind])
  @@index([organization_id])
}

model ListingAmenity {
  id              String   @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing  @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  key             String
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
  minPrice        Int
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
  id              String       @id @default(cuid())
  organization_id String
  organization    Organization @relation(fields: [organization_id], references: [id])
  property_id     String
  property        Property     @relation(fields: [property_id], references: [id])
  listing_id      String?
  listing         Listing?     @relation(fields: [listing_id], references: [id])
  guestName       String
  guestEmail      String?
  checkIn         DateTime
  checkOut        DateTime
  totalAmount     Int
  currency        String       @default("RON")
  source          OtaPlatform?
  externalRef     String?
  created_at      DateTime     @default(now())
  updated_at      DateTime     @updatedAt

  @@index([organization_id])
  @@index([property_id, checkIn])
}

model OtaSync {
  id              String       @id @default(cuid())
  organization_id String
  listing_id      String
  listing         Listing      @relation(fields: [listing_id], references: [id], onDelete: Cascade)
  platform        OtaPlatform
  externalId      String?
  state           OtaSyncState @default(PENDING)
  lastSyncAt      DateTime?
  lastError       String?
  created_at      DateTime     @default(now())
  updated_at      DateTime     @updatedAt

  @@unique([listing_id, platform])
  @@index([organization_id])
}

// ─────────────────────────────────────────────────────────────
// MESSAGING / NOTIFICATIONS / AUDIT
// ─────────────────────────────────────────────────────────────

model MessageThread {
  id              String       @id @default(cuid())
  organization_id String
  organization    Organization @relation(fields: [organization_id], references: [id])
  property_id     String?
  property        Property?    @relation(fields: [property_id], references: [id])
  subject         String
  lastMessageAt   DateTime     @default(now())
  created_at      DateTime     @default(now())
  updated_at      DateTime     @updatedAt

  messages     Message[]
  participants MessageThreadParticipant[]

  @@index([organization_id])
  @@index([property_id])
}

model MessageThreadParticipant {
  id         String        @id @default(cuid())
  thread_id  String
  thread     MessageThread @relation(fields: [thread_id], references: [id], onDelete: Cascade)
  user_id    String
  user       User          @relation(fields: [user_id], references: [id], onDelete: Cascade)
  lastReadAt DateTime?

  @@unique([thread_id, user_id])
}

model Message {
  id              String        @id @default(cuid())
  organization_id String
  thread_id       String
  thread          MessageThread @relation(fields: [thread_id], references: [id], onDelete: Cascade)
  from_user_id    String
  fromUser        User          @relation("MessagesFrom", fields: [from_user_id], references: [id])
  body            String
  created_at      DateTime      @default(now())
  updated_at      DateTime      @updatedAt

  @@index([organization_id])
  @@index([thread_id, created_at])
}

model Notification {
  id              String           @id @default(cuid())
  organization_id String?
  organization    Organization?    @relation(fields: [organization_id], references: [id])
  user_id         String
  user            User             @relation(fields: [user_id], references: [id], onDelete: Cascade)
  type            NotificationType
  title           String
  body            String
  payload         Json?
  readAt          DateTime?
  created_at      DateTime         @default(now())
  updated_at      DateTime         @updatedAt

  @@index([user_id, readAt])
  @@index([organization_id])
}

model AuditLog {
  id              String        @id @default(cuid())
  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id])
  actor_id        String?
  actor           User?         @relation(fields: [actor_id], references: [id])
  action          String
  entity          String
  entityId        String?
  before          Json?
  after           Json?
  ipAddress       String?
  userAgent       String?
  created_at      DateTime      @default(now())
  updated_at      DateTime      @updatedAt

  @@index([organization_id, created_at])
  @@index([entity, entityId])
}
```

- [ ] **Step 2: Validate the schema**

Run: `npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 3: Create and apply the migration**

Run: `npx prisma migrate dev --name add_business_schema`
Expected: creates `prisma/migrations/<ts>_add_business_schema/`, applies it, prints `Your database is now in sync with your schema.`, regenerates the client.

- [ ] **Step 4: Verify the client types compile**

Run: `npm run build`
Expected: build succeeds — the generated client now exports `Property`, `Listing`, etc.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(api): complete Prisma schema (all business models + relationships)"
```

---

## Task 3: Extend the seed with business sample data

**Files:**
- Modify: `api/prisma/seed.ts`

**Interfaces:**
- Consumes: existing seed (org `demo` + 5 users).
- Produces: one `Property` (owned by `owner@demo.ro`), one `Listing` (assigned to `agent@demo.ro`) in `DRAFT`, and a `TenantBranding` row for the demo org, so downstream module e2e tests have real rows to read.

- [ ] **Step 1: Extend the seed's `main()`**

In `api/prisma/seed.ts`, after the block that sets `currentUserCount` and before the final `console.log`, insert:

```ts
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@demo.ro" } });
  const agent = await prisma.user.findUniqueOrThrow({ where: { email: "agent@demo.ro" } });

  await prisma.tenantBranding.upsert({
    where: { organization_id: org.id },
    update: {},
    create: {
      organization_id: org.id,
      slug: "demo",
      organizationName: org.name,
      logoAltText: "Demo Rentals logo",
      loginImageUrl: "https://cdn.staymanager.app/demo/branding/login.jpg",
      loginImageAlt: "Demo Rentals login",
      tagline: "Manage your rentals with ease",
      primaryColor: "#4F46E5",
    },
  });

  const property = await prisma.property.upsert({
    where: { id: "seed-property-1" },
    update: {},
    create: {
      id: "seed-property-1",
      organization_id: org.id,
      owner_id: owner.id,
      name: "Apartament Central 2 camere",
      address: "Str. Lipscani 10",
      city: "Bucharest",
      county: "Bucharest",
      status: "ACTIVE",
      thumbnailUrl: "https://cdn.staymanager.app/demo/properties/seed-1.jpg",
      propertyType: "Apartament",
      rooms: 2,
      bathrooms: 1,
      maxGuests: 4,
      floorArea: 55,
    },
  });

  await prisma.listing.upsert({
    where: { id: "seed-listing-1" },
    update: {},
    create: {
      id: "seed-listing-1",
      organization_id: org.id,
      property_id: property.id,
      assigned_agent_id: agent.id,
      title: "Cozy 2BR in Old Town",
      status: "DRAFT",
    },
  });
```

- [ ] **Step 2: Re-run the seed**

Run: `npm run prisma:seed`
Expected: prints the existing summary line; no errors (upserts are idempotent).

- [ ] **Step 3: Verify the rows**

Run: `docker compose exec db psql -U pms -d pms -c "select name, status from \"Property\"; select title, status from \"Listing\";"`
Expected: one property (`ACTIVE`) and one listing (`DRAFT`).

- [ ] **Step 4: Commit**

```bash
git add prisma/seed.ts
git commit -m "feat(api): seed sample property, listing, and branding"
```

---

## Task 4: Environment validation

**Files:**
- Create: `api/src/config/env.validation.ts`
- Test: `api/src/config/env.validation.spec.ts`
- Modify: `api/src/app.module.ts` (pass `validate` to `ConfigModule.forRoot`) — done in Task 10.

**Interfaces:**
- Consumes: `class-validator`, `class-transformer` (already installed).
- Produces: `validateEnv(config: Record<string, unknown>): EnvVars` — throws on missing/invalid required vars. `EnvVars` class carries typed, validated env.

- [ ] **Step 1: Write the failing test**

`api/src/config/env.validation.spec.ts`:
```ts
import { validateEnv } from "./env.validation";

const BASE = {
  DATABASE_URL: "postgresql://pms:pass@127.0.0.1:7001/pms?schema=public",
  JWT_ACCESS_SECRET: "a".repeat(64),
  JWT_REFRESH_SECRET: "b".repeat(64),
  JWT_ACCESS_EXPIRES: "15m",
  JWT_REFRESH_EXPIRES: "7d",
  PORT: "3000",
  NODE_ENV: "development",
  CORS_ORIGINS: "http://localhost:8080",
  FRONTEND_URL: "http://localhost:8080",
};

describe("validateEnv", () => {
  it("accepts a complete valid env", () => {
    const env = validateEnv(BASE);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("development");
  });

  it("throws when a required var is missing", () => {
    const { JWT_ACCESS_SECRET, ...rest } = BASE;
    expect(() => validateEnv(rest)).toThrow();
  });

  it("throws when NODE_ENV is not one of the allowed values", () => {
    expect(() => validateEnv({ ...BASE, NODE_ENV: "staging" })).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- env.validation`
Expected: FAIL — cannot find module `./env.validation`.

- [ ] **Step 3: Write the implementation**

`api/src/config/env.validation.ts`:
```ts
import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, IsString, MinLength, validateSync } from "class-validator";

export class EnvVars {
  @IsString()
  @MinLength(1)
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(32)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  JWT_ACCESS_EXPIRES!: string;

  @IsString()
  JWT_REFRESH_EXPIRES!: string;

  @IsInt()
  PORT!: number;

  @IsIn(["development", "production", "test"])
  NODE_ENV!: string;

  @IsString()
  CORS_ORIGINS!: string;

  @IsString()
  FRONTEND_URL!: string;
}

export function validateEnv(config: Record<string, unknown>): EnvVars {
  const validated = plainToInstance(EnvVars, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(`Invalid environment variables:\n${errors.toString()}`);
  }
  return validated;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- env.validation`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/config/env.validation.ts src/config/env.validation.spec.ts
git commit -m "feat(api): validate environment variables at boot"
```

---

## Task 5: Roles decorator + RolesGuard

**Files:**
- Create: `api/src/common/decorators/roles.decorator.ts`
- Create: `api/src/common/guards/roles.guard.ts`
- Test: `api/src/common/guards/roles.guard.spec.ts`

**Interfaces:**
- Consumes: `Reflector`, `AccessTokenPayload` (`req.user`), Prisma `Role`.
- Produces:
  - `ROLES_KEY` constant + `@Roles(...roles: Role[])` decorator.
  - `RolesGuard implements CanActivate` — allows if no `@Roles` metadata; otherwise allows only when `req.user.role` is in the list. `SYSTEM_ADMINISTRATOR` always allowed.

- [ ] **Step 1: Write the decorator**

`api/src/common/decorators/roles.decorator.ts`:
```ts
import { SetMetadata } from "@nestjs/common";
import { Role } from "@prisma/client";

export const ROLES_KEY = "roles";
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
```

- [ ] **Step 2: Write the failing test**

`api/src/common/guards/roles.guard.spec.ts`:
```ts
import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { RolesGuard } from "./roles.guard";

function ctxFor(role: Role): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

describe("RolesGuard", () => {
  it("allows when no @Roles metadata is present", () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("AGENT"))).toBe(true);
  });

  it("allows a matching role", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("ORG_ADMIN"))).toBe(true);
  });

  it("always allows SYSTEM_ADMINISTRATOR", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("SYSTEM_ADMINISTRATOR"))).toBe(true);
  });

  it("rejects a non-matching role", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(ctxFor("AGENT"))).toThrow(ForbiddenException);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- roles.guard`
Expected: FAIL — cannot find module `./roles.guard`.

- [ ] **Step 4: Write the guard**

`api/src/common/guards/roles.guard.ts`:
```ts
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { ROLES_KEY } from "../decorators/roles.decorator";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    const role = request.user?.role;
    if (role === "SYSTEM_ADMINISTRATOR") {
      return true;
    }
    if (!role || !required.includes(role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Insufficient role." });
    }
    return true;
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- roles.guard`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/common/decorators/roles.decorator.ts src/common/guards/roles.guard.ts src/common/guards/roles.guard.spec.ts
git commit -m "feat(api): add @Roles decorator and RolesGuard"
```

---

## Task 6: CASL ability factory + AbilityGuard

**Files:**
- Create: `api/src/common/casl/ability.types.ts`
- Create: `api/src/common/casl/casl-ability.factory.ts`
- Create: `api/src/common/decorators/check-abilities.decorator.ts`
- Create: `api/src/common/guards/ability.guard.ts`
- Test: `api/src/common/casl/casl-ability.factory.spec.ts`

**Interfaces:**
- Consumes: `@casl/ability`, `Reflector`, `AccessTokenPayload`.
- Produces:
  - `AppSubjects = "Organization" | "User" | "Property" | "Listing" | "TenantBranding" | "AuditLog" | "Report" | "UserSession" | "OtaSync" | "Notification" | "all"`.
  - `AppAbility = MongoAbility<[Action, AppSubjects]>` where `Action = "manage" | "create" | "read" | "update" | "delete"`.
  - `CaslAbilityFactory.createForUser(user: AccessTokenPayload): AppAbility` — the **single source of truth** for abilities across all modules. Its table reconciles `api/CLAUDE.md` §6 (CASL prose) with §3 (per-endpoint role lists); §3 wins on conflicts (see the in-code comment). Module plans (01, 03, 04, 07, 09, 11) each contain a task that widens this factory — those tasks are now **superseded**: the grants are already present here, so SKIP them at execution time.
  - `CHECK_ABILITIES_KEY` + `@CheckAbilities({ action, subject })` decorator.
  - `AbilityGuard implements CanActivate` — reads required abilities, builds the ability for `req.user`, throws `ForbiddenException` if any check fails.

- [ ] **Step 1: Write the ability types**

`api/src/common/casl/ability.types.ts`:
```ts
import { MongoAbility } from "@casl/ability";

export type Action = "manage" | "create" | "read" | "update" | "delete";

export type AppSubjects =
  | "Organization"
  | "User"
  | "Property"
  | "Listing"
  | "TenantBranding"
  | "AuditLog"
  | "Report"
  | "UserSession"
  | "OtaSync"
  | "Notification"
  | "all";

export type AppAbility = MongoAbility<[Action, AppSubjects]>;

export interface RequiredRule {
  action: Action;
  subject: AppSubjects;
}
```

- [ ] **Step 2: Write the failing test**

`api/src/common/casl/casl-ability.factory.spec.ts`:
```ts
import { CaslAbilityFactory } from "./casl-ability.factory";
import { AccessTokenPayload } from "../../modules/auth/auth.types";

function user(role: AccessTokenPayload["role"]): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role,
    organization_id: role === "SYSTEM_ADMINISTRATOR" ? null : "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

describe("CaslAbilityFactory", () => {
  const factory = new CaslAbilityFactory();

  it("gives SYSTEM_ADMINISTRATOR manage all", () => {
    const ability = factory.createForUser(user("SYSTEM_ADMINISTRATOR"));
    expect(ability.can("manage", "all")).toBe(true);
    expect(ability.can("delete", "Organization")).toBe(true);
  });

  it("lets ORG_ADMIN manage Users and Listings but not manage all", () => {
    const ability = factory.createForUser(user("ORG_ADMIN"));
    expect(ability.can("manage", "User")).toBe(true);
    expect(ability.can("manage", "Listing")).toBe(true);
    expect(ability.can("manage", "all")).toBe(false);
  });

  it("lets AGENT read/update Listing but not delete Organization", () => {
    const ability = factory.createForUser(user("AGENT"));
    expect(ability.can("update", "Listing")).toBe(true);
    expect(ability.can("delete", "Organization")).toBe(false);
  });

  it("lets OWNER read+write their Property (per §3) but not touch admin subjects", () => {
    const ability = factory.createForUser(user("OWNER"));
    expect(ability.can("read", "Property")).toBe(true);
    expect(ability.can("update", "Property")).toBe(true);
    expect(ability.can("create", "Property")).toBe(true);
    expect(ability.can("read", "Report")).toBe(true);
    expect(ability.can("manage", "Organization")).toBe(false);
    expect(ability.can("read", "AuditLog")).toBe(false);
  });

  it("gives PUBLISHING_MANAGER read Property/Branding, update Listing, manage OtaSync", () => {
    const ability = factory.createForUser(user("PUBLISHING_MANAGER"));
    expect(ability.can("read", "Property")).toBe(true);
    expect(ability.can("read", "TenantBranding")).toBe(true);
    expect(ability.can("update", "Listing")).toBe(true);
    expect(ability.can("manage", "OtaSync")).toBe(true);
    expect(ability.can("read", "Report")).toBe(false);
  });

  it("gives every authenticated role read TenantBranding (branding GET is any-role)", () => {
    for (const role of ["ORG_ADMIN", "PUBLISHING_MANAGER", "AGENT", "OWNER", "DEVELOPER"] as const) {
      expect(factory.createForUser(user(role)).can("read", "TenantBranding")).toBe(true);
    }
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- casl-ability.factory`
Expected: FAIL — cannot find module `./casl-ability.factory`.

- [ ] **Step 4: Write the factory**

`api/src/common/casl/casl-ability.factory.ts`:
```ts
import { AbilityBuilder, createMongoAbility } from "@casl/ability";
import { Injectable } from "@nestjs/common";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { AppAbility } from "./ability.types";

@Injectable()
export class CaslAbilityFactory {
  createForUser(user: AccessTokenPayload): AppAbility {
    const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

    // SINGLE SOURCE OF TRUTH for abilities. This table reconciles CLAUDE.md §6
    // (the CASL role→ability description) with §3 (per-endpoint role lists). Where
    // the two differ, §3's endpoint access wins — otherwise a role that §3 says may
    // call an endpoint would be blocked by a stricter CASL rule. Concretely: §3 lets
    // AGENT and OWNER POST/PATCH properties and lets all authenticated roles GET
    // properties/listings/branding, so those reads/writes are granted here even though
    // §6's prose calls OWNER "read-only". Module plans MUST NOT re-edit this factory.
    switch (user.role) {
      case "SYSTEM_ADMINISTRATOR":
        can("manage", "all");
        break;

      case "ORG_ADMIN":
        can("manage", "Organization");
        can("manage", "User");
        can("manage", "Property");
        can("manage", "Listing");
        can("manage", "TenantBranding");
        can("read", "AuditLog");
        can("read", "Report");
        can("read", "Notification");
        break;

      case "PUBLISHING_MANAGER":
        can("read", "Property");
        can("read", "Listing");
        can("update", "Listing");
        can("manage", "OtaSync");
        can("read", "TenantBranding");
        can("read", "Notification");
        break;

      case "AGENT":
        can("read", "Property");
        can("create", "Property");
        can("update", "Property");
        can("read", "Listing");
        can("create", "Listing");
        can("update", "Listing");
        can("read", "TenantBranding");
        can("read", "Notification");
        break;

      case "OWNER":
        can("read", "Property");
        can("create", "Property");
        can("update", "Property");
        can("read", "Listing");
        can("read", "Report");
        can("read", "TenantBranding");
        can("read", "Notification");
        break;

      case "DEVELOPER":
        can("read", "Property");
        can("read", "Listing");
        can("read", "AuditLog");
        can("read", "TenantBranding");
        can("read", "Notification");
        break;
    }

    return build();
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- casl-ability.factory`
Expected: PASS (4 tests).

- [ ] **Step 6: Write the decorator**

`api/src/common/decorators/check-abilities.decorator.ts`:
```ts
import { SetMetadata } from "@nestjs/common";
import { RequiredRule } from "../casl/ability.types";

export const CHECK_ABILITIES_KEY = "check_abilities";
export const CheckAbilities = (...rules: RequiredRule[]): MethodDecorator & ClassDecorator =>
  SetMetadata(CHECK_ABILITIES_KEY, rules);
```

- [ ] **Step 7: Write the guard**

`api/src/common/guards/ability.guard.ts`:
```ts
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { RequiredRule } from "../casl/ability.types";
import { CaslAbilityFactory } from "../casl/casl-ability.factory";
import { CHECK_ABILITIES_KEY } from "../decorators/check-abilities.decorator";

@Injectable()
export class AbilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilityFactory: CaslAbilityFactory,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const rules = this.reflector.getAllAndOverride<RequiredRule[] | undefined>(
      CHECK_ABILITIES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!rules || rules.length === 0) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    if (!request.user) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Not authorized." });
    }
    const ability = this.abilityFactory.createForUser(request.user);
    const allowed = rules.every((rule) => ability.can(rule.action, rule.subject));
    if (!allowed) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Not authorized." });
    }
    return true;
  }
}
```

- [ ] **Step 8: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 9: Commit**

```bash
git add src/common/casl src/common/decorators/check-abilities.decorator.ts src/common/guards/ability.guard.ts
git commit -m "feat(api): add CASL ability factory, @CheckAbilities, and AbilityGuard"
```

---

## Task 7: Tenant context (AsyncLocalStorage + interceptor + decorator)

**Files:**
- Create: `api/src/prisma/tenant-context.ts`
- Create: `api/src/common/interceptors/tenant.interceptor.ts`
- Create: `api/src/common/decorators/organization-id.decorator.ts`
- Test: `api/src/prisma/tenant-context.spec.ts`

**Interfaces:**
- Consumes: Node `async_hooks.AsyncLocalStorage`, `AccessTokenPayload`.
- Produces:
  - `tenantStorage: AsyncLocalStorage<TenantStore>` where `TenantStore = { organizationId: string | null; isSysAdmin: boolean; bypass: boolean }`.
  - `getTenantStore(): TenantStore | undefined`, `runWithTenant(store, fn)`, `runWithBypass(fn)` helpers.
  - `TenantInterceptor` — on each request, resolves `organizationId` from `req.user.organization_id`; for `SYSTEM_ADMINISTRATOR`, honors `?organizationId=` (else null + bypass); runs the handler inside `tenantStorage.run(...)`.
  - `@OrganizationId()` param decorator returning the resolved `organizationId` (string; throws for a non-sysadmin without one).

- [ ] **Step 1: Write the failing test**

`api/src/prisma/tenant-context.spec.ts`:
```ts
import { getTenantStore, runWithBypass, runWithTenant } from "./tenant-context";

describe("tenant-context", () => {
  it("exposes the store inside runWithTenant", () => {
    runWithTenant({ organizationId: "org1", isSysAdmin: false, bypass: false }, () => {
      expect(getTenantStore()?.organizationId).toBe("org1");
      expect(getTenantStore()?.bypass).toBe(false);
    });
  });

  it("sets bypass inside runWithBypass", () => {
    runWithBypass(() => {
      expect(getTenantStore()?.bypass).toBe(true);
    });
  });

  it("has no store outside any run scope", () => {
    expect(getTenantStore()).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tenant-context`
Expected: FAIL — cannot find module `./tenant-context`.

- [ ] **Step 3: Write the tenant context**

`api/src/prisma/tenant-context.ts`:
```ts
import { AsyncLocalStorage } from "async_hooks";

export interface TenantStore {
  organizationId: string | null;
  isSysAdmin: boolean;
  bypass: boolean;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function getTenantStore(): TenantStore | undefined {
  return tenantStorage.getStore();
}

export function runWithTenant<T>(store: TenantStore, fn: () => T): T {
  return tenantStorage.run(store, fn);
}

export function runWithBypass<T>(fn: () => T): T {
  const current = tenantStorage.getStore();
  return tenantStorage.run(
    { organizationId: current?.organizationId ?? null, isSysAdmin: true, bypass: true },
    fn,
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tenant-context`
Expected: PASS (3 tests).

- [ ] **Step 5: Write the interceptor**

`api/src/common/interceptors/tenant.interceptor.ts`:
```ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { runWithTenant, TenantStore } from "../../prisma/tenant-context";

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    const user = request.user;

    let store: TenantStore;
    if (!user) {
      // Public route (e.g. login, branding by-slug) — no tenant scoping applied.
      store = { organizationId: null, isSysAdmin: false, bypass: true };
    } else if (user.role === "SYSTEM_ADMINISTRATOR") {
      const requested =
        typeof request.query.organizationId === "string" ? request.query.organizationId : null;
      store = { organizationId: requested, isSysAdmin: true, bypass: requested === null };
    } else {
      store = { organizationId: user.organization_id, isSysAdmin: false, bypass: false };
    }

    return runWithTenant(store, () => next.handle());
  }
}
```

- [ ] **Step 6: Write the decorator**

`api/src/common/decorators/organization-id.decorator.ts`:
```ts
import { BadRequestException, createParamDecorator, ExecutionContext } from "@nestjs/common";
import { getTenantStore } from "../../prisma/tenant-context";

export const OrganizationId = createParamDecorator((_data: unknown, _ctx: ExecutionContext): string => {
  const store = getTenantStore();
  if (!store || store.organizationId === null) {
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "organizationId is required (System Admin must pass ?organizationId=).",
    });
  }
  return store.organizationId;
});
```

- [ ] **Step 7: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 8: Commit**

```bash
git add src/prisma/tenant-context.ts src/prisma/tenant-context.spec.ts src/common/interceptors/tenant.interceptor.ts src/common/decorators/organization-id.decorator.ts
git commit -m "feat(api): add tenant AsyncLocalStorage context, interceptor, and decorator"
```

---

## Task 8: Prisma tenant extension

**Files:**
- Create: `api/src/prisma/prisma-tenant.extension.ts`
- Modify: `api/src/prisma/prisma.service.ts` (expose an extended client)
- Test: `api/src/prisma/prisma-tenant.extension.spec.ts`

**Interfaces:**
- Consumes: `Prisma` namespace, `getTenantStore`.
- Produces:
  - `TENANT_SCOPED_MODELS: ReadonlySet<string>` — the models that carry `organization_id`.
  - `tenantExtension` — a `Prisma.defineExtension` that, for tenant-scoped models, injects `where.organization_id = store.organizationId` on read/update/delete/count and `data.organization_id` on create — **unless** `store.bypass` is true or there is no store.
  - `PrismaService` gains `withTenantGuard()` returning the extended client (used by repositories).

- [ ] **Step 1: Write the failing test**

`api/src/prisma/prisma-tenant.extension.spec.ts`:
```ts
import { buildTenantWhere, TENANT_SCOPED_MODELS } from "./prisma-tenant.extension";
import { runWithBypass, runWithTenant } from "./tenant-context";

describe("prisma-tenant.extension helpers", () => {
  it("lists Listing and Property as tenant-scoped, Organization as not", () => {
    expect(TENANT_SCOPED_MODELS.has("Listing")).toBe(true);
    expect(TENANT_SCOPED_MODELS.has("Property")).toBe(true);
    expect(TENANT_SCOPED_MODELS.has("Organization")).toBe(false);
  });

  it("merges an organization_id filter into an existing where", () => {
    runWithTenant({ organizationId: "org1", isSysAdmin: false, bypass: false }, () => {
      const where = buildTenantWhere({ status: "DRAFT" });
      expect(where).toEqual({ status: "DRAFT", organization_id: "org1" });
    });
  });

  it("returns the where unchanged under bypass", () => {
    runWithBypass(() => {
      const where = buildTenantWhere({ status: "DRAFT" });
      expect(where).toEqual({ status: "DRAFT" });
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- prisma-tenant.extension`
Expected: FAIL — cannot find module `./prisma-tenant.extension`.

- [ ] **Step 3: Write the extension**

`api/src/prisma/prisma-tenant.extension.ts`:
```ts
import { Prisma } from "@prisma/client";
import { getTenantStore } from "./tenant-context";

/** Models that carry an `organization_id` column and must be tenant-filtered. */
export const TENANT_SCOPED_MODELS: ReadonlySet<string> = new Set([
  "TenantBranding",
  "Property",
  "Listing",
  "ListingPhoto",
  "ListingDocument",
  "ListingAmenity",
  "ListingPricing",
  "ListingCalendarBlock",
  "ListingStatusTransition",
  "Booking",
  "OtaSync",
  "MessageThread",
  "Message",
  "Notification",
]);

type UnknownRecord = Record<string, unknown>;

/** Merge the current tenant's organization_id into a `where` object (no-op under bypass). */
export function buildTenantWhere(where: UnknownRecord | undefined): UnknownRecord {
  const store = getTenantStore();
  const base = where ?? {};
  if (!store || store.bypass || store.organizationId === null) {
    return base;
  }
  return { ...base, organization_id: store.organizationId };
}

const READ_OPS = new Set(["findFirst", "findFirstOrThrow", "findMany", "count", "aggregate"]);
const WRITE_WHERE_OPS = new Set(["updateMany", "deleteMany"]);

export const tenantExtension = Prisma.defineExtension({
  name: "tenant-guard",
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        const store = getTenantStore();
        const scoped = TENANT_SCOPED_MODELS.has(model);
        if (!scoped || !store || store.bypass || store.organizationId === null) {
          return query(args);
        }
        const a = args as UnknownRecord;
        if (READ_OPS.has(operation) || WRITE_WHERE_OPS.has(operation)) {
          a.where = buildTenantWhere(a.where as UnknownRecord | undefined);
        } else if (operation === "create") {
          const data = (a.data as UnknownRecord) ?? {};
          if (data.organization_id === undefined) {
            data.organization_id = store.organizationId;
          }
          a.data = data;
        } else if (operation === "createMany") {
          const data = a.data;
          if (Array.isArray(data)) {
            a.data = data.map((row) => {
              const r = row as UnknownRecord;
              return r.organization_id === undefined
                ? { ...r, organization_id: store.organizationId }
                : r;
            });
          }
        }
        return query(a);
      },
    },
  },
});
```

> Note: `findUnique`/`update`/`delete` target a single row by unique id; the extension does not rewrite their `where` (Prisma forbids non-unique fields there). Repositories that need tenant safety on a by-id lookup MUST use `findFirst({ where: { id, ... } })` so the extension can inject `organization_id`. This rule is repeated in every module plan.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- prisma-tenant.extension`
Expected: PASS (3 tests).

- [ ] **Step 5: Apply the extension in PrismaService**

Replace `api/src/prisma/prisma.service.ts` with:
```ts
import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { tenantExtension } from "./prisma-tenant.extension";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  /** Tenant-guarded client: reads the AsyncLocalStorage tenant context on every query. */
  readonly tenant = this.$extends(tenantExtension);

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
```

> Repositories inject `PrismaService` and use `this.prisma.tenant.<model>...` for tenant-scoped access. Platform-level services (auth, sysadmin org/user management) use `this.prisma.<model>...` directly. The auth module already uses the base client — it is unaffected.

- [ ] **Step 6: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/prisma/prisma-tenant.extension.ts src/prisma/prisma-tenant.extension.spec.ts src/prisma/prisma.service.ts
git commit -m "feat(api): add Prisma tenant-guard extension"
```

---

## Task 9: Audit + Envelope interceptors + Pagination DTO

**Files:**
- Create: `api/src/common/dto/pagination-query.dto.ts`
- Create: `api/src/common/interceptors/envelope.interceptor.ts`
- Create: `api/src/common/interceptors/audit.interceptor.ts`
- Test: `api/src/common/dto/pagination-query.dto.spec.ts`
- Test: `api/src/common/interceptors/envelope.interceptor.spec.ts`

**Interfaces:**
- Produces:
  - `PaginationQueryDto` — `page`, `limit`, `sort`, `order`, `envelope` with clamping getters `pageValue`, `limitValue`, `skip`.
  - `EnvelopeInterceptor` — wraps a response in `{ data }` only when the handler is decorated `@UseEnvelope()`; leaves raw responses untouched otherwise. (`USE_ENVELOPE_KEY` + `@UseEnvelope()` live in this file.)
  - `AuditInterceptor` — after a successful mutating request (`POST/PATCH/PUT/DELETE`), writes an `AuditLog` row `{ action, entity, actor_id, ipAddress, userAgent }`. `action`/`entity` come from an `@Audit({ action, entity })` decorator (also defined here); no decorator ⇒ no audit row.

- [ ] **Step 1: Write the failing test for pagination**

`api/src/common/dto/pagination-query.dto.spec.ts`:
```ts
import { plainToInstance } from "class-transformer";
import { PaginationQueryDto } from "./pagination-query.dto";

describe("PaginationQueryDto", () => {
  it("defaults page=1, limit=20", () => {
    const dto = plainToInstance(PaginationQueryDto, {});
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(20);
    expect(dto.skip).toBe(0);
  });

  it("clamps limit to 100 and page to >= 1", () => {
    const dto = plainToInstance(PaginationQueryDto, { page: "0", limit: "500" });
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(100);
  });

  it("computes skip from page and limit", () => {
    const dto = plainToInstance(PaginationQueryDto, { page: "3", limit: "10" });
    expect(dto.skip).toBe(20);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- pagination-query.dto`
Expected: FAIL — cannot find module `./pagination-query.dto`.

- [ ] **Step 3: Write the pagination DTO**

`api/src/common/dto/pagination-query.dto.ts`:
```ts
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString } from "class-validator";

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;

  @IsOptional()
  @IsString()
  sort?: string;

  @IsOptional()
  @IsIn(["asc", "desc"])
  order?: "asc" | "desc";

  @IsOptional()
  @IsString()
  envelope?: string;

  get pageValue(): number {
    return Math.max(1, this.page ?? 1);
  }

  get limitValue(): number {
    return Math.min(100, Math.max(1, this.limit ?? 20));
  }

  get skip(): number {
    return (this.pageValue - 1) * this.limitValue;
  }

  get wantsEnvelope(): boolean {
    return this.envelope === "1" || this.envelope === "true";
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- pagination-query.dto`
Expected: PASS (3 tests).

- [ ] **Step 5: Write the failing test for the envelope interceptor**

`api/src/common/interceptors/envelope.interceptor.spec.ts`:
```ts
import { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { firstValueFrom, of } from "rxjs";
import { EnvelopeInterceptor } from "./envelope.interceptor";

function ctx(): ExecutionContext {
  return { getHandler: () => ({}), getClass: () => ({}) } as unknown as ExecutionContext;
}
const next = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe("EnvelopeInterceptor", () => {
  it("wraps when @UseEnvelope is present", async () => {
    const reflector = { getAllAndOverride: () => true } as unknown as Reflector;
    const interceptor = new EnvelopeInterceptor(reflector);
    const result = await firstValueFrom(interceptor.intercept(ctx(), next([1, 2])));
    expect(result).toEqual({ data: [1, 2] });
  });

  it("leaves the response raw when the decorator is absent", async () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const interceptor = new EnvelopeInterceptor(reflector);
    const result = await firstValueFrom(interceptor.intercept(ctx(), next([1, 2])));
    expect(result).toEqual([1, 2]);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test -- envelope.interceptor`
Expected: FAIL — cannot find module `./envelope.interceptor`.

- [ ] **Step 7: Write the envelope interceptor**

`api/src/common/interceptors/envelope.interceptor.ts`:
```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { map, Observable } from "rxjs";

export const USE_ENVELOPE_KEY = "use_envelope";
export const UseEnvelope = (): MethodDecorator & ClassDecorator =>
  SetMetadata(USE_ENVELOPE_KEY, true);

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const wrap = this.reflector.getAllAndOverride<boolean | undefined>(USE_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!wrap) {
      return next.handle();
    }
    return next.handle().pipe(map((data) => ({ data })));
  }
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test -- envelope.interceptor`
Expected: PASS (2 tests).

- [ ] **Step 9: Write the audit interceptor**

`api/src/common/interceptors/audit.interceptor.ts`:
```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { Observable, tap } from "rxjs";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";

export const AUDIT_KEY = "audit";
export interface AuditMeta {
  action: string;
  entity: string;
}
export const Audit = (meta: AuditMeta): MethodDecorator & ClassDecorator =>
  SetMetadata(AUDIT_KEY, meta);

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<AuditMeta | undefined>(AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) {
      return next.handle();
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    const user = request.user;

    return next.handle().pipe(
      tap((result) => {
        void this.prisma.auditLog.create({
          data: {
            organization_id: user?.organization_id ?? null,
            actor_id: user?.sub ?? null,
            action: meta.action,
            entity: meta.entity,
            entityId: this.extractId(result),
            ipAddress: request.ip ?? null,
            userAgent: request.headers["user-agent"] ?? null,
          },
        });
      }),
    );
  }

  private extractId(result: unknown): string | null {
    if (typeof result === "object" && result !== null && "id" in result) {
      const id = (result as { id: unknown }).id;
      return typeof id === "string" ? id : null;
    }
    return null;
  }
}
```

- [ ] **Step 10: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 11: Commit**

```bash
git add src/common/dto/pagination-query.dto.ts src/common/dto/pagination-query.dto.spec.ts src/common/interceptors/envelope.interceptor.ts src/common/interceptors/envelope.interceptor.spec.ts src/common/interceptors/audit.interceptor.ts
git commit -m "feat(api): add pagination DTO, envelope and audit interceptors"
```

---

## Task 10: Wire global providers in AppModule

**Files:**
- Modify: `api/src/app.module.ts`
- Modify: `api/src/main.ts` (global `ValidationPipe`)

**Interfaces:**
- Consumes: everything built in Tasks 4–9.
- Produces: global guard order `JwtAccessGuard → RolesGuard → AbilityGuard`; global interceptor order `TenantInterceptor → AuditInterceptor → EnvelopeInterceptor`; `ConfigModule` validating env; global `ValidationPipe`.

> Guard execution order is the registration order in the `providers` array. `AbilityGuard` and `AuditInterceptor` depend on `CaslAbilityFactory` / `PrismaService`, so those are registered as providers too.

- [ ] **Step 1: Update AppModule**

Replace `api/src/app.module.ts` with:
```ts
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { CaslAbilityFactory } from "./common/casl/casl-ability.factory";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { AbilityGuard } from "./common/guards/ability.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { AuditInterceptor } from "./common/interceptors/audit.interceptor";
import { EnvelopeInterceptor } from "./common/interceptors/envelope.interceptor";
import { TenantInterceptor } from "./common/interceptors/tenant.interceptor";
import { validateEnv } from "./config/env.validation";
import { AuthModule } from "./modules/auth/auth.module";
import { JwtAccessGuard } from "./modules/auth/guards/jwt-access.guard";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    CaslAbilityFactory,
    // Guard order (registration order): authenticate → role → ability.
    { provide: APP_GUARD, useClass: JwtAccessGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AbilityGuard },
    // Interceptor order: tenant context first, then audit, then envelope.
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
```

> `CaslAbilityFactory` is exported nowhere else, so it is provided here for `AbilityGuard`. Module plans that need it in their own providers may re-provide it or import a shared `CommonModule` (introduced by the first module plan that needs DI-injected common services).

- [ ] **Step 2: Ensure the global ValidationPipe is set in main.ts**

Confirm `api/src/main.ts` contains (add if missing, after `app.setGlobalPrefix('api')`):
```ts
import { ValidationPipe } from "@nestjs/common";
```
```ts
app.useGlobalPipes(
  new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
);
```

- [ ] **Step 3: Verify the app boots**

Run: `npm run start:dev` (then Ctrl-C after routes are mapped)
Expected: logs `Nest application successfully started`; existing `/api/auth/*` and `/api/health` routes still map; no DI errors.

- [ ] **Step 4: Run the whole unit suite**

Run: `npm test`
Expected: all suites pass (auth + foundation).

- [ ] **Step 5: Commit**

```bash
git add src/app.module.ts src/main.ts
git commit -m "feat(api): wire global RBAC guards, tenant/audit/envelope interceptors"
```

---

## Self-Review Notes

- **Spec coverage:** Schema (§2) — every model + enum reproduced. Tenant isolation (§6) — AsyncLocalStorage + Prisma extension + interceptor + `@OrganizationId`. RBAC (§6) — role weights encoded in `RolesGuard` (sysadmin bypass) + CASL factory table. Error envelope (§9) — pre-existing filter reused; pagination clamps added. Audit (§12 ALWAYS) — `AuditInterceptor` + `@Audit`. Locked-field enforcement (§6) is **out of scope here** — it lives in the Organizations module plan (service layer).
- **Deferred to module plans:** all controllers/services/repositories per module; the `CommonModule` that DI-exports `CaslAbilityFactory`, `CryptoService`, `StorageService`, `RealtimeService`, `MailService`.
- **Cross-cutting contract for module authors:** repositories use `this.prisma.tenant.<model>` for tenant-scoped models and MUST use `findFirst`/`updateMany`/`deleteMany` (never `findUnique`/`update`/`delete`) when relying on the extension to inject `organization_id`. Sysadmin-only paths wrap calls in `runWithBypass(...)`.
