# Real Estate OTA Publishing Platform

A multi-tenant **Property Management System (PMS)** for the Romanian
short-term rental market. Owners list properties, Agents prepare listings,
Publishing Managers approve and push them to OTA channels (Booking, Airbnb,
etc.), Org Admins manage tenants, and System Administrators run the
platform.

> Built with **TanStack Start v1**, **React 19**, **Tailwind v4**, and
> **shadcn/ui**. Currently in **Phase 1** — runs entirely against an
> in-memory mock data layer with zero backend required.

For the exhaustive engineering reference (state machine, services, events,
conventions, what-never-to-do) see [`CLAUDE.md`](./CLAUDE.md) in this folder.

---

## Monorepo

This is the **frontend** app (`ui/`) of the `prop-manager` monorepo. The NestJS
backend lives in [`../api`](../api) — see [`../api/README.md`](../api/README.md)
to run it and [`../api/CLAUDE.md`](../api/CLAUDE.md) for its contract. The repo
map is in the root [`../README.md`](../README.md).

The two apps are fully isolated (separate `node_modules`, lockfile, `tsconfig`,
ESLint, Prettier). This app targets the backend via `.env`
(`VITE_API_URL=http://localhost:7003/api`); flip `VITE_USE_MOCKS=false` to use
the real API instead of the in-memory mock data.

---

## Table of Contents

1. [Tech Stack](#tech-stack)
2. [Setup](#setup)
3. [Project Structure](#project-structure)
4. [Authentication & Role Switching](#authentication--role-switching)
5. [Roles & Permissions Matrix](#roles--permissions-matrix)
6. [Navigation per Role](#navigation-per-role)
7. [User Flows per Role](#user-flows-per-role)
8. [Listing Lifecycle](#listing-lifecycle)
9. [Multi-Tenancy & Branding](#multi-tenancy--branding)
10. [User Limits](#user-limits)
11. [Internationalization](#internationalization)
12. [Theming](#theming)
13. [Data Layer](#data-layer)
14. [Routing](#routing)
15. [Build & Deploy](#build--deploy)
16. [Conventions](#conventions)
17. [Roadmap](#roadmap)

---

## Tech Stack

| Layer            | Technology                                                                |
| ---------------- | ------------------------------------------------------------------------- |
| Framework        | TanStack Start v1 (`@tanstack/react-start` 1.167+, SSR-capable)           |
| Routing          | TanStack Router (file-based, flat-dot naming)                             |
| UI               | React 19, shadcn/ui (Radix primitives), Tailwind CSS v4, lucide-react     |
| Data fetching    | TanStack Query v5                                                         |
| Forms            | React Hook Form + Zod (`@hookform/resolvers`)                             |
| Charts           | Recharts                                                                  |
| i18n             | i18next + react-i18next (**English default**, Romanian)                   |
| Toasts           | Sonner                                                                    |
| Dates            | date-fns                                                                  |
| Build / Runtime  | Vite 7, Cloudflare Workers (`@cloudflare/vite-plugin`, `nodejs_compat`)   |
| Vite config      | Hand-written `vite.config.ts` (TanStack Start + React + Tailwind + Nitro→Cloudflare) |
| Tooling          | TypeScript strict, ESLint, Prettier, npm                                  |
| Tests            | Vitest 3 (node environment, `vitest.config.ts`, `src/**/*.test.ts`)       |

---

## Setup

### Prerequisites

- Node.js **20+** (developed on 22.x)
- npm (ships with Node.js)

### Install & run

```bash
npm install
npm run dev          # starts the dev server (http://localhost:8080)
```

### Environment variables

```bash
VITE_USE_MOCKS=true                       # use the in-memory mock data layer
VITE_API_URL=http://localhost:7003/api    # ignored while VITE_USE_MOCKS=true
```

When `VITE_USE_MOCKS=true` (default), the app runs entirely against
`src/data/*.ts` — no backend, database, or auth provider required.

### Available scripts

| Script              | Purpose                                       |
| ------------------- | --------------------------------------------- |
| `npm run dev`       | Vite dev server with HMR                      |
| `npm run build`     | Production build (Cloudflare Worker bundle)   |
| `npm run build:dev` | Build with development mode flags             |
| `npm run preview`   | Preview the production build locally          |
| `npm run lint`      | ESLint over the codebase                      |
| `npm test`          | Vitest unit tests (`vitest run`)              |
| `npm run format`    | Prettier write                                |

### Demo login

In mock mode the **/login** page accepts any credentials. After logging in,
switch between roles from the `DemoConfigPanel` or the sidebar user menu —
the chosen role persists to `localStorage["demo-role"]` (default `OWNER`).
The legacy value `"SUPER_USER"` is auto-migrated to `"ORG_ADMIN"` on read.

With `VITE_USE_MOCKS=false` sign in with a seeded API user (see the root
`README.md`); the role switcher and demo-role buttons are hidden and the role
comes from `GET /auth/me`.

---

## Project Structure

```
src/
├── routes/                  # File-based routes (flat-dot naming)
│   ├── __root.tsx           # Root layout (html shell + providers)
│   ├── index.tsx            # / — role-aware dashboard
│   ├── login.tsx
│   ├── owner.*.tsx          # Owner area
│   ├── agent.*.tsx          # Agent area
│   ├── manager.*.tsx        # Publishing Manager area
│   ├── org.*.tsx            # Org Admin area (layout: org.tsx)
│   ├── admin.*.tsx          # Shared admin pages (Org + System admins)
│   └── system.*.tsx         # System Administrator (layout: system.tsx)
├── components/
│   ├── layout/              # AppShell, Sidebar, Topbar, NotificationsBell
│   ├── layouts/             # SystemAdminShell, SystemPlaceholder
│   ├── dashboards/          # Per-role dashboard widgets
│   ├── auth/                # AuthLayout, AuthGate, ActiveSessionDialog, SessionTerminatedOverlay
│   ├── org/                 # AddUserModal, OrgBrandingSection
│   ├── system/              # OrganizationFormDrawer
│   ├── admin/               # UsersTable
│   ├── properties/          # AddPropertyDialog
│   ├── listings/            # ListingStatusBadge
│   ├── shared/              # DemoConfigPanel, LogoBrand, UserLimitBar
│   └── ui/                  # shadcn primitives
├── data/
│   ├── mockData.ts          # Seed users, orgs, listings, properties, messages
│   ├── mock-system-organizations.ts
│   ├── mock-branding.ts
│   └── mock-sessions.ts
├── hooks/
│   ├── queries/             # TanStack Query hooks (one file per domain)
│   ├── use-tenant-branding.ts
│   ├── use-organization-limits.ts
│   ├── use-language.ts
│   ├── use-app-translation.ts
│   └── use-mobile.tsx
├── lib/
│   ├── auth-context.tsx     # Auth state (mock demo-role or real /auth/me)
│   ├── roles.ts             # Role union, ROLES metadata, ROLE_NAV
│   ├── permissions.ts       # ROLE_HIERARCHY, hasMinimumRole, isSystemAdmin
│   ├── i18n.ts              # i18next bootstrap
│   ├── change-language.ts   # changeLanguage(), SUPPORTED_LANGUAGES
│   ├── theme-context.tsx    # ThemeProvider (light/dark/system)
│   ├── loading-context.tsx  # LoadingProvider
│   ├── api-client.ts        # apiClient.{get,post,put,patch,delete} + ApiError
│   ├── use-mocks.ts         # USE_MOCKS flag
│   ├── tenant-host.ts       # getTenantSlugFromHost()
│   ├── session-events.ts    # onSessionTerminated / emitSessionTerminated
│   └── utils.ts             # cn()
├── services/                # Mock-or-real service layer (one file per domain)
├── locales/{en,ro}.json     # UI strings
├── types/                   # Domain interfaces
├── routeTree.gen.ts         # AUTO-GENERATED — never edit
├── router.tsx               # createRouter() + QueryClient
├── server.ts                # Cloudflare Worker fetch handler
├── start.ts                 # createStart() + request middleware
└── styles.css               # Tailwind v4 entry
```

Routes use the **flat-dot convention** of TanStack Router:
`owner.calendar.tsx` → `/owner/calendar`. Files prefixed with the same
segment and ending in `.tsx` (without further dots) act as layout routes
with their own `<Outlet />` — e.g. `system.tsx` is the layout for every
`system.*` page. **Do not edit `src/routeTree.gen.ts`** — it is
auto-generated by the router plugin.

---

## Authentication & Role Switching

Auth state lives in `src/lib/auth-context.tsx`. Inside the authenticated
shell (every route except `/login`, `/reset-password`, `/unauthorized`, all
wrapped in `<AuthGate>`) use:

```ts
const {
  currentUser, organization, role, setRole,
  isLoading, status,
  impersonatedOrg, startImpersonation, stopImpersonation,
  refreshSession, logout, clearSession,
} = useAuth();
```

Code that runs before login uses `useAuthSession()` (same shape, nullable
`currentUser` / `role`).

- **Mock mode:** the active role is persisted to `localStorage["demo-role"]`
  (default `OWNER`); `setRole(role)` switches the UI with an 800 ms loading
  window; there is no login wall.
- **Real mode (`VITE_USE_MOCKS=false`):** the user/org come from
  `GET /auth/me`; on load the session is restored from the stored access token
  or the httpOnly refresh cookie; logged-out visitors are redirected to
  `/login`. `setRole` is a no-op.
- `startImpersonation(org)` lets a **System Administrator** view the app as
  if they belonged to that organization (banner shown via
  `components/layout/app-shell.tsx`).
- `await logout()` ends the session (API call in real mode), clears the
  token, impersonation and the query cache.

### Role hierarchy

Defined in `src/lib/permissions.ts`:

| Role                  | Weight |
| --------------------- | -----: |
| SYSTEM_ADMINISTRATOR  |    100 |
| ORG_ADMIN             |     80 |
| PUBLISHING_MANAGER    |     40 |
| AGENT                 |     20 |
| OWNER                 |     15 |
| DEVELOPER             |     10 |

Use `hasMinimumRole(userRole, minimumRole)` to gate features and
`isSystemAdmin(role)` for the system-admin gate (used by `/system`).

---

## Roles & Permissions Matrix

Legend: ✅ full · 🟡 partial / own scope only · ❌ none

| Capability                              | System Admin | Org Admin | Publishing Manager | Agent | Owner | Developer |
| --------------------------------------- | :----------: | :-------: | :----------------: | :---: | :---: | :-------: |
| Role-aware dashboard                    |      ✅      |     ✅    |         ✅         |   ✅  |   ✅  |     ✅    |
| View properties                         |      ✅      |     ✅    |         ❌         |  🟡¹  |  🟡²  |     ❌    |
| Create / edit properties                |      ✅      |     ✅    |         ❌         |   ❌  |  🟡²  |     ❌    |
| Edit listings (drafts)                  |      ❌      |     ❌    |         ❌         |   ✅  |   ❌  |     ❌    |
| Upload & manage listing photos          |      ❌      |     ❌    |         ❌         |   ✅  |   ❌  |     ❌    |
| Run the 7-section publishing checklist  |      ❌      |     ❌    |         ❌         |   ✅  |   ❌  |     ❌    |
| Submit listing for approval             |      ❌      |     ❌    |         ❌         |   ✅  |   ❌  |     ❌    |
| Approve / return / suspend listings     |      ✅      |     ✅    |         ✅         |   ❌  |   ❌  |     ❌    |
| Publish approved listings (→ LIVE)      |      ❌      |     ❌    |         ✅         |   ❌  |   ❌  |     ❌    |
| Manage OTA channel connections          |      ❌      |     ❌    |         ✅         |   ❌  |   ❌  |     ❌    |
| View calendar & bookings                |      ✅      |     ✅    |         ❌         |   ❌  |   ✅  |     ❌    |
| View revenue / occupancy reports        |      ✅      |     ✅    |         ❌         |   ❌  |   ✅  |     ❌    |
| Owner ↔ team messaging                  |      ✅      |     ✅    |         🟡         |   ✅  |   ✅  |     ❌    |
| Manage own organization (branding etc.) |      ✅      |     ✅    |         ❌         |   ❌  |   ❌  |     ❌    |
| Invite & manage users in own org        |      ✅      |     ✅    |         ❌         |   ❌  |   ❌  |     ❌    |
| Manage organizations (platform-wide)    |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| Set per-org user / property limits      |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| Impersonate another organization        |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| Platform users / sessions / audit       |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| Platform security & access control      |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| Platform settings                       |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
| View system logs / diagnostics          |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ✅    |

¹ Agents see only properties assigned to them.
² Owners see only properties they own.

---

## Navigation per Role

Sourced from `ROLE_NAV` in `src/lib/roles.ts`.

### Owner
| Item                | Route               |
| ------------------- | ------------------- |
| Panou principal     | `/`                 |
| Proprietățile mele  | `/owner/properties` |
| Calendar            | `/owner/calendar`   |
| Venituri            | `/owner/reports`    |
| Comunicare          | `/owner/messages`   |

### Agent
| Item                       | Route               |
| -------------------------- | ------------------- |
| Panou principal            | `/`                 |
| Proprietăți                | `/agent/properties` |
| Anunțuri                   | `/anunturi`         |

Photos, the checklist and submit-for-approval live in the listing editor
(`/listings/$id/edit`), reached from the listings table.

### Publishing Manager
| Item               | Route          |
| ------------------ | -------------- |
| Panou principal    | `/`            |
| Aprobări           | `/aprobari`    |
| Platforme OTA      | `/manager/ota` |

### Org Admin
| Item               | Route             |
| ------------------ | ----------------- |
| Panou principal    | `/`               |
| Organizația mea    | `/org/details`    |
| Utilizatori        | `/org/users`      |
| Proprietăți        | `/org/properties` |
| Anunțuri           | `/org/listings`   |

Branding editor lives at `/org/settings/branding` (reachable from the org
details page).

### System Administrator

Uses the dedicated `/system` shell (layout: `src/routes/system.tsx`, chrome:
`SystemAdminShell`). The route is hard-gated by `isSystemAdmin(role)`.

| Item            | Route                     |
| --------------- | ------------------------- |
| Dashboard       | `/system/dashboard`       |
| Organizations   | `/system/organizations`   |
| Users           | `/system/users`           |
| Sessions        | `/system/sessions`        |
| Security        | `/system/security`        |
| Access control  | `/system/access-control`  |
| Activity        | `/system/activity`        |
| Audit           | `/system/audit`           |
| Logs            | `/system/logs`            |
| Settings        | `/system/settings`        |

### Developer
| Item            | Route      |
| --------------- | ---------- |
| Panou principal | `/`        |

A developer lands on `/` (the generic dashboard); there is no developer logs
page yet (`/system/logs` is sysadmin-only).

### Shared admin pages (Org + System admin)

`/admin/users`, `/admin/organizations`, `/admin/audit-log`,
`/admin/settings`, `/admin/settings/branding`.

---

## User Flows per Role

### Owner
```
Login → Dashboard (/) → My Properties (/owner/properties)
      → Calendar (/owner/calendar)     ← bookings & blocks
      → Revenue (/owner/reports)       ← financial reports
      → Messages (/owner/messages)     ← talk to the agent / manager
      → Preview a listing              (/owner/listings/:id/preview)
```

### Agent
```
Login → Dashboard → Properties (/agent/properties)
      → Open listing             (/listings/:id/edit)
      → Fill 7 sections          (general, photos, amenities, pricing,
                                  rules, calendar, documents)
      → Submit for approval      (gated: overallProgress === 100)
                                 → status moves to PENDING_APPROVAL
```

### Publishing Manager
```
Login → Approvals queue        (/aprobari)
      → Review listing         (/manager/listings/:id/review)
      → Approve / Return / Suspend / Publish (APPROVED → LIVE, queues the OTA push)
      → Approved & published   (/aprobari, second list → review page)
      → OTA channels           (/manager/ota — useListings + useOtaChannels: connect / disconnect / retry / sync all; polls while a push is in flight)
```

### Org Admin
```
Login → Organization details   (/org/details)
      → Branding               (/org/settings/branding)
      → Users                  (/org/users)   ← invite up to maxUsers
      → Properties             (/org/properties)
      → Listings               (/org/listings)
```

### System Administrator
```
Login → System Dashboard       (/system/dashboard)
      → Organizations          (/system/organizations)
          ↳ create / edit / set maxUsers / impersonate
      → Users / Sessions / Security / Access control / Audit / Activity / Logs
      → Platform settings      (/system/settings)
```

Impersonation displays a banner across the top of the app; click "Stop" to
return to the System Administrator context.

### Developer
```
Login → Dashboard (/)
```

---

## Listing Lifecycle

### Status values (`ListingStatus` in `src/data/mockData.ts`)

```
DRAFT · IN_PROGRESS · READY_FOR_APPROVAL · PENDING_APPROVAL ·
APPROVED · LIVE · RETURNED_TO_AGENT · SUSPENDED · ARCHIVED
```

### State machine

```
                    ┌───────── return ─────────┐
                    ▼                          │
   ┌────────┐   ┌────────────┐   ┌──────────┐  │  ┌───────────┐   ┌──────┐
   │ Draft  │──▶│ Photos &   │──▶│ Pending  │──┴─▶│ Approved  │──▶│ Live │
   │ Agent  │   │ Checklist  │   │ Approval │     │ Manager   │   │ OTA  │
   └────────┘   └────────────┘   └──────────┘     └───────────┘   └──────┘
                                                       │
                                                       └──▶ Suspended
```

| From | To | Triggered by |
|---|---|---|
| `DRAFT` / `IN_PROGRESS` / `RETURNED_TO_AGENT` | `READY_FOR_APPROVAL` → `PENDING_APPROVAL` | **AGENT** — submit dialog in `listings.$id.edit.tsx` (only when all 7 sections done) |
| `PENDING_APPROVAL` / `SUSPENDED` | `APPROVED` | **PUBLISHING_MANAGER** — Approve (`useApproveListing` → `approvalsService.approve`) |
| `PENDING_APPROVAL` / `APPROVED` | `RETURNED_TO_AGENT` | **PUBLISHING_MANAGER** — requires reason ≥ 20 chars |
| `APPROVED` / `LIVE` | `SUSPENDED` | **PUBLISHING_MANAGER** — requires reason ≥ 10 chars |
| `APPROVED` | `LIVE` | **PUBLISHING_MANAGER** — Publish (`usePublishListing`); the API queues the OTA push (through the channel adapters — sandbox today) |

### Submission checklist (7 sections — all must be `"done"`)

| Section   | Done condition |
|-----------|----------------|
| general   | `title` non-empty AND `description.length >= 200` |
| photos    | `photoCount >= 10` (`REQUIRED_PHOTOS = 10`) |
| amenities | at least 3 amenities checked |
| pricing   | `minPrice > 0`, `defaultPrice > 0`, `cleaningFee` set, `cityTax` set |
| rules     | `houseRules.length > 20` |
| calendar  | `defaultAvailability` set, ≥1 check-in day, `checkinInfo.length >= 20` |
| documents | all 5 required docs uploaded (contract, hotel authorization, energy certificate, owner ID, owner IBAN) |

All transitions go through `listingsService.transitionStatus(id, status)`
(`src/services/listings.service.ts`). Owners can preview a listing at any
time via `/owner/listings/:id/preview`.

---

## Multi-Tenancy & Branding

Each customer organization gets its own subdomain, branding, user limit,
and isolated data scope.

### Tenant context resolution — `useTenantBranding()`

Priority (`src/hooks/use-tenant-branding.ts`):

1. **Hostname subdomain** (`vila-oana.localhost` → `BRANDING_BY_SLUG`)
2. **Logged-in user's `organization_id`** (from `useAuth().organization`)
3. **`localStorage["demo-org-id"]`** (set via `setDemoOrgId()`, fires
   `"demo-org-id-change"`)
4. **`DEFAULT_BRANDING`** fallback

### `TenantBranding`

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

Mock store: `MOCK_BRANDING` + `BRANDING_BY_SLUG` in
`src/data/mock-branding.ts`. Per-org overrides persist to
`localStorage["branding-{orgId}"]` via `saveBranding(orgId, data)`, which
fires `"branding-update"`. The editor lives in `OrgBrandingSection`
(`/org/settings/branding`). `<LogoBrand />` renders the logo (with text
fallback).

---

## User Limits

`SystemOrganization` (`src/data/mock-system-organizations.ts`) defines
`maxUsers`, `currentUserCount`, `maxProperties`, and
`maxListingsPerProperty`. Plan defaults: `Basic=100`, `Pro=300`,
`Enterprise=1000`.

Flow:

1. **System Admin** sets the limit via `/system/organizations` →
   `setOrgMaxUsers(id, n)`.
2. Mutators in `mock-system-organizations.ts` dispatch
   `"org-limits-change"`.
3. **`useOrganizationLimits()`** matches the current org by name and returns
   `{ maxUsers, currentUserCount, remainingSlots, usagePercent, isAtLimit,
   isNearLimit (≥90%), canAddUser, limitStatus }`.
4. **`<UserLimitBar />`** renders the progress bar.
5. **`<AddUserModal />`** disables the invite button when
   `canAddUser === false`; on success it calls `incrementOrgUserCount`.

---

## Internationalization

- **Default language: English (`en`)**. Romanian (`ro`) is fully translated.
- Translation files: `src/locales/en.json`, `src/locales/ro.json`.
- Bootstrap: `src/lib/i18n.ts` (storage key `app-language`).
- Switch the language with `changeLanguage(lang)` from
  `src/lib/change-language.ts`, or the `useLanguage()` hook.
- Usage:
  ```tsx
  import { useTranslation } from "react-i18next";
  const { t } = useTranslation();
  return <h1>{t("nav.dashboard")}</h1>;
  ```
- **Rules:**
  - Every visible string in JSX must come from `t("...")`.
  - Add new keys to **both** `en.json` and `ro.json` at the same path.
  - **Never** use the fallback overload `t("key", "Fallback text")` — it
    silently masks missing translations.
  - When adding a navigation item to `ROLE_NAV`, add matching `labelKey`
    and `captionKey` entries to both locale files.

---

## Theming

Design tokens live in `src/styles.css` and use the **oklch** color space.
The sidebar uses its own token namespace (`--sidebar`, `--sidebar-accent`,
`--sidebar-foreground`, `--sidebar-border`, …). Theme (`light` / `dark` /
`system`) is controlled by `src/lib/theme-context.tsx` and persisted to
`localStorage["app-theme"]`.

> **Rule:** never write raw color classes (`text-white`, `bg-black`) or
> arbitrary hex values in components — always reference semantic tokens
> (`bg-primary`, `text-sidebar-foreground`, etc.).

---

## Data Layer

- **Mock mode** (`VITE_USE_MOCKS=true`, default): data comes from
  `src/data/*.ts` and is served through `src/services/*.service.ts` after
  an artificial `delay(...)`. Cross-screen updates use browser events:
  `org-limits-change`, `users-list-change`, `branding-update`,
  `demo-org-id-change`.
- **Live mode** (`VITE_USE_MOCKS=false`): the `else` branch of every
  service method calls `apiClient` against `VITE_API_URL`.
  `src/lib/api-client.ts` automatically attaches
  `Authorization: Bearer <localStorage["auth-token"]>` and
  `X-Organization-Id` headers when present.
- **TanStack Query** hooks live in `src/hooks/queries/*` (one file per
  domain: `use-auth`, `use-listings`, `use-properties`, `use-reports`,
  `use-organizations`, `use-users`, `use-sessions`, `use-branding`).
  Components must call these hooks — **never** call services directly.

### LocalStorage keys

| Key | Purpose |
|---|---|
| `demo-role` | Active role |
| `demo-org-id` | Demo org override |
| `app-language` | i18n language |
| `app-theme` | Theme |
| `auth-token` | Bearer token (Phase 2) |
| `branding-{orgId}` | Per-org branding overrides |

---

## Routing

- File-based via TanStack Router. Filenames map to URL segments using the
  flat-dot convention.
- Layout files (no further dots after the segment): `__root.tsx`,
  `org.tsx`, `system.tsx`, `admin.settings.tsx`. Each renders an
  `<Outlet />` for child routes.
- Hard gates: `/system/*` (system admin only), `/listings/$id/edit`
  (agent only), `/manager/*` (publishing manager only). Unauthorized
  access redirects to `/unauthorized`.
- The route tree is auto-generated into `src/routeTree.gen.ts` — **never
  edit by hand**.

### Legacy Romanian-named routes
The original prototype used Romanian URLs. `/anunturi`, `/aprobari` and
`/utilizatori` are functional pages. The other 11 (`/calendar`, `/venituri`,
`/proprietati`, `/organizatii`, `/setari`, `/loguri`, `/platforme`,
`/publicate`, `/trimitere`, `/fotografii`, `/checklist`) are role-aware
redirects to their modern equivalent, so old bookmarks and notification links
keep working — legacy paths are redirects, see `src/lib/legacy-routes.ts`
(the full map is in `CLAUDE.md` §3). `ROLE_NAV` never links to them.
`/admin/settings/commissions` was removed.

---

## Build & Deploy

```bash
npm run build      # bundles the app for Cloudflare Workers
npm run preview    # serves the production build locally
```

The production target is a **Cloudflare Worker** (`wrangler.jsonc`,
`@cloudflare/vite-plugin`, `nodejs_compat`). Static assets are served from
the same Worker. Run `wrangler`/deploy commands from this `ui/` folder; if you
deploy via Cloudflare's Git integration, set the project **root directory** to `ui`.

> **Worker runtime constraint:** server functions and SSR cannot use
> Node-only packages (`child_process`, `sharp`, `puppeteer`, native
> addons). See [`CLAUDE.md`](./CLAUDE.md) § *What Never To Do* for the full list.

---

## Conventions

- **TypeScript strict mode is on.** No `any`, no `// @ts-ignore`, no
  upward-relative imports (use the `@/` alias to `src/`).
- **Routing:** add new pages under `src/routes/` using flat-dot naming,
  then add a corresponding entry to the appropriate role in `ROLE_NAV`
  (`src/lib/roles.ts`).
- **Components:** primitives in `src/components/ui/`, feature components
  grouped by domain (`dashboards/`, `properties/`, `listings/`, `org/`,
  `system/`, `admin/`, `shared/`, `layout/`, `layouts/`, `auth/`).
- **Forms:** React Hook Form + Zod (`zodResolver`), rendered through
  `<Form>` / `<FormField>` from `src/components/ui/form.tsx`.
- **State:**
  - `useState` for local UI state only
  - **TanStack Query** for anything originating from a service
  - **Context** for cross-cutting state (`AuthProvider`, `ThemeProvider`,
    `LoadingProvider`) — add new Context sparingly
  - **No Zustand / Redux / MobX / jotai / recoil**, and **no
    `react-router-dom`**
- **Toasts:** `sonner` (`<Toaster />` mounted once in `AppShell`).
- **Listing transitions:** always go through
  `listingsService.transitionStatus` (or the `useTransitionListingStatus`
  mutation). Never mutate `listing.status` directly.
- **Vite config:** never re-add `tanstackStart`, `viteReact`, `tailwindcss`,
  `tsConfigPaths`, `cloudflare`, or `componentTagger` to `vite.config.ts`
  — they are owned by `@lovable.dev/vite-tanstack-config`.
- **Formatting:** `npm run format` (Prettier) before committing.
- **Linting:** `npm run lint` must pass.

---

## Roadmap

| Phase | Status      | What                                                                                          |
| ----- | ----------- | --------------------------------------------------------------------------------------------- |
| **1** | Done (default demo mode) | React + Vite + in-memory mock data; demo auth via `localStorage["demo-role"]` while `VITE_USE_MOCKS` is unset/`"true"`. |
| **2** | **Done (live)** | Real **NestJS + Prisma + PostgreSQL** backend (`../api`). With `VITE_USE_MOCKS=false` every screen reads and writes the API (auth, listing flow + uploads, OTA, organizations, users, branding, sessions, realtime, notifications, audit, dashboards, bookings, reports, messages, properties) except the placeholders `/system/logs`, `/system/security`, `/system/access-control`, `/system/activity`, `/system/users`, `/system/settings`, `/admin/settings/` and the reports export button. Backend contract: [`../api/CLAUDE.md`](../api/CLAUDE.md); status and known gaps: [`CLAUDE.md`](./CLAUDE.md) §12. |
| **3** | Partly done | `LIVE` via Publish queues the OTA push through the API's channel adapters; only the **sandbox** adapter exists (no network — `/manager/ota` shows a "Sandbox" badge). Signed OTA webhooks import / modify / cancel bookings (`cd ../api && npm run ota:webhook`, root `README.md` "OTA sandbox webhooks"). Next: real channel connectors, encrypted credential capture, price overrides on the API, edge rate-limiting of the webhook route. |

**What stays the same across all phases:** component code, route structure,
role definitions, permissions, multi-tenant resolution, branding, i18n,
state-management patterns, form conventions, and the `useXxx` query hooks.
The `USE_MOCKS` flag is the only switch needed to move between Phase 1 and
Phase 2.

---

## License

Internal / proprietary. All rights reserved.
