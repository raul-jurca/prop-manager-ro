# Step 4 — Realtime, notifications and audit in the UI

Date: 2026-11-29 · Status: planned · Owner: step-4 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

With `VITE_USE_MOCKS=false` the UI keeps a Socket.io connection to the NestJS gateway at `/ws`
for the whole authenticated session and reacts to server pushes, and the notifications and audit
screens read and write through `src/services/*` + `src/hooks/queries/*`:

- **Realtime:** connect after login with the access token, reconnect when the token is refreshed
  (or rotated by another tab), disconnect on logout / session loss. Handle `session:terminated`
  (own session only → `emitSessionTerminated()` → existing overlay), `notification:new`,
  `listing:status-changed` (invalidate listing / approval / OTA queries), `session:updated`
  (`/system/sessions`), `org:user-count-changed` (user-limit UI) and `ota:sync-state`
  (`/manager/ota`).
- **Notifications:** `NotificationsBell` and `/notifications` list, mark read, mark all read,
  delete, delete all read, load more, filter — on `/api/notifications`.
- **Audit:** `/admin/audit-log` (ORG_ADMIN + SYSADMIN) and `/system/audit` (SYSADMIN, today a
  placeholder) list `/api/audit` with server-side filters and pagination.
- **API gaps closed** so the above works end to end: the session-override path emits
  `session:terminated`, terminated sessions cannot open sockets, `session:updated` is emitted at
  all, notifications carry a link payload and support the page's filters / bulk delete, audit rows
  carry the actor and organization names, the listing transition endpoint is audited.
- **Missing api e2e:** realtime (`test/realtime.e2e-spec.ts`) and password reset
  (`test/password-reset.e2e-spec.ts`).

With `VITE_USE_MOCKS` unset / `"true"` (demo mode) no socket is opened and every touched screen
works on in-memory mock data (see decision 9 for the one deliberate demo change: bell and page
share one mock feed).

Out of scope (later steps): bookings / messages (`owner.messages`, `owner.calendar`), file
uploads, `/system/logs`, `/system/activity`, `/loguri` placeholders, the OTA e2e and reports e2e,
browser push / service workers, client→server socket messages (heartbeat).

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI): `cd ui && npm run lint && npm test && npm run build`;
  `cd api && npm run lint:ci && npm test && npm run build`. All must pass.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then `gh pr merge --squash --delete-branch` only when green. Never
  force-push `main`, never merge red, never commit secrets (`.env` files stay uncommitted).
- **Mock mode** must keep working on every touched screen (no socket, no network).
- Code style: existing conventions (double quotes, Prettier, NestJS module layout, `@/` imports in
  the UI, no `any`, no relative `../../` imports in the UI). **i18n:** every new user-visible string
  gets a key in **both** `ui/src/locales/en.json` and `ro.json`; never `t(key, "fallback")`.
- Components never call services directly — always through `src/hooks/queries/*` hooks. Query
  errors render inline (`components/shared/query-error-state.tsx`); mutation errors toast
  (`ApiError.message`, a specific key for known codes, else `errors.generic`).
- Keep `ui/CLAUDE.md` / `api/CLAUDE.md` / `README.md` in sync with what the task changes
  (api/CLAUDE.md §3 NOTIFICATIONS / AUDIT tables and §8 realtime table are the contract).
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis
  (`cd api && npm run db:up`); run the specs the task adds/touches locally. Known flake: a full
  e2e run can 401 intermittently (single-session policy) — re-run the single spec before treating
  it as a regression. Each e2e spec uses its own org subdomain / email suffix (pattern in
  `test/auth.e2e-spec.ts:8-90`).
- UI tests: vitest, node env. Real-mode pattern = `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS:
  false }))` + dynamic import + stubbed `fetch` (`src/services/auth.service.test.ts`, helpers in
  `src/test/memory-storage.ts`: `stubLocalStorage`, `jsonResponse`); mock-mode pattern in
  `*.mock.test.ts` (e.g. `src/services/approvals.service.mock.test.ts`).

## Current state (verified on `main` @ 0702d48)

### API (`api/`)

- **Gateway** — `src/modules/realtime/realtime.gateway.ts:24` `@WebSocketGateway({ path: "/ws",
  cors: { origin: true, credentials: true } })`; `handleConnection` (`:42-58`) authenticates with
  `WsJwtGuard.authenticate` and joins `user:{sub}` and `org:{organization_id}`; on failure emits
  `error {message:"UNAUTHENTICATED"}` and `disconnect(true)`. No other rooms.
- **WsJwtGuard** — `ws-jwt.guard.ts:33-55` only verifies the JWT signature + `type === "access"`;
  it does **not** check that the session `sid` is still active (HTTP does:
  `auth/strategies/jwt-access.strategy.ts:21-27` → `401 SESSION_TERMINATED`). A terminated
  session's still-valid access token (15 min) can therefore open / keep a socket.
- **RealtimeService** — `realtime.service.ts`: `emitToUser`, `emitToOrg`, `emitSessionTerminated
  (userId, {sessionId, reason: "OVERRIDDEN"|"ADMIN"|"LOGOUT"})`, `emitNotificationNew`,
  `emitListingStatusChanged(orgId, {listingId, from, to, reason?})`, `emitSessionUpdated(scope,
  session)`, `emitUserCountChanged(orgId, {organizationId, currentUserCount, maxUsers})`,
  `emitOtaSyncState(orgId, otaSync)`. No-ops until the server is bound.
- **Emit call sites** — `listings/state-machine/listing-state-machine.service.ts:126`
  (status-changed), `sessions/sessions.service.ts:49,65` (terminated, reason ADMIN),
  `users/users.service.ts:100,138,155,216,263` (user-count-changed), `ota/ota-sync.processor.ts:23,
  34,42` (sync-state), `notifications/notifications.service.ts:44` (notification:new on every
  `create`). **Missing:** `auth.service.ts:71-101` `confirmOverride` deactivates the previous
  sessions without emitting `session:terminated` (`OVERRIDDEN`) — the displaced tab only finds out
  on its next HTTP 401; `confirmPasswordReset` (`:229-257`) and `logout` (`:170-182`) emit nothing;
  `emitSessionUpdated` is never called anywhere. `AuthModule` (`auth/auth.module.ts`) does not
  import `RealtimeModule`.
- **Notifications** — `notifications.controller.ts`: `GET /notifications?unread=1&page&limit`
  (`{ data: Notification[], meta: { total, page, limit } }`, newest first), `POST /:id/read`
  (200, the row), `POST /read-all` (204), `DELETE /:id` (204). Raw Prisma row shape (`id,
  organization_id, user_id, type, title, body, payload, readAt, created_at, updated_at`;
  `NotificationType` = `LISTING_RETURNED | LISTING_APPROVED | LISTING_PUBLISHED | USER_INVITED |
  USER_REMOVED | SESSION_TERMINATED | ORG_LIMIT_REACHED | GENERIC`, `prisma/schema.prisma:116-125,
  534-550`). No unread count besides `?unread=1` totals, no read-only / type filter, no bulk delete.
  Producers: listing state machine `notify()` (`listing-state-machine.service.ts:211-…`, **no
  payload** — the UI cannot link to the listing) and `SessionsService.notifyUser`
  (`sessions.service.ts:69-80`, GENERIC "Security notice").
- **Audit** — `audit.controller.ts`: `GET /audit?page&limit&entity&actor&from&to&organizationId`
  (SYSADMIN all / `?organizationId`; ORG_ADMIN forced to own org — `audit.service.ts:47-52`),
  `GET /audit/:id` (`{ data }`). Rows are raw `AuditLog` (`actor_id`, `organization_id`, `action`,
  `entity`, `entityId`, `before`, `after`, `ipAddress`, `userAgent`, `created_at`) — **no actor
  name / role and no organization name**, no `action` or actor-role filter. Rows are written by
  `common/interceptors/audit.interceptor.ts` for every `@Audit({ action, entity })` handler;
  actions in use: `listing.create|update|approve|return|suspend|publish`, `property.create|update`,
  `user.invite|update|role-change|toggle-status|remove|restore|resend-invite`,
  `organization.create|update|replace|delete`, `branding.update`, `ota.connect|disconnect|resync`,
  `session.terminate|terminateAll|notify`, `file.commit`, `notification.mark_read|
  mark_all_read|delete`, `auth.password_reset_requested|password_reset_confirmed`. The listing
  **transition** endpoint (`listings.controller.ts:70`, submit / resubmit) has **no** `@Audit`.
- **e2e** — `test/` has `app, approvals, audit, auth, branding, files, listings, notifications,
  organizations, ota-publish, properties, sessions, users`; **no** realtime and **no** password
  reset spec. `socket.io-client` is not an api devDependency. Mail in dev/test is suppressed and
  logged (`src/mail/mail.service.ts:43-48`) → a test can `jest.spyOn(app.get(MailService),
  "sendPasswordReset")` to capture the reset URL / token.

### UI (`ui/`)

- **No socket client:** `socket.io-client` is not in `ui/package.json`; nothing listens to server
  pushes. Freshness today = query invalidation after own mutations + `/system/sessions` 30 s poll
  (`hooks/queries/use-sessions.ts:9-19`).
- **Auth plumbing (step 1):** token in localStorage `auth-token` (`lib/auth-token.ts:36-37`
  `setAuthToken` / `clearAuthToken`, no change notification); `lib/api-client.ts` single-flight
  refresh (`postRefresh` `:73`, `failRefresh` `:110`, exported `refreshAccessToken` `:152`) which
  calls `setAuthToken` on success and `emitSessionTerminated()` / `emitUnauthenticated()` on
  failure; `lib/session-events.ts` in-memory channels; `lib/auth-context.tsx` (`status`
  `loading|authenticated|unauthenticated|error`, `resetLocal` `:104`, `onSessionTerminated
  (markSignedOut)` `:179`); overlay `components/auth/session-terminated-overlay.tsx`; providers
  mounted in `components/layout/app-shell.tsx:113-123` (`AuthProvider` → `ShellSwitch`, `Toaster`,
  `DemoConfigPanel`, `SessionTerminatedOverlay`). The UI does not know its own session id; the
  access JWT payload carries `sid` (`api/src/modules/auth/auth.types.ts` `AccessTokenPayload`).
- **Query keys to invalidate** — `["listings", …]` (`use-listings.ts:18-22`), `["approvals", …]`
  (`use-approvals.ts:4-20`), `["ota", …]` (`use-ota.ts:5-35`), `["sessions", …]`
  (`use-sessions.ts:4-31`), `["organizations", …]` incl. `orgKeys.limits(id)` =
  `["organizations","limits",id]` (`use-organizations.ts:5-40`), `["users", …]`.
- **NotificationsBell** — `components/layout/notifications-bell.tsx`: local `useState` seeded from
  `SEEDS_BY_ROLE` (`:36-77`, i18n keys `notifications.feed.{role}.{n}` / `notifications.time.*`);
  mark one / mark all only in memory; rendered by `components/layout/topbar.tsx:24`.
- **/notifications** — `routes/notifications.tsx`: `INITIAL` (`:82`, 10 rows) + `MORE_POOL`
  (`:158`, 10 rows) with UI categories `approval|return|listing|system|booking|message`, i18n keys
  `notificationsPage.items.{n|m}.title|description`, read/type filters, mark read, mark all read,
  delete, delete all read, load more — all local state.
- **/admin/audit-log** — `routes/admin.audit-log.tsx`: hard-coded `ENTRIES` (`:69-274`, 20 rows,
  UI-only `ActionType` `:33-45`), client-side role / action / date filters, expandable details.
- **/system/audit** — `routes/system.audit.tsx`: `SystemPlaceholder`.
- No `notifications.service.ts`, `audit.service.ts`, `use-notifications.ts`, `use-audit.ts`,
  `types/notification.types.ts`, `types/audit.types.ts`.

## Design decisions

1. **One socket per authenticated tab, owned by a provider.** `src/components/realtime/
   realtime-provider.tsx` (`RealtimeProvider`) is mounted inside `AuthProvider` in `AppShell`
   (sibling of `ShellSwitch`, wrapping nothing). It is a no-op when `USE_MOCKS` or when
   `status !== "authenticated"`. The socket logic itself lives in a framework-free class
   `src/lib/realtime/realtime-connection.ts` (testable with a fake `io`), the event → effect
   mapping in a pure `src/lib/realtime/realtime-events.ts`.
2. **URL / options.** Socket origin = `new URL(BASE_URL).origin` where `BASE_URL` is the existing
   `VITE_API_URL` (`http://localhost:7003/api` → `http://localhost:7003`); export a `wsOrigin()`
   helper from `api-client.ts` (or a tiny `lib/api-base.ts`) instead of duplicating the env read.
   `io(origin, { path: "/ws", transports: ["websocket"], withCredentials: true, autoConnect:
   false, auth: (cb) => cb({ token: getAuthToken() }) })` — the function form makes every
   (re)connect use the **current** token.
3. **Token lifecycle.** `lib/auth-token.ts` gains `onAuthTokenChange(cb)` (in-process channel fired
   by `setAuthToken` / `clearAuthToken`, plus the `storage` event for the `auth-token` key so a
   rotation in another tab is seen) and `readTokenClaims(token)` (base64url-decode the JWT payload,
   no verification; returns `{ sub, sid, role, organization_id } | null`). Connection rules:
   token set & different → `disconnect()` + `connect()` (re-handshake with the new token); token
   cleared → `disconnect()`; provider unmount / status leaves `authenticated` → `disconnect()` and
   drop listeners. When the server drops the socket (`disconnect` reason `"io server disconnect"`
   — an expired access token or a terminated session at handshake) the connection calls
   `refreshAccessToken()` **once per stale token**; a new token reconnects through the change
   channel, `null` means the api-client already raised `emitUnauthenticated` /
   `emitSessionTerminated`. Transport-level drops use socket.io's built-in reconnection.
4. **Own session only.** `session:terminated` is sent to the whole `user:{id}` room (an override
   displaces session A while the new session B of the same user is connected), so the handler
   compares `payload.sessionId` with `readTokenClaims(getAuthToken()).sid` and acts only on a match:
   `clearAuthToken()` + `emitSessionTerminated()` (exactly what `api-client.ts` does on a `401
   SESSION_TERMINATED`; the overlay and `markSignedOut` already listen). `reason: "LOGOUT"` is
   ignored (the tab that logged out already cleared itself).
5. **Event → effect table** (`realtime-events.ts`, all through the `QueryClient`):
   | Event | Effect |
   | --- | --- |
   | `notification:new` | invalidate `["notifications"]`; call the optional `onNotification(row)` callback (the provider toasts `row.title`) |
   | `listing:status-changed` | invalidate `["listings"]`, `["approvals"]`; also `["ota"]` when `to` or `from` is `LIVE` |
   | `session:updated` | invalidate `["sessions"]` |
   | `org:user-count-changed` | `setQueryData(orgKeys.limits(organizationId), old => old && { ...old, currentUserCount, maxUsers })`, then invalidate `["organizations"]` and `["users"]` |
   | `ota:sync-state` | invalidate `["ota"]` |
   | `session:terminated` | decision 4 |
   Unknown events / malformed payloads are ignored (type guards, no throw).
6. **API: sessions and sockets** (task 4.1). `WsJwtGuard.authenticate` additionally requires an
   active `UserSession` for `payload.sid` (`PrismaService` is `@Global`, so no AuthModule import →
   no module cycle) and rejects otherwise. The gateway also joins `session:{sid}` and, for
   `SYSTEM_ADMINISTRATOR`, the `system` room. `RealtimeService` gains `emitToSystem(event, payload)`
   and `disconnectSession(sid)` (`server.in("session:"+sid).disconnectSockets(true)`);
   `emitSessionTerminated` keeps its signature and then disconnects that session's sockets.
   `reason` gains `"PASSWORD_RESET"`. `emitSessionUpdated` gains a `system` scope; payload
   `{ sessionId, userId, organizationId, isActive }` (the UI only invalidates). Emitted from:
   `AuthService.issueSession` callers (login, override → `isActive: true`), `confirmOverride`
   (each displaced session → `session:terminated` OVERRIDDEN + `session:updated` inactive),
   `logout` (`session:terminated` LOGOUT for the own sid, `session:updated` inactive),
   `confirmPasswordReset` (each active session → `session:terminated` PASSWORD_RESET),
   `SessionsService.terminate / terminateAllForUser` (add `session:updated`). Emits happen **after**
   the transaction commits (collect the active session ids before deactivating). `AuthModule`
   imports `RealtimeModule` (RealtimeModule only imports `JwtModule` — no cycle).
7. **API: notifications** (task 4.2). `GET /notifications` gains `read=1` (read only; `unread=1`
   and `read=1` together → 400 `VALIDATION_ERROR`), `type=` (comma-separated `NotificationType`
   list, validated) and `meta.unread` (unread count for the user regardless of filters — the bell
   needs one request). New `DELETE /notifications/read` (204, deletes the caller's read rows,
   `@Audit notification.delete_read`; declared **before** `DELETE /:id`). The listing state machine
   passes `payload: { listingId, status }` on every notification it creates; `notifyUser` passes
   `payload: { kind: "security" }`. Shape stays raw Prisma rows (no envelope change besides
   `meta.unread`).
8. **API: audit** (task 4.2). `GET /audit` and `GET /audit/:id` rows gain `actor: { id, name,
   email, role } | null` and `organization: { id, name } | null` (Prisma `include` with `select`,
   no other change to the row). New filters: `action` (exact string) and `role` (`Role` value, or
   `SYSTEM` = `actor_id IS NULL`). `listings.controller.ts` transition handler gets
   `@Audit({ action: "listing.transition", entity: "Listing" })`.
9. **Mock notifications = one shared feed.** `src/data/mock-notifications.ts` seeds one in-memory
   list from today's page rows (`INITIAL` + `MORE_POOL`, 20 rows) with `title` / `body` holding the
   existing i18n keys and `payload: { i18nKeys: true, href, category }`, `created_at` computed
   relative to "now" from today's time keys (min5 → 5 min ago, …, month1 → 30 days ago). The bell
   shows the newest 5 of the same feed (its per-role `SEEDS_BY_ROLE` and the now unused
   `notifications.feed.*` keys are removed). This is the only deliberate demo-mode change of the
   step: the bell no longer differs per role.
10. **Notification display helpers** — `src/lib/notification-display.ts`: `notificationCategory(n)`
    (`LISTING_APPROVED|LISTING_PUBLISHED → "approval"`, `LISTING_RETURNED → "return"`,
    `USER_INVITED|USER_REMOVED|ORG_LIMIT_REACHED|SESSION_TERMINATED|GENERIC → "system"`; mock rows
    use `payload.category`), `notificationText(n, t)` (`payload.i18nKeys` → `t(title)` /
    `t(body)`, else raw strings), `notificationHref(n, role)` (`payload.href`, else `payload.listingId`
    → AGENT `/listings/$id/edit`, PUBLISHING_MANAGER / ORG_ADMIN `/manager/listings/$id/review`,
    OWNER `/owner/listings/$id/preview`; else none), time via `formatTimeAgo` (`lib/time-ago.ts`).
    Page type filter maps the UI category to the API `type=` list (decision 7).
11. **Audit view model.** UI type `AuditLogEntry` = API row + `actor` + `organization` + two
    mock-only optional fields `summary?: string` and `entityLabel?: string` (the API never sends
    them). `src/lib/audit-display.ts`: `AUDIT_ACTIONS` (every API action string from "Current state"
    + `listing.transition` + mock-only `auth.login`, `ota.sync_error`), `auditActionLabel(action,
    t)` (`t("audit.actions." + action.replace(/[.-]/g, "_"))`, raw action if the key is missing via
    `i18n.exists`), `auditTone(action)` (red for `ota.sync_error`, orange for `listing.return`,
    outline otherwise), `auditSummary(entry, t)` (`summary` ?? generated `t("audit.summary",
    { actor, action, resource })`), `auditResource(entry)` (`entityLabel` ?? `${entity} ${entityId}`),
    `auditDetails(entry)` (flatten `before` / `after` / `ipAddress` / `userAgent` into label → string
    pairs). Mock rows: today's 20 `ENTRIES` mapped to API action strings (LISTING_SUBMITTED →
    `listing.transition`, LISTING_APPROVED → `listing.approve`, LISTING_RETURNED → `listing.return`,
    LISTING_PUBLISHED → `listing.publish`, PROPERTY_ADDED → `property.create`, USER_ROLE_CHANGED →
    `user.role-change`, USER_ACTIVATED / USER_DEACTIVATED → `user.toggle-status`, OTA_SYNC_ERROR →
    `ota.sync_error`, LOGIN → `auth.login`), keeping their description as `summary`, resource as
    `entityLabel` and `details` as `after`. Filtering, date range and pagination are server-side in
    real mode and re-implemented by the mock service on the seed.
12. **One audit view for two routes.** `src/components/audit/audit-log-view.tsx` (filters card +
    paginated table + expandable details) is rendered by `/admin/audit-log` and `/system/audit`
    (the latter adds an organization filter fed by `useOrganizations()` and drops the placeholder).

## Tasks (strictly sequential)

### Task 4.1 — API: realtime contract completion (session events, socket auth) + realtime and password-reset e2e

- **Branch:** `task/step4-api-realtime`
- **Depends on:** nothing in this step (steps 1–3 merged).
- **Scope (api/ only + docs):**
  - `src/modules/realtime/ws-jwt.guard.ts` — after verifying the JWT, `prisma.userSession.findFirst
    ({ where: { id: payload.sid, isActive: true, terminatedAt: null } })`; none → `WsException
    ("SESSION_TERMINATED")` (decision 6). Spec: active session passes, inactive / missing rejects.
  - `realtime.gateway.ts` — join `session:{sid}`; join `system` when `role ===
    "SYSTEM_ADMINISTRATOR"`; on rejection emit `error { message }` with the guard's message
    (`UNAUTHENTICATED` | `SESSION_TERMINATED`) before `disconnect(true)`. Spec updated.
  - `realtime.service.ts` — `emitToSystem`, `disconnectSession(sid)`, `emitSessionTerminated`
    disconnects the session's sockets after emitting, reason union + `"PASSWORD_RESET"`,
    `emitSessionUpdated` scope `{ system: true }` → `system` room; export a
    `SessionUpdatedPayload` type `{ sessionId; userId; organizationId: string | null; isActive }`.
    Spec updated.
  - `src/modules/auth/auth.module.ts` imports `RealtimeModule`; `auth.service.ts`:
    `confirmOverride` collects the user's active session ids before deactivating and, after the
    transaction, emits `session:terminated` (`OVERRIDDEN`) + `session:updated` (inactive) per
    displaced session and `session:updated` (active) for the new one; `login` emits
    `session:updated` (active) for the new session; `logout` emits `session:terminated` (`LOGOUT`)
    + `session:updated` (inactive); `confirmPasswordReset` emits `session:terminated`
    (`PASSWORD_RESET`) + `session:updated` per deactivated session. `issueSession` must expose the
    created session id to its callers (return it alongside the token internally; the HTTP response
    stays `{ token }`).
  - `src/modules/sessions/sessions.service.ts` — `terminate` / `terminateAllForUser` also emit
    `session:updated` (inactive) to the system room.
  - Unit tests: `auth.service.spec.ts` (override emits OVERRIDDEN for each previous session id and
    nothing when the tx throws; logout emits LOGOUT; password reset emits PASSWORD_RESET for each
    active session), `sessions.service.spec.ts` (session:updated), realtime specs above.
  - `package.json` devDependency `socket.io-client` (same major/minor as `socket.io`, `^4.8.x`).
  - New `test/realtime.e2e-spec.ts` (`app.listen(0)`, connect with `io(\`http://127.0.0.1:${port}\`,
    { path: "/ws", transports: ["websocket"], auth: { token } })`, helper that awaits an event with
    a timeout): (a) no token → server disconnect; (b) valid token connects; (c) after
    `POST /api/auth/logout` the same access token is refused at handshake; (d) login A, login B
    → 409 → confirm override: socket A receives `session:terminated { sessionId: A.sid, reason:
    "OVERRIDDEN" }` and is disconnected; (e) SYSADMIN socket receives `session:updated` on that
    override; (f) SYSADMIN `POST /api/sessions/user/:userId/notify` (204) → the target
    user's socket receives `notification:new` with the row; (g) ORG_ADMIN invite → org members'
    sockets receive `org:user-count-changed` with the new count; (h) a listing transition →
    `listing:status-changed` to the org room (reuse the seed / fixtures pattern of
    `test/approvals.e2e-spec.ts`; skip (h) only if it needs a full listing fixture that would
    double the spec — then note it in the PR).
  - New `test/password-reset.e2e-spec.ts`: `jest.spyOn(app.get(MailService),
    "sendPasswordReset")` captures the URL; unknown email → 204 and no mail; known email → mail
    with a token; weak password → 400 `VALIDATION_ERROR`; valid confirm → 204, old refresh cookie →
    401 `SESSION_TERMINATED`, old access token → 401 `SESSION_TERMINATED`, login with the new
    password works and with the old one is 401; reusing the token → 401; a socket connected before
    the reset receives `session:terminated { reason: "PASSWORD_RESET" }`.
  - Docs: `api/CLAUDE.md` §8 (rooms `session:{sid}` / `system`, the extra reason, the real
    `session:updated` payload + triggers, handshake rejects terminated sessions), §5 single-session
    policy (override pushes `session:terminated`), §12 e2e list.
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass; `npm run test:e2e
  -- realtime password-reset auth sessions` pass locally; no HTTP response shape changed.

### Task 4.2 — API: notifications filters / bulk delete / link payload, audit actor + filters

- **Branch:** `task/step4-api-notifications-audit`
- **Depends on:** 4.1 (only for a clean base; no code dependency).
- **Scope (api/ only + docs):**
  - `notifications/dto/notifications-query.dto.ts` — `read?: "1"`, `type?: string` (comma list,
    each `IsIn(Object.values(NotificationType))` via a `Transform` to `string[]`), custom validation
    that `unread` and `read` are not both `"1"`. Spec.
  - `notifications.repository.ts` — filters `readAt: null` / `{ not: null }` and `type: { in }`;
    `countUnread(userId)`; `removeRead(userId)` (`deleteMany` where `readAt != null`, returns count).
    Spec.
  - `notifications.service.ts` — `NotificationsPage.meta.unread`; `removeRead`.
    `notifications.controller.ts` — `DELETE /notifications/read` (204, `@Audit({ action:
    "notification.delete_read", entity: "Notification" })`) declared before `DELETE /:id`. Specs.
  - `listings/state-machine/listing-state-machine.service.ts` `notify()` — pass `payload: {
    listingId: listing.id, status: to }`; `sessions/sessions.service.ts` `notifyUser` — `payload:
    { kind: "security" }`. Specs assert the payload.
  - `audit/audit.repository.ts` — `include: { actor: { select: { id, name, email, role } },
    organization: { select: { id, name } } }` on `findMany` / `findById`; `buildAuditWhere`
    handles `action` and `role` (`SYSTEM` → `actor_id: null`, else `actor: { role }`). Exported
    row type `AuditLogRow`. `dto/audit-query.dto.ts` — `action?: string`, `role?:
    Role | "SYSTEM"` (`IsIn`). `audit.service.ts` / controller types follow. Specs (where builder
    cases, dto validation).
  - `listings/listings.controller.ts` transition handler — `@Audit({ action: "listing.transition",
    entity: "Listing" })`.
  - e2e: extend `test/notifications.e2e-spec.ts` (`read=1`, `type=LISTING_RETURNED,GENERIC`,
    `meta.unread`, `unread=1&read=1` → 400, `DELETE /read` removes only read rows of the caller,
    `DELETE /read` does not touch another user's rows) and `test/audit.e2e-spec.ts` (rows carry
    `actor.name` / `organization.name`, `action=` and `role=` filters, `role=SYSTEM`).
  - Docs: `api/CLAUDE.md` §3 NOTIFICATIONS (new params, `meta.unread`, `DELETE /read`, payload
    conventions) and AUDIT (row shape with `actor` / `organization`, new filters, action list).
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass; `npm run test:e2e
  -- notifications audit listings approvals` pass locally; existing clients unaffected (only
  additive fields / params).

### Task 4.3 — UI: socket.io client, token-aware connection, realtime event handling

- **Branch:** `task/step4-ui-realtime`
- **Depends on:** 4.1 (handshake rejects terminated sessions, `session:updated`, override push).
- **Scope (ui/ only + docs):**
  - `npm i socket.io-client@^4.8.1` in `ui/` (lockfile committed).
  - `src/lib/auth-token.ts` — `onAuthTokenChange`, `readTokenClaims` (decision 3). Tests in
    `src/lib/auth-token.test.ts` (set / clear fire the channel once; `storage` event for the key
    fires it; claims decode a real-shaped JWT, return null on garbage).
  - `src/lib/api-client.ts` — export `wsOrigin()` (decision 2); test in `api-client.test.ts`.
  - `src/types/realtime.types.ts` — payload types for the six events (mirror api/CLAUDE.md §8 after
    4.1, incl. `PASSWORD_RESET` and `SessionUpdatedPayload`).
  - `src/lib/realtime/realtime-events.ts` — `handleRealtimeEvent(event, payload, ctx)` with
    `ctx = { queryClient, getOwnSessionId, onSessionTerminated, onNotification? }` implementing the
    decision-5 table + decision 4. Tests `realtime-events.test.ts`: each event invalidates exactly
    the listed prefixes (spy on `invalidateQueries`), `org:user-count-changed` patches the cached
    limits object, own-sid `session:terminated` calls `onSessionTerminated` once, other sid / LOGOUT
    / malformed payload do nothing.
  - `src/lib/realtime/realtime-connection.ts` — `class RealtimeConnection` (`start()`, `stop()`),
    constructor takes an `io` factory (so tests inject a fake emitter), the origin, `getToken`,
    `refresh` (= `refreshAccessToken`) and the event handler; subscribes to `onAuthTokenChange`;
    implements decision 3 (reconnect on new token, disconnect on clear, one refresh attempt per
    stale token on `"io server disconnect"`). Tests `realtime-connection.test.ts` with a fake socket:
    start connects once with the current token in `auth`; token change → disconnect + connect;
    clear → disconnect, no reconnect; server disconnect → `refresh` called once, new token →
    reconnect, `null` → stays disconnected; `stop()` removes all listeners and unsubscribes.
  - `src/components/realtime/realtime-provider.tsx` — mounts / tears down a `RealtimeConnection`
    when `!USE_MOCKS && status === "authenticated"` (from `useAuthSession()`), wires
    `onSessionTerminated` to `clearAuthToken(); emitSessionTerminated();` and `onNotification` to
    `toast(row.title)` (sonner). Mount it in `components/layout/app-shell.tsx` inside
    `AuthProvider`.
  - `hooks/queries/use-sessions.ts` — keep the 30 s poll as a fallback (documented), no change
    otherwise.
  - Docs: `ui/CLAUDE.md` new "Realtime" subsection (§5 or §8: provider, connection rules, event
    table, mock mode = no socket), §1 tech stack (`socket.io-client`), §5 session events
    (`onAuthTokenChange`); `api/CLAUDE.md` §8 "Frontend handler" column now points at the real
    files.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; SSR build does not
  touch `window` at import time; mock mode opens no socket (assert in a provider-level or
  connection-factory test, or by `USE_MOCKS` early return covered in a test). Manual check against
  the real API (Postgres + Redis + `npm run start:dev`): log in as an AGENT in two browsers, confirm
  the override in the second → the first shows the "session terminated" overlay within ~1 s
  without any click; a PUBLISHING_MANAGER approving a listing makes the AGENT's listings table
  update without reload.

### Task 4.4 — UI: notifications service + hooks, NotificationsBell and /notifications on the API

- **Branch:** `task/step4-ui-notifications`
- **Depends on:** 4.2 (filters, `meta.unread`, `DELETE /read`, link payload) and 4.3 (realtime
  invalidation of `["notifications"]` + toast).
- **Scope (ui/ only + docs):**
  - `src/types/notification.types.ts` — `NotificationType` union, `AppNotification` (raw wire row),
    `NotificationsQuery { page?; limit?; unread?; read?; types? }`, `NotificationsPage { data;
    meta: { total; page; limit; unread } }`, `NotificationCategory = "approval" | "return" |
    "listing" | "system" | "booking" | "message"`.
  - `src/data/mock-notifications.ts` — decision 9 seed (`buildMockNotifications(now)`).
  - `src/lib/notification-display.ts` — decision 10. Category table: `LISTING_APPROVED|
    LISTING_PUBLISHED → approval`, `LISTING_RETURNED → return`, `USER_INVITED|USER_REMOVED|
    ORG_LIMIT_REACHED|SESSION_TERMINATED|GENERIC → system`; `listing`, `booking`, `message` occur
    only in mock rows (via `payload.category`) until bookings / messages exist. `categoryToTypes(category)` for the page
    filter (`listing|booking|message` → no API types ⇒ the real-mode filter button is hidden).
    Tests `notification-display.test.ts`.
  - `src/services/notifications.service.ts` — `list(query)` (`GET /notifications?…`), `markRead`,
    `markAllRead`, `remove`, `removeRead`; mock branch on a module-level store from
    `buildMockNotifications` (filters, pagination 10 per page, `meta.unread`, mutations persist;
    `resetMockNotifications()` test hook). Tests `notifications.service.test.ts` (real: URLs,
    query strings, methods) and `notifications.service.mock.test.ts`.
  - `src/hooks/queries/use-notifications.ts` — `notificationKeys = { all: ["notifications"],
    preview: ["notifications","preview"], list: (q) => ["notifications","list",q] }`;
    `useNotificationsPreview()` (limit 5; returns rows + `meta.unread`), `useNotificationsList
    (filters)` (`useInfiniteQuery`, `getNextPageParam` from `meta`), `useMarkNotificationRead`,
    `useMarkAllNotificationsRead`, `useDeleteNotification`, `useDeleteReadNotifications` — each
    invalidates `["notifications"]` on settle.
  - `components/layout/notifications-bell.tsx` — reads `useNotificationsPreview`; badge from
    `meta.unread`; click marks read and navigates to `notificationHref`; "mark all read" mutation;
    loading / empty / error states (inline small text). Drop `SEEDS_BY_ROLE`.
  - `routes/notifications.tsx` — `useNotificationsList({ readFilter, typeFilter })`; header counts
    from `meta` (`unread`, `total`); mark read / delete / mark all read / delete all read through
    the hooks with the existing toasts; "load more" = `fetchNextPage`, hidden when no next page;
    `QueryErrorState` on error; drop `INITIAL` / `MORE_POOL`.
  - i18n: remove now-unused keys (`notifications.feed.*`, the bell-only time keys if unused); add
    any new keys in both locales (empty state, error toast).
  - Docs: `ui/CLAUDE.md` §6 services table, §8 hooks table, §7 layout (bell), route notes for
    `/notifications`, decision 9 note on the demo feed.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no `@/data/*` import
  in the bell or the page; mock mode: bell shows 5 newest, unread badge, mark / delete / load more
  work and persist across navigation. Manual real-mode check: PM returns a listing → the AGENT's
  bell badge increments live with a toast, clicking opens `/listings/$id/edit` and marks it read;
  "delete all read" removes only read rows.

### Task 4.5 — UI: audit service + hooks, /admin/audit-log and /system/audit; step-4 docs pass and end-to-end verification

- **Branch:** `task/step4-ui-audit`
- **Depends on:** 4.2 (actor / organization on rows, `action` / `role` filters,
  `listing.transition`), 4.3–4.4 (for the end-to-end verification).
- **Scope (ui/ + docs):**
  - `src/types/audit.types.ts` — `AuditLogEntry` (decision 11), `AuditQuery { page?; limit?;
    action?; role?; from?; to?; organizationId? }`, `AuditPage { data; meta: { total; page; limit } }`.
  - `src/data/mock-audit.ts` — the 20 rows of `admin.audit-log.tsx` converted per decision 11
    (stable ids `log-1…log-20`, original timestamps, `organization` = the mock org).
  - `src/lib/audit-display.ts` — decision 11 helpers. Tests `audit-display.test.ts` (labels with
    and without a translation key, tone, summary fallback, resource fallback, details flattening of
    nested `before` / `after`).
  - `src/services/audit.service.ts` — `list(query)` (`GET /audit?…`, `to` sent as end of day ISO),
    `getById(id)` (`GET /audit/:id` → `data`); mock branch filters / paginates `mock-audit` (role
    `SYSTEM` = `actor === null`). Tests `audit.service.test.ts` (query string incl. `role=SYSTEM`,
    `organizationId`) and `audit.service.mock.test.ts` (filters + pagination).
  - `src/hooks/queries/use-audit.ts` — `auditKeys = { all: ["audit"], list: (q) => ["audit","list",
    q] }`, `useAuditLog(query)` with `placeholderData: keepPreviousData`.
  - `src/components/audit/audit-log-view.tsx` — decision 12: filters (role incl. SYSTEM, action
    from `AUDIT_ACTIONS`, from / to date pickers, optional organization select when
    `showOrganizationFilter`), "x of total" from `meta.total`, table with expandable details
    (summary, details, IP / user agent, id), prev / next pagination (page size 20), skeleton /
    `QueryErrorState` / empty state. Filter changes reset to page 1.
  - `routes/admin.audit-log.tsx` → renders `<AuditLogView />` (drop `ENTRIES`, `ActionType`).
    `routes/system.audit.tsx` → title + `<AuditLogView showOrganizationFilter />` (drop the
    placeholder).
  - i18n: `audit.actions.<api_action>` labels for every `AUDIT_ACTIONS` entry, `audit.summary`,
    `audit.organization`, `audit.allOrganizations`, pagination labels — both locales; remove the
    old `audit.actions.LISTING_SUBMITTED…LOGIN` keys.
  - **Docs pass for the whole step:** `ui/CLAUDE.md` (routes `/admin/audit-log`, `/system/audit`,
    services / hooks tables, realtime + notifications sections consistent with what shipped),
    `api/CLAUDE.md` (§3, §8 final), `README.md` (realtime requires the API on 7003 with `/ws`;
    mock mode has no socket). Record remaining known gaps (bookings / messages, logs / activity
    placeholders, OTA + reports e2e) in the PR notes.
  - **End-to-end verification against the real API** (`cd api && npm run db:up && npm run db:seed
    && npm run start:dev`; `cd ui` with `VITE_USE_MOCKS=false npm run dev`), Chrome DevTools MCP
    if available: (1) override overlay pushed live; (2) PM return → AGENT bell + toast + link;
    (3) ORG_ADMIN invite in one tab → `/org/users` limit bar updates in another tab of the same org;
    (4) SYSADMIN `/system/sessions` updates on a login without waiting for the poll; (5) approve /
    publish → audit rows appear on `/admin/audit-log` (ORG_ADMIN sees own org only) and
    `/system/audit` (SYSADMIN, org filter works, `role=SYSTEM` filter); (6) demo mode
    (`VITE_USE_MOCKS` unset) — bell, `/notifications`, `/admin/audit-log`, `/system/audit` work
    without network and no `/ws` request is made. Fix small defects in this PR; anything larger is
    listed in the PR notes.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` (ui) and `npm run lint:ci`,
  `npm test` (api) pass; no `@/data/*` import in the two audit routes or the view; the
  verification checklist above is reported in the PR body with pass / fail per item.
