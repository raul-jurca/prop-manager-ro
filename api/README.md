# prop-manager-api

NestJS backend for the Property Management System (PMS). This is the **Phase 2**
service that replaces the frontend's mock service layer.

> ⚠️ **Current state: minimal scaffold only.** This package boots a NestJS app
> with a global `/api` prefix, CORS, a validation pipe, and a single health
> endpoint. **None** of the features/routes described in
> [`./CLAUDE.md`](./CLAUDE.md) (auth, listings, state machine,
> Prisma models, R2, BullMQ, WebSockets, …) are implemented yet. Build those by
> following that document.

## Monorepo layout

This repo holds two independent apps side by side:

```
prop-manager/
├── ui/     # Frontend — React + TanStack Start + Vite (package manager: bun)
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

### Option B — full local stack in Docker (Postgres + Redis + API)

Brings up all three services grouped under the `prop-manager` Compose project.
The API runs `nest start --watch` against a bind-mounted `./`, so editing source
on the host hot-reloads inside the container — **no image rebuild per change**.

```bash
cd api
docker compose up -d                          # start db + redis + api (first run installs deps + migrates)
docker compose exec api npm run prisma:seed   # seed demo data (run once)
docker compose logs -f api                    # follow API logs / watch it reload

docker compose down                           # stop (keeps data); add -v to also drop volumes
```

Services & ports (host side): **API** `localhost:7003`, **Postgres** `localhost:7001`,
**Redis** `localhost:7002` — chosen to avoid a conflicting local Docker stack that
already uses 3000/6379. Inside the Compose network the containers still talk over
their standard ports; `.env.docker` holds those URLs (`db:5432` / `redis:6379`),
everything else is read from `.env`.

> First `up` is slow — it compiles native deps (`bcrypt`) and downloads Prisma
> engines for linux into a container-local `node_modules` volume. After changing
> dependencies, re-run `docker compose exec api npm install`.

The frontend's `.env` already points at this server:

```
VITE_API_URL=http://localhost:7003/api
```

Keep `PORT=7003` so that contract holds. To point the frontend at the real API
instead of mocks, set `VITE_USE_MOCKS=false` in the **frontend** `.env`.

### Verify

```bash
curl http://localhost:7003/api/health
# {"status":"ok","service":"prop-manager-api"}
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

## Next steps (from ./CLAUDE.md)

Add, in roughly this order, each as its own Nest module under `src/`:

1. `config/` — env validation (Zod/Joi) + typed configuration.
2. `prisma/` — `PrismaService` + tenant client extension; author `schema.prisma` (§2).
3. `common/` — guards, interceptors, decorators, filters, CASL, crypto/storage services.
4. `modules/auth` — JWT access/refresh, single-session policy (§5).
5. `modules/{organizations,users,properties,listings,…}` — one per §3 endpoint group.

Do not implement any of these until you've read `./CLAUDE.md`.
