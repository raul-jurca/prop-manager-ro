# prop-manager

> **© 2026 Raul Jurca — all rights reserved.** This repository is public for
> portfolio and evaluation purposes only. No permission is granted to use,
> copy, modify, distribute or deploy this code, in whole or in part, without
> the author's prior written consent. See [`LICENSE`](./LICENSE).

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

## How the app works — diagrams

The diagrams below are [Mermaid](https://mermaid.js.org/) blocks (GitHub and
most IDEs render them). They summarise the contracts in
[`api/CLAUDE.md`](./api/CLAUDE.md) (§3 OTA, §4 state machine, §5 auth, §6
tenancy) and [`ui/CLAUDE.md`](./ui/CLAUDE.md) (§2 roles) — those stay the
source of truth; update a diagram whenever its section changes.

### System architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["UI — React 19 + TanStack Start<br/>VITE_USE_MOCKS=false"]
    MOCK[("Mock stores<br/>(demo mode, no network)")]
  end

  subgraph API["API — NestJS :7003 /api"]
    REST["REST controllers<br/>JWT + CASL + tenant filter"]
    WS["Socket.io gateway /ws"]
    SM["Listing state machine"]
    Q["BullMQ ota-sync worker"]
    AD["OTA channel adapters<br/>(sandbox today)"]
    WH["Webhook receiver<br/>/api/ota/webhooks/:platform"]
  end

  PG[("Postgres :7001")]
  RD[("Redis :7002")]
  S3[("MinIO :7004 / Cloudflare R2")]
  MAIL["Resend (email)"]
  OTA["OTA channels<br/>Booking · Airbnb · VRBO · Expedia"]

  UI -. "demo mode" .-> MOCK
  UI -- "HTTPS + Bearer token<br/>refresh cookie" --> REST
  UI <-- "realtime events" --> WS
  UI -- "presigned PUT / GET" --> S3
  REST --> PG
  REST --> SM --> Q
  Q <--> RD
  Q --> AD -. "live connector (not built yet)" .-> OTA
  OTA -. "signed webhooks" .-> WH --> PG
  REST --> MAIL
  REST -- "presign" --> S3
  SM --> WS
  Q --> WS
  WH --> WS
```

### Roles and levels

Six roles with fixed hierarchy weights (`ROLE_HIERARCHY` in
`ui/src/lib/permissions.ts`, mirrored by CASL in the API). Higher weight is
not "can do everything below": each role has its own job, enforced per
endpoint. Every role except the System Administrator belongs to exactly one
organization (tenant).

```mermaid
flowchart TB
  subgraph Platform["Platform level — outside any tenant (organization_id = null)"]
    SA["SYSTEM_ADMINISTRATOR · 100<br/>all organizations, users, sessions, audit"]
  end

  subgraph Org["Organization level — one tenant (organization_id from the JWT)"]
    OA["ORG_ADMIN · 80<br/>own org details, branding, users (≤ maxUsers), archive listings"]
    PM["PUBLISHING_MANAGER · 40<br/>approve / return / suspend / publish, OTA channels"]
    AG["AGENT · 20<br/>prepare assigned listings, submit for approval"]
    OW["OWNER · 15<br/>own properties, calendar, reports, messages (read-only listings)"]
    DV["DEVELOPER · 10<br/>generic dashboard, read audit — no business mutations"]
  end

  SA -- "creates orgs, sets limits,<br/>manages every user" --> OA
  OA -- "invites / deactivates" --> PM & AG & OW & DV
  AG -- "submits listings to" --> PM
  PM -- "returns with reason to" --> AG
  OW <-- "message threads" --> AG
```

| Role | Weight | Scope | Lands on after login | Main screens |
| --- | --- | --- | --- | --- |
| `SYSTEM_ADMINISTRATOR` | 100 | platform | `/system/dashboard` | `/system/*`, `/admin/*` |
| `ORG_ADMIN` | 80 | own org | `/org/details` | `/org/*`, `/admin/users`, `/admin/audit-log`, `/admin/settings/*` |
| `PUBLISHING_MANAGER` | 40 | own org | `/` | `/aprobari`, `/manager/listings/$id/review`, `/manager/ota` |
| `AGENT` | 20 | assigned listings | `/` | `/anunturi`, `/listings/$id/edit`, `/agent/properties` |
| `OWNER` | 15 | own properties | `/` | `/owner/properties`, `/owner/calendar`, `/owner/reports`, `/owner/messages` |
| `DEVELOPER` | 10 | own org, read-only | `/` | dashboard only |

### Listing lifecycle (state machine)

`VALID_TRANSITIONS` in `api/src/modules/listings/state-machine/valid-transitions.ts`
(mirrored by the UI; who may fire each arrow is `TRANSITION_ROLES` in the same
file — `ORG_ADMIN` and `SYSTEM_ADMINISTRATOR` may fire any valid transition).
Every change writes a `ListingStatusTransition` row, an audit row, notifications
(agent on approve / return / publish / suspend, owner on publish / suspend) and a
`listing:status-changed` socket event.

```mermaid
stateDiagram-v2
  [*] --> DRAFT: listing created
  DRAFT --> IN_PROGRESS: Agent edits (first save)
  IN_PROGRESS --> DRAFT
  IN_PROGRESS --> READY_FOR_APPROVAL: Agent — checklist 7/7 (server-checked)
  READY_FOR_APPROVAL --> IN_PROGRESS
  READY_FOR_APPROVAL --> PENDING_APPROVAL: Agent submits
  PENDING_APPROVAL --> APPROVED: Manager approves
  PENDING_APPROVAL --> RETURNED_TO_AGENT: Manager returns (reason ≥ 20)
  APPROVED --> RETURNED_TO_AGENT: Manager returns (reason ≥ 20)
  RETURNED_TO_AGENT --> IN_PROGRESS: Agent reworks
  APPROVED --> LIVE: Manager publishes → OTA push queued
  APPROVED --> SUSPENDED: Manager suspends (reason ≥ 10)
  LIVE --> SUSPENDED: Manager suspends (reason ≥ 10)
  SUSPENDED --> APPROVED: Manager reactivates
  DRAFT --> ARCHIVED: Org Admin
  IN_PROGRESS --> ARCHIVED: Org Admin
  LIVE --> ARCHIVED: Org Admin
  SUSPENDED --> ARCHIVED: Org Admin
  ARCHIVED --> [*]
```

The 7 checklist sections that gate `READY_FOR_APPROVAL`: general (title +
description ≥ 200 chars), photos (≥ 10), amenities (≥ 3), pricing, house rules,
calendar / check-in, and the 5 required documents.

### End-to-end listing flow (agent → manager → OTA → owner)

```mermaid
sequenceDiagram
  autonumber
  actor Agent
  actor PM as Publishing Manager
  actor Owner
  participant API
  participant S3 as MinIO / R2
  participant Q as BullMQ (Redis)
  participant AD as OTA adapter
  participant OTA as OTA channel

  Agent->>API: PATCH /listings/:id (content)
  Agent->>API: POST /files/presign-upload
  API-->>Agent: presigned URL
  Agent->>S3: PUT photo / document
  Agent->>API: POST /files/commit → checklist moves
  Agent->>API: POST /listings/:id/transition (submit)
  API-->>PM: socket listing:status-changed → /aprobari queue refreshes
  PM->>API: POST /approvals/:id/approve
  API-->>Agent: notification "approved"
  PM->>API: POST /approvals/:id/publish (APPROVED → LIVE)
  API->>Q: one ota-sync job per platform (OtaSync = PENDING)
  Q->>AD: pushListing(snapshot)
  AD-->>OTA: listing (live connector — not built yet)
  AD-->>Q: externalId
  Q-->>PM: ota:sync-state SYNCED on /manager/ota
  API-->>Owner: notification "listing is live" (agent too)
  OTA->>API: POST /ota/webhooks/:platform (signed booking)
  API-->>Owner: booking appears live on /owner/calendar
```

### Authentication and single-session policy

```mermaid
sequenceDiagram
  autonumber
  actor U as User (browser A)
  participant API
  actor B as Same user (browser B)

  U->>API: POST /auth/login
  alt no active session
    API-->>U: access token (15 min) + refresh_token cookie (7 d, httpOnly)
  else another session is active
    API-->>U: 409 ACTIVE_SESSION_EXISTS + confirmToken
    U->>API: POST /auth/confirm-session-override
    API-->>B: socket session:terminated → "session ended" overlay
    API-->>U: new session
  end
  loop every request
    U->>API: Authorization: Bearer token (session checked by sid)
  end
  U->>API: POST /auth/refresh (cookie, rotated each time)
  Note over U,API: Replaying an already-rotated cookie revokes every session of the user
```

### Inbound OTA webhooks

```mermaid
flowchart LR
  OTA["OTA / sandbox script<br/>npm run ota:webhook"] --> R["POST /api/ota/webhooks/:platform"]
  R --> E{"webhooks enabled?"}
  E -- no --> X503["503 OTA_WEBHOOKS_DISABLED"]
  E -- yes --> S{"valid HMAC signature<br/>and timestamp ≤ 300 s?"}
  S -- no --> X401["401 INVALID_SIGNATURE"]
  S -- yes --> P{"payload valid?"}
  P -- no --> X400["400 VALIDATION_ERROR"]
  P -- yes --> D{"event already seen?"}
  D -- yes --> DUP["skipped as duplicate"]
  D -- no --> T{"event type"}
  T -- "booking.upsert" --> BK["create / move booking<br/>(overlap → channel FAILED)"]
  T -- "booking.cancel" --> CX["cancel booking"]
  T -- "channel.status" --> CS["OtaSync SYNCED / FAILED"]
  BK & CX & CS --> OUT["audit row + socket event<br/>→ owner calendar / manager OTA page"]
```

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

### Demo logins (local seed only)

`npm run prisma:seed` creates these users on **your local database**; they do
not exist anywhere else. Never run the seed against production. All share the
password **`Password123!`**:

| Email | Role |
| --- | --- |
| `sysadmin@demo.ro` | `SYSTEM_ADMINISTRATOR` |
| `admin@demo.ro` | `ORG_ADMIN` |
| `manager@demo.ro` | `PUBLISHING_MANAGER` |
| `agent@demo.ro` | `AGENT` |
| `owner@demo.ro` | `OWNER` |

Single-session policy: signing the same user in again answers
`409 ACTIVE_SESSION_EXISTS` until the earlier session is overridden or ended.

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
5. Sign in at `http://localhost:8080/login` with a seeded user ("Demo logins" above,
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

## Going to production — what is still missing

The app runs end to end, but three things keep it from being a real product.
Everything below is a plan, not built yet.

### 1. A live OTA connector

Every channel call already goes through `OtaChannelAdapter`
(`api/src/modules/ota/adapters/`), so going live means adding one adapter with
`mode: "live"` (`api/CLAUDE.md` §3 "Plugging in a real connector") plus
encrypted per-channel credential storage (today `connect` discards the
credentials and the UI sends `{}`).

How to get API access (checked December 2026, confirm before signing anything):

| Route | Access | Cost | Notes |
| --- | --- | --- | --- |
| **Booking.com direct** | [Connectivity Partner Programme](https://developers.booking.com/connectivity/docs): company profile, security / PCI / personal-data review, certification | No API fee (Booking earns commission from hosts) | Months of onboarding; you start as a "Standard" partner. |
| **Airbnb direct** | Invitation only, [reportedly not accepting new partners](https://hospitable.com/airbnb-partnerships) ([API terms](https://www.airbnb.com/terms/api)) | No API fee | Not available today. |
| **Vrbo / Expedia direct** | [Expedia Connectivity Partner Program](https://developers.expediagroup.com/supply/lodging/cpp/overview) (connectivitypartner@expediagroup.com) | No API fee | Availability/rates + booking APIs, PCI where applicable. |
| **Channel-manager API** (e.g. [Channex](https://channex.io/pricing), Rentals United, Beds24) | Sign up, free sandbox | Channex lists about $130/month white-label + about $0.50 per connected rental unit (excl. VAT) | One integration reaches the OTAs it is certified for; confirm Airbnb support with the vendor. |

The cheapest and fastest route is a channel-manager API behind a new adapter
(e.g. `OTA_ADAPTER=channex`). Direct Booking.com connectivity is an option to
add later.

### 2. Production hardening (known gaps)

- Rate-limit `/api/ota/webhooks/*` at the edge (the API has no rate limiter).
- Cloudflare R2 bucket, CORS rule and WAF rule for listing documents (see
  "File uploads locally" → production checklist).
- UI and API on the **same site** (or revisit the `SameSite=Lax` refresh cookie),
  `CORS_ORIGINS` set to the production origins, new `JWT_ACCESS_SECRET` /
  `JWT_REFRESH_SECRET` values, `RESEND_API_KEY` + `RESEND_FROM_EMAIL` for email.
- Managed Postgres and Redis with backups; error monitoring.
- Never run the seed against production (its users share a public demo
  password).
- Remaining placeholders and follow-ups: [`ui/CLAUDE.md`](./ui/CLAUDE.md) §12.

### 3. Business and legal (Romania / EU)

- A registered company (SRL) — required for any OTA or channel-manager contract.
- GDPR: privacy policy, data-processing agreements with organizations (guest
  data comes in through bookings and webhooks).
- e-Factura (ANAF) compatible invoicing if you bill Romanian businesses.

## Documentation

| Doc | Scope |
| --- | --- |
| [`ui/README.md`](./ui/README.md) | Frontend — setup, structure, roles, flows, build/deploy |
| [`api/README.md`](./api/README.md) | Backend — how to run the API (Docker or host) |
| [`CLAUDE.md`](./CLAUDE.md) | Repo map for Claude Code / AI agents (loads every session) |
| [`ui/CLAUDE.md`](./ui/CLAUDE.md) | Full frontend engineering reference (auto-loads in `ui/`) |
| [`api/CLAUDE.md`](./api/CLAUDE.md) | Backend contract: Prisma schema, endpoints, auth, tenancy (auto-loads in `api/`) |
| [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md) | Onboarding mental model for the frontend |
