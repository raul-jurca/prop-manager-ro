# Step 3 — Organizations, users, branding, sessions and dashboards on services

Date: 2026-11-29 · Status: planned · Owner: step-3 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

With `VITE_USE_MOCKS=false` every organization / user / branding / session screen and the four
role dashboards read and write through `src/services/*` + `src/hooks/queries/*` against the NestJS
API, and with `VITE_USE_MOCKS` unset/`"true"` (demo mode) they behave as today:

- **User limits** come from the API (`SystemOrganization.maxUsers` / `currentUserCount` via
  `GET /api/organizations/:id`); the invite button is gated on `canAddUser`; `403
  USER_LIMIT_REACHED` (invite, reactivate, restore) and `403 LOCKED_FIELD` (ORG_ADMIN org edits)
  are surfaced as specific, translated messages.
- **Branding** before login comes from the public `GET /api/branding/by-slug/:slug`; after login
  from `GET /api/branding/:orgId`; saves go through `PATCH /api/branding/:orgId`.
- **Org admin** (`/org/details`, `/org/users`, add-user modal), **system admin**
  (`/admin/users`, `/admin/organizations`, `/admin/settings/branding`, `/system/sessions`,
  `/system/organizations` save path) and **dashboards** (owner, agent, publishing manager,
  ORG_ADMIN "super-user") have no `@/data/*` imports left (except the demo-only panel).
- Freshness on the real path comes from **query invalidation**, not browser events
  (`users-list-change`, `org-limits-change`, `branding-update` listeners are removed).
- `demo-config-panel` renders and works **only in mock mode**.

Out of scope (later steps): socket.io client (`user:count-changed`, `session:*` push — we refetch /
poll instead), file uploads (logo / login image / avatar upload through `/api/files` — in real mode
only URL entry is offered), notifications/audit UI, bookings/messages, `owner.calendar`,
`system.users` placeholder, the remaining mock-importing routes not named above.

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI): `cd ui && npm run lint && npm test && npm run build`;
  `cd api && npm run lint:ci && npm test` (plus `npm run build`). All must pass.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then `gh pr merge --squash --delete-branch` only when green. Never
  force-push `main`, never merge red, never commit secrets (`.env` files stay uncommitted).
- **Mock mode** must behave as before on every touched screen: mock service branches
  return/mutate `src/data/*` exactly like today's inline code did (same seeded rows, same toasts,
  same counters).
- Code style: existing conventions (double quotes, Prettier, NestJS module layout, `@/` imports in
  the UI, no `any`, no relative `../../` imports in the UI). **i18n:** every new user-visible string
  gets a key in **both** `ui/src/locales/en.json` and `ro.json`; never `t(key, "fallback")`.
- Components never call services directly — always through `src/hooks/queries/*` hooks (the only
  exception is `demo-config-panel`, which is mock-only and may call `src/data/*` helpers + the
  query client). Query errors render inline (`components/shared/query-error-state.tsx`); mutation
  errors toast (`ApiError.message`, a specific key for known codes, else `errors.generic`).
- Keep `ui/CLAUDE.md` / `api/CLAUDE.md` / `README.md` in sync with what the task changes.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis
  (`cd api && npm run db:up`); run the specs the task adds/touches locally. Known flake: a full
  e2e run can 401 intermittently (single-session policy) — re-run the single spec before treating
  it as a regression.
- UI tests: vitest, node env. Real-mode pattern = `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS:
  false }))` + dynamic import + stubbed `fetch` (`src/services/auth.service.test.ts`, helpers in
  `src/test/memory-storage.ts`: `stubLocalStorage`, `jsonResponse`); mock-mode pattern in
  `*.mock.test.ts` (e.g. `src/services/approvals.service.mock.test.ts`).

## Current state (verified on `main` @ f186bd1)

### API (`api/`)

- **Organizations** — `src/modules/organizations/organizations.controller.ts`: `GET /organizations`
  (SYSTEM_ADMINISTRATOR; raw `SystemOrganization[]`, envelope only with `?page`), `GET /:id`
  (SYSADMIN + ORG_ADMIN own org), `POST` (SYSADMIN), `PATCH /:id` (SYSADMIN + ORG_ADMIN),
  `PUT /:id` (SYSADMIN, true upsert — `organizations.repository.ts:179-204`), `DELETE /:id` (204).
  Wire shape `organizations.types.ts:26-54` equals the UI `SystemOrganization`
  (`ui/src/data/mock-system-organizations.ts:17-46`). ORG_ADMIN locked fields
  `organizations.locked-fields.ts:2-17`; violation → `403 { code: "LOCKED_FIELD", message, fields }`
  (`organizations.service.ts:32-49`). `CreateOrganizationDto` (`dto/create-organization.dto.ts`)
  accepts the derived fields `currentUserCount|totalUsers|totalOwners|superUser` but **not** `id`,
  `createdAt`, and `BrandingInputDto` has **no** `organizationId`; `main.ts:20-24` runs
  `ValidationPipe({ whitelist, forbidNonWhitelisted })` ⇒ sending a whole `SystemOrganization`
  to `PUT`/`POST` is a **400** today.
- **Users** — `src/modules/users/users.controller.ts`: all `@Roles(ORG_ADMIN)` (RolesGuard lets
  SYSTEM_ADMINISTRATOR through, `common/guards/roles.guard.ts:22-24`): `GET /users?organizationId=`
  (sysadmin may omit = all users), `GET /:id`, `POST /invite {name,email,role,organization_id}`,
  `PATCH /:id/role {role}`, `POST /:id/toggle-status` (ACTIVE↔INACTIVE), `DELETE /:id` (soft
  delete → REMOVED, 200 with the user). Wire shape `users.mapper.ts:4-20` (`UserResponseDto`) =
  UI `User` (`ui/src/data/mockData.ts:26-44`). Invite and reactivate run the limit check in a
  transaction and throw `403 { code: "USER_LIMIT_REACHED", maxUsers, currentCount }`
  (`users.repository.ts:44-92`, `:99-140`); duplicate email → `409 CONFLICT`
  (`users.service.ts:67-73`). **Bug:** `users.repository.ts:143-160` `remove()` decrements
  `currentUserCount` unconditionally, so removing an `INACTIVE` user (already decremented on
  deactivation) double-decrements. There is **no** endpoint to edit a user's name/phone/MFA,
  resend an invitation, or restore a removed user.
- **Branding** — `src/modules/branding/branding.controller.ts`: `GET /branding/:orgId` (all roles,
  own org unless sysadmin), **`PATCH`** `/branding/:orgId` (SYSADMIN + ORG_ADMIN;
  `UpdateBrandingDto` = slug, organizationName, logoUrl, logoAltText, loginImageUrl, loginImageAlt,
  tagline, primaryColor `#RRGGBB`, faviconUrl — URLs must be real URLs, **no `organizationId`**),
  `@Public() GET /branding/by-slug/:slug` (unknown slug → `DEFAULT_BRANDING`,
  `branding.types.ts:41-52`). Slug taken by another org → `409 CONFLICT`.
- **Sessions** — `src/modules/sessions/sessions.controller.ts`: `GET /sessions`,
  `GET /sessions/concurrent` (SYSADMIN), `DELETE /sessions/:sessionId` (row-level: own or sysadmin),
  `DELETE /sessions/user/:userId`, `POST /sessions/user/:userId/notify` (SYSADMIN). Shapes in
  `sessions.types.ts` mirror `ui/src/types/session.types.ts` exactly.
- **Reports** — `GET /reports/revenue|occupancy?organizationId&from&to` (OWNER owner-scoped,
  ORG_ADMIN, SYSADMIN) → `{ total, currency, series }` / `{ averagePct, series }`, org-level only
  (no per-property breakdown).
- **Listings** — `GET /listings` returns `ListingResponse[]` (`listings/listing.mapper.ts:3-12`;
  repository `findAll` `listings.repository.ts:43-48`, no includes): no agent or owner names.
  `/users` is ORG_ADMIN-only, so the publishing-manager dashboard cannot resolve agent/owner names.
- **Auth** — `GET /auth/me` → `{ user, organization: { id, name, cui, city, subdomain, plan, status }
  | null }` (`auth.service.ts:187-205`); `POST /auth/reset-password {email}` is public.
- **Seed** (`prisma/seed.ts:14-35`) — org "Demo Rentals SRL", subdomain + branding slug `demo`, plan
  Basic (maxUsers 100), users `sysadmin@ admin@ manager@ agent@ owner@demo.ro`.
- e2e: `test/users.e2e-spec.ts` (list scoping, invite, limit, role, toggle, remove),
  `test/organizations.e2e-spec.ts`, `test/branding.e2e-spec.ts`, `test/sessions.e2e-spec.ts`,
  `test/listings.e2e-spec.ts` exist.

### UI (`ui/`)

- `src/lib/api-client.ts:39-54` — attaches `X-Organization-Id` from `localStorage["demo-org-id"]`
  (the API never reads this header; tenant scoping is `?organizationId=`), `ApiError(status,
  message, { code, body })` (`:9-23`).
- **Services already present** (mock + real branches): `users.service.ts` (getAll, getById, invite,
  updateRole, deactivate = toggle-status; **no** remove/restore/resend/update), 
  `organizations.service.ts` (getAll, getById, create, update, `upsert` = **PUT with the whole
  object** ⇒ 400 in real mode, delete), `branding.service.ts` (getByOrgId, `update` = **PUT with
  `organizationId`** ⇒ 404/400 in real mode; no getBySlug), `sessions.service.ts` (complete),
  `reports.service.ts` (ignores the `range` argument in real mode), `properties.service.ts`.
- **Hooks already present**: `hooks/queries/use-users.ts` (`userKeys`, useUsers, useUser,
  useInviteUser, useUpdateUserRole, useDeactivateUser — invalidate `["users"]` only),
  `use-organizations.ts` (`orgKeys`, useOrganizations, useOrganization, useCreate/Update/Upsert/
  DeleteOrganization), `use-branding.ts` (`brandingKeys.byOrg`, useBranding, useUpdateBranding),
  `use-sessions.ts` (useSessions, useConcurrentSessions, useTerminateSession,
  useTerminateAllSessions, useNotifyUser), `use-reports.ts`, `use-properties.ts`
  (useCreateProperty), `use-listings.ts`, `use-approvals.ts` (step 2), `use-auth.ts`
  (useResetPassword).
- `src/hooks/use-organization-limits.ts:22-77` — finds the mock `SystemOrganization` **by name**
  from `getSystemOrganizations()`, re-derives on the `org-limits-change` window event; returns
  `{ organizationId, organizationName, maxUsers, currentUserCount, remainingSlots, usagePercent,
  isAtLimit, isNearLimit, canAddUser, limitStatus }`. Used by `routes/org.users.tsx:57` and
  `components/org/add-user-modal.tsx:120`.
- `src/hooks/use-tenant-branding.ts:34-64` — host slug (`lib/tenant-host.ts`) →
  `BRANDING_BY_SLUG`, else `MOCK_BRANDING[currentUser.organization_id ?? demo-org-id]`, else
  `DEFAULT_BRANDING`; listens to `demo-org-id-change`, `storage`, `branding-update`. Also exports
  `setDemoOrgId/getDemoOrgId` (used by `demo-config-panel.tsx:8`). Only consumer:
  `components/auth/auth-layout.tsx:6,33` (login / reset-password screens).
- `src/data/mock-branding.ts:56-90` — `BRANDING_UPDATE_EVENT`, `saveBranding` (localStorage +
  event). `src/data/mock-system-organizations.ts:287-324` — `ORG_LIMITS_UPDATE_EVENT`,
  `setOrgMaxUsers`, `setOrgCurrentUserCount`, `increment/decrementOrgUserCount`.
  `src/data/mockData.ts:368-397` — `USERS_UPDATE_EVENT`, `addUserToMock`, `removeUserFromMock`,
  `updateUserInMock`. Mock auth orgs are `org-1` / `org-2` (`mockData.ts:75-92`); the matching
  system orgs are `sysorg-1` / `sysorg-2` (same names).
- Routes / components (all import `@/data/*` directly):
  - `routes/org.users.tsx` — list via `useUsers(orgId)` but revoke/remove/undo call
    `removeUserFromMock` / `updateUserInMock` + `increment/decrementOrgUserCount` (`:102-125`);
    "resend" is a toast only (`:98-100`); `USERS_UPDATE_EVENT` listener (`:65-70`); add button
    gated by `limits.canAddUser` (`:127-175`).
  - `components/org/add-user-modal.tsx` (680 lines) — duplicate-email check against `MOCK_USERS`
    (`:~250-290`), fake 1.2 s submit, `addUserToMock` / `updateUserInMock` +
    `incrementOrgUserCount`; edit mode edits name/phone/MFA/avatar/role.
  - `routes/org.details.tsx` — draft of the auth `Organization` (name, **cui editable**, city,
    plan read-only), save mutates `organizations` array (`:36-40`); fake 250 ms loading;
    renders `OrgBrandingSection`.
  - `components/org/org-branding-section.tsx` — already on `useBranding/useUpdateBranding` but
    imports `DEFAULT_BRANDING` from mocks and uploads produce `blob:` URLs.
  - `routes/admin.settings.branding.tsx` — SYSADMIN; org tabs from mock `organizations`, draft
    from `MOCK_BRANDING`, save = `saveBranding` (`:~85`).
  - `routes/admin.users.tsx` (647 lines) — SYSADMIN; local `useState` list seeded from mock
    `users` (`:93-106`), invite by email only, edit (name/role/org), toggle, delete, reset password
    are all local state + toasts.
  - `routes/admin.organizations.tsx` (734 lines) — SYSADMIN; hard-coded `INITIAL_ORGS` with its own
    `OrgRow` model (statuses `TRIAL`, billing `CURRENT`), counts from mock users/properties/
    listings, local add/edit dialog, status toggle, impersonation (`startImpersonation`).
  - `routes/system.organizations.tsx` — already on `useOrganizations` but saves through
    `useUpsertOrganization` (`:134,151`) ⇒ broken in real mode (see API above).
  - `routes/system.sessions.tsx` (778 lines) — `useState(buildMockSessions())`, a 30 s random
    "real-time simulation" (`:120-167`), KPI constants `TOTAL_ACTIVE_SESSIONS` /
    `USERS_ONLINE_NOW`, terminate/terminate-all/notify are local state + toasts (`:229-240`).
  - `components/properties/add-property-dialog.tsx:110-131` — calls `addProperty` from mock data.
    Used by `routes/owner.properties.tsx:261` and `components/dashboards/owner-dashboard.tsx:81`.
  - `components/shared/demo-config-panel.tsx` — always mounted (`components/layout/app-shell.tsx:119`);
    demo org switcher (`setDemoOrgId`), user-limit presets (`setOrgCurrentUserCount("sysorg-1", …)`),
    "simulate session terminated".
  - Dashboards (`components/dashboards/*`, chosen in `routes/index.tsx:73-76`):
    `owner-dashboard.tsx` (hard-coded occupancy/revenue maps `:33-58`, KPI literals "3",
    "12.450 RON"), `agent-dashboard.tsx` (mock listings filtered by agent, `CHECKLIST_PROGRESS`
    map, counts hard-coded `:~100`, "send" mutates local state), `publishing-manager-dashboard.tsx`
    (968 lines; queue/ready/live/suspended from mock `listings`, **mutates `listing.status` in
    place** `:185-266`, agent/owner names via mock `users`, KPI counters local state),
    `super-user-dashboard.tsx` (ORG_ADMIN; org/users/properties/listings from mock arrays,
    revenue literal "12.840 RON").

## Design decisions

1. **API additions (task 3.1) are the minimum the screens need**, all `@Roles(ORG_ADMIN)` (sysadmin
   passes the guard), same org-scoping rules as the existing user endpoints (other org ⇒ 404),
   audited with `@Audit`:
   - `PATCH /users/:id` — `UpdateUserDto { name?: string (1..200), phone?: string | null,
     mfaMethod?: "email" | "phone" }` → `UserResponseDto`. `name` is split with the existing
     `splitName`, `avatarInitials` recomputed with `buildInitials`. Email, role, status and org are
     **not** editable here (role keeps `PATCH /:id/role`).
   - `POST /users/:id/resend-invite` (200, `{ ok: true }`) — only for `INVITED` users (else 409
     `CONFLICT`); deletes the user's unused `PasswordResetToken`s, creates a fresh one (7-day TTL,
     same code path as `invite`, extract a private helper) and calls `mail.sendInvite`.
   - `POST /users/:id/restore` (200, `UserResponseDto`) — only for `REMOVED` users (else 409);
     transaction: limit check (403 `USER_LIMIT_REACHED`, identical body) → status `ACTIVE` →
     `currentUserCount + 1`; emits `user:count-changed` like toggle/remove.
   - **Fix** `UsersRepository.remove`: decrement `currentUserCount` only when the user's previous
     status was `ACTIVE` or `INVITED` (an `INACTIVE` user was already decremented). Pass the
     previous status in from the service.
   - `GET /listings` items gain `assigned_agent_name: string` and `owner_name: string`
     (`findAll` includes `assignedAgent { firstName, lastName }` and `property { owner { firstName,
     lastName } }`; mapper `toListingListItem` reusing `toPersonName`). `ListingResponse` for
     every other endpoint is unchanged. This gives the publishing-manager and owner/agent dashboards
     names without opening `/users` to more roles.
2. **Error codes are parsed in one place.** New `ui/src/lib/api-errors.ts`:
   `apiErrorCode(err): string | undefined`, `userLimitError(err): { maxUsers: number;
   currentCount: number } | null` (403 + `code === "USER_LIMIT_REACHED"`, numbers read from
   `ApiError.body`), `lockedFieldsError(err): string[] | null` (403 + `LOCKED_FIELD`, `body.fields`),
   `isConflict(err)` (409). Screens map them to i18n keys:
   `errors.userLimitReached` ("… limit of {{max}} users reached"), `errors.lockedFields`
   ("These fields can only be changed by a system administrator: {{fields}}"),
   `errors.emailTaken`, `errors.slugTaken` (keys may reuse existing `orgAdmin.addUser.emailDuplicate`
   where the copy already exists).
3. **Mock services mimic the API rules** so demo mode exercises the same UI paths:
   `usersService` mock `invite` / `deactivate` (reactivate) / `restore` run the limit check
   against the matching mock system org and throw `new ApiError(403, …, { code:
   "USER_LIMIT_REACHED", body: { maxUsers, currentCount } })`; invite with an existing email throws
   `ApiError(409, …, { code: "CONFLICT" })`; invite/restore/reactivate increment and
   deactivate/remove decrement the system-org counter (same rule as the fixed API). Mock auth org
   ids (`org-1`) map to system orgs (`sysorg-1`) **by name** through a new helper
   `findSystemOrgForOrgId(orgId)` in `src/data/mock-system-organizations.ts` (exact-id match first,
   then name match via `getOrganization`). The `*_UPDATE_EVENT` constants and their
   `window.dispatchEvent` calls are deleted once nothing listens (task 3.3/3.4 — whichever removes
   the last listener).
4. **User limits = a query.** `organizationsService.getLimitsSource(orgId)` → the
   `SystemOrganization` (real: `GET /organizations/:id`; mock: `findSystemOrgForOrgId`). Pure
   `deriveOrganizationLimits(org: SystemOrganization | null, fallbackName: string):
   OrganizationLimits` in `src/lib/organization-limits.ts` (moved from the hook; same output
   shape and thresholds: near ≥ 90 %, at limit `current >= max`, missing org ⇒ `canAddUser:
   false`). `hooks/use-organization-limits.ts` becomes `useQuery(orgKeys.limits(orgId))` + derive,
   returning the same `OrganizationLimits` plus `isLoading` (the add button is disabled while
   loading). Query keys all start with `"organizations"` (`orgKeys.limits = (id) =>
   ["organizations", "limits", id]`) so one `invalidateQueries({ queryKey: ["organizations"] })`
   refreshes limits. Every user mutation hook (invite, toggle, remove, restore) invalidates
   `["users"]` **and** `["organizations"]`; on a `USER_LIMIT_REACHED` error the hooks also
   invalidate `["organizations"]` (the counter may be stale).
5. **Organization saves send only what the API accepts.** `src/lib/organization-payload.ts`:
   `toOrganizationPayload(org: SystemOrganization)` drops `id`, `createdAt`, `totalUsers`,
   `totalOwners`, `superUser`, `currentUserCount` and `branding.organizationId`.
   `organizationsService.save(org, isNew)` → real: `POST /organizations` (new) or
   `PUT /organizations/:id` (existing) with that payload; mock: today's `upsert` behaviour.
   `useSaveOrganization()` replaces `useUpsertOrganization` (delete the old hook/method once
   unused). Suspend/activate uses `useUpdateOrganization` (`PATCH { status }`).
   ORG_ADMIN self-edit (`/org/details`) uses `useUpdateOrganization` with a patch of **only the
   changed editable fields** (`toOrgAdminPatch(draft, original)`: name, address, city, county,
   contactEmail, contactPhone, website) — locked fields are rendered read-only; a `LOCKED_FIELD`
   error is still surfaced (decision 2). On success it invalidates `["organizations"]` and calls
   `refreshSession()` from `useAuthSession()` so the shell shows the new name (real mode; mock
   mode mirrors name/city into the `organizations` array of `mockData.ts` inside the service).
6. **Branding.** `brandingService.update(orgId, data)` → real `PATCH /branding/:orgId` with
   `toBrandingPatch(data)` (drops `organizationId`); mock unchanged (`saveBranding`, minus the
   event). New `brandingService.getBySlug(slug)` → real public `GET /branding/by-slug/:slug`;
   mock `BRANDING_BY_SLUG[slug] ?? DEFAULT_BRANDING`. Hooks: `brandingKeys = { byOrg: (id) =>
   ["branding", "org", id], bySlug: (slug) => ["branding", "slug", slug] }`; `useBrandingBySlug`;
   `useUpdateBranding` invalidates `["branding"]`. `useTenantBranding()` keeps its signature and
   resolution order (host slug → logged-in user's org → demo org id (mock only) → default) but reads
   through these queries (`placeholderData: DEFAULT_BRANDING`, so the login screen never blanks);
   the `branding-update` and `storage` listeners go away; the `demo-org-id-change` listener stays
   but is only registered when `USE_MOCKS`. `setDemoOrgId/getDemoOrgId` move to `src/lib/demo-org.ts`
   (re-exported from the hook file only if needed to avoid churn — prefer updating the 1 import).
   In real mode the logo / login-image **file upload buttons are hidden** (URL entry only — the
   API rejects `blob:` URLs; uploads arrive with the files step); a 409 on slug shows
   `errors.slugTaken`. `admin.settings.branding` lists orgs from `useOrganizations()` and edits
   via `useBranding(activeOrgId)` / `useUpdateBranding`.
7. **Users screens.**
   - `/org/users`: revoke invitation = `useRemoveUser` (DELETE), remove = `useRemoveUser`, undo =
     `useRestoreUser`, resend = `useResendInvite`, toggle = `useDeactivateUser`; toasts unchanged;
     `USER_LIMIT_REACHED` on reactivate/undo → `errors.userLimitReached`. Subtitle count uses
     `limits.currentUserCount`. Route `USERS_UPDATE_EVENT` listener removed.
   - Add-user modal: create = `useInviteUser` with `{ name: "First Last", email, role,
     organization_id }`; the client-side duplicate check is removed — a 409 sets the email field
     error (`orgAdmin.addUser.emailDuplicate`); `USER_LIMIT_REACHED` closes nothing, shows the limit
     error and refreshes limits. The fake 1.2 s delay goes (mock services already `delay`). Edit =
     `useUpdateUser` (name/phone/MFA) + `useUpdateUserRole` when the role changed; email is
     read-only in edit mode; avatar upload stays a local preview in mock mode and is hidden in real
     mode (no `avatarUrl` write path yet).
   - `/admin/users` (SYSADMIN): list = `useUsers()` (no org ⇒ all users), org names/filter from
     `useOrganizations()`; invite = `useInviteUser` (name = email local part, as today); edit =
     `useUpdateUser` (name) + `useUpdateUserRole`; the organization select becomes read-only in
     edit (moving users between orgs is not supported); toggle = `useDeactivateUser`; delete =
     `useRemoveUser`; reset password = `useResetPassword` (`POST /auth/reset-password`). `REMOVED`
     users are hidden from this table (as today's local delete did). Loading / error states.
8. **Organizations screens.** `/system/organizations` switches to `useSaveOrganization` (decision
   5) — no UI change. `/admin/organizations` keeps its table, filters and impersonation but its
   rows become `SystemOrganization` from `useOrganizations()` (statuses `ACTIVE|SUSPENDED|PENDING`,
   billing `UP_TO_DATE|OVERDUE|SUSPENDED`; badges/filters/i18n adjusted); the local `OrgRow` dialog
   is replaced by the shared `components/system/organization-form-drawer.tsx` (same `onSave`
   contract as the system page, saved through `useSaveOrganization`); toggle = `useUpdateOrganization
   ({ status })`; the "properties" / "live listings" count cells (no API source) are replaced by
   `totalUsers` and `totalOwners` from the wire shape.
9. **Sessions.** `/system/sessions` reads `useSessions()` with `refetchInterval: 30_000` (real and
   mock). The random simulation moves into the **mock** `sessionsService.getAll` as a pure
   `simulateSessionTick(list, rng)` (`src/lib/session-simulation.ts`, unit-tested with a seeded
   rng) applied on every call after the first, so demo mode still "breathes". The page detects
   newly appeared suspicious sessions by diffing ids against the previous data (a `useRef`) and
   shows today's toast — works in both modes. KPIs are computed from data (`sessions.length`,
   distinct `userId`s, concurrent groups) instead of `TOTAL_ACTIVE_SESSIONS` / `USERS_ONLINE_NOW`
   (delete the constants). Actions via `useTerminateSession`, `useTerminateAllSessions`,
   `useNotifyUser`; the terminate button is disabled for `isCurrentSession`. "Last updated" =
   `dataUpdatedAt` formatted with `lib/time-ago.ts`. "Reviewed" flags stay local UI state.
10. **Dashboards** (no new API beyond decision 1):
    - Owner: properties = `useProperties(orgId)` (API is owner-scoped; mock filters `owner_id`),
      listing status per property from `useListings(orgId)`, KPIs from data; revenue & occupancy
      KPIs from `useRevenueReport` / `useOccupancyReport` for the current month
      (`reportsService` now sends `from`/`to`); per-property revenue/occupancy cells show today's
      demo maps in mock mode and "—" in real mode (no per-property report). Add-property dialog via
      `useCreateProperty` (toast on error; the 1.2 s success animation stays).
    - Agent: rows = `useListings(orgId)` filtered by `assigned_agent_id === currentUser.id` +
      `useProperties(orgId)` for name/city; checklist % from `useQueries` over
      `listingKeys.checklist(id)` for `IN_PROGRESS|RETURNED_TO_AGENT` rows (done/total × 100;
      mock checklist service already exists); counts derived from rows; "send" =
      `useSubmitListingForApproval` (422 → toast like the editor); edit/view buttons link to
      `/listings/$id/edit`.
    - Publishing manager: queue = `useApprovalQueue()`; ready/live/suspended/archived from
      `useListings(orgId)`; names from `assigned_agent_name` / `owner_name` (decision 1; mock
      service enriches from mock users) and property from `useProperties`; approve/return/suspend/
      publish through `use-approvals` hooks (reason minimums from `lib/listing-review.ts`);
      "reactivate" (SUSPENDED) = approve then publish (`SUSPENDED → APPROVED → LIVE`, the only legal
      path); price override stays a local toast; the API does not return a suspension reason, so
      the local `suspensionInfo` map keeps only suspensions done in this session (date falls back
      to `updated_at`); "approved today"/"published" counters derived from
      `updated_at` (today) and statuses instead of local counters; weekly stats stay demo literals
      in mock mode and are hidden in real mode.
    - ORG_ADMIN ("super-user"): org from `useOrganization(orgId)`, users `useUsers(orgId)`
      (non-REMOVED), properties/listings from the hooks, revenue from `useRevenueReport`; the
      single-row organizations table uses the same data.
11. **Demo panel + API client.** `DemoConfigPanel` returns `null` unless `USE_MOCKS`; its user-limit
    presets call `setOrgCurrentUserCount` and then `queryClient.invalidateQueries({ queryKey:
    ["organizations"] })`; the demo org switch invalidates `["branding"]`. `api-client.ts` stops
    sending `X-Organization-Id` (dead header; real mode must not depend on demo state).
12. **No realtime client in this step.** Freshness = invalidation after mutations, sessions
    polling (30 s), and `refetchOnWindowFocus` (TanStack default). socket.io-client
    (`user:count-changed`, `session:*`) is a later step.

## Tasks (strictly sequential)

### Task 3.1 — API: user edit / resend-invite / restore, remove-count fix, listing names for dashboards

- **Branch:** `task/step3-api-users-listings`
- **Depends on:** nothing in this step (steps 1–2 merged).
- **Scope (api/ only + docs):**
  - `src/modules/users/dto/update-user.dto.ts` (new; class-validator, `name` 1..200 trimmed,
    `phone` string | null, `mfaMethod` `IsIn(["email","phone"])`) + spec.
  - `users.controller.ts` — `PATCH /users/:id`, `POST /users/:id/resend-invite` (`@HttpCode(200)`),
    `POST /users/:id/restore` (`@HttpCode(200)`); `@Roles(ORG_ADMIN)`, `@CheckAbilities` (update),
    `@Audit` (`user.update`, `user.resend-invite`, `user.restore`). Route order: declare
    `:id/resend-invite` and `:id/restore` before any conflicting param route.
  - `users.service.ts` — `update`, `resendInvite` (INVITED only, 409 otherwise; extract the
    token-creation + mail part of `invite` into a private helper), `restore` (REMOVED only, 409
    otherwise; emits `user:count-changed`), `remove` passes the previous status to the repository.
  - `users.repository.ts` — `updateProfile`, `replaceInviteToken(userId, hash, expiresAt)`
    (delete unused tokens + create, in a transaction), `restore` (limit check identical to
    `toggleStatus`, then ACTIVE + increment), `remove(userId, orgId, previousStatus)` decrements
    only for `ACTIVE|INVITED`.
  - `src/modules/listings/listings.repository.ts` `findAll` includes agent and owner names;
    `listing.mapper.ts` — `ListingListItem = ListingResponse & { assigned_agent_name: string;
    owner_name: string }`, `toListingListItem(row)`; `listings.service.ts` / controller `GET
    /listings` return type `ListingListItem[]`.
  - Tests (unit): `users.service.spec.ts` (update splits name + recomputes initials; other-org ⇒
    404; resendInvite on ACTIVE ⇒ 409, on INVITED replaces token + sends mail; restore on ACTIVE ⇒
    409, at limit ⇒ 403 USER_LIMIT_REACHED, success emits count-changed), `users.repository.spec.ts`
    (remove of INACTIVE does **not** decrement; of ACTIVE/INVITED does; restore increments),
    `users.controller.spec.ts` routing for the new handlers, `listing.mapper.spec.ts`
    (`toListingListItem` names, trimmed).
  - e2e (local, Postgres + Redis): extend `test/users.e2e-spec.ts` — PATCH name/phone/mfa; resend
    on INVITED 200 / on ACTIVE 409; remove an INACTIVE user leaves `currentUserCount` unchanged;
    restore a REMOVED user increments it and is 403 `USER_LIMIT_REACHED` when the org is full.
    Extend `test/listings.e2e-spec.ts` — `GET /api/listings` items carry `assigned_agent_name` and
    `owner_name`.
  - Docs: `api/CLAUDE.md` §3 USERS (three endpoints, remove-count rule), LISTINGS (list item
    shape), §6 user-limit enforcement (restore re-checks the limit; remove of INACTIVE does not
    decrement).
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass;
  `npm run test:e2e -- users listings` pass locally; existing e2e for organizations/branding/
  sessions untouched and green.

### Task 3.2 — UI: services, query hooks and error helpers for orgs / users / branding / limits

- **Branch:** `task/step3-ui-services`
- **Depends on:** 3.1 (new endpoints and the listing list shape).
- **Scope (ui/ only, additive — no route or component changes):**
  - `src/types/user.types.ts` — `UpdateUserDto { name?; phone?; mfaMethod? }`.
    `src/types/listing.types.ts` — `Listing` gains optional `assigned_agent_name?: string;
    owner_name?: string` (list items).
  - `src/lib/api-errors.ts` (decision 2), `src/lib/organization-limits.ts`
    (`OrganizationLimits` type + `deriveOrganizationLimits`, decision 4),
    `src/lib/organization-payload.ts` (`toOrganizationPayload`, `toOrgAdminPatch`, decision 5),
    `src/lib/branding-payload.ts` (`toBrandingPatch`) — or one `payloads.ts` if smaller.
  - `src/data/mock-system-organizations.ts` — `findSystemOrgForOrgId(orgId)` (decision 3).
  - `src/services/users.service.ts` — `update(id, dto)` (PATCH `/users/:id`), `remove(id)` (DELETE),
    `restore(id)`, `resendInvite(id)`; mock branches per decision 3 (limit check, 409 duplicate,
    counter updates through `increment/decrementOrgUserCount` on the system org found by
    `findSystemOrgForOrgId`, status changes via `updateUserInMock` / `removeUserFromMock` for a
    revoked invitation — keep today's semantics: revoke deletes the INVITED row, remove marks
    REMOVED).
  - `src/services/organizations.service.ts` — `save(org, isNew)` (decision 5), `getLimitsSource(orgId)`,
    mock `getById` / `update` resolve mock auth org ids through `findSystemOrgForOrgId` and mirror
    `name`/`city` into `mockData.organizations`. Keep `upsert` until 3.4 removes its last caller.
  - `src/services/branding.service.ts` — real `update` = PATCH + `toBrandingPatch`; `getBySlug`.
  - `src/services/listings.service.ts` — mock `getAll` enriches `assigned_agent_name` /
    `owner_name` from mock users (real passes through).
  - `src/services/reports.service.ts` — real calls send `from` / `to` from the `range` argument.
  - Hooks: `use-users.ts` — `useUpdateUser`, `useRemoveUser`, `useRestoreUser`, `useResendInvite`;
    every user mutation invalidates `["users"]` + `["organizations"]` (also `onError` when
    `userLimitError(err)`). `use-organizations.ts` — `orgKeys.limits`, `useOrganizationLimitsQuery
    (orgId)`, `useSaveOrganization`. `use-branding.ts` — new key layout + `useBrandingBySlug`,
    `useUpdateBranding` invalidates `["branding"]`.
  - Tests: `src/lib/api-errors.test.ts`, `src/lib/organization-limits.test.ts` (healthy / near at
    90 % / full / missing org / max 0), `src/lib/organization-payload.test.ts` (no `id`,
    `createdAt`, derived fields or `branding.organizationId`; `toOrgAdminPatch` only changed
    editable keys, never locked ones), `src/services/users.service.test.ts` (real: URLs/methods/
    bodies for the 4 new methods; a 403 body is exposed via `userLimitError`),
    `src/services/users.service.mock.test.ts` (invite at limit throws USER_LIMIT_REACHED; duplicate
    email 409; remove of INACTIVE does not decrement), `src/services/organizations.service.test.ts`
    (real `save(new)` POSTs, `save(existing)` PUTs the stripped payload),
    `src/services/branding.service.test.ts` (real PATCH without `organizationId`; `getBySlug` hits
    the public path), `reports.service.test.ts` (query string has `from`/`to`).
  - Docs: `ui/CLAUDE.md` §6 services table, §8 query-hooks table, new lib files.
- **Acceptance criteria:** no route/component file changed; `npm run lint`, `npm test`,
  `npm run build` pass; mock mode unchanged (additive services).

### Task 3.3 — UI: org users, add-user modal, admin users, user limits, demo panel

- **Branch:** `task/step3-ui-users`
- **Depends on:** 3.2.
- **Scope:**
  - `src/hooks/use-organization-limits.ts` — rewrite on `useOrganizationLimitsQuery` +
    `deriveOrganizationLimits` (decision 4); remove the `org-limits-change` listener.
  - `src/routes/org.users.tsx` — decision 7; drop `@/data/*` imports and the `USERS_UPDATE_EVENT`
    listener; loading skeleton + inline error; add button disabled while limits load or
    `!canAddUser`, tooltip at limit unchanged; undo/reactivate limit errors toast
    `errors.userLimitReached`.
  - `src/components/org/add-user-modal.tsx` — decision 7 (create/edit through hooks, 409 → email
    field error, USER_LIMIT_REACHED → toast + limits refresh, avatar upload hidden in real mode).
  - `src/routes/admin.users.tsx` — decision 7 (hooks for list/orgs/invite/edit/toggle/delete/reset;
    `REMOVED` hidden; org select read-only when editing).
  - `src/components/shared/demo-config-panel.tsx` — decision 11 (render only when `USE_MOCKS`;
    invalidate `["organizations"]` after limit presets, `["branding"]` after org switch).
  - `src/lib/api-client.ts` — stop sending `X-Organization-Id` (update `api-client.test.ts` if it
    asserts headers).
  - `src/data/mockData.ts` / `mock-system-organizations.ts` — delete `USERS_UPDATE_EVENT`,
    `ORG_LIMITS_UPDATE_EVENT` and their dispatches once unused (`grep -rn` must be empty).
  - i18n (both locales): `errors.userLimitReached`, `errors.emailTaken` (if not reusing),
    resend/restore toasts if new copy is needed, admin-users edit hint for read-only org.
  - Tests: any pure helper added here (e.g. `sortUsersInvitedFirst`, admin user filter) gets a
    vitest spec; extend `organization-limits.test.ts` if the hook adds behaviour.
  - Docs: `ui/CLAUDE.md` §5 "User-limit system" (API source, query key, invalidation),
    "Browser events" table (remove the two events), demo panel = mock only.
- **Acceptance criteria:**
  - Mock mode: `/org/users` as ORG_ADMIN shows the same list, counter (287/300 "near" state for
    Vila Oana), demo-panel presets (300 / 285 / 150) update the bar and the add button **without**
    reload; inviting at 300/300 shows the limit error; revoke/remove/undo/toggle keep today's toasts
    and counters.
  - Real mode (`VITE_USE_MOCKS=false`, API + seed): `admin@demo.ro` invites a user ⇒ appears as
    INVITED, counter +1; resend toasts success; remove ⇒ REMOVED, counter −1; undo ⇒ ACTIVE;
    edit name persists after reload; set `maxUsers` to the current count
    (`PATCH /api/organizations/:id` as `sysadmin@demo.ro`) ⇒ invite button disabled with tooltip,
    a forced invite (e.g. second tab) shows `errors.userLimitReached`. `sysadmin@demo.ro` sees all
    users in `/admin/users` and can change a role / deactivate. Demo panel absent.
  - `grep -n "@/data/" src/routes/org.users.tsx src/routes/admin.users.tsx src/components/org/add-user-modal.tsx src/hooks/use-organization-limits.ts` returns nothing.
  - `npm run lint`, `npm test`, `npm run build` pass.

### Task 3.4 — UI: organization details, organizations admin and branding (incl. pre-login)

- **Branch:** `task/step3-ui-orgs-branding`
- **Depends on:** 3.2 (3.3 merged before it).
- **Scope:**
  - `src/routes/org.details.tsx` — decision 5: `useOrganization(organization.id)`; editable
    name/address/city/county/contactEmail/contactPhone/website (add the missing inputs with i18n
    labels), locked fields (cui, plan, subdomain, maxUsers) read-only; save = `useUpdateOrganization`
    with `toOrgAdminPatch`; `LOCKED_FIELD` → `errors.lockedFields`; `refreshSession()` after
    success; real loading/error states replace the fake timer.
  - `src/components/org/org-branding-section.tsx` and `src/routes/admin.settings.branding.tsx` —
    decision 6 (orgs from `useOrganizations()` for the sysadmin tabs; uploads hidden in real mode;
    409 → `errors.slugTaken`; validation error toasts API message).
  - `src/hooks/use-tenant-branding.ts` — decision 6 (queries; host slug → `useBrandingBySlug`;
    logged-in → `useBranding(orgId)`; mock demo org id; default placeholder); `src/lib/demo-org.ts`
    for `setDemoOrgId/getDemoOrgId` (update `demo-config-panel.tsx` import).
  - `src/data/mock-branding.ts` — drop `BRANDING_UPDATE_EVENT` + dispatch.
  - `src/routes/system.organizations.tsx` — `useSaveOrganization` for save/suspend (suspend via
    `useUpdateOrganization({ status: "SUSPENDED" })`); remove `useUpsertOrganization` /
    `organizationsService.upsert` (no callers left).
  - `src/routes/admin.organizations.tsx` — decision 8 (hooks, shared drawer, wire statuses,
    impersonation kept, `totalUsers` / `totalOwners` cells).
  - i18n: `errors.lockedFields`, `errors.slugTaken`, new org-details field labels, admin-orgs
    status/billing labels for `PENDING` / `UP_TO_DATE` / owners column (both locales).
  - Tests: `src/lib/tenant-branding.ts` pure resolver `resolveBrandingSource({ hostSlug, orgId,
    demoOrgId, useMocks })` → `{ kind: "slug" | "org" | "default", key }` extracted from the hook
    and unit-tested; admin-orgs row filter helper if extracted.
  - Docs: `ui/CLAUDE.md` §5 "Branding system" (API sources, pre-login slug, no events),
    "Organization data model" (ORG_ADMIN editable vs locked), §3 admin routes notes; `README.md`
    real-mode note: pre-login branding via `http://demo.localhost:8080` (seed slug `demo`).
- **Acceptance criteria:**
  - Mock mode: `vila-oana.localhost:8080/login` and the demo-panel org switch still re-brand the
    login screen immediately; saving branding in `/org/details` or `/admin/settings/branding`
    updates the login screen without reload; `/admin/organizations` lists the mock system orgs and
    impersonation still shows the banner.
  - Real mode: `demo.localhost:8080/login` shows the seeded "demo" branding before login (one
    `GET /api/branding/by-slug/demo`, no auth header needed); `admin@demo.ro` edits org name in
    `/org/details` ⇒ persists after reload and the shell shows the new name; a crafted PATCH with
    `cui` shows the locked-fields toast (verify via devtools or a unit test of the error mapping);
    branding colour/tagline save persists; `sysadmin@demo.ro` creates an org in
    `/system/organizations` (POST succeeds, no 400), suspends it, and edits branding of the demo
    org in `/admin/settings/branding`.
  - `grep -rn "BRANDING_UPDATE_EVENT\|useUpsertOrganization" src` and
    `grep -n "@/data/" src/routes/org.details.tsx src/routes/admin.organizations.tsx src/routes/admin.settings.branding.tsx src/components/org/org-branding-section.tsx src/hooks/use-tenant-branding.ts`
    return nothing (`DEFAULT_BRANDING` comes from the service/lib, not `@/data`).
  - `npm run lint`, `npm test`, `npm run build` pass.

### Task 3.5 — UI: system sessions, add-property dialog, owner and agent dashboards

- **Branch:** `task/step3-ui-sessions-owner-agent`
- **Depends on:** 3.2 (3.3, 3.4 merged before it).
- **Scope:**
  - `src/lib/session-simulation.ts` (+ test) and mock `sessionsService.getAll` (decision 9);
    `src/hooks/queries/use-sessions.ts` — `refetchInterval: 30_000` on `useSessions`.
  - `src/routes/system.sessions.tsx` — decision 9 (query data, computed KPIs, diff-based
    suspicious toast, mutations via hooks, current session not terminable, loading/error states);
    delete `TOTAL_ACTIVE_SESSIONS` / `USERS_ONLINE_NOW` from `src/data/mock-sessions.ts`.
  - `src/components/properties/add-property-dialog.tsx` — `useCreateProperty`; error toast; keep
    the success animation and reset.
  - `src/components/dashboards/owner-dashboard.tsx` and `agent-dashboard.tsx` — decision 10; pure
    row builders `buildOwnerRows(properties, listings, ownerId, demoStats?)` /
    `buildAgentRows(listings, properties, agentId, checklistById)` in
    `src/lib/dashboard-rows.ts` with vitest specs.
  - i18n for any new empty/error copy (both locales).
  - Docs: `ui/CLAUDE.md` dashboards/components sections, sessions route notes.
- **Acceptance criteria:**
  - Mock mode: `/system/sessions` shows the demo sessions, values change on the 30 s tick and a
    suspicious new session still toasts; terminate/terminate-all remove rows; owner and agent
    dashboards look as today (same rows, same demo revenue/occupancy, agent "send" moves an
    IN_PROGRESS listing to PENDING_APPROVAL which then appears in `/aprobari`).
  - Real mode: `sysadmin@demo.ro` sees real sessions (log in as `agent@demo.ro` in another browser
    ⇒ appears after ≤ 30 s or on focus); terminate the agent's session ⇒ that browser gets the
    session-terminated overlay on its next request; `owner@demo.ro` dashboard lists
    `seed-property-1` with its listing status and real revenue/occupancy KPIs (0 is fine);
    adding a property from the dashboard persists (`GET /api/properties`); `agent@demo.ro`
    dashboard lists the seed listings with checklist % and can submit `seed-listing-ready`.
  - `grep -n "@/data/" src/routes/system.sessions.tsx src/components/properties/add-property-dialog.tsx src/components/dashboards/owner-dashboard.tsx src/components/dashboards/agent-dashboard.tsx`
    returns nothing (type-only imports go through `@/types/*`).
  - `npm run lint`, `npm test`, `npm run build` pass.

### Task 3.6 — UI: publishing-manager and org-admin dashboards + docs pass and end-to-end verification

- **Branch:** `task/step3-ui-manager-admin-dashboards`
- **Depends on:** 3.1–3.5.
- **Scope:**
  - `src/components/dashboards/publishing-manager-dashboard.tsx` — decision 10 (approval queue +
    listings hooks, names from list items, approve/return/suspend/publish/reactivate via
    `use-approvals`, no in-place mutation, derived counters, demo-only weekly stats); pure section
    builder `buildManagerSections(listings, queue, today)` in `src/lib/dashboard-rows.ts` (+ tests:
    bucketing by status, "approved today" uses local date, reactivate allowed only for SUSPENDED).
  - `src/components/dashboards/super-user-dashboard.tsx` — decision 10 (ORG_ADMIN).
  - Docs pass: `ui/CLAUDE.md` (§3 route notes for every screen touched in step 3, §5, §6, §8, §12
    phase bullets: which screens are real), `api/CLAUDE.md` only if contracts changed, `README.md`
    real-mode walkthrough (org admin users/limits, branding by slug, sysadmin sessions/orgs).
  - End-to-end verification (real mode: `cd api && npm run db:up && npm run prisma:seed`, API on
    7003, UI on 8080): run the real-mode acceptance flows of 3.3–3.5 again plus: manager dashboard
    approves `seed-listing-pending`, publishes it (OTA rows appear in `/manager/ota`), suspends and
    reactivates it; org-admin dashboard shows real counts and revenue. Record results in the PR
    body; fix small defects found in 3.2–3.5 code paths inside this PR (list them in the PR body).
- **Acceptance criteria:**
  - Mock mode: manager dashboard shows the same queue/ready/live/suspended lists; approve/return/
    suspend/publish/reactivate update the lists via cache invalidation (no `bump` rerender hack);
    org-admin dashboard numbers unchanged.
  - Real mode: flows above work without reloads.
  - `grep -rn "@/data/" src/routes/{org.users,org.details,admin.users,admin.organizations,admin.settings.branding,system.sessions}.tsx src/components/{org,properties,dashboards} src/hooks/use-organization-limits.ts src/hooks/use-tenant-branding.ts`
    returns nothing; `grep -rn "addEventListener" src/routes src/components src/hooks` shows only
    `demo-org-id-change` (mock-only) and non-data listeners (media queries).
  - `npm run lint`, `npm test`, `npm run build` (ui) and `npm run lint:ci`, `npm test` (api) pass.
