<!-- TEMPORARY: delete this section before sharing / going to production. -->

# ⚠️ TEMPORARY — Demo login credentials

Seeded by `docker compose exec api npm run prisma:seed`. **Remove this section before production.**

All demo users share the password **`Password123!`**:

| Email | Role |
| --- | --- |
| `sysadmin@demo.ro` | `SYSTEM_ADMINISTRATOR` |
| `admin@demo.ro` | `ORG_ADMIN` |
| `manager@demo.ro` | `PUBLISHING_MANAGER` |
| `agent@demo.ro` | `AGENT` |
| `owner@demo.ro` | `OWNER` |

> Single-session policy: logging the same user in again returns `409 ACTIVE_SESSION_EXISTS`
> until the prior session is overridden or terminated.

---

# prop-manager

A multi-tenant **Property Management System (PMS)** for the Romanian short-term
rental market. Owners list properties, Agents prepare listings, Publishing
Managers approve and push them to OTA channels (Booking, Airbnb, …), Org Admins
manage tenants, and System Administrators run the platform.

This is a **monorepo** with two independent, isolated apps:

```
prop-manager/
├── ui/     # Frontend — React 19 + TanStack Start + Vite   (npm)
└── api/    # Backend  — NestJS Phase 2 API                 (npm)
```

| App | Path | Stack | Package manager | Run from | Dev URL |
| --- | --- | --- | --- | --- | --- |
| **Frontend** | [`ui/`](./ui) | React 19 + TanStack Start + Vite | **npm** | `cd ui` | Vite dev server |
| **Backend** | [`api/`](./api) | NestJS (Phase 2 API) | **npm** | `cd api` | `http://localhost:7003/api` |

The two packages are deliberately kept separate — each has its own
`node_modules`, lockfile, `tsconfig`, ESLint, and Prettier config — so neither
install nor build can conflict with the other. There is **no** root-level
package manager or workspace; run each app from its own folder.

## Quick start

**Everything in Docker (one command, from the repo root):**

```bash
docker compose up -d                          # ui + api + postgres + redis
docker compose exec api npm run prisma:seed   # seed demo data (first run only)
# UI → http://localhost:8080     API → http://localhost:7003/api
```

Both apps hot-reload from bind-mounted source — no image rebuild per change.
See [`api/README.md`](./api/README.md#run) for details and the host-only path.

**Or run each app directly on the host:**

```bash
# Frontend
cd ui && npm install && npm run dev

# Backend (separate terminal) — needs port 7003 free
cd api && npm install && npm run start:dev
```

The frontend's `ui/.env` targets the backend at
`VITE_API_URL=http://localhost:7003/api` (so keep the API on **port 7003**).
Flip `VITE_USE_MOCKS=false` in `ui/.env` to use the real API instead of the
in-memory mock data.

> **Status.** The frontend is feature-complete against a mock data layer
> (Phase 1). The backend is a **minimal scaffold only** — it boots with a
> `/api` prefix, CORS, a validation pipe, and a `GET /api/health` probe; none of
> its endpoints are implemented yet.

## Documentation

| Doc | Scope |
| --- | --- |
| [`ui/README.md`](./ui/README.md) | Frontend — setup, structure, roles, flows, build/deploy |
| [`api/README.md`](./api/README.md) | Backend — how to run the current scaffold |
| [`CLAUDE.md`](./CLAUDE.md) | Repo map for Claude Code / AI agents (loads every session) |
| [`ui/CLAUDE.md`](./ui/CLAUDE.md) | Full frontend engineering reference (auto-loads in `ui/`) |
| [`api/CLAUDE.md`](./api/CLAUDE.md) | Backend contract: Prisma schema, endpoints, auth, tenancy (auto-loads in `api/`) |
| [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md) | Onboarding mental model for the frontend |
