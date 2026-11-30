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
docker compose up -d                          # ui + api + postgres + redis + minio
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

### Ports and environment

| Service | Host port | Notes |
| --- | --- | --- |
| UI (Vite dev server) | `8080` | `ui/.env`: `VITE_USE_MOCKS` (unset / `"true"` = demo mode, `"false"` = real API), `VITE_API_URL=http://localhost:7003/api` |
| API (NestJS) | `7003` | `api/.env` (copy `api/.env.example`); `/api` prefix, Socket.io on `/ws` |
| Postgres | `7001` | `DATABASE_URL` |
| Redis (BullMQ) | `7002` | `REDIS_URL` |
| MinIO (S3 / R2 stand-in) | `7004` (console `7005`) | `R2_*` — see "File uploads locally" |

OTA variables (`api/.env`, all optional — the API boots without them; full
reference in [`api/CLAUDE.md`](./api/CLAUDE.md) §11):

| Variable | Default | Effect |
| --- | --- | --- |
| `OTA_ADAPTER` | `sandbox` | Channel adapter set; only `sandbox` exists (nothing reaches a real channel). |
| `OTA_SANDBOX_WEBHOOK_SECRET` | unset | HMAC secret of sandbox webhooks; unset → `POST /api/ota/webhooks/*` answers 503. `api/.env.example` ships a dev value. |
| `OTA_SANDBOX_FAIL_PLATFORMS` | empty | Comma-separated platforms whose sandbox push fails (e.g. `Airbnb`) — to see `FAILED` on `/manager/ota`. |
| `OTA_SANDBOX_LATENCY_MS` | `0` | Simulated push latency (0..10000) — to watch `PENDING → SYNCING → SYNCED`. |

### Real-auth mode (UI against the real API)

With `VITE_USE_MOCKS` unset or `"true"` (the default) the UI runs on mock data
and auth is a demo: `/login` accepts any credentials and the role comes from
the demo-role switcher. To sign in for real:

1. **API up and seeded** — `docker compose up -d` then
   `docker compose exec api npm run prisma:seed` (or on the host:
   `cd api && npm run db:up && npx prisma migrate deploy && npm run prisma:seed && npm run start:dev`).
2. **`ui/.env`** — `VITE_USE_MOCKS=false` and
   `VITE_API_URL=http://localhost:7003/api` (keep the `/api` prefix: the refresh
   cookie is scoped to `/api/auth`). Restart the UI dev server after editing it.
3. **`api/.env`** — `CORS_ORIGINS` must contain the exact UI origin
   (`http://localhost:8080` for the dev server); CORS runs with
   `credentials: true`, so a wildcard origin does not work.
4. **Same site** — the refresh token is an httpOnly `refresh_token` cookie with
   `SameSite=Lax`. The browser only sends it on the UI's `fetch` calls when UI
   and API are on the same site (`localhost:8080` ↔ `localhost:7003` is fine;
   use `localhost` for both, not `localhost` for one and `127.0.0.1` for the
   other). A deployment on different sites needs the cookie policy revisited.
5. Sign in at `http://localhost:8080/login` with a seeded user (table at the top,
   password `Password123!`). Each role lands on its own dashboard:
   `sysadmin@` → `/system/dashboard`, `admin@` → `/org/details`, the others → `/`.

The access token (15 min) is refreshed transparently through the cookie; a
second login of the same user shows the "active session" dialog, and taking
over shows the first browser a "session ended" overlay. To exercise the refresh
path quickly, set `JWT_ACCESS_EXPIRES=20s` in your local `api/.env` only (never
commit it) and restart the API.

### File uploads locally (MinIO)

Uploads go browser → presigned `PUT` → object storage (Cloudflare R2 in
production). Locally, `docker-compose.yml` runs **MinIO** as the S3-compatible
stand-in:

- `cd api && npm run db:up` (or `docker compose up -d`) starts `minio` (S3 API
  `http://localhost:7004`, console `http://localhost:7005`, user `pms-dev` /
  password `pms-dev-secret` — **dev-only** credentials) and the one-shot
  `minio-init`, which creates the `pms-assets` bucket and makes it publicly
  readable **except** listing documents (`*/listings/*/documents/*` stay
  private and are only reachable through a presigned download URL).
  `docker compose logs minio-init` should end with "Access permission … is set".
- Copy the commented "Local MinIO" block from `api/.env.example` into
  `api/.env` (replacing the empty `R2_*` lines) and restart the API. A
  containerised API reaches MinIO through `api/.env.docker`
  (`R2_ENDPOINT=http://minio:9000`, `R2_FORCE_PATH_STYLE=true`, browser URLs
  signed for `R2_PRESIGN_ENDPOINT=http://localhost:7004`).
- **Without storage** the API still boots (it logs a warning) and
  `/api/files/*` answer `503 { code: "STORAGE_NOT_CONFIGURED" }` — CI and
  contributors without storage are unaffected.
- The MinIO images are the community builds `pgsty/minio` / `pgsty/mc` (MinIO
  no longer publishes `minio/minio` / `minio/mc` images); tags are pinned.
- **UI side:** `ui/src/services/files.service.ts` (validate → presign → plain
  `fetch` `PUT` with exactly the signed headers → commit; document download;
  photo delete) behind the hooks in `ui/src/hooks/queries/use-files.ts`; the
  client copy of the size / format rules is `ui/src/lib/upload-rules.ts` (keep
  it identical to the API's `UPLOAD_RULES`). Wired: the listing editor
  (`/listings/$id/edit` — photos multi-select upload / delete, documents
  upload / replace / download; each change is saved at once and moves the
  checklist), the manager review page (document download), the branding
  editor (`/org/details`, `/admin/settings/branding` — logo and login image,
  committed at once; pasting a URL still works) and the profile avatar
  (`/settings/profile`, shown in the sidebar). In demo mode (`VITE_USE_MOCKS`
  unset) uploads stay in the browser as object URLs (`ui/src/data/mock-files.ts`)
  — no network, no storage.
- **What works without storage:** everything except uploads and document
  downloads, which show a "storage not configured" toast. Seeded listing
  documents have database rows but no object, so their download shows "file
  missing".
- **Production R2 checklist** (not automated): set `R2_ACCOUNT_ID`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` and
  `R2_PUBLIC_URL` (the bucket's public custom domain); add a bucket **CORS
  rule** allowing `PUT` and `GET` from the UI origins with header
  `Content-Type` (without it uploads fail with "upload failed"); and, because
  R2 visibility is per bucket, add a Cloudflare WAF / transform rule on the
  public domain that blocks `/*/listings/*/documents/*` so listing documents
  stay reachable only through presigned downloads (see `api/CLAUDE.md` §7).
- **Not done yet:** photo reordering and captions, thumbnails / resizing,
  orphaned-object cleanup, a separate private bucket for documents, deleting a
  listing document (only replace), removing an avatar; the organization drawer
  (`/system/organizations`) and the add-user modal still take image URLs only.

### Real-mode listing flow (agent → manager → OTA)

With `VITE_USE_MOCKS=false` the core listing workflow runs on the API: the agent
editor (`/listings/$id/edit`), the approval queue (`/aprobari`), the manager
review page (approve / return / suspend / publish), the agent listings table
(`/anunturi`), the owner preview and OTA management (`/manager/ota`).

- **Redis is required** for publishing: reaching `LIVE` queues one BullMQ
  `ota-sync` job per platform in the listing's `otaPlatforms`, and connect /
  resync on `/manager/ota` queue the same job. `docker compose up -d` (or
  `cd api && npm run db:up`) starts Postgres **and** Redis. The push goes through
  per-platform channel adapters; only the **sandbox** adapter exists today (no
  network, `externalId` `sbx-…`, configurable failures via the optional
  `OTA_SANDBOX_*` vars in `api/.env.example`), so nothing reaches the real
  channels yet.
- **Seed listings** (`npm run prisma:seed`, all on `seed-property-1`, agent
  `agent@demo.ro`): `seed-listing-ready` (`IN_PROGRESS`, complete, platforms
  Booking + Airbnb), `seed-listing-pending` (`PENDING_APPROVAL`),
  `seed-listing-approved` (`APPROVED`, Booking + Airbnb), `seed-listing-1`
  (`DRAFT`, empty). Re-running the seed never resets a listing you advanced;
  reset it in the database (or `npx prisma migrate reset`) to replay a flow.
- **Seed bookings**: a second owner property `seed-property-2` ("Vilă
  Brașov"), 3 confirmed bookings per property and month from 5 months ago to
  next month, one cancelled booking and a calendar block (`seed-block-1`,
  days 12–13 of the current month) on `seed-listing-approved`. Their dates are
  relative to the seed run and refreshed on every re-run. Served by
  `GET /api/bookings` / `GET /api/bookings/calendar`; reports count confirmed
  bookings only.
- **Seed message threads**: `seed-thread-1` (`owner@demo.ro` ↔ `agent@demo.ro`
  on `seed-property-1`, 5 messages over the last 2 days, the last one from the
  agent still unread by the owner) and `seed-thread-2` (`owner@demo.ro` ↔
  `admin@demo.ro` on `seed-property-2`, 2 messages, all read). Served by
  `GET /api/messages/threads` (`meta.unread` = threads with unread messages).
- **Owner pages on the API** — `owner@demo.ro` → `/owner/calendar` shows the
  seeded bookings and the block, `/owner/reports` 6 months of revenue /
  occupancy plus the latest transactions (the cancelled stay as "refunded"),
  `/owner/messages` the seeded threads (the "Communication" nav badge = threads
  with unread messages; opening `seed-thread-1` clears it). The contact dialogs
  (`/owner/properties` "contact agent", `/agent/properties` "contact owner")
  start or continue the property's thread through `POST /api/messages/threads`;
  a property without a recipient (e.g. `seed-property-2`, no listing) toasts
  "no agent assigned". New messages and read markers arrive live over the
  socket.
- **How to verify end to end:**
  1. As `agent@demo.ro`, open `/listings/seed-listing-ready/edit` — the
     checklist is 100 %; **Submit for approval** → `PENDING_APPROVAL`.
  2. As `manager@demo.ro` (another browser profile — one session per user),
     `/aprobari` lists it; open it, **Approve**, then open it again from the
     "Approved and published" list and **Publish** → `LIVE`.
  3. `/manager/ota` shows its Booking and Airbnb cells syncing → on (the page
     polls `GET /api/ota/channels` every 3 s while a channel is `PENDING` or
     `SYNCING`, and stops once everything settled). Toggle a third platform
     on/off (connect / disconnect), use **Retry** on a failed channel and
     **Sync now** (resync every connected channel). Connect / retry / sync
     apply to `LIVE` listings only; channels of other listings can only be
     disconnected.
  4. The manager dashboard (`/` as `manager@demo.ro`) shows the same queue and
     the Approved / Live / Suspended lists: **Approve** and **Publish on OTA**
     move a listing between them without a reload, **Suspend** (reason ≥ 10
     characters) moves a live one to Suspended, and **Reactivate** brings it
     back (`approve` then `publish`: `SUSPENDED → APPROVED → LIVE`). The
     "approved today" / "published" KPIs are counted from the listings; the
     weekly stats and activity timeline are demo-only and hidden in real mode.
- Per-platform price overrides on `/manager/ota` (and on the manager
  dashboard) are still local UI state (no API yet), and OTA credentials are sent as an empty object (credential capture
  is a later step).

### OTA sandbox webhooks (inbound bookings)

The API receives channel webhooks at `POST /api/ota/webhooks/:platform`
(public, HMAC-signed, see `api/CLAUDE.md` §3 OTA "Webhooks"). They import,
modify and cancel bookings of the listing's property, and update the channel's
status on `/manager/ota`. With the sandbox adapter you send them yourself:

1. Set `OTA_SANDBOX_WEBHOOK_SECRET` in `api/.env` (the dev value from
   `api/.env.example` works; unset → every webhook answers 503) and restart the
   API.
2. Publish a listing (above) so its channel has an `externalId`
   (`sbx-<platform lowercase>-<listing id>`, e.g. `sbx-booking-seed-listing-approved`).
3. From `api/`:
   ```bash
   npm run ota:webhook -- --platform Booking --listing sbx-booking-seed-listing-approved \
     --type booking.created --ref R-100 --arrival 2030-01-10 --departure 2030-01-13 --total 900
   ```
   The booking appears on `/owner/calendar` (as `owner@demo.ro`) without a
   reload. Sending the same event again with `--event-id` is answered as a
   duplicate; `--type booking.modified` moves it, `--type booking.cancelled --ref R-100`
   cancels it, `--type listing.status --status error --message "…"` marks the
   channel failed, and `--secret <wrong>` shows the 401. A stay that overlaps
   an existing booking is **not** imported: the event fails and the channel's
   error on `/manager/ota` names the conflicting booking.

Production must rate-limit `/api/ota/webhooks/*` at the edge (the app has no
rate limiter).

### Real-mode organizations and branding

- **Pre-login branding by subdomain** — open `http://demo.localhost:8080/login`
  (browsers resolve `*.localhost` to 127.0.0.1; add `http://demo.localhost:8080`
  to `CORS_ORIGINS` in `api/.env`). The login screen reads the public
  `GET /api/branding/by-slug/demo` (seed slug `demo`, no auth); an unknown
  subdomain gets the default platform branding. Plain `localhost:8080` shows
  the default branding until sign-in, then the user's organization branding.
  The access token lives in each origin's own `localStorage`, so keep using
  the host you signed in on.
- **`admin@demo.ro` → `/org/details`** edits name, address, city, county,
  contact email / phone and website (`PATCH /api/organizations/:id`, only the
  changed fields); CUI, plan, subdomain and user limit are read-only (a
  `403 LOCKED_FIELD` is shown as a toast naming the fields). The branding
  section saves through `PATCH /api/branding/:orgId` (a taken slug shows a
  `409` message); the logo and login image upload to storage and are saved at
  once (needs MinIO / R2, see above), other fields need **Save**.
- **`sysadmin@demo.ro`** creates / edits organizations in
  `/system/organizations` or `/admin/organizations` (`POST` / `PUT
  /api/organizations`), suspends / activates them (`PATCH { status }`) and
  edits any organization's branding in `/admin/settings/branding`.
- **Users and limits** — as `admin@demo.ro`, `/org/users` invites a user
  (`INVITED`, the seat counter goes up), resends the invitation, removes /
  restores (undo) and activates / deactivates users; the add button is
  disabled once `currentUserCount` reaches `maxUsers` (a forced invite shows
  the user-limit message). `sysadmin@demo.ro` sees every organization's users
  in `/admin/users` and can change roles, deactivate, delete and send a
  password reset.
- **Sessions** — `sysadmin@demo.ro` → `/system/sessions` lists the active
  sessions (polled every 30 s and on window focus); terminating another
  user's session makes that browser show the "session ended" overlay at once
  (pushed over the `/ws` socket). The admin's own session cannot be terminated.
- **Realtime** — with `VITE_USE_MOCKS=false` every signed-in tab keeps a
  Socket.io connection to the API's `/ws` gateway (same origin as
  `VITE_API_URL`, port 7003): a sign-in elsewhere shows the "session ended"
  overlay within a second, and listing status changes, OTA sync state, session
  changes and user counts refresh the open screens without a reload; a new
  notification bumps the bell and toasts. The API must run on port 7003 with
  the `/ws` gateway reachable (and the UI origin in `CORS_ORIGINS`). Demo mode
  opens no socket and makes no network request.
- **Audit** — `admin@demo.ro` → `/admin/audit-log` lists the organization's
  audit rows (`GET /api/audit`, own organization only) with role / action /
  date filters and 20 rows per page; `sysadmin@demo.ro` → `/system/audit`
  lists every organization's rows with an extra organization filter (role
  "System" = rows without an actor). An approve / publish shows up there as
  `listing.approve` / `listing.publish` plus the `listing.transition` row of
  each status change.
- **Dashboards** — the owner, agent, publishing-manager and org-admin
  dashboards (`/`) read the same queries: `admin@demo.ro` sees the
  organization's real user / property / listing counts and this month's
  revenue (`GET /api/reports/revenue`, 0 on the seed).

> **Status — Phase 2 live.** The backend implements the full API (auth,
> organizations, users, properties, listings + state machine, approvals, OTA,
> files, sessions, branding, notifications, reports, bookings, messages, audit,
> realtime). With `VITE_USE_MOCKS=false` every UI screen runs on it — the
> listing flow with uploads, `/manager/ota`, organizations, users, branding,
> sessions, the dashboards, notifications, the audit log, the owner calendar /
> reports / messages / properties and `/agent/properties` — except the
> placeholders `/system/logs`, `/system/security`, `/system/access-control`,
> `/system/activity`, `/system/users`, `/system/settings`, `/admin/settings/`
> (General) and the reports export button, which show demo content in both
> modes. OTA channels run on the **sandbox** adapter (a "Sandbox" badge on
> `/manager/ota`; nothing reaches a real OTA); send a test booking with
> `cd api && npm run ota:webhook -- …` (see "OTA sandbox webhooks" above).
> Known gaps and the roadmap: [`ui/CLAUDE.md`](./ui/CLAUDE.md) §12 and
> [`api/CLAUDE.md`](./api/CLAUDE.md) §1. Demo mode (`VITE_USE_MOCKS` unset)
> makes no network request.

## Documentation

| Doc | Scope |
| --- | --- |
| [`ui/README.md`](./ui/README.md) | Frontend — setup, structure, roles, flows, build/deploy |
| [`api/README.md`](./api/README.md) | Backend — how to run the API (Docker or host) |
| [`CLAUDE.md`](./CLAUDE.md) | Repo map for Claude Code / AI agents (loads every session) |
| [`ui/CLAUDE.md`](./ui/CLAUDE.md) | Full frontend engineering reference (auto-loads in `ui/`) |
| [`api/CLAUDE.md`](./api/CLAUDE.md) | Backend contract: Prisma schema, endpoints, auth, tenancy (auto-loads in `api/`) |
| [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md) | Onboarding mental model for the frontend |
