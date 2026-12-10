# CLAUDE.md — Repo Map

**Property Management System (PMS)** for Romanian short-term rentals. This is a
monorepo with two independent apps. This file is deliberately short — it loads
in **every** session. The detailed references live per-app and load on demand.

## Layout

| App | Path | Stack | Package manager | Run from | Detailed doc (auto-loads in that folder) |
| --- | --- | --- | --- | --- | --- |
| **Frontend** | `ui/` | React 19 + TanStack Start + Vite | **npm** | `cd ui` | [`ui/CLAUDE.md`](./ui/CLAUDE.md) |
| **Backend** | `api/` | NestJS + Prisma + Postgres + Redis (Phase 2 API) | **npm** | `cd api` | [`api/CLAUDE.md`](./api/CLAUDE.md) |

- **Working in `ui/`?** Claude Code auto-loads `ui/CLAUDE.md` — the full frontend
  reference (routes, state machine, services, roles, i18n, conventions). All its
  `src/...` paths are relative to `ui/`.
- **Working in `api/`?** Claude Code auto-loads `api/CLAUDE.md` — the backend
  contract (Prisma schema, endpoints, auth, multi-tenant rules). **Phase 2 is
  live:** every backend module is implemented (realtime, uploads, OTA through
  channel adapters — sandbox only — and signed OTA webhooks), and with
  `VITE_USE_MOCKS=false` the UI runs on it except a few system placeholders
  (`ui/CLAUDE.md` §12).

## Cross-app contract

- Frontend `ui/.env` targets the backend at `VITE_API_URL=http://localhost:7003/api`
  → **keep the API on port 7003** (3000 is used by another local Docker stack).
- Flip `VITE_USE_MOCKS=false` in `ui/.env` to use the real API instead of mock data.
  Real auth also needs `CORS_ORIGINS` (in `api/.env`) to contain the UI origin and the
  UI and API on the same site (the refresh token is a `SameSite=Lax` httpOnly cookie)
  — see the README "Real-auth mode" section.
- The two packages are fully isolated (separate `node_modules`, lockfiles,
  tsconfig, ESLint, Prettier). There is **no** root-level package manager or
  workspace — run each app from its own folder.

## Docs

- [`README.md`](./README.md) — human-facing overview + quick start, the
  Mermaid diagrams ("How the app works": architecture, roles and levels,
  listing state machine, listing flow, auth / single session, OTA webhooks) and
  "Going to production" (OTA API access options and costs, hardening, legal).
  **When you change a role, a transition, the auth flow or the OTA flow, update
  the matching diagram in the same change.**
- [`ui/CLAUDE.md`](./ui/CLAUDE.md) / [`api/CLAUDE.md`](./api/CLAUDE.md) — the
  exhaustive per-app references. Keep them in sync with any architectural change.
