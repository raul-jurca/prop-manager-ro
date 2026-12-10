# CLAUDE.md

Reference document for Claude Code (and any AI agent) working in this repository. Read this **before** opening source files; everything below reflects the codebase as it exists today.

> **Monorepo note.** This is the **frontend** reference. It lives at `ui/CLAUDE.md` and Claude Code loads it automatically when you work on files in `ui/`. **All `src/...` paths below are relative to this folder (`ui/`)** — e.g. `src/lib/roles.ts` → `ui/src/lib/roles.ts`; the `@/` alias maps to `ui/src`. Run frontend commands from `ui/` (`cd ui && npm run dev`). For the NestJS backend see [`../api/CLAUDE.md`](../api/CLAUDE.md); the repo map is in [`../README.md`](../README.md).

---

## 1. Project Overview

### What it is
A **Property Management System (PMS) for short-term rentals** (the Romanian short-let market). The product orchestrates four user types working on the same listings:

- **Owners** list their properties.
- **Agents** prepare listings (photos, copy, pricing, documents).
- **Publishing Managers** approve and push approved listings to OTA channels (Booking, Airbnb, etc.).
- **Org Admins / System Admins** manage tenants, users, branding, and billing.

The platform is **multi-tenant**: each customer organization gets its own subdomain, branding, user limit, and isolated data scope.

### Current phase
**Phase 2 live — the real NestJS API (`../api`) behind `VITE_USE_MOCKS=false`; mock data = demo mode.** With `VITE_USE_MOCKS=false` authentication is real (JWT + refresh cookie, user/org from `GET /auth/me`, see §5/§6) and every screen reads and writes the API through the service layer, except the placeholders listed in §12 ("Still mock / placeholder"). With `USE_MOCKS` on (the default, demo mode) every service returns in-memory mock data after an artificial delay, auth is a demo-role switcher, and the app makes no API request and opens no socket. Routes and components no longer import `src/data/*` — only the services' mock branches, demo auth and two demo-only UI pieces do (`src/components/shared/demo-config-panel.tsx`, `src/components/system/organization-form-drawer.tsx`). OTA pushes and webhooks run through the API's channel adapters; only the **sandbox** adapter exists, and `/manager/ota` says so (badge + "Channel adapters" mode).

### Tech stack (exact versions, from `package.json`)

**Runtime / framework**
- `react` `^19.2.0`, `react-dom` `^19.2.0`
- `@tanstack/react-router` `^1.168.25`
- `@tanstack/react-start` `^1.167.50`
- `@tanstack/router-plugin` `^1.167.28`
- `@tanstack/react-query` `^5.83.0`
- `vite` `^7.3.1`
- `@cloudflare/vite-plugin` `^1.25.5` (deploy target: Cloudflare Workers, `nodejs_compat`)
- `typescript` `^5.8.3` (`strict: true`)

**UI**
- `tailwindcss` `^4.2.1` + `@tailwindcss/vite` `^4.2.1` + `tw-animate-css` `^1.3.4`
- All `@radix-ui/react-*` primitives (shadcn/ui)
- `lucide-react` `^0.575.0`
- `sonner` `^2.0.7` (toasts)
- `socket.io-client` `^4.8.4` (realtime pushes from the API's `/ws` gateway — real mode only, §5 "Realtime")
- `class-variance-authority` `^0.7.1`, `clsx` `^2.1.1`, `tailwind-merge` `^3.5.0`
- `recharts` `^2.15.4`, `cmdk` `^1.1.1`, `vaul` `^1.1.2`, `embla-carousel-react`, `react-day-picker`, `react-resizable-panels`, `canvas-confetti`, `input-otp`

**Forms / validation**
- `react-hook-form` `^7.71.2`
- `@hookform/resolvers` `^5.2.2`
- `zod` `^3.24.2`

**i18n / dates**
- `i18next` `^26.3.0` + `react-i18next` `^17.0.8`
- `date-fns` `^4.1.0`

**Build infra**
- `@lovable.dev/vite-tanstack-config` `2.6.4` (wraps all the TanStack/Vite/Cloudflare plugin wiring — never re-add those plugins manually)
- `vite-tsconfig-paths` `^6.0.2` (present as a standalone dependency; the `@/` alias is otherwise handled by the lovable config)
- `nitro` `3.0.260603-beta`

**Testing**
- `vitest` `^3.2` — `npm test` (`vitest run`, config in `vitest.config.ts`: node environment, `@/` alias, `src/**/*.test.ts`). Unit tests live next to the code (`src/lib/api-client.test.ts`, `src/lib/auth-routing.test.ts`, `src/lib/listing-review.test.ts`, `src/lib/listing-form.test.ts`, `src/lib/api-errors.test.ts`, `src/lib/organization-limits.test.ts`, `src/lib/organization-payload.test.ts`, `src/lib/user-list.test.ts`, `src/lib/tenant-branding.test.ts`, `src/lib/mutation-errors.test.ts`, `src/lib/admin-organizations.test.ts`, `src/lib/format-date.test.ts`, `src/lib/ota-rows.test.ts`, `src/lib/query-retry.test.ts`, `src/lib/session-simulation.test.ts`, `src/lib/session-list.test.ts`, `src/lib/dashboard-rows.test.ts`, `src/lib/auth-token.test.ts`, `src/lib/realtime/realtime-events.test.ts`, `src/lib/realtime/realtime-connection.test.ts`, `src/lib/notification-display.test.ts`, `src/lib/audit-display.test.ts`, `src/services/*.service.test.ts` for the real-API paths with a stubbed `fetch`, `src/services/*.service.mock.test.ts` for the demo paths with `@/lib/delay` mocked out, `src/lib/booking-calendar.test.ts`, `src/lib/report-months.test.ts`, `src/lib/message-display.test.ts`, `src/hooks/queries/use-ota.test.ts`, `src/hooks/queries/use-notifications.test.ts`, `src/hooks/queries/use-messages.test.ts`, `src/hooks/queries/use-bookings.test.ts`, `src/hooks/queries/use-files.test.ts`, `src/lib/upload-rules.test.ts`, `src/lib/user-avatar.test.ts`, `src/lib/pagination.test.ts`, `src/lib/format-amount.test.ts`, `src/lib/legacy-routes.test.ts`, `src/lib/roles.test.ts`, `src/lib/agent-properties.test.ts`, `src/lib/owner-properties.test.ts`); shared helpers (in-memory `localStorage`, JSON `Response`) in `src/test/memory-storage.ts`. CI runs `npm run lint`, `npm test`, `npm run build`.

### Top-level folder structure

```
prop-manager/               # repo root
├── ui/                     # FRONTEND — React + TanStack Start + Vite (npm)
│   ├── CLAUDE.md          # this file (frontend reference; auto-loads when working in ui/)
│   ├── src/
│   │   ├── components/    # UI components (see Section 7)
│   │   ├── data/          # Mock data + mutation helpers
│   │   ├── hooks/         # Custom React hooks (+ hooks/queries/ for TanStack Query)
│   │   ├── lib/           # Cross-cutting utilities (auth, i18n, theme, permissions, …)
│   │   ├── locales/       # en.json, ro.json
│   │   ├── routes/        # File-based TanStack Router routes
│   │   ├── services/      # Mock-or-real service layer (one file per domain)
│   │   ├── types/         # Domain interfaces
│   │   ├── routeTree.gen.ts   # AUTO-GENERATED — do not edit
│   │   ├── router.tsx     # createRouter() + QueryClient
│   │   ├── server.ts      # Cloudflare Worker fetch handler (SSR error wrapping)
│   │   ├── start.ts       # createStart() + request middleware
│   │   └── styles.css     # Tailwind v4 entry
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts     # Delegates to @lovable.dev/vite-tanstack-config
│   └── wrangler.jsonc     # nodejs_compat, main: src/server.ts
├── api/                    # BACKEND — NestJS (npm)
│   └── CLAUDE.md          # backend reference (auto-loads when working in api/)
├── CLAUDE.md               # slim repo map (always loaded at session start)
└── README.md
```

---

## 2. User Roles

The `Role` type lives in **`src/lib/roles.ts`**. Six string-literal values — there is no `enum`.

```ts
type Role =
  | "SYSTEM_ADMINISTRATOR"
  | "OWNER"
  | "AGENT"
  | "PUBLISHING_MANAGER"
  | "ORG_ADMIN"
  | "DEVELOPER";
```

Hierarchy weights live in **`src/lib/permissions.ts`** (`ROLE_HIERARCHY`):
`SYSTEM_ADMINISTRATOR=100`, `ORG_ADMIN=80`, `PUBLISHING_MANAGER=40`, `AGENT=20`, `OWNER=15`, `DEVELOPER=10`.

Use `hasMinimumRole(userRole, minimumRole)` for comparisons. Use `isSystemAdmin(role)` for the system-admin gate.

---

### `SYSTEM_ADMINISTRATOR`
- **Can:** manage every tenant (create/edit/delete organizations), set per-org user/property limits, manage all users platform-wide, view audit logs and sessions, change platform-wide settings and security policies, impersonate any organization via `startImpersonation()`.
- **Cannot:** be scoped to a single tenant — they are *outside* the org context.
- **Routes:** `/system`, `/system/dashboard`, `/system/organizations`, `/system/users`, `/system/sessions`, `/system/audit`, `/system/logs`, `/system/settings`, `/system/security`, `/system/access-control`, `/system/activity`, plus `/admin/*`.
- **Lands after login:** `/system/dashboard` (`resolveDashboardPath`).
- **Shell:** `SystemAdminShell` (`src/components/layouts/system-admin-shell.tsx`). The main `AppShell` recognises any `/system/*` URL via `BARE_PREFIXES` in `ShellSwitch` and renders the bare layout so `SystemAdminShell` can provide its own nav.

### `ORG_ADMIN`
- **Can:** manage their *own* organization — invite/remove users (up to `maxUsers`), edit org details, configure branding (`/org/settings/branding`), view all properties and listings in the org.
- **Cannot:** see other tenants, exceed `maxUsers`, change platform-wide settings.
- **Routes:** `/`, `/org/details`, `/org/users`, `/org/properties`, `/org/listings`, `/org/settings/branding`, plus `/admin/users`, `/admin/organizations`, `/admin/audit-log`, `/admin/settings/*`.
- **Lands after login:** `/org/details` (`resolveDashboardPath`); `/` renders `SuperUserDashboard` (file name predates the rename; this is the org-admin dashboard).
- **Shell:** standard `AppShell` sidebar (`Sidebar` reads `ROLE_NAV.ORG_ADMIN`).

### `PUBLISHING_MANAGER`
- **Can:** see listings in `READY_FOR_APPROVAL`/`PENDING_APPROVAL` in the queue (only `PENDING_APPROVAL` can be acted on — a `READY_FOR_APPROVAL` listing still waits for the agent's submit), transition them to `APPROVED`, `RETURNED_TO_AGENT`, or `SUSPENDED`, publish `APPROVED` listings (`LIVE`, queues the OTA push), manage OTA channel connections.
- **Cannot:** edit listing content (that is the agent's job), manage users, change org settings.
- **Routes:** `/`, `/aprobari` (approval queue + the approved / published list), `/manager/ota`, `/manager/listings/$id/review`.
- **Lands after login:** `/` → `PublishingManagerDashboard`.
- **Shell:** standard `AppShell` sidebar (`ROLE_NAV.PUBLISHING_MANAGER`: dashboard, `/aprobari`, `/manager/ota`; no static badge).
- **Hard gate:** `/manager/listings/$id/review` and `/manager/ota` show an `EmptyState` if `role !== "PUBLISHING_MANAGER"`.

### `AGENT`
- **Can:** edit listing content end-to-end (photos, amenities, pricing, house rules, calendar, documents), submit listings for approval once the 7-section checklist is complete.
- **Cannot:** approve their own listings, publish to OTAs, manage users.
- **Routes:** `/`, `/agent/properties`, `/anunturi` (listings), `/listings/$id/edit` (photos, checklist and submit live in the editor).
- **Lands after login:** `/` → `AgentDashboard`.
- **Shell:** standard `AppShell` sidebar (`ROLE_NAV.AGENT`: dashboard, `/agent/properties`, `/anunturi`).
- **Hard gate:** `/listings/$id/edit` renders an access-restricted message if `role !== "AGENT"`.

### `OWNER`
- **Can:** view their properties, calendar, revenue/occupancy reports, message threads with the agents / staff of their properties, preview listings.
- **Cannot:** edit listings (read-only previews via `/owner/listings/$id/preview`), manage users, approve.
- **Routes:** `/`, `/owner/properties`, `/owner/calendar`, `/owner/reports`, `/owner/messages`, `/owner/listings/$id/preview`.
- **Lands after login:** `/` → `OwnerDashboard`.
- **Shell:** standard `AppShell` sidebar (`ROLE_NAV.OWNER`).

### `DEVELOPER`
- **Can:** view the generic dashboard (a developer logs page is a follow-up; `/system/logs` is sysadmin-only).
- **Cannot:** anything operational (no listing/user/org CRUD).
- **Routes:** `/`.
- **Lands after login:** `/` (`resolveDashboardPath`) — the generic stat-card dashboard.
- **Shell:** standard `AppShell` sidebar (`ROLE_NAV.DEVELOPER`: dashboard only).

> **Demo / role-switching (mock mode, `VITE_USE_MOCKS` unset or `"true"`):** there is no real login wall. The active role is read from `localStorage["demo-role"]` (`ROLE_STORAGE_KEY` / `readStoredRole()` in `src/lib/demo-role.ts`), defaults to `"OWNER"`, and can be changed live via the `DemoConfigPanel` (`src/components/shared/demo-config-panel.tsx`) or `SidebarUserMenu`. The legacy value `"SUPER_USER"` is auto-migrated to `"ORG_ADMIN"` on read.
>
> **Real mode (`VITE_USE_MOCKS=false`):** the role, user and organization come from `GET /auth/me`; `setRole` is a no-op, the "Switch role" submenu and the login demo-role buttons are hidden, and every non-auth route sits behind `<AuthGate>`. After sign-in the user lands on `resolveDashboardPath(role)` (`src/lib/auth-routing.ts`): `SYSTEM_ADMINISTRATOR` → `/system/dashboard`, `ORG_ADMIN` → `/org/details`, everyone else (`DEVELOPER` included) → `/`.

---

## 3. Complete Route Map

All routes are file-based under `src/routes/`. Filenames use dot-separated segments (`owner.calendar.tsx` → `/owner/calendar`). The path inside `createFileRoute("...")` must match exactly. **Never hand-edit `src/routeTree.gen.ts`** — the Vite plugin regenerates it.

### Public / shell routes
| Path | File | Component | Roles | Purpose |
|---|---|---|---|---|
| `/` | `index.tsx` | role-switched | all | Per-role dashboard (Owner/Agent/Manager/OrgAdmin variants + generic) |
| `/login` | `login.tsx` | `LoginPage` | all | Auth (bare layout via `AUTH_ROUTES`) |
| `/reset-password` | `reset-password.tsx` | `ResetPasswordPage` | all | Password reset (bare) |
| `/unauthorized` | `unauthorized.tsx` | `UnauthorizedPage` | all | Access-denied fallback (bare) |
| `/notifications` | `notifications.tsx` | `NotificationsPage` | all | Notification inbox |
| `/settings/profile` | `settings.profile.tsx` | `SettingsProfilePage` | all | User profile/account settings; the Profile tab's avatar uploads through `useUploadAvatar` (hidden picker, `acceptAttr("avatar")`, spinner overlay from `useIsAvatarUploading`, errors via `fileErrorMessage`) — the sidebar shows it at once (real mode `refreshSession()`, demo mode the mock avatar store) |

### Owner routes
| Path | File | Roles |
|---|---|---|
| `/owner/properties` | `owner.properties.tsx` | OWNER |
| `/owner/calendar` | `owner.calendar.tsx` | OWNER |
| `/owner/reports` | `owner.reports.tsx` | OWNER |
| `/owner/messages` | `owner.messages.tsx` | OWNER |
| `/owner/listings/$id/preview` | `owner.listings.$id.preview.tsx` | OWNER |

> **Calendar (`/owner/calendar`, task 5.4):** no `@/data/*` import. Properties = `useProperties()` filtered by `owner_id === currentUser.id` (the API already scopes an OWNER; the demo store holds every owner's); the visible month = one `useBookingCalendar(monthRange(viewYear, viewMonth))` call for all the owner's properties (`keepPreviousData`: month navigation keeps the previous month, dimmed, while the next loads), grouped by `property_id`. Cells via `bookingOnDay` / `blockOnDay` (a booked night wins over a block), each mini-card's occupancy = `occupancyPct` of the visible month, the summary = `monthStats` of the selected property (revenue in the stays' currency). Booking popover: guest name, check-in / check-out (`formatDate`, date-only), total + the booking's currency, source (`calendar.noSource` = "—" when `null`). A blocked day's `title` is `calendar.blockedReason` (with the block's `reason`) or `calendar.blocked`. While the next month loads (placeholder data) the mini-card occupancy and the summary show "—" (they would describe the wrong month). Skeleton while either query is pending; a properties error replaces the page with `QueryErrorState`, a month error shows it inside the calendar card so the month arrows stay usable; the existing empty states. OWNER-only guard kept.
>
> **Messages (`/owner/messages`, task 5.5):** no `@/data/*` import. Threads = `useMessageThreads()` (newest activity first); optional `?thread=<id>` search param (`validateSearch`) opens that thread (also when the page is already mounted, e.g. a link from the bell), else the first one; the shown thread id is pinned in state, so a reorder by new activity never switches the open conversation. List row = counterpart (`counterpart(thread, currentUser.id)`) avatar (`avatarColor`, `initials`), name, property name, `formatTimeAgo(last_message_at)`, `messagePreview(messageText(last_message, t))` (demo `body_key` translated), a red dot when `unread_count > 0`. The conversation (`ThreadConversation`, keyed by thread id so the draft resets per thread) renders `flattenThreadMessages(useThreadMessages(id).data.pages)` oldest → newest, a "load older" button (`messages.loadOlder`) while `hasNextPage`, own messages (`from_user.id === currentUser.id`) on the right, `messageTime` per message (`HH:mm` today, else `d MMM, HH:mm`). A thread with `unread_count > 0` is marked read once per `last_message_at` (`useMarkThreadRead`) — so again when a `message:new` refetch brings a new unread message into the open thread; a failed mark is retried on the next change. Send = `Composer` (its own component, so typing does not re-render the list) with `useSendMessage` (Send disabled while pending, the input keeps focus, `maxLength` 4000; draft cleared on success, kept + `messages.sendFailed` toast on failure). On a phone (`useMobileState`, `undefined` until measured) the conversation is mounted only once a thread is picked, so the hidden pane never loads messages or marks a thread read. The page has its own skeleton (listed in `ROUTES_WITH_OWN_SKELETON`); avatars are the shadcn `Avatar` + `AvatarFallback` with `avatarColor`. Header: counterpart name, `roles.<role>` · property name (no presence). Skeleton while loading, inline `QueryErrorState`, `messages.empty` / `emptyDesc` when there are no threads; mobile list ↔ chat toggle and stick-to-bottom kept. OWNER-only guard kept.
>
> **Properties (`/owner/properties`, tasks 5.5 + 7.4):** no `@/data/*` import. The list = `useProperties()` filtered by `owner_id === currentUser.id` (skeleton while pending, `QueryErrorState` on error). Listing status = the property's most recently updated listing from `useListings()` (`latestListingByProperty`; `DRAFT` when none — the owner dashboard's `buildOwnerRows` uses the same rule). Occupancy / revenue (card, table, details dialog) = the current month from one `useBookingCalendar(monthRange(year, month))` call grouped by `property_id` → `ownerPropertyStats` in `src/lib/owner-properties.ts` (`monthStats` booked days / `estimatedRevenue` — the same numbers as `/owner/calendar`'s mini-cards). Each figure shows "—" while its query is pending or failed; a failed listings / calendar read also shows an inline `QueryErrorState` above the list (`retryFailed`), the list itself stays. `ContactAgentDialog` (and `/agent/properties` `ContactOwnerDialog`) send through `useStartThread({ propertyId, body })` — the API resolves the recipient (owner → the agent of the most recently updated listing, agent → the owner); success toasts as before, `422 NO_RECIPIENT` → `messages.noRecipientAgent` / `messages.noRecipientOwner`, anything else the API message / `errors.tryAgain` (`startThreadErrorMessage`); while sending, Send / Cancel are disabled and the dialog cannot be closed (the result always lands on its own dialog); `maxLength` 4000.
>
> **Reports (`/owner/reports`, task 5.4):** no hard-coded data. Org = `organization?.id ?? currentUser.organization_id` (as the dashboards). Charts: `useOccupancyReport` over `lastMonthsRange(6, today)` and one `useRevenueReport` from the earlier of that range's start and Jan 1 → today (its points from the chart start are charted), aggregated with `aggregateMonthly` (`sum` / `mean`) → `chartRows`. Cards: revenue this month = this month so far from that series (`monthRevenue`) with the signed change vs the same days of last month (`reports.revenueChangeVsLastMonth`, hidden when last month had no revenue on those days), revenue this year = `sumFrom(series, Jan 1)` of the same read, bookings this month = `useBookings({ from, to /* this month */, status: "CONFIRMED", limit: 100 }).meta.total`, average booking value = `averageBookingValue` of those rows (`0` when none). Transactions: `useLatestBookings({ from: 6 months ago, to: today }, 10)` — the 10 latest check-ins up to today (future stays are not transactions yet, and the seeded cancelled stay stays visible), newest first (the API lists ascending, so `fetchLatestBookings` reads page 1 for the total and then the last page(s)); rows = `formatDate(check_in)`, `property_name`, `transactionRow` type / status (cancelled → "refunded"), amount + currency. Each section (cards, charts, table) has its own skeleton / inline `QueryErrorState`; the table shows `reports.noTransactions` when empty. The export button still only toasts. The current-month revenue matches the owner dashboard card (same report, same check-in attribution).

### Agent routes
| Path | File | Roles |
|---|---|---|
| `/agent/properties` | `agent.properties.tsx` | AGENT |
| `/listings/$id/edit` | `listings.$id.edit.tsx` | **gated: AGENT only** (others see restricted-access message) |

> **Agent properties (`/agent/properties`, task 7.4):** no `@/data/*` import. Data = `useProperties` + `useListings` (org id in real mode, none in mock mode — the demo agent's listings span both mock orgs, as on the agent dashboard) → `buildAgentPropertyRows(properties, listings, agentId)` (`src/lib/agent-properties.ts`): one row per property with at least one listing assigned to the agent (the API lists the whole org to an agent), the row listing = the most recently updated assigned one, owner = `listing.owner_name` ("—" when missing), last activity = `listing.updated_at` (`formatDate`), sorted by `AGENT_STATUS_PRIORITY` (returned first, then in progress …) and then the latest activity. Checklist % = `agentChecklistProgress(listing, byId)` — the same rule as the agent dashboard: `useListingChecklistPercents(checklistListingIds(rows))` for `CHECKLIST_STATUSES` (`DRAFT\|IN_PROGRESS\|RETURNED_TO_AGENT`, "—" until loaded), 100 % for the rest; demo mode overlays `DEMO_CHECKLIST_PROGRESS`. Table skeleton while pending, inline `QueryErrorState`, `agent.properties.emptyTitle` / `emptyDesc` when no property is assigned, `noResults*` when the filters hide every row. Edit → `/listings/$id/edit` with the real listing id; `ContactOwnerDialog` sends the real property id (`useStartThread`, the API resolves the owner) and names the owner from the listing.

### Publishing-Manager routes
| Path | File | Roles |
|---|---|---|
| `/manager/listings/$id/review` | `manager.listings.$id.review.tsx` | **gated: PUBLISHING_MANAGER only** |
| `/manager/ota` | `manager.ota.tsx` | **gated: PUBLISHING_MANAGER only** — rows from `useListings` + `useOtaChannels` via `buildOtaRows` (`src/lib/ota-rows.ts`); a "Sandbox" badge (+ `manager.ota.sandboxHint` tooltip) next to the title when `useOtaAdapterInfo().data.mode === "sandbox"`, and a "Channel adapters:" line with the mode (`manager.ota.adapterModes.{sandbox,live,mixed}`) — both hidden while loading or on error. Cells come from `toCellState`: a `SYNCED` channel with a `lastError` (`isBookingConflict` — an OTA webhook booking that overlaps another stay is rejected and flagged on the channel without changing its state) shows as an error cell like `FAILED`, so it is in the "Sync errors" card and the Overall badge. A conflict row has no Retry (a resync would only clear the flag) but the `manager.ota.bookingConflictHint` note, and "Sync now" skips it; clicking its cell offers the disconnect, which clears it, as does a `listing.status` `active` webhook. An unknown adapter mode shows no mode line (`OTA_ADAPTER_MODES`) |

### Org-Admin routes (`/org`)
| Path | File | Roles |
|---|---|---|
| `/org` | `org.tsx` | layout — renders `<Outlet />`, but also redirects any role other than `ORG_ADMIN` / `SYSTEM_ADMINISTRATOR` to `/unauthorized` and shows a "no organization" message when `organization` is absent |
| `/org/details` | `org.details.tsx` | ORG_ADMIN |
| `/org/users` | `org.users.tsx` | ORG_ADMIN |
| `/org/properties` | `org.properties.tsx` | ORG_ADMIN |
| `/org/listings` | `org.listings.tsx` | ORG_ADMIN |
| `/org/settings/branding` | `org.settings.branding.tsx` | ORG_ADMIN |

### System-Admin routes (`/system`) — gated by `isSystemAdmin(role)` in `system.tsx`
| Path | File |
|---|---|
| `/system` | `system.tsx` (layout; redirects non-sysadmins to `/unauthorized`) |
| `/system/` | `system.index.tsx` |
| `/system/dashboard` | `system.dashboard.tsx` |
| `/system/organizations` | `system.organizations.tsx` |
| `/system/users` | `system.users.tsx` |
| `/system/sessions` | `system.sessions.tsx` |
| `/system/audit` | `system.audit.tsx` |
| `/system/logs` | `system.logs.tsx` |
| `/system/settings` | `system.settings.tsx` |
| `/system/security` | `system.security.tsx` |
| `/system/access-control` | `system.access-control.tsx` |
| `/system/activity` | `system.activity.tsx` |

### Admin routes (`/admin`) — shared by ORG_ADMIN and SYSTEM_ADMINISTRATOR
| Path | File |
|---|---|
| `/admin/users` | `admin.users.tsx` |
| `/admin/organizations` | `admin.organizations.tsx` |
| `/admin/audit-log` | `admin.audit-log.tsx` |
| `/admin/settings` | `admin.settings.tsx` (layout) |
| `/admin/settings/` | `admin.settings.index.tsx` |
| `/admin/settings/branding` | `admin.settings.branding.tsx` |

> **Organization screens (task 3.4):** `/org/details` loads the org with `useOrganization(organization.id)` (→ `SystemOrganization`; mock resolves `org-1` → `sysorg-1`). The ORG_ADMIN-editable fields (`ORG_ADMIN_EDITABLE_FIELDS`: name, address, city, county, contact email / phone, website) are inputs; CUI, plan, subdomain and `maxUsers` are read-only. Save sends `toOrgAdminPatch(draft, saved)` (only changed fields) through `useUpdateOrganization`, toasts `organizationSaveErrorMessage` on failure (`403 LOCKED_FIELD` → `errors.lockedFields`) and calls `refreshSession()` so the shell shows the new name. Below it `OrgBrandingSection` edits the branding. `/admin/organizations` (SYSADMIN) lists `useOrganizations()` rows (status `ACTIVE\|SUSPENDED\|PENDING`, billing `UP_TO_DATE\|OVERDUE\|SUSPENDED`, users = `totalUsers`, owners = `totalOwners`; filter `filterAdminOrganizations` in `src/lib/admin-organizations.ts`), adds / edits through the shared `OrganizationFormDrawer` + `useSaveOrganization`, suspends / activates with `useUpdateOrganization({ status })`, and keeps impersonation (`startImpersonation`). `/system/organizations` saves with `useSaveOrganization` and suspends with `useUpdateOrganization({ status: "SUSPENDED" })`. `/admin/settings/branding` (SYSADMIN) shows one tab per `useOrganizations()` org and renders `OrgBrandingSection` for the active one.

> **Sessions (`/system/sessions`, task 3.5):** reads `useSessions()`, which polls every 30 s (`SESSIONS_POLL_INTERVAL_MS`) and refetches on window focus. KPIs are computed from the data: total = `sessions.length`, users online = distinct `userId`s, concurrent = users with 2+ sessions, suspicious = flagged concurrent groups not yet marked reviewed (`groupSessionsByUser` in `src/lib/session-list.ts`). A session that became suspicious since the previous poll (new, or newly flagged) toasts `system.sessions.newSuspiciousSession` (the previous poll's `suspiciousIds` kept in a `useRef`, diffed with `newSuspiciousSessions`; the first load never toasts), in both modes. Terminate / terminate all / notify go through `useTerminateSession` / `useTerminateAllSessions` / `useNotifyUser` (success toasts as before, failures toast the API message); the admin's own session (`isCurrentSession`) cannot be terminated, nor can "terminate all" be used on a user that owns it (`system.sessions.currentSessionHint` tooltip). "Last updated" is `dataUpdatedAt` through `formatTimeAgo`. The "reviewed" flags are local UI state. Loading skeleton / inline `QueryErrorState`. In mock mode `sessionsService.getAll` returns the seed on the first call and then advances it by one `simulateSessionTick` (`src/lib/session-simulation.ts`) per 30 s elapsed (`simulateSessionTicks`, at most 5 at once) — so the demo changes on the 30 s poll but not on a terminate refetch or a quick Refresh — and now and then grows a suspicious session.

> **Notifications (`/notifications` + `NotificationsBell`, task 4.4):** both read `src/hooks/queries/use-notifications.ts` only (no `@/data/*` import). The page lists `useNotificationsList({ readFilter, category })` (`useInfiniteQuery`, `NOTIFICATIONS_PAGE_SIZE` = 10 per page; "Load more" = `fetchNextPage`, shown only while `hasNextPage`); the header counts and the disabled state of "Mark all as read" / "Delete read" come from the unfiltered `useNotificationsPreview()` meta (`unread`, `total`). Read filter → `unread=1` / `read=1`; type filter = a `NotificationCategory` sent as `type=` through `categoryToTypes` — `listing` and `message` have no API type yet, so their buttons are hidden in real mode. A click marks the row read (when unread) and navigates to `notificationHref(n, role)`; mark read / delete / mark all read / delete read go through the mutation hooks (success toasts as before, failures toast `apiErrorMessage`). Loading skeleton, inline `QueryErrorState`, an empty state (`notificationsPage.empty` / `emptyFiltered`). Title / body / time via `notificationText` and `formatTimeAgo`. **Demo feed (decision 9 of the step-4 plan):** in mock mode the bell and the page share one in-memory feed (`buildMockNotifications`, 20 rows, 6 unread), so the bell no longer differs per role; mark / delete persist across navigation until a reload.
>
> **Audit (`/admin/audit-log` + `/system/audit`, task 4.5):** both routes render `AuditLogView` (`src/components/audit/audit-log-view.tsx`, no `@/data/*` import); `/system/audit` (and `/admin/audit-log` for a SYSADMIN, who gets every tenant's rows) adds `showOrganizationFilter` (an organization select fed by `useOrganizations()` + an organization column; a linked id not in the list yet shows "Loading..." or the row's organization name) and wraps the view in `dark` (also passed as `popoverClassName` so the portaled selects / calendars match) so the shared card tokens match the system shell; `?organizationId=` (validated search param, linked from the `/system/organizations` "View audit log" action) is the source of truth for the organization filter on `/system/audit` (controlled `organizationId` / `onOrganizationIdChange`, changes `navigate({ search, replace: true })`, so reload / back / forward agree with the select; an outside change resets to page 1). From / to pickers block days that would make from > to; dates use the UI-language date-fns locale. Rows come from `useAuditLog(query)` (`GET /api/audit`, `keepPreviousData`, 20 per page, prev / next): filters role (every `Role` + `SYSTEM` = rows without an actor), action (`AUDIT_ACTIONS`), from / to dates (`to` is sent as the end of that local day) and organization; any filter change resets to page 1. ORG_ADMIN gets their own organization only (the API forces it). Each row expands to the summary, the flattened `before` / `after` (`auditDetails`), IP / user agent and the id. Labels / tone / summary / resource from `src/lib/audit-display.ts`. Skeleton while loading, inline `QueryErrorState`, an empty row (`audit.noEntries`). Demo mode: 20 seeded rows (`buildMockAuditLog`, organization `sysorg-1` = the demo ORG_ADMIN's Vila Oana SRL) filtered and paginated by the mock service.
>
> **Users (task 3.3):** `/org/users` (ORG_ADMIN) and `/admin/users` (SYSADMIN, all orgs, `REMOVED` hidden) read `useUsers` and mutate through the `use-users` hooks; the add-user modal and the user-limit gating are described in §5 "User-limit system".
>
> **Dashboards (`/`, tasks 3.5–3.6):** all four role dashboards read query hooks only (no `@/data/*` imports) — see §7 "Dashboards".

### Legacy Romanian-named routes
The original prototype used Romanian URLs. Three are functional pages; the other 11 are **redirects** — legacy paths are redirects, see `src/lib/legacy-routes.ts` (`LEGACY_PATHS`, `legacyRedirect(path, role)`, unit-tested for every path × role). Each of those route files is a thin `component: () => <LegacyRedirect path="/x" />` (`src/components/layout/legacy-redirect.tsx`: `useAuthSession()` → `<Navigate to={legacyRedirect(path, role)} replace />`, nothing until the session is authenticated), so bookmarks and old notification links keep working. `ROLE_NAV` never points at a legacy redirect (`src/lib/roles.test.ts`). `/admin/settings/commissions` was deleted (no equivalent; it now 404s).

| Path | File | Content |
|---|---|---|
| `/anunturi` | `anunturi.tsx` | Functional listings table (`useListings` + `useProperties`; the "mockup" badge shows only in mock mode) |
| `/aprobari` | `aprobari.tsx` | Functional approval queue (`useApprovalQueue`) plus an "Approved and published" list (`useListings` filtered by `MANAGED_STATUSES` = `APPROVED\|LIVE\|SUSPENDED`) linking to the review page for publish / suspend / reinstate; role-gates PUBLISHING_MANAGER |
| `/utilizatori` | `utilizatori.tsx` | Functional `<UsersTable>` |

| Legacy path (redirect) | Target |
|---|---|
| `/calendar` | `/owner/calendar` (other roles then hit its OWNER guard) |
| `/venituri` | `/owner/reports` |
| `/proprietati` | OWNER `/owner/properties`, AGENT `/agent/properties`, ORG_ADMIN `/org/properties`, else `/` |
| `/organizatii` | SYSTEM_ADMINISTRATOR `/system/organizations`, ORG_ADMIN `/org/details`, else `/` |
| `/setari` | `/settings/profile` |
| `/loguri` | SYSTEM_ADMINISTRATOR `/system/logs`, else `/` |
| `/platforme` | `/manager/ota` |
| `/publicate` | `/aprobari` |
| `/trimitere`, `/fotografii`, `/checklist` | `/anunturi` (submit, photos and checklist are per listing, in the editor) |

---

## 4. Listing Workflow — State Machine

### Status values (`ListingStatus` in `src/data/mockData.ts`)
```ts
type ListingStatus =
  | "DRAFT"
  | "IN_PROGRESS"
  | "READY_FOR_APPROVAL"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "LIVE"
  | "RETURNED_TO_AGENT"
  | "SUSPENDED"
  | "ARCHIVED";
```

### Transitions

| From | To | Triggered by | Where |
|---|---|---|---|
| `DRAFT` / `IN_PROGRESS` / `RETURNED_TO_AGENT` | `PENDING_APPROVAL` on submit | **AGENT** | Submit dialog in `src/routes/listings.$id.edit.tsx` — only enabled when `overallProgress === 100` (all 7 sections done). `handleSubmit()` first saves the form (`useUpdateListing`), then calls `useSubmitListingForApproval` → `listingsService.submitForApproval(id)`: in real mode it walks `DRAFT\|RETURNED_TO_AGENT → IN_PROGRESS → READY_FOR_APPROVAL → PENDING_APPROVAL` (the `READY_FOR_APPROVAL` step is a real transition; the server checklist is checked before the first one), in mock mode it sets `PENDING_APPROVAL`. A 422 `CHECKLIST_INCOMPLETE` returns the dialog to the confirm phase and toasts the failing sections (`checklistFailures`). |
| `PENDING_APPROVAL` / `SUSPENDED` | `APPROVED` | **PUBLISHING_MANAGER** | `handleApprove()` in `src/routes/manager.listings.$id.review.tsx` → `useApproveListing` → `approvalsService.approve` |
| `PENDING_APPROVAL` / `APPROVED` | `RETURNED_TO_AGENT` | **PUBLISHING_MANAGER** | `handleReturn()` → `useReturnListing` → `approvalsService.returnToAgent` — reason ≥ `RETURN_REASON_MIN` (20) chars, checked client-side and by the API |
| `APPROVED` / `LIVE` | `SUSPENDED` | **PUBLISHING_MANAGER** | `handleSuspend()` → `useSuspendListing` → `approvalsService.suspend` — reason ≥ `SUSPEND_REASON_MIN` (10) chars |
| `APPROVED` | `LIVE` | **PUBLISHING_MANAGER** (Publish) | `handlePublish()` → `usePublishListing` → `approvalsService.publish` (`POST /approvals/:id/publish`; the API queues the OTA push for the listing's platforms on any transition to `LIVE`; mock = status change only) |
| any | any (generic) | service layer | `listingsService.transitionStatus(id, status, reason?)` in `src/services/listings.service.ts`. Mock path: `update(id, { status })` (+ `return_reason` on `RETURNED_TO_AGENT`). Real path: `POST /listings/${id}/transition { status, reason? }`. Manager actions: `approvalsService.{approve,returnToAgent,suspend,publish}` (`/approvals/:id/*`). |

> **Review page (`/manager/listings/$id/review`):** loads the listing with `useListing(id)` (→ `ListingDetail`, agent name from `assigned_agent_name`, photos from `detail.photos` — placeholders when empty) and its property with `useProperty`. Which buttons are enabled comes from `reviewActions(status)` in `src/lib/listing-review.ts` (approve: `PENDING_APPROVAL\|SUSPENDED`; return: `PENDING_APPROVAL\|APPROVED`; suspend: `APPROVED\|LIVE`; publish: `APPROVED`); every action is disabled while one is in flight (when none applies — e.g. `READY_FOR_APPROVAL` — a `manager.review.noActions` hint is shown), toasts `ApiError.message` (or `errors.tryAgain`) on failure and navigates back to `/aprobari` on success — the queue refreshes through the `["approvals"]` / `["listings"]` invalidation. **Documents tab:** one row per required document from `documentsFromDetail(listing)`: file name, `uploadedAt` (`formatDate`) and size (`formatFileSize`), a **Download** button (`useDownloadDocument().download(key)`, `fileErrorMessage` toast on failure — `FILE_NOT_FOUND` for seeded rows), or a `manager.review.docMissing` badge; demo mode keeps the sample rows while `listing.documents` is empty. Manager verification checkboxes, notes and the action history stay local UI state (no API).
>
> **OTA page (`/manager/ota`):** rows come from `buildOtaRows(listings, groups)` in `src/lib/ota-rows.ts` — every `APPROVED\|LIVE\|SUSPENDED` listing from `useListings(organization?.id)` plus any other listing that still has channels (so it can be disconnected), with channel groups from `useOtaChannels()`. Each cell is `toCellState(channel)`: no channel → off, `PENDING\|SYNCING` → syncing, `SYNCED` → on, `FAILED` → error (tooltip and error table show `lastError`); a cell also shows syncing while its own request is in flight. Toggle on → `useConnectOta` (`credentials: {}` — credential capture is a later step), off (or a click on an error cell) → `useDisconnectOta`, **Retry** → `useResyncOta`, **Sync now** → resync every settled (on / error) channel. Connect, Retry and Sync now only apply to `LIVE` rows (`canPush(row)`); on any other row an off cell is disabled (`manager.ota.pushLiveOnly` tooltip) and its channels can only be disconnected. A failed background poll keeps the cached grid (the full-page error shows only when there is no data); "Sync now" reports partial failures with `manager.ota.syncPartialFailed`. "Last sync" is `latestSyncAt(groups)` (`formatTimeAgo`). The channels query polls every 3 s while any channel is `PENDING\|SYNCING` and stops once all settled, so a publish shows up without a reload. The nightly base price in the price-override card is the selected listing's `pricing.defaultPrice` (`useListing`; mock: `listingDefaultPrices` in `mockData.ts`); the overrides themselves are local UI state (no API). Mock mode: the same grid from `mock-ota.ts` (seeded 14 minutes before page load); note the mock OTA store is not org-scoped, so channels of listings outside the demo org are appended without a property name.
>
> **Editor (`/listings/$id/edit`):** loads the listing with `useListing(id)` (→ `ListingDetail`) and its property with `useProperty`, then mounts the form once (`ListingEditor`, keyed by listing id). The form model and its API mapping live in `src/lib/listing-form.ts`: real mode builds the state with `formStateFromDetail(detail, property)` (photos by position, document kinds `poze_pro` → UI key `poze-pro`, amenity keys, pricing, calendar blocks as `YYYY-MM-DD`), mock mode keeps the demo seed `demoFormState()` (sample blocked periods + 3 documents). **Save now** (in the General tab and in the checklist card, so it is reachable from every tab) sends `toUpdateListingDto(state)` through `useUpdateListing` — the API-backed fields only (title when non-empty, description, house rules, default availability when chosen, check-in info/days, amenity keys, whole-RON pricing only when the 4 required prices are valid — the weekend price is sent as `weekendUplift` = weekend − default price — and calendar blocks as midnight-UTC inclusive days); fields the agent filled but that cannot be sent (`unsavableFields`: blank title, started-but-invalid pricing) are named in a warning toast instead of a silent success; tagline, address, offer type, capacity, deposit, pet fee, max price, stays, check-in/out hours, prep time and check-out info have no API column and stay local. `currentStatus` comes from the query data; in `APPROVED\|LIVE\|SUSPENDED\|ARCHIVED` (`AGENT_LOCKED_STATUSES`, which the API refuses to let an agent edit) Save is disabled and the submit area shows the status badge + `agent.editor.lockedHint`. **Checklist source:** mock mode computes the 7 sections locally (table below); real mode takes each section's status from `useListingChecklist(id)` (`GET /listings/:id/checklist`, refreshed after every save and every photo / document upload or delete) via `checklistToSections`, so it reflects the saved listing (a section whose local state disagrees shows the `agent.editor.hints.unsaved` hint). **Uploads (step 6.4):** the Photos / Documents tabs are `ListingPhotosTab` / `ListingDocumentsTab` (`src/components/listings/`), on the files hooks in both modes; every upload control is disabled while the listing is `locked`. Photos and documents are **server state in real mode** — read from `listing.photos` (by position) / `documentsFromDetail(listing)`, saved at once by the upload / delete and refetched with the listing (the hooks invalidate the detail, whose key prefixes the checklist's, so the server checklist moves without a save); `FormState.photos` / `documents` are the demo-mode store (`placeDemoPhotos` puts the mock object URLs into the slots, delete nulls the slot, a document replaces its key's entry). Photos: the grid shows the photos, spinner tiles for the files in flight, then `emptyPhotoSlots(count)` "add" tiles (up to `PHOTO_SLOTS`, then one, none at `MAX_LISTING_PHOTOS`) that open a hidden multi-select `<input accept=acceptAttr("photo")>`; picked files are checked with `validateUpload` (refused ones toast `fileErrorMessage`, no request) and capped to the remaining room (`agent.editor.photos.limitReached`), then `useUploadListingPhotos` uploads them in order — one error toast per failed file, one `uploadedCount` success toast. The spinner tiles, the disabled add tiles and the room check read the pending work from the mutation cache (`usePendingPhotoUploadCount` / `usePendingPhotoDeletes`), so leaving the tab mid-upload and coming back keeps them right. A click on a photo asks for confirmation (`AlertDialog`) and calls `useDeleteListingPhoto` (`mutateAsync`, so the demo callback runs even after a tab switch). Documents: upload / replace opens a dialog with a file picker (`accept=acceptAttr("document")`, the chosen name + `formatFileSize`), confirm = `useUploadListingDocument({ documentKind: documentKindFromKey(key), file })` (spinner, the dialog closes on success, stays open with an error toast on failure); **Download** = `useDownloadDocument().download(key)` (demo documents carry `mock/document/...` keys → the mock store / sample PDF). The owner card is filled in mock mode only (`/users` is ORG_ADMIN-only on the API).

### READY_FOR_APPROVAL blocking checklist
Defined as the `localSections` array inside `src/routes/listings.$id.edit.tsx` (mock mode; real mode uses the server checklist with the same rules, see above). A listing can be submitted only when **every** section is `"done"` (`overallProgress === 100`):

| Section | "Done" condition |
|---|---|
| `general` | `title` non-empty AND `description.trim().length >= 200` |
| `photos` | `photoCount >= 10` (constant `REQUIRED_PHOTOS = 10`) |
| `amenities` | At least 3 amenities checked |
| `pricing` | `minPrice > 0`, `defaultPrice > 0`, `cleaningFee` set, `cityTax` set |
| `rules` | `houseRules.trim().length > 20` |
| `calendar` | `defaultAvailability` set AND at least one check-in day AND `checkinInfo.trim().length >= 20` |
| `documents` | All 5 required docs uploaded (see below) |

`REQUIRED_DOCS` (`src/lib/listing-form.ts`; API `DocumentKind` uses `poze_pro`, mapped by `documentKeyFromKind`). Each entry also carries a `desc` string (omitted below for brevity):

```ts
export const REQUIRED_DOCS = [
  { key: "contract",   name: "Property contract",            desc: "…", required: true  },
  { key: "autorizatie",name: "Hotel authorization",          desc: "…", required: true  },
  { key: "energetic",  name: "Energy certificate",           desc: "…", required: true  },
  { key: "buletin",    name: "Owner ID card",                desc: "…", required: true  },
  { key: "iban",       name: "Owner IBAN",                   desc: "…", required: true  },
  { key: "asigurare",  name: "Property insurance",           desc: "…", required: false },
  { key: "poze-pro",   name: "Professional interior photos", desc: "…", required: false },
] as const;
```

Manager-side checklist (display only — uses the same 7 keys) lives in `CHECKLIST_ITEMS` in `src/routes/manager.listings.$id.review.tsx`, with i18n keys `manager.review.checklist.{general|photos|amenities|pricing|rules|calendar|documents}`.

### Where the state machine lives
- **Type definitions:** `src/data/mockData.ts` and `src/types/listing.types.ts` (also `ListingDetail` + `ListingPhoto`/`ListingDocument` (with the storage `key` for `presignDownload` and `uploadedAt`)/`ListingPricing`/`ListingCalendarBlock`, `ApprovalQueueItem`, `TransitionListingInput`); OTA shapes in `src/types/ota.types.ts` (`OtaPlatform` = `Booking\|Airbnb\|VRBO\|Expedia`, `OtaSyncState`, `OtaChannel`, `OtaChannelGroup`, `OtaCredentials`)
- **Manager actions:** `src/services/approvals.service.ts` + `src/hooks/queries/use-approvals.ts`, used by `/aprobari` (`useApprovalQueue`) and the review route; `reviewActions(status)` + reason minimums in `src/lib/listing-review.ts`
- **Transition implementation:** `src/services/listings.service.ts` (`transitionStatus`)
- **Agent-side submission gate:** `src/routes/listings.$id.edit.tsx` (`canSubmit`, `overallProgress`, `sections[]`); form model + mappers in `src/lib/listing-form.ts`
- **Manager-side approve/return/suspend/publish:** `src/routes/manager.listings.$id.review.tsx`
- **Status badge / labels:** `src/components/listings/listing-status-badge.tsx` (`getListingStatusLabel(status)` reads `listing.status.${status}` from i18n; `STATUS_CLASS` maps each of the 9 statuses to Tailwind classes)

---

## 5. Multi-Tenant Architecture

### Tenant context resolution
The active tenant branding is resolved by `useTenantBranding()` in **`src/hooks/use-tenant-branding.ts`** (same signature: returns a `TenantBranding`). The pure `resolveBrandingSource({ hostSlug, orgId, demoOrgId, useMocks })` in `src/lib/tenant-branding.ts` picks the source (`{ kind: "slug" | "org" | "default", key }`, unit-tested), highest priority first:

1. **Hostname subdomain** — e.g. `vila-oana.localhost` / `demo.localhost` → `useBrandingBySlug(slug)` = the public `GET /branding/by-slug/:slug` (works before login; an unknown slug gets the API's default branding; mock `BRANDING_BY_SLUG[slug] ?? DEFAULT_BRANDING`). Resolver: `getTenantSlugFromHost(host)` in `src/lib/tenant-host.ts`.
2. **Logged-in user's `organization_id`** — `useAuthSession().currentUser?.organization_id` → `useBranding(orgId)` (`GET /branding/:orgId`).
3. **`localStorage["demo-org-id"]`** — **mock mode only** (`DEMO_ORG_KEY` in `src/lib/demo-org.ts`). Set via `setDemoOrgId(orgId | null)` (same file, used by the demo panel); fires browser event `"demo-org-id-change"`, which the hook listens to only when `USE_MOCKS`.
4. **`DEFAULT_BRANDING`** (`src/lib/tenant-branding.ts`) — `organizationId: "default"`, `primaryColor: "#4F46E5"`. It is also returned while a query has no data yet, so the login screen never blanks.

### Auth-context state (`src/lib/auth-context.tsx`)
```ts
type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

interface AuthSessionValue {            // useAuthSession() — nullable, safe before login
  status: AuthStatus;
  currentUser: User | null;
  organization: Organization | undefined;
  role: Role | null;
  sessionLost: boolean;                 // an authenticated session expired (drives ?reason=session_expired)
  setRole: (r: Role) => void;           // demo mode only; no-op in real mode
  isLoading: boolean;
  impersonatedOrg: { id: string; name: string } | null;
  startImpersonation: (org: { id: string; name: string }) => void;
  stopImpersonation: () => void;
  refreshSession: () => Promise<User | null>; // re-fetch /auth/me
  logout: () => Promise<void>;          // POST /auth/logout + local clear
  clearSession: () => void;             // local clear only (session already ended server-side)
}

interface AuthContextValue extends Omit<AuthSessionValue, "currentUser" | "role"> {
  currentUser: User;                    // useAuth() — non-null
  role: Role;
}
```
- **`useAuth()`** returns `AuthContextValue` and **throws** outside an authenticated session — only use it inside `<AuthGate>` (every non-auth route). **`useAuthSession()`** returns the nullable `AuthSessionValue`; use it in code that runs before login (`login.tsx`, `unauthorized.tsx`, `use-tenant-branding.ts`, `SessionTerminatedOverlay`, `AuthGate`). `useRole()` returns `{ role, setRole, isLoading }` (authenticated).
- **Mock mode** (`USE_MOCKS`): `status` is always `"authenticated"`; the user is `getUserByRole(demo-role)`. Storage key `"demo-role"` (`ROLE_STORAGE_KEY`), default `"OWNER"`, legacy `"SUPER_USER"` → `"ORG_ADMIN"`. `setRole` writes to localStorage and triggers an 800 ms `isLoading` window. `logout()` / `clearSession()` reset to `"OWNER"` and remove `ROLE_STORAGE_KEY`.
- **Real mode**: `status` starts `"loading"` on server and client (no hydration mismatch). `/auth/me` failing with 401/423 ⇒ `"unauthenticated"`; any other failure (network, 5xx) ⇒ `"error"` (the session is kept; `AuthGate` offers a retry). A client effect bootstraps via `decideBootstrap()` (`src/lib/auth-routing.ts`): token stored ⇒ `GET /auth/me`; no token and no `pms.signedOut` ⇒ `authService.refreshToken()` (refresh cookie) then `/auth/me`; otherwise `"unauthenticated"`. `onUnauthenticated` (failed refresh) ⇒ local clear, `sessionLost` if the session was authenticated; `onSessionTerminated` ⇒ sets `pms.signedOut` so a reload never replays the dead refresh cookie (it can only fail).
- `logout()` suppresses the "session lost" flag for a refresh that fails inside it. On the login page, if `/auth/me` fails right after a successful sign-in, `logout()` is called so no half-open server session is left behind.
- `logout()` and `clearSession()` (both modes) clear the access token, set `pms.signedOut`, clear impersonation and call `queryClient.clear()` so no cached data leaks to the next user.

### Organization data model

**Lightweight `Organization`** — `src/data/mockData.ts:17-25` (used everywhere the app needs an org reference):
```ts
interface Organization {
  id: string;
  name: string;
  cui: string;
  city: string;
  subdomain?: string;                              // set by GET /auth/me
  plan?: "Basic" | "Starter" | "Pro" | "Enterprise"; // API OrgPlan + legacy mock "Starter"
  status?: "ACTIVE" | "SUSPENDED" | "PENDING";
}
```

**Full `SystemOrganization`** — `src/data/mock-system-organizations.ts:17-46` (the API wire shape of `GET /organizations[/:id]`; used by the System Admin screens, `/admin/organizations` and `/org/details`):
```ts
interface SystemOrganization {
  id: string; name: string; cui: string; legalForm: LegalForm;
  registrationNumber: string; address: string; city: string; county: string;
  contactEmail: string; contactPhone: string; website: string; subdomain: string;
  plan: SystemOrgPlan;          // "Basic" | "Pro" | "Enterprise"
  maxUsers: number;             // user-limit budget
  currentUserCount: number;     // consumed seats
  maxProperties: number;        // -1 = unlimited
  maxListingsPerProperty: number;
  status: SystemOrgStatus;      // "ACTIVE" | "SUSPENDED" | "PENDING"
  createdAt: string;
  totalUsers: number; totalOwners: number;
  superUser: SuperUserRef | null;
  billingEmail: string; renewalDate: string; billingStatus: BillingStatus;
  internalNotes: string;
  branding: TenantBranding;
}
```

**Editable vs locked.** An ORG_ADMIN may change only `ORG_ADMIN_EDITABLE_FIELDS` (`src/lib/organization-payload.ts`: name, address, city, county, contactEmail, contactPhone, website) of their own org; everything else (CUI, plan, subdomain, `maxUsers`, status, billing, …) is locked — the API answers `403 { code: "LOCKED_FIELD", fields }`, mapped by `organizationSaveErrorMessage` (`src/lib/mutation-errors.ts`) to `errors.lockedFields`. System-admin saves send `toOrganizationPayload(org)` (`POST` new / `PUT` existing via `useSaveOrganization`); status changes use `PATCH { status }` (`useUpdateOrganization`).

Seeded orgs: `sysorg-1` Vila Oana SRL (Pro, 287/300) … `sysorg-6` Transylvania Hosts SRL (Pro, 201/300). Plan defaults: `Basic=100`, `Pro=300`, `Enterprise=1000` (`PLAN_DEFAULT_USERS`).

### User-limit system

The limits come from the API (mock: the in-memory system orgs) and stay fresh through **query invalidation** — no browser events:

1. **Source:** `organizationsService.getLimitsSource(orgId)` → the `SystemOrganization` (`GET /organizations/:id`; mock `findSystemOrgForOrgId`, so the auth org `org-1` resolves to `sysorg-1`). Query hook `useOrganizationLimitsQuery(orgId)`, key `orgKeys.limits(orgId)` = `["organizations", "limits", orgId]`.
2. **`useOrganizationLimits()`** (`src/hooks/use-organization-limits.ts`) runs that query for `useAuth().organization` and derives the fields with the pure `deriveOrganizationLimits` (`src/lib/organization-limits.ts`):
   ```ts
   {
     organizationId, organizationName,
     maxUsers, currentUserCount,
     remainingSlots, usagePercent,
     isAtLimit, isNearLimit,           // isNearLimit = usagePercent >= 90 && !isAtLimit
     canAddUser,                       // = !isAtLimit (false while the org is missing)
     limitStatus: "healthy" | "near" | "full",
     isLoading,                        // the org query is loading
   }
   ```
3. **Invalidation:** every user mutation hook (invite, edit, role, toggle, remove, restore) invalidates `["users"]` **and** `["organizations"]` (which includes the limits key); a `403 USER_LIMIT_REACHED` error invalidates `["organizations"]` too (the cached counter was stale). A system admin changing `maxUsers` saves through the organizations hooks, which invalidate `["organizations"]`. The demo panel's limit presets (mock only) write `setOrgCurrentUserCount("sysorg-1", n)` and invalidate `["organizations"]`.
4. **`/org/users`** shows `<UserLimitBar />` (`src/components/shared/user-limit-bar.tsx`, props `maxUsers` / `currentUserCount`; a skeleton while loading) and the subtitle count from `limits.currentUserCount`. The add button is disabled while the limits load or when `!canAddUser`; at the limit it carries the `orgAdmin.users.addUserDisabledTooltip` tooltip. Revoke / remove (`useRemoveUser`), undo (`useRestoreUser`), resend (`useResendInvite`) and activate / deactivate (`useDeactivateUser`) toast success; a `USER_LIMIT_REACHED` failure toasts `errors.userLimitReached` (`userMutationErrorMessage` in `src/lib/user-list.ts`), anything else the API message.
5. **`<AddUserModal />`** (`src/components/org/add-user-modal.tsx`) shows `remainingSlots` in its subtitle (amber when ≤ 10). Create = `useInviteUser({ name, email, role, organization_id })`, then `useUpdateUser` stores phone / MFA (the invite endpoint takes neither); a `409` puts `orgAdmin.addUser.emailDuplicate` on the email field (no client-side duplicate check); `USER_LIMIT_REACHED` toasts `errors.userLimitReached` and keeps the modal open (the limits refresh through the invalidation). Edit = `useUpdateUser` (name / phone / MFA) + `useUpdateUserRole` when the role changed; the email is read-only. The avatar picker is a local preview shown only in mock mode (no avatar write path yet).

### Branding system

- **Type:** `TenantBranding` in `src/types/tenant-branding.types.ts`:
  ```ts
  interface TenantBranding {
    organizationId: string;
    slug: string;
    organizationName: string;
    logoUrl: string | null;
    logoAltText: string;
    loginImageUrl: string;
    loginImageAlt: string;
    tagline: string;
    primaryColor: string;
    faviconUrl: string | null;
  }
  ```
- **API sources:** before login `GET /branding/by-slug/:slug` (public); after login `GET /branding/:orgId`; saves `PATCH /branding/:orgId` with `toBrandingPatch(data)` (no `organizationId`; URLs must be real URLs — the API rejects `blob:`; a slug owned by another org → `409`, shown as `errors.slugTaken` via `brandingSaveErrorMessage`; other validation errors toast the API message).
- **Mock store:** `MOCK_BRANDING` (keyed by org id) + `BRANDING_BY_SLUG` in `src/data/mock-branding.ts`. Per-org overrides persist to `localStorage["branding-{orgId}"]` (module-private constant `LS_PREFIX = "branding-"`, not exported) via `saveBranding(orgId, data)` — no event. The mock service maps a system org id to its auth org (`mockUserOrgId`: `sysorg-1` → `org-1`) so `/admin/settings/branding` and `/org/details` edit the same entry the login screen reads; an org without a `MOCK_BRANDING` entry falls back to its `SystemOrganization.branding`.
- **Service:** `brandingService.getByOrgId(orgId)` / `getBySlug(slug)` / `update(orgId, data)` in `src/services/branding.service.ts`.
- **Query hooks:** `useBranding(orgId)`, `useBrandingBySlug(slug)` and `useUpdateBranding()` in `src/hooks/queries/use-branding.ts` (staleTime 5 min, keys `["branding", "org", orgId]` / `["branding", "slug", slug]`; the update invalidates `["branding"]` **and** `["organizations"]` (`SystemOrganization.branding`), and every organization mutation also invalidates `["branding"]` — that is how the login screen picks up a save without a reload; there are no branding browser events).
- **Live UI:** `useTenantBranding()` is the canonical read in components; `<LogoBrand />` renders the logo with text fallback; `OrgBrandingSection` (`orgId`, `orgName`, `showHeader?`, `showIdentity?`) is the one branding editor, used by `/org/details` and `/admin/settings/branding`. Logo / login-image pickers (`BrandingImagePicker`: `accept=acceptAttr(kind)`, help text `files.accepts` from `allowedTypesLabel` / `maxUploadMb`; the files service validates before any request) upload through `useUploadBrandingImage(orgId)` (sends `?organizationId=`, so the sysadmin editor works) and are **committed immediately** — the hook patches the URL into the cached branding (`applyUploadedBrandingImage` in `lib/tenant-branding.ts`) and the editor merges a changed committed logo / login-image URL into its draft (also for an upload started before a remount), so other unsaved edits survive; an "Or paste a URL" toggle per image keeps URL entry as an alternative. The editor body (`BrandingEditor`) mounts once the branding is loaded, keyed by `orgId`, and seeds its draft only then (a refetch never resets it; a failed background refetch keeps the editor); a save leaves the draft as is. The URL toggle / input of an image is locked while it uploads, and the upload toasts only in the editor that started it. Save is disabled while an upload commits (it would PATCH the old URL back), uploads while a save runs; pending uploads come from `usePendingBrandingUploads(orgId)` (mutation cache, survives a remount). Demo mode: the mock upload writes its object URL into the mock branding store at once (in memory only — `saveBranding(..., { persist: false })`, a `blob:` URL must not outlive the page in `localStorage`) and releases the image it replaced. "Remove logo" stays a draft change saved with `PATCH` (`logoUrl: null`).

### LocalStorage keys reference

| Key | Owner | Purpose |
|---|---|---|
| `demo-role` | `src/lib/demo-role.ts` (`ROLE_STORAGE_KEY`, `readStoredRole()`) | Active demo role (mock mode) |
| `demo-org-id` | `src/lib/demo-org.ts` (`DEMO_ORG_KEY`) | Demo org override (mock mode only) |
| `app-language` | `src/lib/i18n.ts` (`LANGUAGE_STORAGE_KEY`) | i18n language |
| `app-theme` | `src/lib/theme-context.tsx` | Theme |
| `pms.signedOut` | `src/lib/auth-token.ts` (`SIGNED_OUT_KEY`, `isSignedOut` / `markSignedOut` / `clearSignedOut`) | `"true"` after an explicit sign-out or a terminated session: the next page load stays signed out instead of trying the refresh cookie. Cleared on a successful sign-in. |
| `auth-token` | `src/lib/auth-token.ts` (`AUTH_TOKEN_KEY`, `getAuthToken` / `setAuthToken` / `clearAuthToken`) | Access token (Bearer). Written by `authService` (login / override / refresh), replaced by `apiClient` after an auto-refresh, cleared on logout / failed refresh / `SESSION_TERMINATED`. The refresh token is **never** in storage — it is the httpOnly `refresh_token` cookie. |
| `branding-{orgId}` | `src/data/mock-branding.ts` | Per-org branding overrides |

### Browser events
| Event | Fired by | Listened by |
|---|---|---|
| `"demo-org-id-change"` (`DEMO_ORG_EVENT`) | `setDemoOrgId()` | `useTenantBranding` (mock mode only), `DemoConfigPanel` |

User lists, user limits and branding have **no** events: they refresh through query invalidation (`["users"]`, `["organizations"]`, `["branding"]`).

### Session events (`src/lib/session-events.ts`, in-memory pub/sub — not DOM events)
- `onSessionTerminated` — the API answered `401 SESSION_TERMINATED` (signed in elsewhere), on a request or on the automatic refresh. `SessionTerminatedOverlay` opens; the auth context sets `pms.signedOut`.
- `onUnauthenticated` — the access token could not be refreshed. The auth context clears the session (`status = "unauthenticated"`, `sessionLost`), and `AuthGate` redirects to `/login?reason=session_expired`.
- `onAuthTokenChange(cb)` (`src/lib/auth-token.ts`, not in `session-events.ts`) — fired with the new token by `setAuthToken` / with `null` by `clearAuthToken`, and through the `storage` event when another tab rotates or clears `auth-token` (the `storage` listener is attached lazily, so importing the module never touches `window`). The realtime connection reconnects on it.

### Realtime (`src/components/realtime/`, `src/lib/realtime/`)

Real mode only: with `USE_MOCKS` (demo mode) no socket is ever opened.

- **Provider:** `RealtimeProvider` (`src/components/realtime/realtime-provider.tsx`) is mounted once in `AppShell` inside `AuthProvider` (sibling of `ShellSwitch`, renders nothing). It runs a `RealtimeConnection` while `isRealtimeEnabled(USE_MOCKS, status)` — `!USE_MOCKS && status === "authenticated"` (`useAuthSession()`) — and stops it when the session leaves `authenticated` or the provider unmounts.
- **Connection** (`src/lib/realtime/realtime-connection.ts`, framework-free, `io` factory injected for tests): `io(wsOrigin(), { path: "/ws", transports: ["websocket"], withCredentials: true, autoConnect: false, auth: (cb) => cb({ token: getAuthToken() }) })` — `wsOrigin()` (`src/lib/api-client.ts`) is the origin of `VITE_API_URL` (`http://localhost:7003/api` → `http://localhost:7003`), and the `auth` callback sends the **current** token on every (re)connect. Rules: start connects only when a token is stored; `onAuthTokenChange` with a different token → `disconnect()` + `connect()` (re-handshake); token cleared → `disconnect()`; a handshake the server refused (an `error { message }` event followed by `disconnect` reason `"io server disconnect"` — expired access token, or a session terminated while the tab was away) → `refreshAccessToken(staleToken)` **once per stale token**: a new token reconnects (normally through the change channel); a failure that cleared the token stays disconnected (the api-client already raised `onUnauthenticated` / `onSessionTerminated`); a refresh that never reached the API (network error, token kept) retries the handshake after `REALTIME_RETRY_MS` (10 s). A server drop **without** that `error` event is a session the server ended (logout, override, admin terminate) and never triggers a refresh — `session:terminated` handles it. `wsOrigin()` resolves a relative `VITE_API_URL` against the page origin. A `notification:new` toast shows only in the visible tab (every tab has its own socket). Transport drops use socket.io's built-in reconnection. `stop()` removes every socket listener, unsubscribes and disconnects.
- **Events** (`src/lib/realtime/realtime-events.ts`, `handleRealtimeEvent(event, payload, ctx)`, payload types in `src/types/realtime.types.ts`); unknown events and malformed payloads are ignored:

  | Event | Effect |
  | --- | --- |
  | `notification:new` | invalidate `["notifications"]` (the bell badge / preview and the `/notifications` list refetch); sonner `toast(row.title)` in the visible tab |
  | `listing:status-changed` | invalidate `["listings"]`, `["approvals"]`; also `["ota"]` when `from` or `to` is `LIVE` |
  | `session:updated` | invalidate `["sessions"]` (`/system/sessions`; its 30 s poll stays as a fallback) |
  | `org:user-count-changed` | patch the cached `orgKeys.limits(organizationId)` (`currentUserCount`, `maxUsers`; never creates an entry), then invalidate `["organizations"]`, `["users"]` |
  | `ota:sync-state` | invalidate `["ota"]` |
  | `booking:changed` | needs `bookingId`: invalidate `["bookings"]`, `["reports"]` |
  | `message:new` / `message:read` | need `threadId`: `invalidateMessageThread` (`use-messages.ts`) — the thread lists, the unread badge and that thread; `message:new` also that thread's messages (other threads' loaded pages are not refetched) |
  | `session:terminated` | only when `sessionId` is this tab's own `sid` (`readTokenClaims(getAuthToken()).sid`) and `reason !== "LOGOUT"`: `clearAuthToken()` + `emitSessionTerminated()` — the same as a `401 SESSION_TERMINATED` (overlay + `pms.signedOut`) |

---

## 6. Data Layer — Mock Services

### Mock data files (`src/data/`)
| File | Exports |
|---|---|
| `mockData.ts` | Core types (`ListingStatus`, `PropertyStatus`, `PropertyType`, `Organization`, `User`, `Property`, `Listing`); seeded arrays (`organizations`, `users`, `properties`, `listings`); `listingDefaultPrices` (demo nightly price → mock `getById` pricing); mutators (`addProperty`, `addUserToMock`, `removeUserFromMock`, `updateUserInMock`). Only the service mock branches, demo auth (`getUserByRole` / `getOrganization` in `auth-context.tsx`) and the `src/types/*` re-exports import it — no route or component does. Property messages live in `mock-messages.ts` / `messages.service.ts` |
| `mock-system-organizations.ts` | `SystemOrganization` + status/plan enums, `ROMANIAN_COUNTIES`, `PLAN_DEFAULT_USERS`, `BRAND_COLOR_PRESETS`; CRUD (`getSystemOrganizations`, `findSystemOrgForOrgId(orgId)` — exact id, else the mock auth org matched by name: `org-1` → `sysorg-1`, `mockUserOrgId(orgId)` — the reverse: a system org id → the mock auth org id its users carry (`sysorg-1` → `org-1`), `upsertSystemOrganization`, `deleteSystemOrganization`); limit mutators (`setOrgCurrentUserCount` — demo panel, `incrementOrgUserCount`, `decrementOrgUserCount`) — plain in-memory writes, callers invalidate the queries |
| `mock-branding.ts` | `MOCK_BRANDING`, `BRANDING_BY_SLUG`, `saveBranding(orgId, data, { persist? })` (saved overrides are hydrated from `localStorage` when the module loads) (`persist: false` = in memory only, for demo uploads) |
| `mock-sessions.ts` | `buildMockSessions()` → seeded `UserSession[]` (the mock service advances it with `simulateSessionTick`) |
| `mock-notifications.ts` | `buildMockNotifications(now?)` → the 20-row demo feed (newest first, `created_at` relative to `now`; `title` / `body` are `notificationsPage.items.*` i18n keys, `payload { i18nKeys: true, category, href? }`) shared by the bell and `/notifications` |
| `mock-audit.ts` | `buildMockAuditLog()` → the 20 demo `AuditLogEntry` rows (`log-1` … `log-20`, newest first, API action strings, organization `sysorg-1`, `summary` / `entityLabel` demo-only, the old details as `after`) |
| `mock-bookings.ts` | `buildMockBookings(now?)` → 30 demo `Booking` rows relative to `now` (the old `/owner/calendar` stays of prop-1..3 in the current month, 4 stays per month for the previous 5 months, one `CANCELLED` `booking-cancelled`), `buildMockCalendarBlocks(now?)` → 2 blocks in the current month (`end_date` inclusive) |
| `mock-messages.ts` | `buildMockThreads(now?)` → `{ threads: MockThreadRow[], messages: Message[] }`: the 3 old `/owner/messages` conversations as two-party threads between `user-owner` and `user-agent` (prop-2, 2 unread for the owner) / `user-agent-2` (prop-1) / `user-super` (prop-4); bodies keep their `messages.mock.{thread}m{n}` key in the demo-only `body_key`; each row stores every participant's last read (`last_read_at`) so unread follows the active demo role; `toParticipant(user)` |
| `mock-files.ts` | Demo upload store (this tab only, nothing persisted): `mockFiles` (key `mock/<kind>/<id>`, documents `mock/document/<listingId>/<kind>` → `{ url, fileName, mimeType, sizeBytes }`), demo avatars (module-private map userId → URL: `mockAvatarFor(userId)`, `setMockAvatar(userId, url)`, which notifies `subscribeMockAvatars(listener)` subscribers — `useUserAvatarUrl` re-renders the demo avatar), `objectUrlFor(blob, mimeType, fallback?)` (`URL.createObjectURL`, else `fallback` or an empty `data:` URL), `revokeObjectUrl(url)`, `sampleDocumentUrlFor()` (a one-page sample PDF as a `blob:` URL — browsers block opening `data:` URLs — for demo documents never uploaded), `resetMockFiles()` (clears + revokes) |
| `mock-ota.ts` | `buildMockOtaGroups()` → seeded `OtaChannelGroup[]` (the demo `/manager/ota` grid: on → `SYNCED`, error → `FAILED` with `lastError`, off → no row), `buildMockOtaChannel(listingId, platform, state, now?)`, `mockListingTitle(id)` (a `FAILED` seed channel carries a fixed demo `lastError`) |

### Service files (`src/services/`)
One file per domain. Every method follows the same shape:
```ts
async getAll(orgId?: string) {
  if (USE_MOCKS) {
    await delay(300);
    return mockArrayFilteredByOrg;
  }
  return apiClient.get(`/things?org=${orgId}`);
}
```

| File | Methods |
|---|---|
| `auth.service.ts` | `login`, `confirmSessionOverride`, `logout`, `resetPassword`, `refreshToken`, `me` + `AuthSession`, `ActiveSessionInfo`, `ActiveSessionConflict`, `LoginResult`, `AuthMe` types and the `isActiveSessionConflict()` type-guard. Real mode: `login` / `confirmSessionOverride` store the access token; `refreshToken` (page-load session restore) goes through the api-client's `refreshAccessToken(token, false)` (same single-flight/lock, never raises the terminated overlay) and resolves to `{ token }`; `login` returns the 409 `ACTIVE_SESSION_EXISTS` body as an `ActiveSessionConflict`; `logout` calls `POST /auth/logout` (on a 401 `UNAUTHENTICATED` it refreshes once — without the terminated overlay — and retries so the server session really ends), swallows errors and always clears the token; `me()` → `GET /auth/me`. Mock `me()` returns the demo-role user + its organization. |
| `branding.service.ts` | `getByOrgId` (mock: `MOCK_BRANDING[mockUserOrgId(id)]`, else the system org's `branding`, else the default), `getBySlug(slug)` (public pre-login `GET /branding/by-slug/:slug`; mock `BRANDING_BY_SLUG[slug] ?? DEFAULT_BRANDING`), `update` (real `PATCH /branding/:orgId` with `toBrandingPatch(data)` — no `organizationId`; mock `saveBranding(mockUserOrgId(orgId), data)`) |
| `listings.service.ts` | `getAll` (`GET /listings` items carry `assigned_agent_name` / `owner_name`; the mock enriches both from mock users), `getById` (→ `ListingDetail`: description, houseRules, defaultAvailability, checkinInfo, checkinDays, photos, documents, amenities, pricing, calendarBlocks, `assigned_agent_name`; mock adds empty detail fields, demo pricing from `listingDefaultPrices` (else `null`) + the mock agent's name), `create`, `update` (`UpdateListingDto` = listing fields + the `ListingContentInput` content patch; real `PATCH /listings/:id`), `transitionStatus(id, status, reason?)` (real `POST /listings/:id/transition { status, reason? }`; mock = `update`, storing `return_reason` on `RETURNED_TO_AGENT`), `submitForApproval(id)` (real: reads the listing and walks `DRAFT\|RETURNED_TO_AGENT → IN_PROGRESS → READY_FOR_APPROVAL → PENDING_APPROVAL`, skipping steps already done; before the first transition it checks `GET /listings/:id/checklist` and rejects with a 422 `CHECKLIST_INCOMPLETE` `ApiError` (`body.items`) without changing the status — the API's own 422 surfaces the same way; other statuses reject `INVALID_TRANSITION`; mock sets `PENDING_APPROVAL`), `getChecklist` (mock returns the 7 server ids `general, photos, amenities, pricing, rules, calendar, documents`, only `general` done when the title is set), `_propertyOrg` |
| `approvals.service.ts` | `getQueue()` (→ `ApprovalQueueItem[]`, `GET /approvals/queue`; mock = `READY_FOR_APPROVAL\|PENDING_APPROVAL` listings with mock property + agent name), `approve(id)`, `returnToAgent(id, reason)`, `suspend(id, reason)`, `publish(id)` (real `POST /approvals/:id/{approve,return,suspend,publish}`; mock goes through `listingsService.transitionStatus`) |
| `ota.service.ts` | `getAdapterInfo()` (unwraps `{ data }` of `GET /ota/adapter` → `OtaAdapterInfo { mode: "sandbox" \| "live" \| "mixed", webhooksEnabled, platforms }`; mock: `{ mode: "sandbox", webhooksEnabled: false, platforms: OTA_PLATFORMS }`), `getChannels()` (unwraps `{ data }` of `GET /ota/channels` → `OtaChannelGroup[]`), `connect(listingId, platform, credentials)`, `resync(listingId, platform)` (both unwrap `{ data }` → `OtaChannel`), `disconnect(listingId, platform)` (`DELETE /ota/listings/:id/:platform`). Mock: in-memory store seeded from `mock-ota.ts`; connect/resync set `SYNCED` after a delay (404 for an unknown listing), disconnect removes the row (404 when not connected); `resetMockOta()` for tests |
| `notifications.service.ts` | `list(query)` (`GET /notifications?page&limit&unread=1\|read=1&type=` → `NotificationsPage` `{ data: AppNotification[], meta: { total, page, limit, unread } }`; `query.category` is sent as `type=` via `categoryToTypes`, nothing for a demo-only category), `markRead(id)` (`POST /notifications/:id/read` → the row), `markAllRead()` (`POST /notifications/read-all`), `remove(id)` (`DELETE /notifications/:id`), `removeRead()` (`DELETE /notifications/read`). Mock: one module-level store from `buildMockNotifications` (filters, 10 per page by default, `meta.unread` over the whole feed; mutations persist); `resetMockNotifications()` for tests. Types in `src/types/notification.types.ts` |
| `audit.service.ts` | `list(query)` (`GET /audit?page&limit&action&role&from&to&organizationId` → `AuditPage` `{ data: AuditLogEntry[], meta: { total, page, limit } }`; `from` = the date's ISO instant, `to` = `endOfDay(to)` ISO; `role: "SYSTEM"` = rows without an actor), `getById(id)` (`GET /audit/:id`, unwraps `{ data }`). Mock: filters / paginates `buildMockAuditLog()` (20 per page by default). Types in `src/types/audit.types.ts` |
| `bookings.service.ts` | `list(query)` (`GET /bookings?propertyId&listingId&from&to&status&page&limit` → `BookingsPage`), `getCalendar({ from, to, propertyId? })` (`GET /bookings/calendar`, unwraps `{ data }` → `BookingCalendar { bookings, blocks }`), `getById`, `create`, `update` (`PATCH`), `cancel(id, reason?)` (`POST /bookings/:id/cancel`) — all unwrap `{ data }`; every method takes an optional `organizationId` (query / range field, or a trailing argument) sent as `?organizationId=`, which the API requires for a SYSTEM_ADMINISTRATOR. Mock: one module-level store from `mock-bookings.ts` (an OWNER demo user sees only their properties' bookings; writes only for SYSTEM_ADMINISTRATOR / ORG_ADMIN / PUBLISHING_MANAGER, else 403; strict `YYYY-MM-DD` dates, integer `totalAmount ≥ 0`, calendar span ≤ 366 days, else 400; overlap filter, status / property / listing filters, 20 per page by default, calendar = confirmed stays + blocks overlapping the range); create / update reject an overlapping confirmed stay with `ApiError(409, { code: "BOOKING_OVERLAP", body.conflictingBookingId })`, update / cancel of a cancelled booking → 409 `CONFLICT`; `resetMockBookings()` for tests. Types in `src/types/booking.types.ts` |
| `messages.service.ts` | `listThreads(query)` (`GET /messages/threads?propertyId&page&limit` → `ThreadsPage`, `meta.unread`), `getThread(id)`, `listMessages(id, { page, limit })` (newest first, → `MessagesPage`), `startThread({ propertyId, recipientId?, subject?, body })` (`POST /messages/threads`, find-or-create), `send(threadId, body)`, `markRead(threadId)` — singles unwrap `{ data }`. Mock: one module-level store from `mock-messages.ts`, the acting user = `getUserByRole(readStoredRole())`; threads visible only to participants (404 otherwise), recipient resolution like the API (explicit recipient must be active and related to the property → else 400; default = OWNER → agent of the most recently updated listing, others → the owner; none → `ApiError(422, { code: "NO_RECIPIENT" })`), send / start move `last_message_at` and the sender's last read, `markRead` zeroes the caller's unread; `resetMockMessages()` for tests. Types in `src/types/message.types.ts` |
| `files.service.ts` | `upload(input)` — `UploadInput` = `UploadTarget` (`{ kind: "photo", listingId }`, `{ kind: "document", listingId, documentKind }`, `{ kind: "logo" \| "login-image", organizationId }`, `{ kind: "avatar", userId }`) + `file`, `meta?`, `organizationId?`, `signal?`: `validateUpload` (`lib/upload-rules.ts`, before any request) → `POST /files/presign-upload` → a **plain `fetch` `PUT`** to the presigned URL with exactly the returned `headers` (never `apiClient`: no `Authorization`, no cookies, no base URL; non-2xx / network → `ApiError(status \| 0, { code: "UPLOAD_FAILED" })`, an abort stays an abort) → `POST /files/commit` (entity from the kind, `entityId` = listing / organization / user; a document's `meta` gets `{ kind, fileName }`) → `{ key, url }`; branding (and any given `organizationId`) sends `?organizationId=` on presign + commit. A file the client or the API (`VALIDATION_ERROR` field `mimeType` / `sizeBytes`; a photo's `entityId` = the 50-photo limit → reason `limit`) refuses rejects with `UploadRejectedError(kind, reason)`; an aborted `signal` stops before the commit; other failures stay `ApiError` (503 `STORAGE_NOT_CONFIGURED`, 400 `FILE_NOT_UPLOADED`, 403, …). `presignDownload(key, organizationId?)` (`POST /files/presign-download` → `{ url, expiresAt }`; 404 `FILE_NOT_FOUND` for a row without an object), `deleteListingPhoto(listingId, photoId, organizationId?)` (`DELETE /listings/:id/photos/:photoId`). Mock: same validation, then an object URL stored in `mock-files.ts` (a document keeps one key per listing + kind, so a replace overwrites — and revokes — the previous one; avatars also through `setMockAvatar`, a logo / login image also into the mock branding store like the API commit; the replaced avatar / branding image is released); `presignDownload` returns the stored URL or the sample PDF; delete resolves. Types in `src/types/file.types.ts` |
| `organizations.service.ts` | `getAll`, `getById`, `getLimitsSource(orgId)` (the `SystemOrganization` behind the user-limit UI = `getById`), `create`, `update` (`PATCH`), `save(org, isNew)` (real `POST /organizations` or `PUT /organizations/:id` with `toOrganizationPayload(org)`; mock upserts), `delete`. Mock `getById` / `update` resolve auth org ids (`org-1`) through `findSystemOrgForOrgId`, and `update` / `save` mirror `name` / `city` into `mockData.organizations` (the auth ↔ system org link is by name) |
| `properties.service.ts` | `getAll` (`GET /properties` — the API scopes an OWNER to their own properties; the mock filters by org only), `getById`, `create` (`POST /properties`; the API takes `owner_id` and ignores `organization_id`), `update` |
| `reports.service.ts` | `getRevenue(orgId, range)`, `getOccupancy(orgId, range)` (real calls send `organizationId`, `from`, `to`). Mock: one deterministic pseudo-random point per day of the requested range (a day's value depends only on its date, so the dashboard's month and the reports page's 6 months agree) |
| `sessions.service.ts` | `getAll` (`GET /sessions`; mock: the seed first, then one `simulateSessionTick` per 30 s elapsed), `getConcurrent` (mock groups with `groupSessionsByUser`), `terminate`, `terminateAll`, `notifyUser`; `resetMockSessions()` for tests |
| `users.service.ts` | `getAll` (`?organizationId=`; without it — sysadmin — all users; the mock then reports each user's org as its system org id, `org-1` → `sysorg-1`, so `/admin/users` matches `useOrganizations()`), `getById`, `invite` (→ `INVITED`), `update(id, UpdateUserDto)` (`PATCH /users/:id`: name, phone, MFA), `updateRole`, `deactivate` (toggles `ACTIVE`/`INACTIVE`, `POST /users/:id/toggle-status`), `remove` (`DELETE /users/:id`), `restore` (`POST /users/:id/restore`), `resendInvite` (`POST /users/:id/resend-invite`). The mock branches mimic the API rules on the system org found by `findSystemOrgForOrgId`: invite / reactivate / restore throw `ApiError(403, { code: "USER_LIMIT_REACHED", body: { maxUsers, currentCount } })` when full; invite with a known email → `409 CONFLICT` (an invite into a system org id is stored under the mock auth org id via `mockUserOrgId`, so it shows up in `/org/users`); invite / reactivate / restore take a seat, deactivate frees one, remove frees one only for an `ACTIVE`/`INVITED` user (revoking an `INVITED` user deletes the row, anyone else becomes `REMOVED`); toggling an `INVITED`/`REMOVED` user, removing a `REMOVED` one, restore / resend on the wrong status → 409; a blank name on `update` → 400 |

### `USE_MOCKS` flag

**`src/lib/use-mocks.ts`**:
```ts
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== "false";
```

- Default (env var absent or `"true"`): **mocks on**.
- Set `VITE_USE_MOCKS=false` to hit the real API.

### Switching from mock to real API (Phase 2 pattern)

`src/lib/api-client.ts` is already wired:
- `BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:7003/api"` (keep the `/api` prefix — the refresh cookie is scoped to `/api/auth`)
- Every request uses `credentials: "include"` (sends the httpOnly `refresh_token` cookie)
- Attaches `Authorization: Bearer <getAuthToken()>` if present
- Throws `ApiError(status, message, { code?, body? })` on non-2xx — `code` is the API error code (e.g. `UNAUTHENTICATED`, `ACTIVE_SESSION_EXISTS`), `body` the parsed JSON
- `401 { message: "SESSION_TERMINATED" }` ⇒ clears the token, `emitSessionTerminated()`, throws with `code: "SESSION_TERMINATED"` (no refresh)
- Any other 401 ⇒ `refreshAccessToken()` — one single-flight raw `POST /auth/refresh` (concurrent 401s share it, a Web Lock `pms-auth-refresh` serialises it across tabs, and if the stored token already changed since the request was sent — another tab refreshed — that token is reused instead of replaying the rotated cookie, which the API treats as theft); success stores the new token and retries the original request **once**; failure clears the token, `emitUnauthenticated()` (once) and throws the original 401 — unless a sign-in stored a new token meanwhile, which is kept. When the refresh itself answers `401 SESSION_TERMINATED` (the cookie's session was ended by a sign-in elsewhere or a password reset — typical when the displaced tab's access token has already expired) it fires `emitSessionTerminated()` instead and the request throws `ApiError` with `code: "SESSION_TERMINATED"`; callers that pass `notifyTerminated: false` (logout, page-load restore) get a plain failure, unless another caller sharing the same refresh asked for the overlay. If the refresh request itself never completes (network error, or aborted because the page reloaded mid-refresh) the session is kept — no token clear, no event — and the original 401 is thrown; signing out there would make the next page load skip the cookie restore. While `pms.signedOut` is set no refresh request is sent at all (the cookie is dead). Never refreshed: `/auth/login`, `/auth/refresh`, `/auth/confirm-session-override`, `/auth/logout`, `/auth/reset-password*`
- `SESSION_TERMINATED` on one of those auth endpoints (e.g. a deliberate logout) clears the token but does **not** emit the terminated event
- Exposes `apiClient.{get,post,put,patch,delete}`
- In mock mode none of this is reached — services return before calling `apiClient`

To switch a single service to real API: nothing to change — the `if (USE_MOCKS)` branch already exists in every service method. Just set `VITE_USE_MOCKS=false` and provide `VITE_API_URL`. To switch *one* method early, remove its `if (USE_MOCKS)` guard.

---

## 7. Key Components

> `src/components/ui/*` are shadcn primitives. The full list is at the end of this section. Below are project-specific components.

### Layout shells (`src/components/layout/`)

| File | Component | Purpose | Used by |
|---|---|---|---|
| `app-shell.tsx` | `AppShell`, `ShellSwitch` | Root wrapper: `ThemeProvider` > `AuthProvider` > `ShellSwitch` (+ `RealtimeProvider` (real mode only, §5 Realtime), `Toaster`, `DemoConfigPanel` (renders only in mock mode), `SessionTerminatedOverlay`). `ShellSwitch` returns a bare `<Outlet />` for `AUTH_ROUTES` (`/login`, `/reset-password`, `/unauthorized`), a bare `<AuthGate><Outlet /></AuthGate>` for `BARE_PREFIXES` (`/system`), and otherwise `AuthGate` > `LoadingProvider` > `ImpersonationBanner` + `Sidebar` + `Topbar` + main content. It decides by the path of the **rendered** leaf match (not `location`, which already points at the target mid-navigation). | `__root.tsx` |
| `sidebar.tsx` | `Sidebar` | Renders `ROLE_NAV[role]` from `src/lib/roles.ts`; props: none (reads context). A `liveBadge` name is resolved through `LIVE_BADGES` (the only nav badges) — `"unreadMessages"` (OWNER `/owner/messages`) renders `UnreadMessagesBadge` = `useUnreadThreadCount()` (tone `info`; nothing while loading, on error or at 0 — refreshed by the `message:*` realtime invalidation and the message mutations). | `AppShell` |
| `topbar.tsx` | `Topbar` | Breadcrumb, theme toggle, language switcher, `NotificationsBell`. | `AppShell` |
| `notifications-bell.tsx` | `NotificationsBell` | Notification dropdown on `useNotificationsPreview()` (5 newest; badge = `meta.unread`): a click marks the row read and navigates to `notificationHref(n, role)` (closing the menu), "mark all as read" = `useMarkAllNotificationsRead`; inline loading / error (retry) / empty text. Refreshes live through the realtime `notification:new` invalidation in real mode. | `Topbar` |
| `page-placeholder.tsx` | `PagePlaceholder` | Reusable "coming soon" page; props: `title`, `description`, `children?`. | `/admin/settings/` (General) |
| `legacy-redirect.tsx` | `LegacyRedirect` | Body of a legacy Romanian route: `<Navigate replace>` to `legacyRedirect(path, role)`; renders nothing until the session is authenticated. Props: `path` (`LegacyPath`). | the 11 legacy redirect routes (§3) |
| `sidebar-user-menu.tsx` | `SidebarUserMenu` | Avatar (`UserAvatar`: uploaded avatar, else initials) + role switcher + Account Settings + Switch Role + Logout. | `Sidebar` |

### Alternate shells (`src/components/layouts/`)
| File | Component | Purpose | Used by |
|---|---|---|---|
| `system-admin-shell.tsx` | `SystemAdminShell` | Dedicated chrome for `/system/*` (own nav: dashboard, organizations, users, sessions, audit, logs, security, access-control, settings, activity). | `system.tsx` layout route |
| `system-placeholder.tsx` | `SystemPlaceholder` | Placeholder body for unbuilt system pages. | system route stubs |

### Dashboards (`src/components/dashboards/`)
| File | Component | Renders for role |
|---|---|---|
| `owner-dashboard.tsx` | `OwnerDashboard` | OWNER — properties `useProperties` + listing status `useListings` → `buildOwnerRows` (first `OWNER_DASHBOARD_ROWS` = 3 rows); KPIs from the data (property count + cities, `LIVE` listings) and the current month's `useRevenueReport` / `useOccupancyReport` (`currentMonthRange()` — local date-only `from` = the 1st, `to` = today, so the query key is stable for the day); per-property occupancy / revenue = `DEMO_OWNER_STATS` in mock mode, "—" in real mode (the reports are org-level); the "+x % vs last month" hint is mock-only |
| `agent-dashboard.tsx` | `AgentDashboard` | AGENT — `useListings` filtered by `assigned_agent_id === currentUser.id` + `useProperties` for name / city → `buildAgentRows`; checklist % from `useListingChecklistPercents` for `DRAFT\|IN_PROGRESS\|RETURNED_TO_AGENT` rows (later statuses = 100 %; mock mode overlays `DEMO_CHECKLIST_PROGRESS`); KPI counts from `countAgentRows`; **Send** (`IN_PROGRESS\|READY_FOR_APPROVAL` with a 100 % checklist — `canSendForApproval`, the editor's gate; the demo list-3 is seeded at 100 % so demo mode can send) = `useSubmitListingForApproval` — a 422 `CHECKLIST_INCOMPLETE` (e.g. a stale checklist) toasts the failing sections like the editor (`listingSubmitErrorToast`); Edit / View link to `/listings/$id/edit` |
| `publishing-manager-dashboard.tsx` | `PublishingManagerDashboard` | PUBLISHING_MANAGER — queue from `useApprovalQueue()`, Approved / Live / Suspended+Archived from `useListings` via `buildManagerSections(listings, queue, today)`; agent / owner names from the list items (`assigned_agent_name` / `owner_name`, queue: `agent_name`), property details for the preview dialog from `useProperties`. Approve / Return (≥ `RETURN_REASON_MIN`) / Suspend (≥ `SUSPEND_REASON_MIN`) / Publish through the `use-approvals` hooks (approve / return enabled by `reviewActions(status)`, every action disabled while one is in flight, failures toast `apiErrorMessage`); **Reactivate** (only `SUSPENDED` — `canReactivate`) = approve then publish (`SUSPENDED → APPROVED → LIVE`). Lists refresh through the hooks' `["approvals"]` / `["listings"]` / `["ota"]` invalidation — no in-place mutation. KPIs: queue length, "approved today" = `APPROVED\|LIVE` listings whose `updated_at` is today's local date, "published" = `LIVE` count. The API returns no suspension reason, so the reason shown is the one entered in this session (local state; mock mode seeds `DEMO_SUSPENSION_INFO`), else `noReason` with the `updated_at` date. Price override is a local toast; "View on OTA" links to `/manager/ota`. Weekly stats, the activity timeline, the demo OTA "last sync" and the "mockup" badge are mock-only (hidden in real mode) |
| `super-user-dashboard.tsx` | `SuperUserDashboard` | ORG_ADMIN (filename predates the rename) — org from `useOrganization(orgId)`, users `useUsers(orgId)` without `REMOVED` (`visibleAdminUsers`), properties / listings from `useProperties(orgId)` / `useListings(orgId)` (live = `LIVE` count), revenue = the current month's `useRevenueReport` (`currentMonthRange()`); the one-row organizations table uses the same data; "OTA incidents" stays a `0` placeholder; skeletons + inline `QueryErrorState` |

Mock mode: the demo owner's properties and the demo agent's listings span both mock orgs (and the mock approval queue is not org-scoped), so the owner, agent and publishing-manager dashboards query without an org id in mock mode (rows are still filtered to the signed-in owner / agent); real mode passes `organization.id`. Loading skeletons and an inline `QueryErrorState` on both.

### Auth (`src/components/auth/`)
| File | Component | Purpose |
|---|---|---|
| `auth-layout.tsx` | `AuthLayout` | Two-column login/reset layout with tenant branding image |
| `active-session-dialog.tsx` | `ActiveSessionDialog` | Shown when login detects an existing session conflict |
| `session-terminated-overlay.tsx` | `SessionTerminatedOverlay` | Full-screen blocker when the session is killed remotely (listens to `onSessionTerminated`); its buttons navigate to `/login` or `/reset-password` first and then call `useAuthSession().clearSession()` (no API call; clearing first would let `AuthGate` redirect to `/login`) |
| `auth-gate.tsx` | `AuthGate` | Wraps every non-`AUTH_ROUTES` branch of `ShellSwitch`: full-screen spinner while `status === "loading"`, `navigate("/login", { replace })` when `"unauthenticated"` (adds `?reason=session_expired` only when `sessionLost`), an `errors.tryAgain` message + `common.retry` button (`refreshSession()`) when `"error"`, children when `"authenticated"`. Always renders children in mock mode. |

### Org (`src/components/org/`)
| File | Component | Purpose |
|---|---|---|
| `add-user-modal.tsx` | `AddUserModal` | Invite / edit a user — RHF + Zod, through `useInviteUser` / `useUpdateUser` / `useUpdateUserRole` / `useDeactivateUser` (see §5 User-limit system) |
| `org-branding-section.tsx` | `OrgBrandingSection` | Branding editor for one org (props `orgId`, `orgName`, `showHeader?`, `showIdentity?`): logo, login image, tagline, primary color + live preview; `useBranding` / `useUpdateBranding`; logo / login image upload through `useUploadBrandingImage` (committed at once, merged into the draft), URL entry as an alternative (§5 Branding system) |

### Audit (`src/components/audit/`)
| File | Component | Purpose |
|---|---|---|
| `audit-log-view.tsx` | `AuditLogView` | Filters card + paginated, expandable audit table on `useAuditLog` (see §3 Audit). Props: `showOrganizationFilter?`, `organizationId?` + `onOrganizationIdChange?` (controlled organization filter, else local state), `popoverClassName?` (`/system/audit`) |

### System (`src/components/system/`)
| File | Component | Purpose |
|---|---|---|
| `organization-form-drawer.tsx` | `OrganizationFormDrawer` | Create/edit `SystemOrganization` (RHF + Zod); shared by `/system/organizations` and `/admin/organizations` (both save through `useSaveOrganization`). `onSave` returns `Promise<boolean>`; the drawer closes only on `true`, so a rejected save keeps the input. Props: `open`, `onOpenChange`, `organization` (`SystemOrganization \| null` — `null` = create mode; edit is derived via `isEdit = !!organization`), `allSubdomains`, `onSave`. There is no `mode` prop. |

### Admin / Properties / Listings / Shared
| File | Component | Purpose |
|---|---|---|
| `admin/users-table.tsx` | `UsersTable` | Paginated users table used by `/admin/users`, `/org/users`, `/utilizatori` |
| `properties/add-property-dialog.tsx` | `AddPropertyDialog` | 3-step add-property wizard (props `open`, `onOpenChange`, `ownerId`, `organizationId`); saves through `useCreateProperty` (invalidates `["properties"]`), keeps the 1.2 s success state before closing, toasts `property.wizard.saveFailed` + the API message on failure |
| `listings/listing-status-badge.tsx` | `ListingStatusBadge`, `getListingStatusLabel(status)` | Badge for all 9 `ListingStatus` values; styles via `STATUS_CLASS`; labels via i18n `listing.status.${status}` |
| `listings/listing-photos-tab.tsx` | `ListingPhotosTab`, `EditorPhoto` | Editor photo grid (props `listingId`, `photos`, `requiredCount`, `locked`, `onUploaded?` / `onRemoved?` — demo-state callbacks): multi-select upload, confirm-then-delete (§4 Editor) |
| `listings/listing-documents-tab.tsx` | `ListingDocumentsTab`, `DocumentMissingBadge` (also on the manager review) | Editor documents list (props `listingId`, `documents`, `locked`, `onUploaded?` — demo state): upload / replace dialog with a file picker, download (§4 Editor) |
| `shared/demo-config-panel.tsx` | `DemoConfigPanel` | **Mock mode only** (returns `null` when `USE_MOCKS` is false). Floating panel: language, demo branding org (invalidates `["branding"]`), user-limit presets 300 / 285 / 150 for `sysorg-1` (invalidate `["organizations"]`), simulate session terminated. The only component allowed to write `src/data/*` directly |
| `shared/query-error-state.tsx` | `QueryErrorState` | Inline error for a failed query (`errors.tryAgain` + `common.retry` button). Props: `onRetry` |
| `shared/logo-brand.tsx` | `LogoBrand` | Tenant logo (or text fallback). Props: `branding` (required `TenantBranding`), `size?`, `showName?`, `className?` |
| `shared/user-avatar.tsx` | `UserAvatar` | A user's avatar image (`useUserAvatarUrl`) with the initials fallback. Props: `user`, `className?`, `fallbackClassName?` — sidebar user menu, system admin shell, `/settings/profile`, `/admin/users` |
| `shared/user-limit-bar.tsx` | `UserLimitBar` | Progress bar; props `maxUsers`, `currentUserCount`, `showWarning?` (callers pass `useOrganizationLimits()` values) |

### `src/components/ui/` (shadcn primitives — filenames only)
```
accordion, alert-dialog, alert, animated-progress, aspect-ratio, avatar, badge, breadcrumb,
button, calendar, card, carousel, chart, checkbox, collapsible, command, context-menu,
dialog, drawer, dropdown-menu, empty-state, form, hover-card, input-otp, input, label,
loading-button, loading-skeletons, menubar, navigation-menu, pagination, popover, progress,
radio-group, resizable, scroll-area, select, separator, sheet, sidebar, skeleton,
skeletons, slider, sonner, switch, table, tabs, textarea, toggle-group, toggle, tooltip,
validated-input
```

---

## 8. Hooks and Utilities

### Custom hooks (`src/hooks/`)

| File | Returns | Use when |
|---|---|---|
| `use-app-translation.ts` | re-exports `useTranslation` as `useAppTranslation` | Anywhere you need `t()` (alias kept for backwards compatibility) |
| `use-language.ts` | `{ currentLanguage, supportedLanguages, changeLanguage, isEnglish, isRomanian }` | Language switchers, conditional copy |
| `use-mobile.tsx` | `useIsMobile()` → `boolean` (true when viewport < 768 px); `useMobileState()` → `boolean \| undefined` (`undefined` until measured on the client) | Responsive branches (`useMobileState` when the first render must not assume desktop) |
| `use-organization-limits.ts` | `OrganizationLimits & { isLoading }` — `{ organizationId, organizationName, maxUsers, currentUserCount, remainingSlots, usagePercent, isAtLimit, isNearLimit, canAddUser, limitStatus, isLoading }` (from `useOrganizationLimitsQuery` + `deriveOrganizationLimits`) | User-limit UI, gate invite buttons |
| `use-user-avatar.ts` | `string \| null` — `useUserAvatarUrl(user)`: `userAvatarUrl(user)` through `useSyncExternalStore(subscribeMockAvatars)`, so a demo avatar upload re-renders every avatar (real mode: the new URL arrives with `refreshSession()` / the user queries) | `UserAvatar` |
| `use-tenant-branding.ts` | `TenantBranding` (through `useBrandingBySlug` / `useBranding`, source from `resolveBrandingSource`) | Anywhere branding is rendered (login / reset-password screens) |

### Query hooks (`src/hooks/queries/`)
Each file colocates `*Keys`, query hooks, and mutation hooks for one domain. Mutations invalidate the relevant keys on success.

| File | Queries | Mutations | Key namespace |
|---|---|---|---|
| `use-auth.ts` | — | `useLogin`, `useLogout`, `useResetPassword` | — |
| `use-branding.ts` | `useBranding(orgId)`, `useBrandingBySlug(slug)` (staleTime 5 min) | `useUpdateBranding` (invalidates `["branding"]`) | `brandingKeys`: `["branding", "org", orgId]`, `["branding", "slug", slug]` |
| `use-listings.ts` | `useListings(orgId?)`, `useListing(id)` (→ `ListingDetail`), `useListingChecklist(id)`, `useListingChecklistPercents(ids)` (→ `Record<id, 0–100>` over `listingKeys.checklist`, missing while loading; staleTime 1 min) | `useCreateListing`, `useUpdateListing`, `useTransitionListingStatus` (`{ id, status, reason? }`; a transition to `LIVE` also invalidates `["ota"]`), `useSubmitListingForApproval` (id; invalidates on settled — a later step can fail after earlier ones changed the status) | `listingKeys` (transition/submit also invalidate `["approvals"]`) |
| `use-approvals.ts` | `useApprovalQueue()` | `useApproveListing`, `useReturnListing`, `useSuspendListing` (`{ id, reason }`), `usePublishListing` — each invalidates `["approvals"]` + `["listings"]`, publish also `["ota"]` | `approvalKeys` |
| `use-ota.ts` | `useOtaChannels()` (polls every `OTA_POLL_INTERVAL_MS` = 3 s while `shouldPollOta(groups)` — any channel `PENDING\|SYNCING` — else stops; pure helper unit-tested), `useOtaAdapterInfo()` (`staleTime: Infinity` — it only changes with a redeploy; `/manager/ota` Sandbox badge) | `useConnectOta` (`{ listingId, platform, credentials }`), `useResyncOta`, `useDisconnectOta` — invalidate `["ota"]` | `otaKeys` (`channels` = `["ota", "channels"]`; `adapter` = `["ota-adapter"]`, deliberately outside the `["ota"]` prefix so mutations and `ota:sync-state` never refetch it) |
| `use-notifications.ts` | `useNotificationsPreview()` (`limit` `NOTIFICATIONS_PREVIEW_LIMIT` = 5 — rows + `meta.unread` / `meta.total`), `useNotificationsList({ readFilter, category })` (`useInfiniteQuery`, `NOTIFICATIONS_PAGE_SIZE` = 10, next page from `nextNotificationsPage(meta)` — unit-tested) | `useMarkNotificationRead`, `useMarkAllNotificationsRead`, `useDeleteNotification`, `useDeleteReadNotifications` — each invalidates `["notifications"]` on settle | `notificationKeys` (`all` = `["notifications"]`, `preview`, `list(filters)`) |
| `use-audit.ts` | `useAuditLog(query)` (`AuditQuery`: `page`, `limit`, `action`, `role`, `from`, `to`, `organizationId`; `placeholderData: keepPreviousData`) | — | `auditKeys` (`all` = `["audit"]`, `list(query)`) |
| `use-bookings.ts` | `useBookings(query, { enabled? })` (`keepPreviousData`), `useLatestBookings(query, count)` (the `count` latest check-ins newest first via the exported `fetchLatestBookings(list, query, count)`, which reads page 1 for the total, then the last page(s); `/owner/reports`), `useBookingCalendar({ from, to, propertyId? })` (`keepPreviousData`, so month navigation keeps the previous month), `useBooking(id, organizationId?)` | `useCreateBooking` (`{ input, organizationId? }`), `useUpdateBooking` (`{ id, data, organizationId? }`), `useCancelBooking` (`{ id, reason?, organizationId? }`) — invalidate `["bookings"]` + `["reports"]` | `bookingKeys` (`all` = `["bookings"]`, `list(query)`, `latest(query, count)`, `calendar(range)`, `detail(id)`) |
| `use-messages.ts` | `useMessageThreads(query)`, `useUnreadThreadCount()` (`listThreads({ page: 1, limit: 1 })` → `meta.unread`, the nav badge), `useMessageThread(id)`, `useThreadMessages(id)` (`useInfiniteQuery`, 50 per page newest first, next page from `nextPage(meta)` in `src/lib/pagination.ts`; render through `flattenThreadMessages(pages)` — oldest first, de-duplicated, since offset paging repeats a row when a message arrives between page loads — unit-tested) | `useStartThread`, `useSendMessage` (`{ threadId, body }`), `useMarkThreadRead` (threadId) — through `invalidateMessageThread(qc, threadId, { messages })`: thread lists + badge + that thread, plus its messages after a send / start | `messageKeys` (`all` = `["messages"]`, `threadLists`, `threads(query)`, `preview`, `thread(id)`, `messages(id)`) |
| `use-files.ts` | — | `useUploadListingPhotos(listingId)` (`File[]` → `FileUploadOutcome[]` via the exported `uploadSequentially(files, uploadOne)`: one at a time so server positions follow the selection, a per-file failure continues, a batch-fatal one — `isBatchFatalUploadError`: `STORAGE_NOT_CONFIGURED`, the photo limit, an API 401 / 403 / 404 (not a storage `UPLOAD_FAILED`) — marks the rest `skipped`; invalidates the listing detail on settle — its key prefixes the checklist's, so both refetch), `useUploadListingDocument(listingId)` (`{ documentKind, file }`), `useDeleteListingPhoto(listingId)` (photoId) — both invalidate the detail + checklist (the three listing hooks await that refetch, so the mutation stays pending until the new photos / documents are in the cache); the photo upload / delete carry `listingFileMutationKeys.uploadPhotos(id)` / `.deletePhoto(id)`, read back by `usePendingPhotoUploadCount(listingId)` (files in every pending batch) and `usePendingPhotoDeletes(listingId)` (every photo id being deleted) through `useMutationState` — so a remounted Photos tab still shows the in-flight work, `useDownloadDocument()` (call `download(key, { onError })` from the click handler: it opens a blank tab synchronously — inside the gesture, so popup blockers allow it — then points it at the `presignDownload` URL, or closes it on failure), `useUploadBrandingImage(orgId)` (`{ kind: "logo" \| "login-image", file }`; read back by `usePendingBrandingUploads(orgId)` (kinds in flight, from the mutation cache); patches `logoUrl` / `loginImageUrl` of the cached `brandingKeys.byOrg(orgId)` with `setQueryData` — no refetch, so other unsaved editor fields survive — and invalidates `["branding", "slug"]` + `orgKeys.all`), `useUploadAvatar()` (`{ userId, file }`; read back by `useIsAvatarUploading(userId)`; invalidates `["users"]`, and `refreshSession()` when `userId` is the signed-in user). Errors → `fileErrorMessage(err, t)`. Pure helpers unit-tested | `listingKeys`, `brandingKeys` |
| `use-organizations.ts` | `useOrganizations({ enabled? })`, `useOrganization(id)`, `useOrganizationLimitsQuery(orgId)` (→ `SystemOrganization`; derive with `deriveOrganizationLimits`) | `useCreateOrganization`, `useUpdateOrganization`, `useSaveOrganization` (`{ org, isNew }`), `useDeleteOrganization` — all invalidate `["organizations"]` and `["branding"]` | `orgKeys` (`all`, `detail(id)`, `limits(id)` = `["organizations", "limits", id]` — every key starts with `"organizations"`) |
| `use-properties.ts` | `useProperties(orgId?)`, `useProperty(id)` | `useCreateProperty`, `useUpdateProperty` | `propertyKeys` |
| `use-reports.ts` | `useRevenueReport(orgId, range)`, `useOccupancyReport(orgId, range)` | — | `reportKeys` (`all` = `["reports"]`) |
| `use-sessions.ts` | `useSessions` (polls every `SESSIONS_POLL_INTERVAL_MS` = 30 s — a fallback; in real mode `session:updated` pushes invalidate `["sessions"]` at once), `useConcurrentSessions` | `useTerminateSession`, `useTerminateAllSessions`, `useNotifyUser` | `sessionKeys` |
| `use-users.ts` | `useUsers(orgId?, { enabled? })`, `useUser(id)` | `useInviteUser`, `useUpdateUser` (`{ id, data }`), `useUpdateUserRole`, `useDeactivateUser`, `useRemoveUser`, `useRestoreUser`, `useResendInvite` — every data-changing one invalidates `["users"]` + `["organizations"]` (seat counters), and on a `USER_LIMIT_REACHED` error `["organizations"]` too | `userKeys` |

### Utilities (`src/lib/`)

| File | Exports |
|---|---|
| `user-list.ts` | `sortUsersInvitedFirst(list)` (`/org/users` order), `visibleAdminUsers(list)` (drops `REMOVED`), `filterAdminUsers(list, { search, orgId, role, status })` (`/admin/users` filter bar), `userMutationErrorMessage(err, t)` (`errors.userLimitReached` for `USER_LIMIT_REACHED`, else the API message, else `errors.tryAgain`) — pure, unit-tested |
| `tenant-branding.ts` | `DEFAULT_BRANDING`, `BrandingSource`, `resolveBrandingSource({ hostSlug, orgId, demoOrgId, useMocks })` (host slug → user org → demo org (mock only) → default) — pure, unit-tested |
| `demo-org.ts` | `DEMO_ORG_KEY`, `DEMO_ORG_EVENT`, `setDemoOrgId(id \| null)`, `getDemoOrgId()` (mock-mode demo branding org) |
| `mutation-errors.ts` | `apiErrorMessage(err, t)` (API message, else `errors.tryAgain`), `brandingSaveErrorMessage` (`409` → `errors.slugTaken`), `organizationSaveErrorMessage` (`403 LOCKED_FIELD` → `errors.lockedFields`), `listingSubmitErrorToast(err, t)` → `{ title, description }` (422 `CHECKLIST_INCOMPLETE` names the failing sections, else the API message; editor + agent dashboard), `startThreadErrorMessage(err, t, noRecipientKey)` (422 `NO_RECIPIENT` → the dialog's key, else `apiErrorMessage`; contact dialogs), `fileErrorMessage(err, t)` (`UploadRejectedError` → `files.errors.type` with the kind's formats / `files.errors.size` with its MB / `files.errors.empty` / `files.errors.photoLimit` (50); `STORAGE_NOT_CONFIGURED` → `files.errors.storageNotConfigured`, `UPLOAD_FAILED` / `FILE_NOT_UPLOADED` → `files.errors.uploadFailed`, `FILE_NOT_FOUND` → `files.errors.fileMissing`, 403 → `files.errors.forbidden`, else `errors.tryAgain`) — pure, unit-tested |
| `upload-rules.ts` | Client copy of the API upload contract (`api/CLAUDE.md` §7 — keep identical to `UPLOAD_RULES` in `api/src/modules/files/files.service.ts`): `UPLOAD_RULES` (kind → `{ mimeTypes, maxBytes }`), `MAX_LISTING_PHOTOS` (50), `validateUpload(kind, file)` → `{ ok: true } \| { ok: false, reason: "type" \| "empty" \| "size", maxMb, accept }` (MIME case / parameters ignored), `acceptAttr(kind)` (`<input accept>`), `allowedTypesLabel(kind)` (`"SVG, PNG, WebP"`), `maxUploadMb(kind)`, `formatFileSize(bytes, language)` (`"850 KB"` / `"2.4 MB"`, `"2,4 MB"` in `ro`), `normalizeMimeType`, `UploadRejectedError` (`kind`, `reason` — also `limit`, API only), `documentKindFromKey(key)` (`poze-pro` → `poze_pro`, `null` when unknown; inverse of `documentKeyFromKind`) — pure, unit-tested |
| `user-avatar.ts` | `userAvatarUrl(user)` — real mode `user.avatarUrl ?? null`; demo mode an avatar uploaded in this tab (`mockAvatarFor`) first — unit-tested |
| `admin-organizations.ts` | `AdminOrganizationFilter`, `filterAdminOrganizations(list, { search, status, plan })` (`/admin/organizations` filter bar) — pure, unit-tested |
| `api-errors.ts` | `apiErrorCode(err)`, `userLimitError(err)` → `{ maxUsers, currentCount } \| null` (403 `USER_LIMIT_REACHED`), `lockedFieldsError(err)` → `string[] \| null` (403 `LOCKED_FIELD`, `body.fields`), `isConflict(err)` (409), `validationErrorFields(err)` → `string[] \| null` (400 `VALIDATION_ERROR`, the `body.errors[].field` names) — pure, unit-tested |
| `organization-limits.ts` | `OrganizationLimits`, `NEAR_LIMIT_PERCENT` (90), `deriveOrganizationLimits(org \| null, fallbackName)` (near ≥ 90 % and below the limit, full at `current >= max`, missing org ⇒ full / `canAddUser: false`) — pure, unit-tested |
| `organization-payload.ts` | `toOrganizationPayload(org)` (drops `id`, `createdAt`, `totalUsers`, `totalOwners`, `superUser`, `currentUserCount`, `branding.organizationId` — the API rejects them), `toBrandingPatch(branding)` (drops `organizationId`), `ORG_ADMIN_EDITABLE_FIELDS`, `toOrgAdminPatch(draft, original)` (only changed name/address/city/county/contactEmail/contactPhone/website) — pure, unit-tested |
| `api-client.ts` | `ApiError` (`status`, `message`, `code?`, `body?`), `wsOrigin(baseUrl?)` (origin of `VITE_API_URL`, for the socket), `refreshAccessToken(staleToken?, notifyTerminated = true)` (single-flight, cross-tab locked; `notifyTerminated: false` turns a `SESSION_TERMINATED` refresh into a plain failure), `apiClient.{get,post,put,patch,delete}` (credentials include, refresh-on-401, `SESSION_TERMINATED` handling — see §6) |
| `auth-context.tsx` | `AuthProvider`, `useAuth()` (non-null, authenticated only), `useAuthSession()` (nullable), `useRole()`, `AuthStatus`, `AuthSessionValue`, `AuthContextValue` |
| `auth-routing.ts` | `resolveDashboardPath(role)`, `decideBootstrap({ hasToken, signedOut })` → `"fetch-me" \| "refresh-then-fetch-me" \| "unauthenticated"` (pure, unit-tested) |
| `auth-token.ts` | `AUTH_TOKEN_KEY`, `getAuthToken()`, `setAuthToken(token)`, `clearAuthToken()`, `onAuthTokenChange(cb)` (set / clear in this tab + `storage` event from other tabs; returns the unsubscribe), `readTokenClaims(token)` → `{ sub, sid, role, organization_id } \| null` (base64url JWT payload, no verification), `SIGNED_OUT_KEY`, `isSignedOut()`, `markSignedOut()`, `clearSignedOut()` (SSR-safe) — unit-tested |
| `realtime/realtime-connection.ts` | `RealtimeConnection` (`start()`, `stop()`), `RealtimeSocket`, `RealtimeSocketFactory`, `REALTIME_RETRY_MS`, `isRealtimeEnabled(useMocks, status)` — see §5 Realtime, unit-tested with a fake socket |
| `realtime/realtime-events.ts` | `handleRealtimeEvent(event, payload, ctx)`, `RealtimeEventContext` (`queryClient`, `getOwnSessionId`, `onSessionTerminated`, `onNotification?`) — see §5 Realtime, unit-tested |
| `change-language.ts` | `AppLanguage`, `SupportedLanguage`, `SUPPORTED_LANGUAGES`, `APP_LANGUAGES`, `changeLanguage(lang)`, `getCurrentLanguage()`, `isValidLanguage(lang)` |
| `demo-role.ts` | `ROLE_STORAGE_KEY`, `readStoredRole()` (mock-mode demo role, shared by `auth-context` and `authService.me`) |
| `delay.ts` | `delay(ms: number): Promise<void>` |
| `error-capture.ts` | `consumeLastCapturedError()` |
| `format-date.ts` | `dateFnsLocale(language)` (`ro*` → `ro`, else `enUS`; shared by every date-fns formatter), `formatDate(value, language)` — ISO date or date-time → `date-fns` `PP` in `en`/`ro` (unparseable values returned as-is); used by `/aprobari` and `/anunturi` |
| `format-amount.ts` | `formatAmount(value, currency)` — `ro-RO` grouped whole units + currency code (`/owner/calendar`, `/owner/reports`) |
| `listing-form.ts` | Listing editor form model: `FormState`, `AMENITIES` (+ `isKnownAmenity`; labels in `agent.editor.amenities.*`), `WEEKDAYS`, `PHOTO_SLOTS` (10), `emptyPhotoSlots(count)` (the editor grid's "add" tiles), `placeDemoPhotos(slots, urls)` (demo uploads into the first empty slots), `SECTION_KEYS`, `REQUIRED_DOCS`, `UploadedDocument` (`fileName`, `uploadedAt` ISO, storage `key`, `sizeBytes?`), `demoFormState(title, property?)`, `formStateFromDetail(detail, property?)`, `photosFromDetail(detail)` (by position), `documentsFromDetail(detail)` (by UI key; editor + manager review), `requiredDocsProgress(documents)` → `{ uploaded, total }`, `toUpdateListingDto(state)`, `unsavableFields(state)`, `checklistToSections(items)`, `checklistFailures(error)`, `documentKeyFromKind`, `isSectionKey` — pure, unit-tested |
| `listing-review.ts` | `reviewActions(status)` → `{ approve, return, suspend, publish }`, `MANAGED_STATUSES` (`APPROVED\|LIVE\|SUSPENDED`), `RETURN_REASON_MIN` (20), `SUSPEND_REASON_MIN` (10) — pure, unit-tested |
| `ota-rows.ts` | `/manager/ota` grid model: `OTA_PLATFORMS` (column order), `OtaCellState`, `OtaRow`, `toCellState(channel?)`, `buildOtaRows(listings, groups)` (rows carry the listing `status`), `latestSyncAt(groups)`, `canPush(row)` (`LIVE` only) — pure, unit-tested |
| `session-simulation.ts` | `simulateSessionTick(list, rng, now?)`, `simulateSessionTicks(list, ticks, rng, now?)` (capped at `MAX_TICKS_PER_READ`), `SIMULATION_TICK_MS` — one demo tick for the mock sessions: 1–3 activity bumps, sometimes a dropped session (never the current one, only above 10), sometimes a new session (~35 % suspicious); pure, never mutates the input, unit-tested with a seeded rng |
| `session-list.ts` | `groupSessionsByUser(list)` (→ `ConcurrentSessionGroup[]`, flagged = 2+ sessions with a suspicious one), `suspiciousIds(list)`, `newSuspiciousSessions(previousSuspiciousIds, list)` — pure, unit-tested |
| `dashboard-rows.ts` | Owner: `buildOwnerRows(properties, listings, ownerId, demoStats?)` (status of the latest listing), `latestListingByProperty(listings)` (most recently updated listing per property; also `/owner/properties` and `/agent/properties`), `DEMO_OWNER_STATS`, `OWNER_DASHBOARD_ROWS`, `countLiveListings`, `currentMonthRange(now?)`. Agent: `buildAgentRows(listings, properties, agentId, checklistById)`, `agentChecklistProgress(listing, checklistById)` (fetched % for `CHECKLIST_STATUSES`, else 100; also `/agent/properties`), `checklistPercent(items)`, `canSendForApproval(row)`, `countAgentRows(rows)`, `CHECKLIST_STATUSES`, `SENDABLE_STATUSES`, `DEMO_CHECKLIST_PROGRESS`. Publishing manager: `buildManagerSections(listings, queue, today)` → `{ queue, ready, live, suspended, approvedToday, published }` (`ManagerRow` with agent / owner names), `localDateKey(value)` (local `YYYY-MM-DD` of a date-only or timestamp `updated_at`), `canReactivate(row)` (`SUSPENDED` only), `DEMO_SUSPENSION_INFO` — pure, unit-tested |
| `notification-display.ts` | `notificationCategory(n)` (demo `payload.category`, else `LISTING_APPROVED\|LISTING_PUBLISHED` → approval, `LISTING_RETURNED` → return, the rest → system), `categoryToTypes(category)` (API `type=` list; empty for `listing\|booking\|message`), `notificationText(n, t)` (`payload.i18nKeys` → translated keys, else the raw strings), `notificationHref(n, role)` (`payload.href`, else `payload.listingId` → AGENT `/listings/$id/edit`, PUBLISHING_MANAGER / ORG_ADMIN `/manager/listings/$id/review`, OWNER `/owner/listings/$id/preview`, else `null`) — pure, unit-tested |
| `audit-display.ts` | `AUDIT_ACTIONS` (every API action string + demo `auth.login` / `ota.sync_error`), `auditActionLabel(action, i18n)` (`audit.actions.<action with . and - as _>`, the raw action when the key is missing), `auditTone(action)` (`ota.sync_error` → error, `listing.return` → warning, else neutral), `auditSummary(entry, i18n)` (demo `summary`, else `audit.summary` with actor / action / resource), `auditResource(entry)` (demo `entityLabel`, else `Entity id`), `auditDetails(entry)` (flattened `before` / `after` + IP / user agent) — pure, unit-tested |
| `booking-calendar.ts` | `toYmd(date)` (local day, = `localDateKey`), `monthRange(year, month)` → `{ from, to }`, `bookingOnDay(bookings, ymd)` (confirmed, `check_in ≤ d < check_out`), `blockOnDay` / `isBlockedDay(blocks, ymd)` (`start_date ≤ d ≤ end_date`), `monthStats(bookings, year, month)` (bookings of **one** property) → `{ bookedDays, availableDays, estimatedRevenue }` (per-night share, rounded), `occupancyPct`, `guestShort(name)`, `newestFirst(bookings)` (`check_in` then `created_at`, descending), `groupByProperty(rows)` (`Map` by `property_id`) — pure, unit-tested (for `/owner/calendar`, step 5.4, and `/owner/properties`) |
| `agent-properties.ts` | `/agent/properties` rows: `buildAgentPropertyRows(properties, listings, agentId)` → `AgentPropertyRow[]` (`property`, `listing`, `ownerName`, `lastActivity`; sorted returned → in progress → …, then latest activity), `checklistListingIds(rows)` — pure, unit-tested |
| `owner-properties.ts` | `/owner/properties` figures: `ownerPropertyStats(bookings, propertyIds, year, month)` → `Map<id, { occupancy, revenue }>` (as `/owner/calendar`) — pure, unit-tested |
| `report-months.ts` | `MONTH_KEYS`, `lastMonthsRange(n, today)`, `aggregateMonthly(series, "sum" \| "mean")` → `{ monthKey, year, value }[]`, `monthOverMonthPct(current, previous)` (`null` when previous is 0), `transactionRow(booking, today)` → `{ type, status }` (cancelled → refunded cancellation, checked out → paid, else pending), `monthRevenue(series, today)` → `{ current, changePct }` (month to date vs the same days of last month), `sumFrom(series, from)`, `chartRows(months, label)`, `signedPct(n)`, `averageBookingValue(bookings)` — pure, unit-tested (`/owner/reports`) |
| `message-display.ts` | `counterpart(thread, myId)`, `avatarColor(id)` (stable class from a fixed palette), `messagePreview(text, max = 60)`, `messageText(message, t)` (demo `body_key` translated, else `body`), `messageTime(iso, language, now?)` (`HH:mm` on `now`'s day, else `d MMM, HH:mm`, date-fns `en` / `ro`) — pure, unit-tested (`/owner/messages`) |
| `pagination.ts` | `PageMeta`, `nextPage(last)` (the `getNextPageParam` of every infinite list — `nextNotificationsPage` is an alias), `paginate(rows, page, limit)` (mock services), `toQueryString(params)` (drops `undefined` / `""`) — pure, unit-tested |
| `query-retry.ts` | `shouldRetryQuery(failureCount, error)` — the `QueryClient` default `retry` (`src/router.tsx`): a 4xx `ApiError` fails at once (so not-found states show immediately), anything else retries up to `MAX_QUERY_RETRIES` (3); `retryFailed(...queries)` — an `onRetry` for `QueryErrorState` that refetches only the failed queries (`/owner/reports`) |
| `error-page.ts` | `renderErrorPage(): string` (SSR error HTML) |
| `i18n.ts` | default `i18n` (initialized), `LANGUAGE_STORAGE_KEY` |
| `loading-context.tsx` | `LoadingProvider`, `useLoading()` → `{ isPageLoading, pathname, simulateLoading(ms?) }` |
| `permissions.ts` | `ROLE_HIERARCHY`, `hasMinimumRole`, `isSystemAdmin` |
| `legacy-routes.ts` | `LEGACY_PATHS`, `LegacyPath`, `legacyRedirect(path, role)`, `LegacyTarget` (its return type) — the legacy Romanian URL → modern route map (§3) — pure, unit-tested |
| `roles.ts` | `Role`, `RoleMeta`, `NavItem` (`liveBadge?: "unreadMessages"` computed by the sidebar; there are no static badges), `ROLES`, `ROLE_NAV`, `ROLE_ORDER` |
| `session-events.ts` | `onSessionTerminated(cb)`, `emitSessionTerminated()`, `onUnauthenticated(cb)`, `emitUnauthenticated()` (refresh failed) — each `on*` returns an unsubscribe fn |
| `tenant-host.ts` | `getTenantSlugFromHost(host?)` |
| `theme-context.tsx` | `Theme` (`"light"|"dark"|"system"`), `ThemeProvider`, `useTheme()` → `{ theme, resolvedTheme, setTheme }` |
| `time-ago.ts` | `formatTimeAgo(iso, t)` |
| `use-mocks.ts` | `USE_MOCKS: boolean` |
| `utils.ts` | `cn(...inputs)` (clsx + tailwind-merge) |

---

## 9. i18n System

### Supported languages
Defined in `src/lib/change-language.ts`:
```ts
export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English",  nativeLabel: "English", flag: "🇬🇧" },
  { code: "ro", label: "Romanian", nativeLabel: "Română",  flag: "🇷🇴" },
] as const;
export type AppLanguage = "en" | "ro";
```
Default language: **English (`en`)**. Fallback: **English**.

### Translation files
- `src/locales/en.json`
- `src/locales/ro.json`

Both files share the **same key tree** under a single i18next namespace called `translation`. Top-level namespaces (38):
`common, nav, navCaption, auth, roles, roleDescriptions, system, listing, property, dashboard, approvals, reports, calendar, ota, inbox, notifications, admin, settings, developer, errors, files, onboarding, orgAdmin, messages, listingPreview, app, agent, manager, adminUsers, superDashboard, placeholder, anunturi, aprobari, notificationsPage, demo, indexDashboard, audit, adminOrgs`.

### Bootstrap — `src/lib/i18n.ts`
```ts
const STORAGE_KEY = "app-language";
const initialLng = typeof window !== "undefined"
  ? localStorage.getItem(STORAGE_KEY) || "en"
  : "en";

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ro: { translation: ro } },
  lng: initialLng,
  fallbackLng: "en",
});
export { STORAGE_KEY as LANGUAGE_STORAGE_KEY };
```

### `changeLanguage()` — `src/lib/change-language.ts`
```ts
export function changeLanguage(lang: AppLanguage) {
  i18n.changeLanguage(lang);
  if (typeof window !== "undefined") {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }
}
```

### How to add a new translation key
1. **Choose the right namespace** in `en.json` (or create one only if no existing namespace fits — prefer existing).
2. **Add the key to BOTH `en.json` AND `ro.json`** at the same path. Romanian copy is mandatory; falling back to English breaks the Romanian UX.
3. **Use it in a component:**
   ```tsx
   import { useTranslation } from "react-i18next";
   const { t } = useTranslation();
   return <h1>{t("namespace.subkey")}</h1>;
   ```
4. **Interpolation:** `t("greeting", { name: "Andrei" })` against `"greeting": "Bună, {{name}}"`.
5. **Pluralization:** use i18next standard `_one`/`_other` suffixes; pass `{ count: n }`.
6. **Never** call `t("...", "Romanian fallback string")` — the fallback masks missing keys. Add the key to both JSON files instead.

---

## 10. Coding Conventions

### Definition of done — every change must satisfy these
- **Translations are mandatory.** Any change that adds or alters user-visible text must ship full i18n support: every new string goes through `t("…")` and every new key is added to **both** `src/locales/en.json` **and** `src/locales/ro.json` at the same path. Never hard-code UI copy, and never use the `t("key", "Fallback")` overload. See §9 (how to add a key) and §11 (i18n rules).
- **Keep the docs in sync.** Any infrastructure or architectural change — new/removed dependency, build/deploy config, route structure, service/data layer, state-management approach, multi-tenant/branding wiring, environment variables, or the mock→real API switch — must be reflected in **`README.md`** (and in this `CLAUDE.md` where the relevant section describes it). Treat the docs as part of the change, not a follow-up.

### File naming
- Routes: **dot-separated kebab-case**, matching the URL. `owner.calendar.tsx` → `/owner/calendar`. `listings.$id.edit.tsx` → `/listings/$id/edit`.
- Components: **kebab-case filenames**, **PascalCase exports**. `add-user-modal.tsx` exports `AddUserModal`.
- Hooks: `use-*.ts(x)`, exported as `useThing`.
- Services: `*.service.ts` exporting a single `thingsService` object (or named functions).
- Types: `*.types.ts` exporting interfaces/types only.
- Path alias: **`@/` always points to `src/`** (`tsconfig.json` → `paths`).

### Component structure pattern
```tsx
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";

interface ThingProps { /* ... */ }

export function Thing({ ... }: ThingProps) {
  const { t } = useTranslation();
  const { role } = useAuth();
  // 1. hooks
  // 2. derived state (useMemo)
  // 3. handlers
  // 4. early returns (loading, access)
  // 5. JSX
}
```
- Use **named exports** for shared components.
- Routes export a `Route` const via `createFileRoute("...")({ component: RouteComponent })`, then a colocated `RouteComponent` function below.

### Forms — React Hook Form + Zod
Use this pattern everywhere there is an input form. Existing examples: `src/routes/login.tsx`, `src/routes/reset-password.tsx`, `src/components/org/add-user-modal.tsx`, `src/components/system/organization-form-drawer.tsx`.

```tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

const schema = z.object({
  email: z.string().email({ message: t("errors.invalidEmail") }),
});
type FormValues = z.infer<typeof schema>;

const form = useForm<FormValues>({
  resolver: zodResolver(schema),
  defaultValues: { email: "" },
});

const onSubmit = form.handleSubmit(async (values) => {
  try {
    await mutation.mutateAsync(values);
    toast.success(t("..."));
  } catch (e) {
    toast.error(t("errors.generic"));
  }
});
```
Render fields with `<Form>` / `<FormField>` from `src/components/ui/form.tsx`.

### State management rules

| Use | When |
|---|---|
| `useState` | Local UI state contained in one component (open/closed, current tab, controlled input mirror) |
| **React Context** (`AuthProvider`, `ThemeProvider`, `LoadingProvider`) | Cross-cutting app-wide state. **Add new Context sparingly.** |
| **TanStack Query** (`useQuery`, `useMutation`) | Anything that originates from a service (`src/services/*`). Always go through the matching `src/hooks/queries/*` hook — do not call services directly from components. |
| Browser events (`window.addEventListener`) | Only the mock-only `demo-org-id-change`. Users, user limits and branding refresh through query invalidation instead. |
| **Zustand** | **Not used.** Do not introduce it without a strong reason. |

### Toasts (sonner)
```tsx
import { toast } from "sonner";
toast.success(t("orgUsers.invited"), { description: t("orgUsers.invitedDesc") });
toast.error(t("errors.generic"));
```
The `<Toaster />` is mounted once inside `AppShell`.

### Error handling
- Services throw `ApiError` (from `src/lib/api-client.ts`) for non-2xx; mock paths throw plain `Error`.
- Mutations: catch in the handler, `toast.error(t("..."))`.
- Queries: surface via `query.error` and render an inline error state — do not toast on query errors (too noisy on refetch).
- SSR-level errors are caught by the request middleware in `src/start.ts` and rendered via `renderErrorPage()` from `src/lib/error-page.ts`. The Cloudflare Worker (`src/server.ts`) also unwraps swallowed h3 errors.

### TypeScript rules
- `strict: true` (`tsconfig.json`). **Never** disable it.
- **No `any`.** Use `unknown` + narrowing, or define a proper interface in `src/types/`.
- All exported functions/components have explicit prop / parameter types.
- Use string-literal unions over string `enum`s (matches the `Role` and `ListingStatus` pattern).
- Path alias only: `import { x } from "@/lib/..."`, never relative `../../`.

---

## 11. What Never To Do

### Breaks multi-tenancy
- **Do not read `localStorage` directly** for org/role/branding inside components. Always go through `useAuth()`, `useTenantBranding()`, or `useOrganizationLimits()`.
- **Do not hard-code an `organizationId`** in queries or service calls. Always pass `useAuth().organization?.id`.
- **Do not bypass the tenant-resolution priority** (host → user.org → demo-org-id → default) by reading hostnames directly in components.
- **Do not store org-scoped data globally** (module-level singletons). Always scope by `orgId`.

### Breaks the listing state machine
- **Do not mutate `listing.status` directly.** Always go through `listingsService.transitionStatus(id, status)` (or the `useTransitionListingStatus` mutation).
- **Do not let agents transition past `READY_FOR_APPROVAL`/`PENDING_APPROVAL`.** Only `PUBLISHING_MANAGER` flows to `APPROVED`/`RETURNED_TO_AGENT`/`SUSPENDED`.
- **Do not weaken the submission gate.** All 7 sections in `listings.$id.edit.tsx` must equal `"done"`; do not change `canSubmit` to anything other than `overallProgress === 100`.
- **Do not add a new `ListingStatus` value** without updating: `src/data/mockData.ts`, `src/types/listing.types.ts`, `STATUS_CLASS` in `listing-status-badge.tsx`, and the `listing.status.*` i18n keys in **both** `en.json` and `ro.json`.

### Breaks i18n
- **Never hard-code user-visible strings.** Every string in JSX must come from `t("...")`.
- **Never add a key to only `en.json`.** Always add to both `en.json` and `ro.json`.
- **Never use the fallback-string overload** `t("key", "Fallback text")` — it silently masks missing translations.
- **Do not format dates/numbers manually** in a way that ignores locale — use `date-fns` with the language from `useLanguage()` or i18next's interpolation.
- **Do not change `LANGUAGE_STORAGE_KEY`** (`"app-language"`) or the default language without a coordinated migration.

### Breaks the user-limit system
- **Do not add or remove a user outside the `use-users` mutation hooks** — the hooks invalidate `["organizations"]`, and the mock `usersService` keeps the seat counter (`increment/decrementOrgUserCount`) in step like the API does.
- **Do not gate the invite button on a stale local count.** Always read `useOrganizationLimits().canAddUser`.
- **Do not exceed `maxUsers`** even in mock flows; surface the error and disable the action.
- **Do not set `maxUsers` from the org admin UI** — only `SYSTEM_ADMINISTRATOR` may change it (`/system/organizations`).
- **Do not write the mock limit counters without invalidating `["organizations"]`** — `useOrganizationLimits` is a query; nothing else refreshes it.

### TypeScript rules that must never be violated
- **No `any`** anywhere in `src/`. (`unknown` + narrowing is fine.)
- **No `// @ts-ignore` / `// @ts-expect-error`** without a comment explaining why and a TODO.
- **No relative imports** that traverse upward (`../../...`). Use `@/`.
- **No editing `src/routeTree.gen.ts`** — it is regenerated by `@tanstack/router-plugin`.
- **No re-adding `tanstackStart`, `viteReact`, `tailwindcss`, `tsConfigPaths`, `cloudflare`, or `componentTagger`** to `vite.config.ts` — they are owned by `@lovable.dev/vite-tanstack-config`.
- **No Node-only npm packages** in code that runs on the Worker (server functions, SSR). The runtime is Cloudflare Workers with `nodejs_compat` — `child_process`, `sharp`, `puppeteer`, native addons are unavailable.
- **No Zustand, Redux, MobX, jotai, recoil** — current convention is Context + TanStack Query.
- **No `react-router-dom`** — this app uses `@tanstack/react-router` exclusively.

---

## 12. Current Phase and What Comes Next

### Phase 1 — mock data (still the default demo mode)
- Mock data lives in `src/data/*.ts` as in-memory stores; every service method has an `if (USE_MOCKS)` branch returning it after a `delay(...)`. Routes and components do not import `src/data/*` (only `demo-config-panel.tsx` and `organization-form-drawer.tsx`, both demo-only UI).
- Cross-screen updates go through **query invalidation**; the mock-only `demo-org-id-change` is the remaining browser event.
- Auth in mock mode is a demo: `localStorage["demo-role"]` is the only check; `/login` submits to a mock service (any credentials sign in as OWNER). Demo mode makes no API request and opens no socket.
- The Cloudflare Worker runtime is fully functional (SSR, routing); no server functions or API routes are wired in the UI.

### Phase 2 — done (real NestJS backend in `../api`, `VITE_USE_MOCKS=false`)
Real against the API:
- **Auth** — login / override / logout / refresh, `GET /auth/me`, `AuthGate`, password reset, the session-ended overlay pushed over the socket.
- **Listing flow** — the listing editor (load, save, server checklist, submit), photo and document uploads (presign → PUT → commit, MinIO / R2), `/anunturi`, the approval queue and "approved and published" list (`/aprobari`), the manager review page (approve / return / suspend / publish), the owner preview.
- **OTA** — `/manager/ota` (connect / disconnect / resync, live sync state, the "Sandbox" badge and adapter mode, channel errors including webhook overbooking flags).
- **Organizations and users** — `/org/details` (+ branding section, logo / login image uploads), `/org/users` + add-user modal, `/admin/users`, `/admin/organizations`, `/admin/settings/branding`, `/system/organizations`, user limits, pre-login branding by slug.
- **Sessions, realtime, notifications, audit** — `/system/sessions`, the `/ws` socket (session, listing, OTA, booking, message, user-count events), the notifications bell + `/notifications`, `/admin/audit-log`, `/system/audit`.
- **Dashboards** — owner, agent, publishing-manager and org-admin dashboards (`/`).
- **Bookings, reports, messages, properties** — `/owner/calendar`, `/owner/reports`, `/owner/messages` + the nav badge + both contact dialogs, `/owner/properties`, `/agent/properties`, the add-property dialog, the profile avatar.
- **Legacy URLs** — every legacy Romanian path except `/anunturi`, `/aprobari`, `/utilizatori` is a role-aware redirect (§3).

Still mock / placeholder (the same in both modes): `/system/logs`, `/system/security`, `/system/access-control`, `/system/activity`, `/system/users`, `/system/settings`, `/admin/settings/` (General), the `/owner/reports` export button (toast only), the `/manager/ota` per-platform price overrides (local state). Known gaps: see "Follow-ups" below.

### Phase 3 — OTA integrations
- Done (step 2): `LIVE` is real — Publish or any transition to `LIVE` makes the API queue the OTA push for the listing's `otaPlatforms`; `/manager/ota` connects / disconnects / resyncs channels; realtime `ota:sync-state` invalidates `["ota"]` (the 3 s poll while a push is in flight stays).
- Done (step 7.1, API): `OtaSyncProcessor` pushes through per-platform channel adapters (`api/CLAUDE.md` §3 OTA); only the **sandbox** adapter exists (`OTA_ADAPTER=sandbox`, deterministic, no network; `OTA_SANDBOX_FAIL_PLATFORMS` / `OTA_SANDBOX_LATENCY_MS` simulate failures and latency). `GET /api/ota/adapter` reports the mode; `/manager/ota` shows it (step 7.4).
- Done (step 7.2, API): signed inbound webhooks `POST /api/ota/webhooks/:platform` import, modify and cancel bookings (they appear live on `/owner/calendar` / `/owner/reports`), update channel state, reject overbookings onto the channel's `lastError`, and write `ota.webhook.*` audit rows. `cd ../api && npm run ota:webhook -- …` sends a sandbox event (README "OTA sandbox webhooks").
- Next: real channel connectors behind the adapter interface (`api/CLAUDE.md` §3 "Plugging in a real connector"), encrypted credential capture on connect (the UI sends `{}` today), per-platform price overrides on the API, edge rate-limiting of `/api/ota/webhooks/*`. How to get OTA API access (direct partner programmes vs a channel-manager API) and what it costs: README "Going to production". Not decided yet.
- The agent-side checklist, manager-side review screen, and `ListingStatus` enum **do not change**.

### Follow-ups (known gaps)
- **Uploads** — no photo reorder or captions, no thumbnails, no orphan-object cleanup, no private bucket for listing documents, no document delete, no avatar removal; the organization drawer and the add-user modal still take image URLs instead of uploads; SVG logos can carry scripts (`api/CLAUDE.md` §7).
- **Listing editor / review** — the tagline, offer type, street number and postal code fields are not persisted (no API field); the editor's owner card shows "Unknown owner" in real mode; the manager review page still shows sample values for the tagline, offer type, postal code, check-in / check-out times, "submitted … ago" and the action history (description, default availability and check-in instructions are real).
- **Shell** — the sidebar footer ("v0.1 · Mockup demo") and the header "Demo" badge also show in real mode.
- **API** — no rate limiter (webhooks need edge rate-limiting); bookings list only sorts ascending (an `order=desc` parameter would let `/owner/reports` read the latest page directly); no staff booking screen (service + hooks exist); no report PDF export; no presence.
- **OTA** — sandbox is the only adapter; credentials are discarded; price overrides are local. An overbooking flag shares the channel's `lastError` with push failures: the UI tells them apart by state (`isBookingConflict`), and a push that finishes after the flag was set (a webhook during `SYNCING`) or any resync clears it although the conflict remains — a separate import-conflict field on the API would fix both.

### What stays the same across all phases
- All component code, route structure, role definitions, permissions, multi-tenant resolution, branding, i18n, state-management patterns, and form conventions.
- The `useXxx` hooks in `src/hooks/queries/` — components keep calling them; only their internals change.
- The `Role`, `ListingStatus`, `TenantBranding`, `Organization`, and `SystemOrganization` types.
- The `USE_MOCKS` flag is the **only** switch needed to move between Phase 1 and Phase 2.

---

## VERIFIED BY CLAUDE CODE — 2026-11-30

Refreshed at the end of step 7 (Phase 2 live): §1 "Current phase", §3 `/manager/ota`, §12 and this block were rewritten against `main` + task 7.5. `src/routes/` holds 54 route files (plus `__root.tsx`); 11 of them are legacy redirects (`src/lib/legacy-routes.ts`, §3), three legacy paths stay functional (`/anunturi`, `/aprobari`, `/utilizatori`), and `/admin/settings/commissions` is gone. No route imports `@/data/*`. The end-to-end check of task 7.5 (agent edit + upload + submit, PM approve + publish with live sandbox sync, OTA webhook import / cancel live on the owner calendar and reports, sandbox failure, overbooking flag, `ota.webhook.*` audit rows, legacy redirects and role navs, demo mode without network) passed. The older 2026-07-03 notes below describe the first full verification pass.

### Verification pass — 2026-07-03

#### Confirmed accurate (no change needed)
- **§2 Roles** — `Role` union (6 values, no `enum`), `ROLE_HIERARCHY` weights, `hasMinimumRole`/`isSystemAdmin`, demo-role storage (`"demo-role"`, default `"OWNER"`, `SUPER_USER`→`ORG_ADMIN` migration), and all per-role Shell/landing/gate claims.
- **§3 Routes** — all 55 documented route rows resolve to real files; every `createFileRoute("…")` path matches; hard gates verified (`/listings/$id/edit` AGENT, `/manager/*` PUBLISHING_MANAGER, `/system` sysadmin redirect, `/aprobari` PM gate); all 14 legacy Romanian routes and their content types confirmed. No route file is undocumented (only `__root.tsx`, the root layout, is intentionally unlisted).
- **§4 State machine** — 9-value `ListingStatus` (mockData.ts + listing.types.ts agree); approve/return/suspend handlers, char thresholds (≥20 / ≥10), and `transitionStatus` service behavior; all 7 checklist "done" conditions; `REQUIRED_DOCS` (line range, keys, required flags); `CHECKLIST_ITEMS`; `canSubmit = overallProgress === 100`; `STATUS_CLASS`/`getListingStatusLabel`.
- **§5 Multi-tenant** — resolution priority order, `AuthContextValue` (all fields), lightweight `Organization` (lines 17-24) and `SystemOrganization` (lines 17-46), seeded orgs (sysorg-1…sysorg-6), `PLAN_DEFAULT_USERS` (100/300/1000), limit mutators, `TenantBranding` (10 fields), branding store/service/query hooks, all 6 localStorage keys, the browser events (the user / limit events were later replaced by query invalidation, task 3.3).
- **§6 Data layer** — all mock-data-file exports, the `USE_MOCKS` flag, and the full `api-client.ts` description.
- **§7 Components** — every layout/dashboard/auth/org/admin/properties/listings/shared component file and export; the `src/components/ui/` list is an exact 52-file match; no undocumented component files.
- **§8 Hooks/utilities** — all custom + query hooks, and all 16 `src/lib/` files with their documented exports (incl. the `NavItem` type name).
- **§9–§11 i18n & config** — `SUPPORTED_LANGUAGES`/`AppLanguage`, `i18n.ts` bootstrap, `changeLanguage()`, en/ro top-level-key parity (perfectly in sync); `tsconfig.json` (`strict`, `@/*` alias), `vite.config.ts` (delegates to the lovable config), `wrangler.jsonc` (`nodejs_compat`, `main: src/server.ts`), and the `nitro` version.

#### Corrections applied
- **§1** — `@lovable.dev/vite-tanstack-config` version `2.6.2` → **`2.6.4`**; removed the non-existent `public/` directory from the folder tree; noted the standalone `vite-tsconfig-paths ^6.0.2` dependency.
- **§3** — `/settings/profile` component `ProfileSettingsPage` → **`SettingsProfilePage`**; noted that `/org` also role-gates (redirects non-`ORG_ADMIN`/`SYSTEM_ADMINISTRATOR`).
- **§4** — submit transitions straight to **`PENDING_APPROVAL`** (`READY_FOR_APPROVAL` is seed-only, never set by a transition); `REQUIRED_DOCS` entries also carry a `desc` field; added a caveat that Phase-1 handlers mutate `listing.status` directly (via a local `updateListingStatus`) rather than through `transitionStatus`.
- **§5** — priority #2 reads `useAuth().currentUser?.organization_id` (not `useAuth().organization`); `useOrganizationLimits` also returns `organizationId`/`organizationName` (and `isNearLimit = usagePercent >= 90 && !isAtLimit`); `AddUserModal` uses `remainingSlots` for its subtitle and calls `incrementOrgUserCount` on success but does **not** currently gate the invite button on `canAddUser`; `LS_PREFIX` is module-private (not exported).
- **§6/§8** — `users.service` method is **`deactivate`** (not `remove`) → hook **`useDeactivateUser`** (not `useRemoveUser`); added `auth.service` `confirmSessionOverride`/`refreshToken`, `organizations.service` `upsert` → hook `useUpsertOrganization`, and `sessions.service` `notifyUser` → hook `useNotifyUser`.
- **§7** — `PagePlaceholder` prop `icon?` → **`children?`**; `OrganizationFormDrawer` has no `mode` prop (props are `open`, `onOpenChange`, `organization: SystemOrganization | null`, `allSubdomains`, `onSave`); `LogoBrand` prop `showText?` → **`showName?`**, plus required `branding` and `className?`.
- **§9** — top-level namespace count `38` → **`37`** (the listed names and en/ro parity were already correct).
