# Step 1 — Real authentication in the UI

Date: 2026-11-29 · Status: planned · Owner: step-1 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

Make `VITE_USE_MOCKS=false` usable end to end for authentication:

- New `GET /api/auth/me` returning the current user and their organization (no secrets), with tests.
- Real login and confirm-session-override store the access token; the UI derives
  `currentUser` / `role` / `organization` from `/auth/me`. With `USE_MOCKS=true` the demo-role
  mock path keeps working exactly as today.
- Login routes to the right dashboard for the **real** role.
- `api-client`: `credentials: "include"` (refresh cookie), one auto-refresh-and-retry on
  `401 UNAUTHENTICATED`, `401 SESSION_TERMINATED` → `emitSessionTerminated()`, logout calls the
  API and clears local state.
- CORS credentials config verified (and covered by a test).
- `ui/CLAUDE.md` (and `api/CLAUDE.md` where the contract changes) updated.

Out of scope (later steps): socket.io `session:terminated` push (no `socket.io-client` yet),
replacing mock data imports in routes/components, approvals/notifications/OTA services.

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI): `cd ui && npm run lint && npm run build` (plus `npm test` once task 1.2
  adds it); `cd api && npm run lint:ci && npm test`. All must pass.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then `gh pr merge --squash --delete-branch` only when green. Never
  force-push `main`, never merge red, never commit secrets (`.env` files stay uncommitted).
- Mock mode (`VITE_USE_MOCKS` unset or `"true"`) must behave exactly as before every task.
- Code style: follow existing conventions (double quotes, Prettier, NestJS module layout,
  `@/` imports in the UI). Keep the per-app `CLAUDE.md` in sync with what the task changes.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs the docker DB
  (`cd api && npm run db:up`); run it locally when the task adds e2e tests. Known flake: a full
  e2e run can 401 intermittently because of the single-session policy — re-run the single spec
  before treating it as a regression.

## Current state (verified on `main` @ c1d0f70)

### API (`api/`)

- `src/modules/auth/auth.controller.ts:13-70` — `POST login`, `confirm-session-override`,
  `refresh`, `logout`, `reset-password`, `reset-password/confirm`. **No `GET /auth/me`.**
- `src/modules/auth/auth.service.ts`
  - `login()` `:39-77` throws `ConflictException({ code: "ACTIVE_SESSION_EXISTS", confirmToken, existingSession })` (409) when a session is active; returns `AuthSession` `{ token, expiresAt }` otherwise.
  - Refresh token travels **only** as the httpOnly cookie `refresh_token`, `path: "/api/auth"`, `sameSite: "lax"`, `secure` in production (`:24-25`, `:277-289`). `refresh()` `:113-171` reads the cookie, rotates it, returns a new `AuthSession`. (`api/CLAUDE.md` §3/§5 still say the refresh body is `{ refreshToken }` — that is stale.)
  - `logout()` `:173-185` deactivates the session, revokes refresh tokens, clears the cookie (204). It needs a valid access token (`@CurrentUser`).
- `src/modules/auth/auth.types.ts:3-12` — `AccessTokenPayload { sub, email, role, organization_id, sid, type, iat, exp }`.
- `src/modules/auth/strategies/jwt-access.strategy.ts:21-28` — inactive session ⇒ `UnauthorizedException("SESSION_TERMINATED")`.
- `src/common/filters/http-exception.filter.ts` — 401 with message `SESSION_TERMINATED` ⇒ body `{ message: "SESSION_TERMINATED" }` (no `code`); any other 401 ⇒ `{ statusCode: 401, code: "UNAUTHENTICATED", message }`; `ACTIVE_SESSION_EXISTS` body passed through raw with 409.
- `src/common/interceptors/envelope.interceptor.ts` — only wraps `{ data }` on handlers marked `@UseEnvelope()`; auth endpoints are raw.
- `src/main.ts:28-32` — `enableCors({ origin: CORS_ORIGINS split | true, credentials: true })`. Credentials already on; `api/.env.example:16` sets `CORS_ORIGINS=http://localhost:8080,http://localhost:5173` (UI dev server is port 8080, `ui/vite.config.ts:52`). UI (`localhost:8080`) and API (`localhost:7003`) are same-site, so the `lax` cookie is sent on `fetch(..., { credentials: "include" })`.
- `src/modules/users/users.mapper.ts:4-63` — `UserResponseDto` + `UsersMapper.toResponse(user)` already equal the UI `User` shape (`organization_id: ""` for sysadmin).
- Prisma (`prisma/schema.prisma`): `Role` enum `:14-21` matches the UI `Role`; `OrgPlan { Basic, Pro, Enterprise }` `:41-45`; `OrgStatus { ACTIVE, SUSPENDED, PENDING }` `:35-39`; `Organization` `:131-169`; `User` `:192-226`.
- Unit test style: `src/modules/auth/auth.service.spec.ts` (hand-rolled jest mocks passed with `as never`), `auth.controller.spec.ts`. e2e style: `test/sessions.e2e-spec.ts` (`Test.createTestingModule({ imports: [AppModule] })`, `setGlobalPrefix("api")`, `cookieParser()`, upserted org + users with `Password123!`). No `test/auth.e2e-spec.ts` exists.
- Seed (`prisma/seed.ts`): `sysadmin@demo.ro`, `admin@demo.ro`, `manager@demo.ro`, `agent@demo.ro`, `owner@demo.ro`, password `Password123!`.

### UI (`ui/`)

- `src/lib/use-mocks.ts:1` — `USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== "false"`.
- `src/lib/api-client.ts:14-37` — reads `localStorage["auth-token"]`, attaches `Bearer`, attaches `X-Organization-Id` from `demo-org-id`; **no `credentials: "include"`**, **no refresh-on-401**, **no `SESSION_TERMINATED` handling**; `ApiError(status, message)` drops the response body (so the real 409 `ACTIVE_SESSION_EXISTS` body is lost and login can never show `ActiveSessionDialog` in real mode).
- `src/services/auth.service.ts`
  - `login()` `:33-61` — mock path stores `auth-token`; real path `apiClient.post("/auth/login")` **does not store the token** and cannot return the conflict (thrown as `ApiError(409)`).
  - `confirmSessionOverride()` `:63-80` — real path does not store the token.
  - `logout()` `:82-91`, `refreshToken()` `:101-112` — real paths do not touch storage.
- `src/lib/auth-context.tsx:53-110` — role from `localStorage["demo-role"]` (`:27`, `:37-51`), `currentUser = getUserByRole(role)` and `organization = getOrganization(...)` from `@/data/mockData` (`:11`, `:86-90`). `logout()` `:97-105` only resets local demo state, never calls the API. `AuthContextValue.currentUser: User` is non-null and is read by ~15 components.
- `src/routes/login.tsx` — `finalizeLogin()` `:86-92` hard-codes `setRole("OWNER")` + `goToDashboardFor("OWNER")`; `goToDashboardFor` `:79-84` (SYSTEM_ADMINISTRATOR → `/system/dashboard`, ORG_ADMIN → `/org/details`, DEVELOPER → `/loguri`, else `/`). Demo role buttons `:220-249` (only `import.meta.env.DEV`) call `setRole`.
- `src/components/auth/session-terminated-overlay.tsx:9-38` — listens via `onSessionTerminated`; "clearAuth" removes `auth-token`, sets `pms.signedOut`, calls `logout()`.
- `src/lib/session-events.ts` — `onSessionTerminated` / `emitSessionTerminated` pub/sub.
- `src/components/layout/app-shell.tsx:15,75-115` — `AppShell` = `ThemeProvider > AuthProvider > ShellSwitch (+ Toaster, DemoConfigPanel, SessionTerminatedOverlay)`; `ShellSwitch` renders bare `<Outlet />` for `AUTH_ROUTES` (`/login`, `/reset-password`, `/unauthorized`) and `BARE_PREFIXES` (`/system`). `AppShell` is rendered inside `QueryClientProvider` (`src/routes/__root.tsx`), so `useQueryClient()` works in `AuthProvider`.
- Logout callers: `src/components/layout/sidebar-user-menu.tsx:24-28` (also a "Switch role" submenu `:65-92` calling `setRole`), `src/components/layouts/system-admin-shell.tsx:90-96`.
- Components reached **before** login that call `useAuth()`: `src/hooks/use-tenant-branding.ts:35` (used by the login layout; reads `currentUser?.organization_id`), `src/routes/login.tsx:49`, `src/routes/unauthorized.tsx:14`, `session-terminated-overlay.tsx:12`.
- `src/data/mockData.ts:17-44` — UI `Organization { id, name, cui, city, plan?: "Starter"|"Pro"|"Enterprise", status?: "ACTIVE"|"SUSPENDED" }`, `User` (same shape as `UserResponseDto`).
- `src/hooks/queries/use-auth.ts` — `useLogin`, `useLogout`, `useResetPassword` mutation hooks.
- No UI test runner (`package.json` scripts: dev/build/lint/format). CI UI job (`.github/workflows/pull-request.yml`) = `npm ci`, `npm run lint`, `npm run build`.
- i18n: `errors.sessionExpired` exists in `src/locales/en.json` (and `ro.json`).
- SSR: TanStack Start renders on the server where `window`/`localStorage` are absent — auth bootstrap must run client-side (effects), and the server/initial client render must match.

## Design decisions

1. **`GET /api/auth/me`** (authenticated, any role, not tenant-filtered beyond the caller's own
   row, raw — no envelope, like the other auth endpoints). Response:
   ```ts
   interface AuthMeResponse {
     user: UserResponseDto;                // UsersMapper.toResponse — no passwordHash
     organization: AuthOrganizationDto | null; // null for SYSTEM_ADMINISTRATOR / no org
   }
   interface AuthOrganizationDto {
     id: string; name: string; cui: string; city: string;
     subdomain: string; plan: OrgPlan; status: OrgStatus;
   }
   ```
   Looked up by `payload.sub` with `include: { organization: true }`, mapped explicitly (never
   spread the Prisma row). Unknown user ⇒ `401 UNAUTHENTICATED`. Implemented as
   `AuthService.me(payload)` + `AuthController.me(@CurrentUser())`.
2. **CORS**: keep behaviour, extract to `buildCorsOptions(corsOrigins?: string)` in
   `api/src/cors.ts` so `credentials: true` + origin parsing are unit tested; `main.ts` uses it.
3. **Token storage** stays `localStorage["auth-token"]` (access token, 15 min). The refresh token
   stays an httpOnly cookie; the browser sends it because every request uses
   `credentials: "include"`. A small module `ui/src/lib/auth-token.ts` owns
   `getAuthToken / setAuthToken / clearAuthToken` (SSR-safe, try/catch around storage).
4. **api-client 401 policy** (single place, `ui/src/lib/api-client.ts`):
   - Body `{ message: "SESSION_TERMINATED" }` ⇒ `clearAuthToken()`, `emitSessionTerminated()`,
     throw `ApiError(401, "SESSION_TERMINATED", { code: "SESSION_TERMINATED" })`. No refresh.
   - Any other 401 on a non-auth endpoint, first attempt ⇒ one shared (single-flight) refresh:
     raw `fetch(POST /auth/refresh, { credentials: "include" })`; on success store the new token
     and retry the original request **once**. If refresh fails ⇒ `clearAuthToken()`,
     `emitUnauthenticated()` (new event in `session-events.ts`), throw the original 401.
   - Endpoints excluded from refresh/retry: `/auth/login`, `/auth/refresh`,
     `/auth/confirm-session-override`, `/auth/logout`, `/auth/reset-password*`.
   - `ApiError` keeps `(status, message)` compatibility and gains optional `code?: string` and
     `body?: unknown` so callers can read structured errors (e.g. the 409 conflict).
   - In mock mode nothing here is reached (services return before calling `apiClient`).
5. **auth.service (real mode)**: `login` catches `ApiError` 409 with `body.code ===
   "ACTIVE_SESSION_EXISTS"` and returns the body as `ActiveSessionConflict`; on success it stores
   the token. `confirmSessionOverride` and `refreshToken` store the token. `logout` calls the API
   (errors swallowed) and always clears the token. New `me(): Promise<AuthMe>`; mock `me()` returns
   the demo-role user + its organization (keeps mock and real symmetric).
6. **Auth context**: one provider, two modes.
   - Adds `status: "loading" | "authenticated" | "unauthenticated"`, `refreshSession(): Promise<User | null>`
     (re-fetch `/auth/me`), `logout(): Promise<void>` (API + local), `clearSession(): void` (local
     only — used by the session-terminated overlay so it does not hit the API with a dead session).
   - **Mock mode**: unchanged semantics; `status` is always `"authenticated"`, data from
     `getUserByRole(demo-role)`.
   - **Real mode**: `role`/`currentUser`/`organization` come from `/auth/me`. Bootstrap in a
     client effect: token present ⇒ `/auth/me` (api-client refreshes if expired); no token and no
     `pms.signedOut` flag ⇒ try `authService.refreshToken()` once (cookie) then `/auth/me`;
     otherwise `unauthenticated`. Initial state is `"loading"` on server and client (no hydration
     mismatch). `setRole` is a no-op in real mode; role switching UI is hidden.
     `onUnauthenticated` ⇒ local clear + `status = "unauthenticated"`.
     `queryClient.clear()` on logout/clearSession so no data leaks across users.
   - **Type safety without touching ~15 consumers**: `useAuth()` keeps returning a non-null
     `currentUser: User` and `role: Role`; it is only valid inside the authenticated shell and throws
     a descriptive error otherwise. A new `useAuthSession()` returns the raw state
     (`currentUser: User | null`, `role: Role | null`, `status`, actions) for code that runs before
     login: `use-tenant-branding.ts`, `login.tsx`, `unauthorized.tsx`,
     `session-terminated-overlay.tsx`.
   - **AuthGate** in `ShellSwitch` wraps every non-`AUTH_ROUTES` path (including `/system`):
     `loading` ⇒ full-screen spinner; `unauthenticated` ⇒ `navigate({ to: "/login", search:
     { reason: "session_expired" } })` (reason only when a session existed) and spinner;
     `authenticated` ⇒ children. In mock mode it always renders children.
7. **Login routing**: `finalizeLogin()` (real mode) awaits `refreshSession()` and calls
   `goToDashboardFor(user.role)`; mock form login keeps today's OWNER behaviour; demo role buttons
   render only when `USE_MOCKS && import.meta.env.DEV`. `/login?reason=session_expired` shows
   `t("errors.sessionExpired")` as an info alert.
8. **UI tests**: add `vitest` (node environment, no DOM needed) with an `npm test` script and a
   `Test` step in the UI CI job, so api-client/auth logic is covered in CI.

## Tasks (strictly sequential)

### Task 1.1 — API: `GET /api/auth/me` + CORS options test

- **Branch:** `task/step1-auth-me-endpoint`
- **Depends on:** nothing (first task).
- **Scope:**
  - `api/src/modules/auth/auth.types.ts` — add `AuthOrganizationDto`, `AuthMeResponse`.
  - `api/src/modules/auth/auth.service.ts` — `me(user: AccessTokenPayload): Promise<AuthMeResponse>`
    (Prisma `findUnique({ where: { id: user.sub }, include: { organization: true } })`; missing ⇒
    `UnauthorizedException("Invalid session")`; map user with `UsersMapper.toResponse` from
    `../users/users.mapper`; map organization field-by-field, `null` when absent).
  - `api/src/modules/auth/auth.controller.ts` — `@Get("me") me(@CurrentUser() user)` (no
    `@Public`, no envelope).
  - `api/src/cors.ts` (new) — `buildCorsOptions(corsOrigins: string | undefined): CorsOptions`
    returning `{ origin: list | true, credentials: true }`; `api/src/main.ts` uses it.
  - Tests: `auth.service.spec.ts` (new `describe("AuthService.me")`), `auth.controller.spec.ts`
    (delegation), `src/cors.spec.ts` (new), `api/test/auth.e2e-spec.ts` (new).
  - Docs: `api/CLAUDE.md` §3 AUTH MODULE — add `GET /api/auth/me` (shape, 200/401); fix
    `POST /api/auth/refresh` and §5 "Refresh token" to say the refresh token is the httpOnly
    `refresh_token` cookie (path `/api/auth`, sameSite lax), body `{}`, and that clients must send
    `credentials: "include"`; §9 response shapes list `GET /api/auth/me`.
- **Acceptance criteria:**
  - Unit: `me()` returns `{ user, organization }` for an org user with exactly the documented
    keys (assert `passwordHash` is absent); returns `organization: null` for a SYSTEM_ADMINISTRATOR
    (`organization_id` null → `user.organization_id === ""`); throws `UnauthorizedException` for an
    unknown `sub`. Controller passes the `@CurrentUser` payload through. `buildCorsOptions`:
    `undefined` ⇒ `origin: true`; `"http://a, http://b"` ⇒ trimmed array; `credentials` always true.
  - e2e (`test/auth.e2e-spec.ts`, own upserted org + user, unique suffix `auth-e2e`): login ⇒ 200 +
    `Set-Cookie: refresh_token` ⇒ `GET /api/auth/me` with Bearer ⇒ 200 correct body;
    `GET /api/auth/me` without token ⇒ 401 `code: "UNAUTHENTICATED"`; `POST /api/auth/refresh` with
    the cookie ⇒ 200 new token that works on `/auth/me`; `POST /api/auth/logout` ⇒ 204; old access
    token on `/auth/me` ⇒ 401 `{ message: "SESSION_TERMINATED" }`. Clean up sessions/tokens for the
    user in `afterAll`. Run locally with `npm run test:e2e -- auth` (DB up).
  - `npm run lint:ci` and `npm test` pass; `npm run build` passes.

### Task 1.2 — UI: api-client refresh/terminate handling, token storage, auth.service real paths, vitest

- **Branch:** `task/step1-api-client-refresh`
- **Depends on:** 1.1 (uses `GET /auth/me` contract).
- **Scope:**
  - `ui/src/lib/auth-token.ts` (new) — `AUTH_TOKEN_KEY = "auth-token"`, `getAuthToken`,
    `setAuthToken`, `clearAuthToken` (SSR-safe, try/catch).
  - `ui/src/lib/session-events.ts` — add `onUnauthenticated(cb)` / `emitUnauthenticated()` next to
    the existing pair (same pattern).
  - `ui/src/lib/api-client.ts` — implement design decision 4: `credentials: "include"` on every
    request; parse error body once; `ApiError(status, message, opts?: { code?: string; body?: unknown })`;
    SESSION_TERMINATED handling; single-flight refresh + one retry; excluded auth endpoints;
    use `auth-token.ts` helpers. Keep `apiClient.{get,post,put,patch,delete}` signatures.
  - `ui/src/services/auth.service.ts` — real paths per design decision 5; add
    `export interface AuthMe { user: User; organization: Organization | null }` (types from
    `@/data/mockData`) and `authService.me()` (mock: `getUserByRole(readStoredRole)` — move or
    export the demo-role reader so it can be shared; real: `apiClient.get<AuthMe>("/auth/me")`).
    Mock paths unchanged (still store a mock token, conflict via `demo.conflict@viloana.ro`).
  - `ui/src/data/mockData.ts` — widen `Organization` to match the API: `plan?: "Basic" | "Starter"
    | "Pro" | "Enterprise"`, `status?: "ACTIVE" | "SUSPENDED" | "PENDING"`, `subdomain?: string`.
  - Test tooling: add `vitest` (`^3.2`) as devDependency via `npm install -D` (updates
    `package-lock.json`; do not touch `bun.lock`), `"test": "vitest run"` script, a minimal
    `vitest.config.ts` (or `test` block) that resolves the `@/` alias and uses the `node`
    environment; add a `Test` step (`npm test`) after `Lint` in the UI job of
    `.github/workflows/pull-request.yml` (keep the job `name` unchanged so required checks still
    match) and update the comment that says the frontend has no test suite.
  - Tests: `ui/src/lib/api-client.test.ts`, `ui/src/services/auth.service.test.ts` (stub
    `fetch` with `vi.fn`, stub `localStorage` with a tiny in-memory object on `globalThis.window`,
    and mock `@/lib/use-mocks` to force real mode where needed).
  - Docs: `ui/CLAUDE.md` §6 "Switching from mock to real API" + "LocalStorage keys reference"
    (`auth-token` now owned by `src/lib/auth-token.ts`) + §8 utilities list (`auth-token.ts`,
    new session events) + mention `npm test` in the tech-stack/commands section; `api/CLAUDE.md`
    "`src/lib/api-client.ts` — what to add" section → mark refresh/credentials as done.
- **Acceptance criteria (vitest):**
  - every request is sent with `credentials: "include"` and the Bearer token when stored;
  - 401 `{ code: "UNAUTHENTICATED" }` ⇒ exactly one `POST /auth/refresh`, token replaced, original
    request retried once and its result returned;
  - two concurrent 401s share a single refresh call;
  - refresh failure ⇒ token cleared, `onUnauthenticated` listener called, `ApiError(401)` thrown,
    no second retry;
  - 401 `{ message: "SESSION_TERMINATED" }` ⇒ no refresh, token cleared, `onSessionTerminated`
    listener called, `ApiError` with `code === "SESSION_TERMINATED"`;
  - 401 on `/auth/login` ⇒ no refresh attempt;
  - `ApiError.body` carries the parsed JSON body;
  - real `authService.login` stores the token on 200 and returns the `ActiveSessionConflict` on a
    409 `ACTIVE_SESSION_EXISTS`; `confirmSessionOverride` stores the token; `logout` calls
    `POST /auth/logout` and clears the token even when the API call fails; `me()` calls
    `GET /auth/me`.
  - `npm run lint`, `npm test`, `npm run build` pass; mock mode (`npm run dev` without
    `VITE_USE_MOCKS=false`) still logs in via demo buttons and the form exactly as before.

### Task 1.3 — UI: auth context from `/auth/me`, AuthGate, real-role login and logout

- **Branch:** `task/step1-auth-context-real-user`
- **Depends on:** 1.1, 1.2.
- **Scope:**
  - `ui/src/lib/auth-context.tsx` — design decision 6: `status`, `refreshSession`, async `logout`,
    `clearSession`, real-mode bootstrap (client effect, respects `pms.signedOut`), subscribe to
    `onUnauthenticated`, `queryClient.clear()` on logout/clearSession, `useAuth()` (non-null,
    throws outside an authenticated session) + new `useAuthSession()` (nullable). `setRole` no-op
    in real mode. Mock mode keeps `demo-role` behaviour byte-for-byte (including the 800 ms
    `isLoading` window and the `SUPER_USER` migration). Pure helpers (e.g. `resolveDashboardPath(role)`,
    bootstrap decision) go in a small testable module, e.g. `ui/src/lib/auth-routing.ts`.
  - `ui/src/components/auth/auth-gate.tsx` (new) + `ui/src/components/layout/app-shell.tsx` —
    wrap the non-`AUTH_ROUTES` branch of `ShellSwitch` (both the bare `/system` branch and the main
    shell) in `<AuthGate>`; spinner while loading; redirect to `/login` (with
    `reason=session_expired` when the session was lost, not on first visit) when unauthenticated.
  - `ui/src/routes/login.tsx` — use `useAuthSession()`; `finalizeLogin()` in real mode awaits
    `refreshSession()` and routes with `goToDashboardFor(user.role)` (move the role→path map to
    `resolveDashboardPath`); mock form keeps OWNER; demo role buttons only when
    `USE_MOCKS && import.meta.env.DEV`; validate `search.reason` (`validateSearch`) and show
    `t("errors.sessionExpired")`; 423 response ⇒ show a locked-account message (add
    `auth.accountLocked` to `en.json` and `ro.json` if absent) instead of "invalid credentials".
  - `ui/src/components/auth/session-terminated-overlay.tsx` — use `useAuthSession().clearSession()`
    (no API call, no direct `localStorage` writes beyond what the context does).
  - `ui/src/components/layout/sidebar-user-menu.tsx`, `ui/src/components/layouts/system-admin-shell.tsx`
    — `await logout()` then navigate to `/login`; hide the "Switch role" submenu when `!USE_MOCKS`.
  - `ui/src/hooks/use-tenant-branding.ts`, `ui/src/routes/unauthorized.tsx` — switch to
    `useAuthSession()` (nullable user/role handled).
  - `ui/src/hooks/queries/use-auth.ts` — keep hooks compiling; add `useMe()` only if used.
  - Tests (vitest): `resolveDashboardPath` for all 6 roles; bootstrap decision helper (token →
    fetch me; no token + not signed out → refresh then me; signed out → unauthenticated);
    mock-mode `authService.me()` returns the demo-role user.
  - Docs: `ui/CLAUDE.md` — §2 "Demo / role-switching" note (real mode: role comes from
    `/auth/me`), §5 "Auth-context state" (new `AuthContextValue`, `useAuthSession`, `status`,
    modes), §7 Auth components (`AuthGate`), LocalStorage keys (`pms.signedOut`), browser/session
    events, §12 Phase notes (auth is real when `VITE_USE_MOCKS=false`).
- **Acceptance criteria:**
  - vitest cases above pass; `npm run lint`, `npm test`, `npm run build` pass.
  - Manual, real mode (`api`: `npm run db:up`, `npx prisma migrate deploy`, `npm run prisma:seed`,
    `npm run start:dev`; `ui`: `VITE_USE_MOCKS=false npm run dev`): each seeded user
    (`sysadmin@`, `admin@`, `manager@`, `agent@`, `owner@demo.ro` / `Password123!`) lands on its
    dashboard (`/system/dashboard`, `/org/details`, `/`, `/`, `/`) and the sidebar shows the real
    name/org; reload keeps the session; deleting `auth-token` from localStorage and reloading
    restores the session through the refresh cookie; logging in again from a second browser
    profile shows `ActiveSessionDialog`, confirming it makes the first tab show
    `SessionTerminatedOverlay` on its next request; logout returns to `/login` and a reload stays
    on `/login`; visiting `/` while logged out redirects to `/login`.
  - Mock mode unchanged: no login wall, demo role buttons and role switcher work, demo conflict
    email still opens the dialog.

### Task 1.4 — Hardening pass: end-to-end verification against the real API + docs/README

- **Branch:** `task/step1-auth-verification`
- **Depends on:** 1.1, 1.2, 1.3.
- **Scope:**
  - Run the full manual checklist of task 1.3 again on fresh `main` (use the chrome-devtools
    MCP if available: login per role, network tab shows `credentials` cookie on
    `/api/auth/refresh`, a forced 401 refresh — e.g. set `JWT_ACCESS_EXPIRES=20s` in the local
    `api/.env` only, never committed — retries transparently).
  - Fix any defect found (small, targeted changes in the files touched by 1.1–1.3 only, each with
    a test where feasible). If nothing is broken, the PR is docs-only.
  - `README.md` quick start: how to run in real-auth mode (`VITE_USE_MOCKS=false`, seeded logins,
    `CORS_ORIGINS` must contain the UI origin, cookie needs UI and API on the same site).
  - `ui/CLAUDE.md` / `api/CLAUDE.md`: final consistency pass of every auth section (no remaining
    "Auth is fake" / "refreshToken body" statements; `api/CLAUDE.md` migration table row for
    `auth.service.ts` lists `GET /api/auth/me`); `api/.env.example` comment
    "Only PORT / CORS_ORIGINS are read…" corrected.
- **Acceptance criteria:**
  - Checklist results recorded in the PR body (pass/fail per item).
  - `ui`: lint, test, build pass; `api`: lint:ci, test pass; `npm run test:e2e -- auth` passes locally.
  - No mention of fake auth remains in the docs for real mode; mock-mode docs still accurate.

## Risks / notes for implementers

- **SSR hydration**: never read `localStorage` during render; the real-mode initial `status` must
  be `"loading"` on both server and client.
- **Refresh races**: the refresh promise must be single-flight; the refresh request itself goes
  through raw `fetch`, never `apiClient` (no recursion).
- **Overlay loop**: the session-terminated overlay must not call `POST /auth/logout` (that would
  401 again); it uses `clearSession()`.
- **`X-Organization-Id`**: the API ignores this header (tenant scoping uses the JWT and, for
  sysadmins, the `organizationId` query). Leave it as is in this step.
- **Cookie scope**: `refresh_token` has `path=/api/auth`; `VITE_API_URL` must keep the `/api`
  prefix. In production UI and API must be same-site (or the cookie policy revisited — out of scope).
