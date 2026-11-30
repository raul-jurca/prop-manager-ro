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

# prop-manager-api

NestJS backend for the Property Management System (PMS). This is the **Phase 2**
service that replaces the frontend's mock service layer.

> **Current state:** the modules described in [`./CLAUDE.md`](./CLAUDE.md)
> (auth incl. `GET /api/auth/me` and the cookie-based refresh, organizations,
> users, properties, listings + state machine, approvals, OTA, files, sessions,
> branding, notifications, reports, audit, realtime) are implemented. That
> document is the contract to keep in sync with any change.

## Monorepo layout

This repo holds two independent apps side by side:

```
prop-manager/
├── ui/     # Frontend — React + TanStack Start + Vite (package manager: npm)
└── api/    # Backend  — NestJS (package manager: npm)  ← you are here
```

The two packages are **fully isolated** — separate `node_modules`, lockfiles,
`tsconfig`, ESLint, and Prettier configs — so neither install nor build can
conflict with the other. There is no root-level package manager or workspace;
run each app from its own folder.

## Prerequisites

- Node.js `>= 20` (repo is developed on 22.x)
- npm `>= 10`

## Setup

```bash
cd api
npm install
cp .env.example .env   # then fill in values (see ./CLAUDE.md §11)
```

## Run

You can run the API directly on the host, or run the whole stack in Docker.

### Option A — host (needs Postgres + Redis reachable per your `.env`)

```bash
npm run start:dev      # watch mode on http://localhost:7003
```

### Option B — full local stack in Docker (UI + API + Postgres + Redis + MinIO)

The Compose file lives at the **repo root** and brings up all four services
under the `prop-manager` project. Each app runs its dev server against
bind-mounted source, so editing files on the host hot-reloads inside the
containers — **no image rebuild per change**.

```bash
cd ..                                         # run from the repo root
docker compose up -d                          # start ui + api + db + redis + minio (first run installs deps + migrates)
docker compose exec api npm run prisma:seed   # seed demo data (run once)
docker compose logs -f api ui                 # follow app logs / watch them reload

docker compose down                           # stop (keeps data); add -v to also drop volumes
```

Services & ports (host side): **UI** `localhost:8080`, **API** `localhost:7003`,
**Postgres** `localhost:7001`, **Redis** `localhost:7002`, **MinIO** S3 API
`localhost:7004` / console `localhost:7005` — chosen to avoid a
conflicting local Docker stack that already uses 3000/6379. Inside the Compose
network the containers still talk over their standard ports; `api/.env.docker`
holds those URLs (`db:5432` / `redis:6379` / `minio:9000`), everything else is read from
`api/.env`. The browser calls the API on the host port (`localhost:7003`) via
`ui/.env` → `VITE_API_URL`.

> First `up` is slow — it compiles native deps (`bcrypt`) and downloads Prisma
> engines for linux into a container-local `node_modules` volume. After changing
> dependencies, re-run `docker compose exec api npm install`.

The frontend's `.env` already points at this server:

```
VITE_API_URL=http://localhost:7003/api
```

Keep `PORT=7003` so that contract holds. To point the frontend at the real API
instead of mocks, set `VITE_USE_MOCKS=false` in the **frontend** `.env`; real
sign-in also needs `CORS_ORIGINS` to contain the UI origin and the UI and API on
the same site (the refresh token is a `SameSite=Lax` httpOnly cookie) — see the
root [`README.md`](../README.md) "Real-auth mode" section.

### Verify

```bash
curl http://localhost:7003/api/health
# {"status":"ok","service":"prop-manager-api"}
```

### Inspect the database

Prisma Studio, run from the host (no container needed — `DATABASE_URL` in
`.env` already points at the Compose Postgres on host port **7001**):

```bash
cd api
npx prisma studio          # browser UI on http://localhost:5555
```

> Studio is **not** live. It re-queries only on load, pagination, filter, or its
> refresh button — reload the tab to see rows the API has written since.

Any PostgreSQL GUI works too — TablePlus, Postico, DBeaver. **Sequel Ace will
not connect**: it is a MySQL/MariaDB client and this stack runs Postgres 15.

| Field | Value |
| --- | --- |
| Host | `127.0.0.1` |
| Port | `7001` |
| Database | `pms` |
| User | `pms` |
| Password | `pass` |
| SSL | off / prefer |

Those are the local Compose defaults from `docker-compose.yml`. For a shell
instead of a GUI:

```bash
docker compose exec db psql -U pms -d pms   # from the repo root
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run start` | Start once |
| `npm run start:dev` | Start in watch mode |
| `npm run start:prod` | Run compiled `dist/main` |
| `npm run build` | Compile to `dist/` |
| `npm run lint` | ESLint (flat config) |
| `npm run format` | Prettier write |
| `npm test` | Unit tests (Jest) |
| `npm run test:e2e` | E2E tests |
| `npm run ota:webhook -- --platform … --listing … --type …` | Send a signed sandbox OTA webhook to the local API (`scripts/ota-sandbox-webhook.ts`) |

## Next steps (from ./CLAUDE.md)

Add, in roughly this order, each as its own Nest module under `src/`:

1. `config/` — env validation (Zod/Joi) + typed configuration.
2. `prisma/` — `PrismaService` + tenant client extension; author `schema.prisma` (§2).
3. `common/` — guards, interceptors, decorators, filters, CASL, crypto/storage services.
4. `modules/auth` — JWT access/refresh, single-session policy (§5).
5. `modules/{organizations,users,properties,listings,…}` — one per §3 endpoint group.

Do not implement any of these until you've read `./CLAUDE.md`.
