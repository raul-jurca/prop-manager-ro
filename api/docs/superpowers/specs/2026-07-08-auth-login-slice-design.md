# Auth login slice — design

**Date:** 2026-07-08
**App:** `api/` (NestJS backend)
**Status:** approved

## Goal

Stand up the authentication slice end-to-end against a real PostgreSQL database,
contract-exact per `api/CLAUDE.md` §3 (endpoints) and §5 (auth contract). After
this slice, `POST /api/auth/login` works against seeded users, single-session
policy is enforced, and every authenticated request is gated by
`JwtAccessGuard`.

## Scope

**In:**
- Dockerized Postgres (`docker-compose.yml`).
- Prisma setup (`schema.prisma`, `PrismaModule`/`PrismaService`, first migration, seed).
- Models: `Organization`, `User`, `UserSession`, `RefreshToken` + supporting enums.
- Endpoints: `POST /api/auth/login`, `/confirm-session-override`, `/refresh`, `/logout`.
- Global `JwtAccessGuard` re-checking `UserSession.isActive` on every request.
- Standard error envelope filter (§9).

**Deferred (documented, not built in this slice):**
- Password reset (needs Resend/mail module).
- Socket.io `session:terminated` emit (needs realtime module). Server-side
  session revocation still happens, so the guard blocks displaced sessions on
  their next request.
- CASL abilities, audit interceptor, tenant interceptor/extension. Not required
  for the auth flows above; added with the modules that need them.

## Key decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Login flow depth | Full contract auth (access + refresh + single-session 409 + override + logout) | User selection |
| Users table depth | Full contract `User` + `Organization` scalar fields | User selection |
| Route path | `POST /api/auth/login` | Matches frontend `auth.service.ts`; global `/api` prefix already set |
| Refresh token delivery | Secure httpOnly cookie (`refresh_token`) | Keeps `AuthSession` body exactly `{ token, expiresAt }`; contract §13 recommended |
| Slice boundary | Defer password-reset + Socket.io emit | Avoid pulling in mail/realtime modules now |

## 1. Infrastructure — Docker + Prisma

- **`docker-compose.yml`** at `api/`: one `postgres:16` service —
  `POSTGRES_USER=pms`, `POSTGRES_PASSWORD=pass`, `POSTGRES_DB=pms`, ports
  `5432:5432`, named volume `pms-pgdata`. Matches the `DATABASE_URL` already in
  `.env.example` (`postgresql://pms:pass@localhost:5432/pms?schema=public`).
- New dependencies:
  - runtime: `@prisma/client`, `@nestjs/jwt`, `@nestjs/passport`, `passport`,
    `passport-jwt`, `bcrypt`, `cookie-parser`.
  - dev: `prisma`, `@types/passport-jwt`, `@types/bcrypt`, `@types/cookie-parser`.
- **`prisma/schema.prisma`** + generated client.
- **`src/prisma/prisma.module.ts` / `prisma.service.ts`** — `PrismaService`
  extends `PrismaClient`, connects `onModuleInit`, disconnects `onModuleDestroy`.
  Exported globally.
- npm scripts: `db:up` (`docker compose up -d`), `prisma:migrate`
  (`prisma migrate dev`), `prisma:generate`, `prisma:seed`.

## 2. Data model (this slice)

Contract-exact **scalar** fields for `Organization` and `User` per
`api/CLAUDE.md` §2, plus `UserSession` and `RefreshToken`. Enums included:
`Role`, `UserStatus`, `MfaMethod`, `OrgStatus`, `OrgPlan`, `LegalForm`,
`BillingStatus`, `DeviceType`.

**Deliberate deviation:** relation fields that point to models not built in this
slice (`Listing[]`, `Property[]`, `Booking[]`, `Notification[]`, `AuditLog[]`,
`MessageThread[]`, `TenantBranding`, `passwordResetTokens`) are **omitted** —
Prisma requires both sides of a relation to compile. All scalar columns stay
contract-exact; those relations are added when their owning modules land.
Relations wired now: `User ↔ Organization`, `User ↔ UserSession`,
`User ↔ RefreshToken`.

`passwordHash` / `tokenHash` are never returned in any response.

## 3. Modules & components

### `src/common/`
- **`services/crypto.service.ts`** — `hashPassword` (bcrypt cost 12),
  `comparePassword`, `hashToken` (bcrypt cost 10), `compareToken`.
- **`filters/http-exception.filter.ts`** — produces the standard error envelope
  (§9): `{ statusCode, code, message, errors? }`. Passes through the raw `409`
  login body and the raw `401 { message: "SESSION_TERMINATED" }`.
- **`decorators/public.decorator.ts`** — `@Public()` metadata.
- **`decorators/current-user.decorator.ts`** — extracts `req.user`.

### `src/modules/auth/`
- **`token.service.ts`** — signs access JWT (payload
  `{ sub, email, role, organization_id, sid, type: "access", iat, exp }`, TTL
  `JWT_ACCESS_EXPIRES`) and refresh JWT (TTL `JWT_REFRESH_EXPIRES`); mints/verifies
  the `confirmToken` (short-lived, 5m, `{ sub, type: "session-override" }`).
- **`session.service.ts`** — create / find-active / revoke `UserSession`; derives
  `deviceType`/`browser`/`os`/`ipAddress`/`location` best-effort from the request.
- **`auth.service.ts`** — orchestrates the four flows below.
- **`strategies/jwt-access.strategy.ts`** + **`guards/jwt-access.guard.ts`**
  (registered global) — validates the access token and re-checks
  `UserSession.isActive && terminatedAt == null` on every request.
- **`dto/login.dto.ts`**, **`dto/confirm-override.dto.ts`**.
- **`auth.controller.ts`**, **`auth.module.ts`**.

### `src/main.ts` additions
- `app.use(cookieParser())`.
- Register global `JwtAccessGuard` and global `HttpExceptionFilter`.

## 4. Endpoint flows

### `POST /api/auth/login` (`@Public()`)
1. Validate `{ email, password }`.
2. Find user by email. Missing → `401` bad credentials.
3. `423` if user status is `INACTIVE`/`REMOVED`, or the user's org is `SUSPENDED`.
4. `bcrypt.compare` → `401` on mismatch.
5. If an active `UserSession` exists for the user → **`409` `ACTIVE_SESSION_EXISTS`**
   `{ code, confirmToken, existingSession: { device, location, lastActivity, loginAt } }`.
   Do **not** log in.
6. Else, in a `$transaction`: create `UserSession`, create hashed `RefreshToken`.
   Set `refresh_token` httpOnly Secure cookie. Update `lastLoginAt`.
7. Return raw `AuthSession` `{ token, expiresAt }` (no envelope).

### `POST /api/auth/confirm-session-override` (`@Public()`)
1. Verify `{ confirmToken }` → `401` if invalid/expired.
2. `$transaction`: set all the user's active sessions
   `isActive=false, terminatedAt=now` and revoke their refresh tokens; create the
   new session + refresh token; set cookie.
3. Return `AuthSession`. *(Socket.io `session:terminated` emit deferred.)*

### `POST /api/auth/refresh` (`@Public()`)
1. Read `refresh_token` cookie → `401` if absent.
2. Verify refresh JWT; look up `RefreshToken` by hash.
3. **Reuse of a revoked token ⇒ revoke the entire chain + `401`** (theft protection).
4. Rotate in a `$transaction`: old row `revokedAt=now, replacedById=new`; issue new
   access + refresh; set new cookie.
5. Return `AuthSession`.

### `POST /api/auth/logout` (authenticated)
1. Deactivate current `UserSession` (`isActive=false, terminatedAt=now`).
2. Revoke current refresh token; clear cookie.
3. `204`.

### `JwtAccessGuard` (every non-`@Public()` route)
- Validates access JWT, loads `UserSession` by `payload.sid`.
- `isActive=false` or terminated → `401` raw `{ message: "SESSION_TERMINATED" }`.
- Otherwise attaches `req.user` from the payload.

## 5. Seed

`prisma/seed.ts`:
- One `ACTIVE` `Organization` (Basic plan).
- Users with known dev passwords (bcrypt-hashed via `CryptoService`), one per
  role: `ORG_ADMIN`, `AGENT`, `PUBLISHING_MANAGER`, `OWNER`, plus one
  `SYSTEM_ADMINISTRATOR` with `organization_id = null`.
- Idempotent (`upsert` by email).

## 6. Testing

**Unit (`*.spec.ts`):**
- `CryptoService`: hash/compare round-trip; wrong password fails.
- `TokenService`: access payload shape + type; confirm-token verify rejects tampered token.
- `AuthService`: returns 409 when an active session exists; override revokes prior sessions.

**e2e (`test/auth.e2e-spec.ts`, disposable test DB):**
1. Login with seeded creds → `200` `{ token, expiresAt }` + `Set-Cookie`.
2. Second login (session exists) → `409` `ACTIVE_SESSION_EXISTS` with `confirmToken`.
3. Confirm-override → `200`; the first session's `sid` now returns
   `401 SESSION_TERMINATED` on a guarded route.
4. Refresh rotates the cookie; replaying the old refresh cookie → `401`.
5. Logout → `204`; subsequent guarded request → `401`.
6. Wrong password → `401`; inactive user → `423`.

## Out of scope (explicit)

Password reset, Socket.io realtime, CASL, audit/tenant interceptors, other
business modules (properties, listings, etc.), and the omitted `User`/
`Organization` relations. All tracked by `api/CLAUDE.md` for later slices.
