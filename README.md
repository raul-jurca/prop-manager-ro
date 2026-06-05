# Real Estate OTA Publishing Platform

A multi-tenant platform for managing real-estate properties and publishing
listings to OTA (Online Travel Agency) channels. Owners list properties,
Agents prepare listings, Publishing Managers approve and push them live,
Org Admins manage their organization, and System Administrators run the
whole platform.

> Built with **TanStack Start v1**, **React 19**, **Tailwind v4**, and
> **shadcn/ui**. Ships with a mock data layer so you can run the full UI
> with zero backend setup.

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
9. [Internationalization](#internationalization)
10. [Theming](#theming)
11. [Data Layer](#data-layer)
12. [Routing](#routing)
13. [Build & Deploy](#build--deploy)
14. [Conventions](#conventions)

---

## Tech Stack

| Layer            | Technology                                                |
| ---------------- | --------------------------------------------------------- |
| Framework        | TanStack Start v1 (SSR-capable, file-based routing)       |
| UI               | React 19, shadcn/ui (Radix primitives), Tailwind CSS v4   |
| Data fetching    | TanStack Query v5                                         |
| Forms            | React Hook Form + Zod                                     |
| Charts           | Recharts                                                  |
| i18n             | i18next + react-i18next (Romanian default, English)       |
| Build / Runtime  | Vite 7, Cloudflare Workers (`@cloudflare/vite-plugin`)    |
| Tooling          | TypeScript (strict), ESLint, Prettier, Bun                |

---

## Setup

### Prerequisites

- Node.js **20+**
- [Bun](https://bun.sh) (recommended) or npm

### Install & run

```bash
bun install
bun run dev          # starts the dev server (default http://localhost:5173)
```

### Environment variables

Create a `.env` at the repo root (already provided for local dev):

```bash
VITE_USE_MOCKS=true                       # use the in-memory mock data layer
VITE_API_URL=http://localhost:3000/api    # ignored while VITE_USE_MOCKS=true
```

When `VITE_USE_MOCKS=true`, the app runs entirely against
`src/data/mockData.ts` — no backend, database, or auth provider required.

### Available scripts

| Script              | Purpose                                       |
| ------------------- | --------------------------------------------- |
| `bun run dev`       | Vite dev server with HMR                      |
| `bun run build`     | Production build (Cloudflare Worker bundle)   |
| `bun run build:dev` | Build with development mode flags             |
| `bun run preview`   | Preview the production build locally          |
| `bun run lint`      | ESLint over the codebase                      |
| `bun run format`    | Prettier write                                |

### Demo login

In mock mode the **/login** page accepts any credentials. After logging in,
switch between roles from the user menu at the bottom of the sidebar — the
chosen role persists to `localStorage` (`demo-role`).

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
│   ├── manager.*.tsx        # Publishing manager
│   ├── org.*.tsx            # Org Admin area (layout: org.tsx)
│   ├── admin.*.tsx          # Legacy admin pages
│   └── system.*.tsx         # System Administrator (layout: system.tsx)
├── components/
│   ├── layout/              # Sidebar, topbar, app shell
│   ├── dashboards/          # Per-role dashboard widgets
│   ├── ui/                  # shadcn primitives
│   └── ...
├── lib/
│   ├── auth-context.tsx     # Mock auth + role state
│   ├── roles.ts             # Role enum, metadata, ROLE_NAV
│   ├── permissions.ts       # Role hierarchy helpers
│   ├── i18n.ts              # i18next bootstrap
│   └── utils.ts
├── data/mockData.ts         # Seed users, orgs, listings, properties
├── hooks/queries/           # React Query hooks (one file per domain)
├── services/                # Service layer (mock-aware)
├── locales/{en,ro}.json     # UI strings
└── styles.css               # Tailwind v4 + oklch design tokens
```

Routes use the **flat-dot convention** of TanStack Router:
`owner.calendar.tsx` → `/owner/calendar`. Files prefixed with the same
segment and ending in `.tsx` (without further dots) act as layout routes
with their own `<Outlet />` — e.g. `system.tsx` is the layout for every
`system.*` page. **Do not edit `src/routeTree.gen.ts`** — it is
auto-generated by the router plugin.

---

## Authentication & Role Switching

Authentication is mocked in `src/lib/auth-context.tsx`. The provider exposes:

```ts
const {
  currentUser, organization, role, setRole,
  impersonatedOrg, startImpersonation, stopImpersonation,
  logout,
} = useAuth();
```

- The active role is persisted to `localStorage` under `demo-role`.
- `setRole(role)` switches the UI to that role with a brief loading state.
- `startImpersonation(org)` lets a **System Administrator** view the app as
  if they belonged to that organization (banner shown via
  `components/layout/app-shell.tsx`).
- `logout()` resets to the default `OWNER` role and clears impersonation.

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

Use `hasMinimumRole(userRole, minimumRole)` to gate features.

---

## Roles & Permissions Matrix

Legend: ✅ full · 🟡 partial / own scope only · ❌ none

| Capability                              | System Admin | Org Admin | Publishing Manager | Agent | Owner | Developer |
| --------------------------------------- | :----------: | :-------: | :----------------: | :---: | :---: | :-------: |
| Access role-aware dashboard             |      ✅      |     ✅    |         ✅         |   ✅  |   ✅  |     ✅    |
| View properties                         |      ✅      |     ✅    |         ❌         |  🟡¹  |  🟡²  |     ❌    |
| Create / edit properties                |      ✅      |     ✅    |         ❌         |   ❌  |  🟡²  |     ❌    |
| Edit listings (drafts)                  |      ✅      |     ✅    |         ❌         |   ✅  |   ❌  |     ❌    |
| Upload & manage listing photos          |      ✅      |     ✅    |         ❌         |   ✅  |   ❌  |     ❌    |
| Run the publishing checklist            |      ✅      |     ✅    |         ❌         |   ✅  |   ❌  |     ❌    |
| Submit listing for approval             |      ✅      |     ✅    |         ❌         |   ✅  |   ❌  |     ❌    |
| Approve / reject submitted listings     |      ✅      |     ✅    |         ✅         |   ❌  |   ❌  |     ❌    |
| Publish to OTA channels                 |      ✅      |     ✅    |         ✅         |   ❌  |   ❌  |     ❌    |
| Manage OTA channel connections          |      ✅      |     ✅    |         ✅         |   ❌  |   ❌  |     ❌    |
| View calendar & bookings                |      ✅      |     ✅    |         ❌         |   ❌  |   ✅  |     ❌    |
| View revenue reports                    |      ✅      |     ✅    |         ❌         |   ❌  |   ✅  |     ❌    |
| Owner ↔ team messaging                  |      ✅      |     ✅    |         🟡         |   ✅  |   ✅  |     ❌    |
| Manage own organization (branding etc.) |      ✅      |     ✅    |         ❌         |   ❌  |   ❌  |     ❌    |
| Invite & manage users in own org        |      ✅      |     ✅    |         ❌         |   ❌  |   ❌  |     ❌    |
| Manage organizations (platform-wide)    |      ✅      |     ❌    |         ❌         |   ❌  |   ❌  |     ❌    |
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

| Item                | Route               | Purpose             |
| ------------------- | ------------------- | ------------------- |
| Panou principal     | `/`                 | Overview dashboard  |
| Proprietățile mele  | `/owner/properties` | Full property list  |
| Calendar            | `/owner/calendar`   | Bookings & blocks   |
| Venituri            | `/owner/reports`    | Revenue reports     |
| Comunicare          | `/owner/messages`   | Conversations       |

### Agent

| Item                       | Route               | Purpose                |
| -------------------------- | ------------------- | ---------------------- |
| Panou principal            | `/`                 | Overview               |
| Proprietăți                | `/agent/properties` | Assigned properties    |
| Anunțuri                   | `/anunturi`         | Listings in progress   |
| Fotografii                 | `/fotografii`       | Media library          |
| Checklist                  | `/checklist`        | Remaining steps        |
| Trimite spre aprobare      | `/trimitere`        | Submission queue       |

### Publishing Manager

| Item               | Route          | Purpose                     |
| ------------------ | -------------- | --------------------------- |
| Panou principal    | `/`            | Overview                    |
| Aprobări           | `/aprobari`    | Review queue                |
| Publicate          | `/publicate`   | Live listings on OTA        |
| Platforme OTA      | `/manager/ota` | Channel connections         |

### Org Admin

| Item               | Route             | Purpose                    |
| ------------------ | ----------------- | -------------------------- |
| Panou principal    | `/`               | Overview                   |
| Organizația mea    | `/org/details`    | Details & branding         |
| Utilizatori        | `/org/users`      | Members & roles            |
| Proprietăți        | `/org/properties` | All organization addresses |
| Anunțuri           | `/org/listings`   | Portfolio status           |

### System Administrator

Uses the dedicated `/system` shell (layout: `src/routes/system.tsx`).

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

| Item            | Route      | Purpose                  |
| --------------- | ---------- | ------------------------ |
| Panou principal | `/`        | Overview                 |
| Loguri sistem   | `/loguri`  | Diagnostics & errors     |

---

## User Flows per Role

### Owner

```
Login → Dashboard (/) → My Properties (/owner/properties)
      → Calendar (/owner/calendar)     ← view bookings & blocks
      → Revenue (/owner/reports)       ← financial reports
      → Messages (/owner/messages)     ← talk to the agent / manager
```

### Agent

```
Login → Dashboard → Properties (/agent/properties)
      → Open listing (/listings/:id/edit)
      → Upload photos (/fotografii)
      → Run checklist (/checklist)
      → Submit for approval (/trimitere)   → lands in manager queue
```

### Publishing Manager

```
Login → Approvals queue (/aprobari)
      → Review listing (/manager/listings/:id/review)
      → Approve → Publish to OTA
      → Published list (/publicate)
      → OTA channels (/manager/ota)
```

### Org Admin

```
Login → Organization details (/org/details)   ← branding, profile
      → Users (/org/users)                    ← invite, assign roles
      → Properties (/org/properties)
      → Listings (/org/listings)              ← portfolio overview
```

### System Administrator

```
Login → System Dashboard (/system/dashboard)
      → Organizations (/system/organizations) → create / edit / impersonate
      → Users (/system/users)
      → Sessions / Security / Access control / Audit / Activity / Logs
      → Platform settings (/system/settings)
```

Impersonation displays a banner across the top of the app; click "Stop" to
return to the System Administrator context.

### Developer

```
Login → Dashboard → System logs (/loguri)   ← diagnostics & error stream
```

---

## Listing Lifecycle

```
                    ┌───────── reject ─────────┐
                    ▼                          │
   ┌────────┐   ┌────────────┐   ┌──────────┐  │  ┌───────────┐   ┌──────┐
   │ Draft  │──▶│ Photos &   │──▶│ Submitted│──┴─▶│ Approved  │──▶│ Live │
   │ Agent  │   │ Checklist  │   │ → Manager│     │ Manager   │   │ OTA  │
   └────────┘   └────────────┘   └──────────┘     └───────────┘   └──────┘
```

Owners can preview the listing at any time via
`/owner/listings/:id/preview`.

---

## Internationalization

- Default language: **Romanian (`ro`)**. English (`en`) is available.
- Translation files: `src/locales/en.json`, `src/locales/ro.json`.
- Usage:
  ```tsx
  import { useTranslation } from "react-i18next";
  const { t } = useTranslation();
  return <h1>{t("nav.dashboard")}</h1>;
  ```
- Language switching: `src/lib/change-language.ts`.

When adding a new navigation item in `src/lib/roles.ts`, add the matching
`labelKey` and `captionKey` entries to **both** locale files.

---

## Theming

Design tokens live in `src/styles.css` and use the **oklch** color space.
The sidebar uses its own token namespace (`--sidebar`, `--sidebar-accent`,
`--sidebar-foreground`, `--sidebar-border`, …). Dark mode is controlled by
`src/lib/theme-context.tsx`.

> **Rule:** never write raw color classes (`text-white`, `bg-black`) in
> components — always reference semantic tokens (`bg-primary`,
> `text-sidebar-foreground`, etc.).

---

## Data Layer

- **Mock mode** (`VITE_USE_MOCKS=true`): all data comes from
  `src/data/mockData.ts` and is served through the functions in
  `src/services/*.service.ts`.
- **Live mode**: set `VITE_USE_MOCKS=false` and point `VITE_API_URL` at a
  real backend. `src/lib/api-client.ts` is the central fetch wrapper used
  by every service.
- React Query keys and hooks live in `src/hooks/queries/*` (one file per
  domain: `use-auth`, `use-listings`, `use-properties`, `use-reports`,
  `use-organizations`, `use-users`, `use-sessions`, `use-branding`).

---

## Routing

- File-based via TanStack Router. Filenames map to URL segments using the
  flat-dot convention.
- Layout files (no further dots after the segment): `__root.tsx`,
  `org.tsx`, `system.tsx`, `admin.settings.tsx`. Each renders an
  `<Outlet />` for child routes.
- Unauthorized access is redirected to `/unauthorized`.
- The route tree is auto-generated into `src/routeTree.gen.ts` — never
  edit by hand.

---

## Build & Deploy

```bash
bun run build      # bundles the app for Cloudflare Workers
bun run preview    # serves the production build locally
```

The production target is a **Cloudflare Worker**, configured via
`wrangler.jsonc` and `@cloudflare/vite-plugin`. Static assets are served
from the same Worker.

---

## Conventions

- **TypeScript strict mode** is on — every import must resolve.
- **Routing:** add new pages under `src/routes/` using flat-dot naming,
  then add a corresponding entry to the appropriate role in `ROLE_NAV`
  (`src/lib/roles.ts`).
- **Components:** primitives in `src/components/ui/`, feature components
  grouped by domain (`dashboards/`, `properties/`, `listings/`, …).
- **State:** prefer server state via TanStack Query over local `useState`
  for anything that originates from `services/`.
- **Styling:** Tailwind v4 utility classes + semantic tokens from
  `styles.css`. Never hardcode colors.
- **Formatting:** `bun run format` (Prettier) before committing.
- **Linting:** `bun run lint` must pass.

---

## License

Internal / proprietary. All rights reserved.
