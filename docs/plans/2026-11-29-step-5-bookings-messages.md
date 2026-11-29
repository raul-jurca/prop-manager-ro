# Step 5 — Bookings and messages

Date: 2026-11-29 · Status: planned · Owner: step-5 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

The `Booking`, `MessageThread`, `MessageThreadParticipant` and `Message` Prisma models get real API
modules, and the owner screens that still run on hard-coded data move to them:

- **Bookings API** (`/api/bookings`): list / get / create / update / cancel + a calendar read that
  returns bookings **and** listing calendar blocks for a date range. Tenant scoped, `OWNER` sees
  only bookings of their own properties, staff roles write, every mutation audited, Prisma only in
  the repository. Reports ignore cancelled bookings.
- **Messages API** (`/api/messages`): property threads between two participants (owner ↔ agent /
  staff), list threads with unread counts, list / send messages, mark read, realtime `message:new`
  / `message:read`.
- **Seed**: demo bookings (past 6 months → next month, one cancelled), a calendar block and demo
  message threads, so `/owner/calendar`, `/owner/reports`, the owner dashboard and
  `/owner/messages` show real data against the API.
- **e2e**: `test/bookings.e2e-spec.ts`, `test/reports.e2e-spec.ts` (missing so far),
  `test/messages.e2e-spec.ts`.
- **UI**: `bookings.service.ts` / `messages.service.ts` + query hooks (mock branch kept for demo
  mode); `/owner/calendar` shows bookings and calendar blocks from the API; `/owner/reports` charts,
  cards and transactions come from the reports + bookings endpoints; `/owner/messages` and the two
  "contact" dialogs (`owner.properties`, `agent.properties`) use the messages API; realtime events
  invalidate the new queries; the owner "messages" nav badge shows the real unread count.

With `VITE_USE_MOCKS` unset / `"true"` (demo mode) every touched screen keeps working on in-memory
mock data (no network, no socket).

Out of scope (later steps): a booking management UI for staff (create / edit / cancel screens —
the service + hooks exist, no screen), OTA-imported bookings (channel manager), payments /
payouts, message attachments, presence ("online / last seen"), group threads with more than two
participants, push notifications for messages, PDF export of reports, `/calendar` and `/venituri`
legacy routes beyond what they already redirect to.

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI, plus the UI tests and the API build): `cd ui && npm run lint && npm test
  && npm run build`; `cd api && npm run lint:ci && npm test && npm run build`. All must pass for
  the app(s) the task touches.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then `gh pr merge --squash --delete-branch` only when green. Never
  force-push `main`, never merge red, never commit secrets (`.env` files stay uncommitted).
- **Mock mode** must keep working on every touched screen (no socket, no network).
- API conventions (`api/CLAUDE.md` §6, §9, §10, §12): `organization_id` from the JWT via
  `@OrganizationId()` (sysadmin must pass `?organizationId=`), tenant client `this.prisma.tenant.*`
  in repositories only, no Prisma in services, class-validator DTOs (the global pipe has
  `whitelist` + `forbidNonWhitelisted` — every accepted query param, incl. `organizationId`, must
  be declared on the DTO), `@Roles(...)` **and** `@CheckAbilities(...)` on every protected route,
  `@Audit({ action, entity })` on every mutation, new endpoints use the standard envelopes
  (`{ data }` / `{ data, meta }`), errors `{ statusCode, code, message }`, no `any`.
- UI conventions: double quotes, Prettier, `@/` imports, no `any`, no `../../`. **i18n:** every new
  user-visible string gets a key in **both** `ui/src/locales/en.json` and `ro.json`; never
  `t(key, "fallback")`. Components never call services directly — always through
  `src/hooks/queries/*`. Query errors render inline (`components/shared/query-error-state.tsx`);
  mutation errors toast (`lib/mutation-errors.ts` pattern: a specific key for known codes, else
  `errors.generic`).
- Keep `api/CLAUDE.md` (§2 schema, §3 endpoints, §6 CASL table, §8 realtime, §10 tree, §12 e2e
  list, §13 service mapping), `ui/CLAUDE.md` (routes, data layer, hooks, realtime) and
  `README.md` in sync with what the task changes.
- Migrations: `cd api && npm run db:up && npx prisma migrate dev --name <name>` (never edit the DB
  by hand, never edit an already-merged migration). Commit the generated
  `prisma/migrations/<timestamp>_<name>/migration.sql`.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis (`npm run db:up`);
  run the specs the task adds / touches locally and list the result in the PR body. Known flake: a
  full e2e run can 401 intermittently (single-session policy) — re-run the single spec before
  treating it as a regression. Each e2e spec uses its own org subdomain / email suffix and cleans
  up after itself (pattern: `test/notifications.e2e-spec.ts:13-80`, sockets:
  `test/realtime-helpers.ts` `connectAuthed`, `nextEvent`, `collect`, `waitUntil`).
- UI tests: vitest, node env. Real-mode pattern = `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS:
  false }))` + dynamic import + stubbed `fetch` (`src/services/notifications.service.test.ts`,
  helpers in `src/test/memory-storage.ts`: `stubLocalStorage`, `jsonResponse`); mock-mode pattern
  in `*.mock.test.ts` (e.g. `src/services/notifications.service.mock.test.ts`).

## Current state (verified on `main` @ d4b445b)

### API (`api/`)

- **Schema** — `prisma/schema.prisma:446-467` `Booking { id, organization_id, property_id,
  listing_id?, guestName, guestEmail?, checkIn DateTime, checkOut DateTime, totalAmount Int,
  currency @default("RON"), source OtaPlatform?, externalRef?, created_at, updated_at }`,
  indexes `[organization_id]`, `[property_id, checkIn]`. **No status / cancellation fields.**
  `MessageThread` (`:490-506`: `organization_id`, `property_id?`, `subject`, `lastMessageAt`),
  `MessageThreadParticipant` (`:508-517`: `thread_id`, `user_id`, `lastReadAt?`,
  `@@unique([thread_id, user_id])`, no `organization_id`, no index on `user_id`), `Message`
  (`:519-532`: `organization_id`, `thread_id`, `from_user_id`, `body`, index `[thread_id,
  created_at]`). `ListingCalendarBlock` (`:415-428`: `startDate` / `endDate` = UTC midnight of the
  **first / last blocked day, inclusive** — `ui/src/lib/listing-form.ts:343-354`).
- **Tenant guard** — `src/prisma/prisma-tenant.extension.ts:5-20`: `Booking`, `MessageThread`,
  `Message`, `ListingCalendarBlock` are tenant scoped (auto `organization_id` on reads / `updateMany`
  / `create`); `MessageThreadParticipant` and `User` are **not** (filter through the thread / check
  `organization_id` explicitly). `findUnique`, `update`, `delete` by id are **not** filtered —
  repositories use `findFirst` / `updateMany` (pattern `properties.repository.ts:13-35`).
- **No modules** for bookings or messages: `src/modules/` = approvals, audit, auth, branding,
  files, listings, notifications, organizations, ota, properties, realtime, reports, sessions,
  users. `app.module.ts:31-49` imports.
- **Reports** — `reports/reports.repository.ts:22-46` `findBookingsOverlappingRange` reads every
  booking overlapping `[from, to]` (no status filter — once bookings can be cancelled they must be
  excluded), OWNER narrowed by `property.owner_id`. `reports.util.ts`: `resolveDateRange`
  (default trailing 30 days, ≤ 366 days, 400 `VALIDATION_ERROR`), revenue attributed to the
  check-in day, occupancy = properties occupied on day D (`checkIn ≤ D < checkOut`) / property
  count. Controller `reports.controller.ts`: `@Roles(OWNER, ORG_ADMIN, SYSTEM_ADMINISTRATOR)`,
  raw `RevenueReport` / `OccupancyReport` (no envelope). **No `test/reports.e2e-spec.ts`.**
- **CASL** — `common/casl/ability.types.ts` subjects: `Organization | User | Property | Listing |
  TenantBranding | AuditLog | Report | UserSession | OtaSync | Notification | all`; no `Booking`
  or `MessageThread`. `casl-ability.factory.ts:23-70` per-role grants (its header comment says
  module code must not re-edit it — this step deliberately extends it, see decision 3).
- **Audit** — `common/interceptors/audit.interceptor.ts:55` `entityId = extractId(result) ??
  routeId(request)`; `extractId` (`:73-79`) only reads a top-level `result.id`. The interceptor is
  registered **before** `EnvelopeInterceptor` (`app.module.ts:60-61`), and controllers that return
  `{ data: row }` themselves (e.g. `ota.controller.ts:28-54`) also hide the id — a `POST` without
  `:id` that returns `{ data }` is audited with `entityId: null`.
- **Realtime** — `realtime/realtime.service.ts`: `emitToUser` (`:39`), `emitToOrg` (`:43`),
  typed helpers (`emitNotificationNew` `:85`, `emitOtaSyncState` `:116`, …). Modules that emit
  import `RealtimeModule` (`notifications.module.ts`) and inject `RealtimeService` as
  `@Optional()` (`notifications.service.ts:36-39`). §8 table in `api/CLAUDE.md` is the contract.
- **Pagination** — `common/dto/pagination-query.dto.ts` (`page`, `limit` clamped 1..100,
  `skip`, `pageValue`, `limitValue`).
- **Seed** — `prisma/seed.ts`: org `demo`, users `sysadmin@ / admin@ / manager@ / agent@ /
  owner@demo.ro` (`Password123!`), `seed-property-1` (owner `owner@demo.ro`), listings
  `seed-listing-1` (DRAFT), `seed-listing-ready`, `seed-listing-pending`, `seed-listing-approved`
  (all on `seed-property-1`, agent `agent@demo.ro`), upserts with `update: {}`. No bookings, no
  threads. Run with `npm run prisma:seed`.
- **api/CLAUDE.md** — §2 schema copy (Booking without status), §3 has no BOOKINGS / MESSAGES
  sections, §2 cheat sheet maps `PropertyMessage` → `Message` / `MessageThread`, §6 CASL table
  says OWNER `read Booking, Report, Message for own properties`.

### UI (`ui/`)

- **`/owner/calendar`** — `routes/owner.calendar.tsx`: imports `properties` from
  `@/data/mockData` (`:14`), hard-coded `PROPERTY_CALENDARS` (`:51-140`, `prop-1..3`: bookings
  `{ guest, guestShort, checkIn, checkOut (exclusive), amount, source }`, `blocked { start, end
  (exclusive) }`, static `occupancy`), fake 250 ms skeleton timer, OWNER-only guard, month grid with
  booking popovers, legend, month summary (occupied / available days, estimated revenue = per-night
  share of each booking).
- **`/owner/reports`** — `routes/owner.reports.tsx`: everything hard-coded — `TRANSACTIONS`
  (`:123-204`), `CHART_MONTHS` / `REVENUE_VALUES` / `OCCUPANCY_VALUES` (`:206-208`), cards
  `12450` (`:309`), `89320` (`:327`), `14` (`:341`), `reports.revenueChange` = "+18% vs last
  month". Fake 250 ms skeleton timer. `useRevenueReport` / `useOccupancyReport`
  (`hooks/queries/use-reports.ts`) exist but only the dashboards use them
  (`components/dashboards/owner-dashboard.tsx:48-49`, `super-user-dashboard.tsx:46`).
  `reports.service.ts` mock = deterministic `Math.sin` series.
- **`/owner/messages`** — `routes/owner.messages.tsx`: `INITIAL_MOCK` (`:56-140`, 3 conversations,
  bodies = `messages.mock.*` i18n keys, times = `messages.time.*` keys), presence
  (`online`, `lastSeenKey`, `lastSeenLabel` `:226`), local `sendMessage` (`:238`). No service.
- **Contact dialogs** — `routes/agent.properties.tsx:399-425` (`ContactOwnerDialog`) and
  `routes/owner.properties.tsx:554-575` (`ContactAgentDialog`) call `addPropertyMessage` from
  `data/mockData.ts:343-368` (`PropertyMessage`, `propertyMessages` — written, never read).
- **Nav badge** — `lib/roles.ts:130` OWNER `/owner/messages` item has a static `badge: { value: 3,
  tone: "info" }`, rendered by `components/layout/sidebar.tsx:12-27,60-63`.
- **Realtime** — `lib/realtime/realtime-events.ts` `handleRealtimeEvent` switch (`ota:sync-state`
  `:87` is the last case); payload types in `types/realtime.types.ts`.
- No `types/booking.types.ts`, `types/message.types.ts`, `services/bookings.service.ts`,
  `services/messages.service.ts`, `hooks/queries/use-bookings.ts`, `use-messages.ts`,
  `data/mock-bookings.ts`, `data/mock-messages.ts`.
- Mock users (`data/mockData.ts:100-185`): `user-owner` Andrei Popescu (OWNER, org-1, owns
  `prop-1..4`), `user-agent` Maria Ionescu, `user-agent-2` Ioana Stan, `user-super` Elena Vasile
  (ORG_ADMIN), `user-publisher` Cristian Dumitru. Demo user of the current role:
  `getUserByRole(readStoredRole())` (`data/mockData.ts:321`, `lib/demo-role.ts`).

## Design decisions

1. **Booking status.** Migration `booking_status` adds `enum BookingStatus { CONFIRMED CANCELLED }`
   and on `Booking`: `status BookingStatus @default(CONFIRMED)`, `cancelledAt DateTime?`,
   `cancelReason String?`, `@@index([organization_id, status])`. Cancel is a status change, never
   a delete (reports and audit keep the history). Cancelled bookings are excluded from reports,
   from the calendar read and from the overlap check.
2. **Dates.** `checkIn` / `checkOut` are stored as UTC midnight of the calendar day; on the wire
   they are date-only `"YYYY-MM-DD"` (`check_in`, `check_out`), `check_out` **exclusive** (the
   departure day). DTOs accept only `^\d{4}-\d{2}-\d{2}$` valid dates, `check_out > check_in`,
   at most 365 nights. Calendar blocks on the wire are date-only too, `end_date` **inclusive**
   (the existing listing-editor semantics). Range queries (`from` / `to`, date-only or ISO, parsed
   to the UTC day) select stays **overlapping** `[from, to]` (`checkIn < to + 1 day AND checkOut >
   from`, as reports do).
3. **Access.** New CASL subjects `Booking` and `MessageThread` (`ability.types.ts` +
   `casl-ability.factory.ts`, comment updated to record the step-5 extension):
   `ORG_ADMIN` / `PUBLISHING_MANAGER` → `manage Booking`, `manage MessageThread`; `AGENT` /
   `OWNER` → `read Booking`, `manage MessageThread`; `DEVELOPER` nothing; sysadmin `manage all`.
   Bookings: reads = `SYSTEM_ADMINISTRATOR` (`?organizationId=` required, 400 otherwise),
   `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`, `OWNER` (own properties only, others → 404);
   writes (create / update / cancel) = `SYSTEM_ADMINISTRATOR` (with `?organizationId=`),
   `ORG_ADMIN`, `PUBLISHING_MANAGER`. Messages: `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`,
   `OWNER` (sysadmin has no organization → not allowed); a thread is visible **only to its
   participants** (others, incl. org admins, get 404).
4. **Booking wire shape** (`bookings/booking.mapper.ts`, snake_case like `PropertyResponse`):
   `BookingResponse = { id, organization_id, property_id, property_name, listing_id: string |
   null, guest_name, guest_email: string | null, check_in, check_out, nights, total_amount
   /* integer, whole currency units like ListingPricing */, currency, source: OtaPlatform | null,
   external_ref: string | null, status: "CONFIRMED" | "CANCELLED", cancelled_at: string | null,
   cancel_reason: string | null, created_at, updated_at }`. `CalendarBlockResponse = { id,
   listing_id, listing_title, property_id, start_date, end_date, reason: string | null }`.
5. **Overlap rule.** Create / update reject a stay that overlaps another `CONFIRMED` booking of the
   same property (`a.checkIn < b.checkOut AND a.checkOut > b.checkIn`, excluding itself on update)
   with **409** `{ code: "BOOKING_OVERLAP", message, conflictingBookingId }`. Check and write run in
   one `$transaction` that first locks the property row (`SELECT id FROM "Property" WHERE id = $1
   AND organization_id = $2 FOR UPDATE` via `tx.$queryRaw`) so two concurrent creates for the same
   property serialise. Calendar blocks do **not** block a booking (they are shown, not enforced).
6. **Audit ids for enveloped responses.** `AuditInterceptor.extractId` also reads `result.data.id`
   when `result.data` is an object (unit-tested). New controllers return `{ data }` themselves
   (no `@UseEnvelope`), so `POST /bookings` and `POST /messages/threads` are audited with the new
   row's id. Actions: `booking.create|update|cancel` (entity `Booking`),
   `message.thread_start` (entity `MessageThread`), `message.send` (entity `Message`),
   `message.mark_read` (entity `MessageThread`).
7. **Booking realtime.** After a successful create / update / cancel the service emits
   `booking:changed { bookingId, propertyId, action: "created" | "updated" | "cancelled" }` to
   `org:{organizationId}` (ids only — every org member may receive it; clients just refetch). UI:
   invalidate `["bookings"]` and `["reports"]`.
8. **Threads are two-party and per property.** `POST /messages/threads { propertyId, recipientId?,
   subject?, body }` **finds or creates** the thread on that property whose participants are
   exactly `{ caller, recipient }`, then appends `body` as a message. Recipient resolution:
   explicit `recipientId` must be an `ACTIVE` user of the same org, ≠ caller, and related to the
   property — its owner, the assigned agent of one of its listings, or an `ORG_ADMIN` /
   `PUBLISHING_MANAGER` of the org — else **400** `VALIDATION_ERROR` (field `recipientId`).
   Without `recipientId`: an `OWNER` caller → the assigned agent of the property's most recently
   updated listing; anyone else → the property owner; nobody found (or it would be the caller) →
   **422** `{ code: "NO_RECIPIENT" }`. An `OWNER` may only start threads on their own properties
   (404 otherwise). `subject` defaults to the property name. Thread + participants + first message
   are written in one transaction.
9. **Message wire shapes** (`messages/messages.mapper.ts`): `MessageParticipant = { id, name
   /* "First Last" trimmed */, initials /* User.avatarInitials */, role }`; `MessageResponse = { id,
   thread_id, from_user: MessageParticipant, body, created_at }`; `ThreadSummary = { id, subject,
   property: { id, name } | null, participants: MessageParticipant[] /* incl. the caller */,
   last_message: MessageResponse | null, last_message_at, unread_count, created_at }`.
   `unread_count` = messages of the thread with `from_user_id ≠ caller` and `created_at >
   coalesce(caller.lastReadAt, -∞)`. Sending a message sets the thread's `lastMessageAt` and the
   **sender's** `lastReadAt` to the message's `created_at` (own messages never count as unread).
   `POST /:id/read` sets the caller's `lastReadAt` to `max(now, newest message created_at)`.
10. **Message realtime.** After commit: `message:new { threadId, message: MessageResponse }` to
    `user:{id}` of **every** participant (the sender's other tabs too); `message:read { threadId,
    userId, lastReadAt }` to `user:{caller}` only (syncs the caller's other tabs / badge). New
    `RealtimeService` helpers `emitMessageNew(participantIds, payload)` and
    `emitMessageRead(userId, payload)`. No `Notification` row per message (the badge is the unread
    thread count). UI: both events invalidate `["messages"]`.
11. **Unread badge source.** `GET /messages/threads` returns `meta.unread` = number of the caller's
    threads with `unread_count > 0`, independent of filters / paging (same idea as
    `notifications` `meta.unread`). The UI nav badge reads it through a small preview query.
12. **Seed is re-runnable and refreshes dates.** Demo bookings / blocks / threads use stable ids
    (`seed-booking-<n>`, `seed-block-1`, `seed-thread-<n>`, `seed-message-<n>`) and are upserted with
    dates **relative to the seed run** (`update` refreshes dates / status so re-seeding keeps the
    demo current). A second owner property `seed-property-2` ("Vilă Brașov", no listing) is added so
    occupancy and the calendar's property list are meaningful.
13. **UI mock data.** `src/data/mock-bookings.ts` (`buildMockBookings(now)`,
    `buildMockCalendarBlocks(now)`) carries the current `PROPERTY_CALENDARS` content (prop-1..3,
    relative to the current month) **plus** 3–5 bookings per month for the previous 5 months and
    one cancelled booking, as `BookingResponse` rows (so `/owner/reports` has a history in demo
    mode). `src/data/mock-messages.ts` (`buildMockThreads(now)`) converts `INITIAL_MOCK` into
    `ThreadSummary` + `MessageResponse` rows between `user-owner` and mock staff users
    (`user-agent` Maria Ionescu, `user-agent-2`, `user-super`); mock bodies keep their i18n keys
    in a demo-only optional field `body_key` on `MessageResponse` (rendered as `t(body_key)` when
    present, like the notifications mock's `i18nKeys`). The mock services keep one module-level
    store (mutations persist across navigation, `resetMockBookings()` / `resetMockMessages()` for
    tests); the mock sender is `getUserByRole(readStoredRole())`. Mock reports stay as they are.
14. **Presence is dropped.** The API has no presence; `/owner/messages` no longer shows "online /
    last seen". The header shows the counterpart's name, role label and the property name. Remove
    the `messages.online`, `messages.lastSeen*`, `messages.time.*`, `messages.secondsAgo` keys
    (keep `messages.mock.*` for the demo store). Times use the existing `lib/time-ago.ts` /
    `lib/format-date.ts` helpers.
15. **Report months.** `/owner/reports` charts the last 6 calendar months (first day of month −5 →
    today) from one `useRevenueReport` + one `useOccupancyReport` call (daily series aggregated per
    month by a pure helper: revenue = sum, occupancy = rounded mean); "revenue this year" = a second
    `useRevenueReport` for Jan 1 → today; the month-over-month change is computed (no more "+18%");
    "bookings this month" / "average booking value" and the transactions table come from
    `useBookings` (stays overlapping the current month for the cards; the 10 most recent bookings by
    check-in for the table). Transaction status is derived: `CANCELLED` → "refunded" (type
    "cancellation"), `CONFIRMED` with `check_out ≤ today` → "paid", else "pending". All date
    strings sent to the API are local-calendar date-only strings (`YYYY-MM-DD`).

## Tasks (strictly sequential)

### Task 5.1 — API: bookings module, booking status migration, reports on confirmed bookings, bookings + reports e2e, demo booking seed

- **Branch:** `task/step5-api-bookings`
- **Depends on:** nothing in this step (steps 1–4 merged).
- **Scope (api/ only + docs):**
  - `prisma/schema.prisma` + migration `booking_status` (decision 1). Regenerate the client.
  - `src/common/casl/ability.types.ts` + `casl-ability.factory.ts` — subjects `Booking` and
    `MessageThread` with the grants of decision 3 (both subjects now, so 5.2 does not touch CASL);
    update the header comment; extend `casl-ability.factory.spec.ts`.
  - `src/common/interceptors/audit.interceptor.ts` — decision 6 (`result.data.id`); spec cases for
    `{ data: { id } }`, `{ data: [...] }` (→ route id / null) and the existing top-level id.
  - New `src/modules/bookings/`: `bookings.module.ts` (imports `RealtimeModule`),
    `bookings.controller.ts`, `bookings.service.ts`, `bookings.repository.ts` (all Prisma here,
    tenant client; the `FOR UPDATE` lock of decision 5 inside the repository's transaction method),
    `booking.mapper.ts`, `bookings.util.ts` (date-only parse / format, nights, range validation —
    reuse `reports.util.ts` `resolveDateRange` if it fits, otherwise move the shared date helpers
    to `src/common/utils/date-only.ts` and use them from both modules), `dto/`
    (`bookings-query.dto.ts` extends `PaginationQueryDto` with `organizationId?`, `propertyId?`,
    `listingId?`, `from?`, `to?`, `status?: BookingStatus`; `booking-calendar-query.dto.ts`
    `{ organizationId?, propertyId?, from, to }` (both required); `create-booking.dto.ts`;
    `update-booking.dto.ts` (all optional, no `status` / `propertyId` / `organizationId`);
    `cancel-booking.dto.ts` `{ reason?: string ≤ 500 }`). Register in `app.module.ts`.
    Endpoints (routes declared in this order):

    | Method | Path | Roles | Response |
    | --- | --- | --- | --- |
    | GET | `/api/bookings?propertyId&listingId&from&to&status&page&limit&organizationId` | reads (decision 3) | `{ data: BookingResponse[], meta: { total, page, limit } }`, ordered `checkIn` asc, then `created_at` |
    | GET | `/api/bookings/calendar?from&to&propertyId&organizationId` | reads | `{ data: { bookings: BookingResponse[] /* CONFIRMED only, unpaginated */, blocks: CalendarBlockResponse[] /* blocks of listings of the in-scope properties overlapping the range */ } }`; `from` / `to` required, `from ≤ to`, span ≤ 366 days, else 400 `VALIDATION_ERROR` |
    | GET | `/api/bookings/:id` | reads | `{ data: BookingResponse }`; 404 outside tenant / not the OWNER's |
    | POST | `/api/bookings` | writes | 201 `{ data }`. Body `{ propertyId, listingId?, guestName (1..200, trimmed), guestEmail? (email), checkIn, checkOut, totalAmount (int ≥ 0), currency? (`^[A-Z]{3}$`, default RON), source? (OtaPlatform), externalRef? (≤ 200) }`. Property not in tenant → 404; `listingId` not on that property → 400 `VALIDATION_ERROR`; overlap → 409 `BOOKING_OVERLAP` |
    | PATCH | `/api/bookings/:id` | writes | `{ data }`; overlap re-checked excluding itself; a `CANCELLED` booking → 409 `CONFLICT` |
    | POST | `/api/bookings/:id/cancel` | writes | 200 `{ data }`; `updateMany where { id, status: CONFIRMED }`, 0 rows on an existing booking → 409 `CONFLICT` |

    OWNER scoping = `property: { owner_id: user.sub }` on every read (list, calendar, get).
    Mutations emit `booking:changed` (decision 7) after the write; `@Audit` per decision 6.
  - `src/modules/realtime/realtime.service.ts` — `emitBookingChanged(organizationId, payload)` +
    exported payload type; spec.
  - `src/modules/reports/reports.repository.ts` — `status: "CONFIRMED"` in
    `findBookingsOverlappingRange`; spec updated.
  - Unit tests: `bookings.service.spec.ts` (OWNER scope applied to list / get / calendar; create
    validates property / listing; overlap → 409 with `conflictingBookingId`; update excludes self;
    update / cancel of a cancelled booking → 409; cancel sets `cancelledAt` / reason; emits
    `booking:changed` only on success), `bookings.repository.spec.ts` (where clauses: overlap
    filter, status filter, calendar block query with inclusive end, pagination), `booking.mapper
    .spec.ts` (date-only output, `nights`, nulls), `bookings.controller.spec.ts` (roles /
    abilities metadata, audit metadata), DTO specs (date format, `checkOut > checkIn`, max nights,
    unknown field rejected).
  - `prisma/seed.ts` — decision 12: `seed-property-2`; ~3 bookings per month per property from
    month −5 to month +1 relative to the run date (deterministic guests / amounts / sources, some
    with `listing_id` `seed-listing-approved`), one `CANCELLED` (`seed-booking-cancelled`), one
    calendar block `seed-block-1` on `seed-listing-approved` (days 12–13 of the current month,
    reason "Maintenance") — none overlapping each other. Log the counts.
  - New `test/bookings.e2e-spec.ts` (own org subdomain `e2e-bookings`, users ORG_ADMIN, PM, AGENT,
    two OWNERs, a second org): create → 201 + audit row `booking.create` with the new id; overlap →
    409 `BOOKING_OVERLAP`; back-to-back stay (check-in = other's check-out) → 201; list filters
    (`propertyId`, `from`/`to`, `status`) and pagination meta; OWNER sees only own property's
    bookings and gets 404 for the other owner's booking; AGENT may read but POST → 403; another
    org's booking → 404; PATCH dates; cancel → 200, second cancel → 409, cancelled booking no longer
    blocks a new overlapping create; calendar returns confirmed bookings + the listing's blocks and
    rejects a missing `from` / a > 366-day span; sysadmin without `?organizationId` → 400, with it →
    200; a socket of an org member receives `booking:changed` on create.
  - New `test/reports.e2e-spec.ts` (own org `e2e-reports`): fixtures = 2 properties of OWNER A, 1 of
    OWNER B, bookings with known amounts / dates (one cancelled): revenue `total` and the per-day
    `series` (check-in attribution, zero-filled, `currency: "RON"`), occupancy `averagePct` and a
    known day's value, OWNER A sees only own properties' numbers, ORG_ADMIN sees all, cancelled
    booking excluded, `from > to` and a > 366-day span → 400, AGENT → 403, sysadmin without
    `?organizationId` → 400, with it → 200.
  - Docs: `api/CLAUDE.md` §2 (Booking with status, enum), new §3 **BOOKINGS MODULE** section
    (table above, wire shapes of decision 4, overlap rule, date semantics), §6 CASL table (Booking,
    MessageThread rows), §8 `booking:changed` row, §3 AUDIT action list (`booking.*`), §10 tree,
    §12 e2e list (+ bookings, reports), §3 REPORTS note "CONFIRMED bookings only".
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass; `npx prisma migrate
  dev` leaves no drift; `npm run prisma:seed` runs twice without error; `npm run test:e2e --
  bookings reports` pass locally (and `realtime audit` still pass); no existing response shape
  changed except reports now ignoring cancelled bookings.

### Task 5.2 — API: messages module (threads, send, read, realtime) + messages e2e + demo threads seed

- **Branch:** `task/step5-api-messages`
- **Depends on:** 5.1 (CASL `MessageThread` subject, audit `data.id` extraction).
- **Scope (api/ only + docs):**
  - Migration `message_participant_user_index`: `@@index([user_id])` on
    `MessageThreadParticipant` (thread lists filter by participant).
  - New `src/modules/messages/`: `messages.module.ts` (imports `RealtimeModule`),
    `messages.controller.ts`, `messages.service.ts`, `messages.repository.ts` (all Prisma; the
    participant table is not tenant scoped, so every participant query joins through a thread
    filtered by `organization_id`; the unread count for `meta.unread` may be one `$queryRaw` that
    passes `organization_id` explicitly), `messages.mapper.ts`, `dto/` (`threads-query.dto.ts`
    extends `PaginationQueryDto` + `propertyId?`; `start-thread.dto.ts`; `send-message.dto.ts`
    `{ body }` — trimmed, 1..4000; `messages-query.dto.ts` = `PaginationQueryDto`, default limit
    50). Register in `app.module.ts`. All routes: `@Roles(ORG_ADMIN, PUBLISHING_MANAGER, AGENT,
    OWNER)` + `@CheckAbilities({ action: "read" | "create" | "update", subject: "MessageThread" })`.

    | Method | Path | Response |
    | --- | --- | --- |
    | GET | `/api/messages/threads?propertyId&page&limit` | `{ data: ThreadSummary[], meta: { total, page, limit, unread } }` — the caller's threads, `lastMessageAt` desc (decision 11 for `unread`) |
    | POST | `/api/messages/threads` | 201 `{ data: ThreadSummary }` — find-or-create + first message (decision 8); 404 property not in tenant / not the OWNER's; 400 bad `recipientId`; 422 `NO_RECIPIENT` |
    | GET | `/api/messages/threads/:id` | `{ data: ThreadSummary }`; 404 for non-participants / other org |
    | GET | `/api/messages/threads/:id/messages?page&limit` | `{ data: MessageResponse[] /* newest first */, meta: { total, page, limit } }` |
    | POST | `/api/messages/threads/:id/messages` | 201 `{ data: MessageResponse }`; transaction: create message, bump `lastMessageAt`, sender `lastReadAt` |
    | POST | `/api/messages/threads/:id/read` | 200 `{ data: { threadId, lastReadAt } }` |

    Audit per decision 6. Realtime per decision 10 (`RealtimeService.emitMessageNew` /
    `emitMessageRead` + payload types; emitted after the transaction commits).
  - Unit tests: `messages.service.spec.ts` (recipient resolution matrix of decision 8 incl. OWNER
    default = most recently updated listing's agent, explicit unrelated / other-org / inactive /
    self recipient → 400, none → 422; find-or-create returns the existing thread for the same pair
    and property and a new one for another pair; non-participant → 404; send bumps
    `lastMessageAt` + sender `lastReadAt`; emits `message:new` to all participants and only after
    success; mark read emits `message:read` to the caller), `messages.repository.spec.ts` (thread
    list where clause = participant + org, unread computation), `messages.mapper.spec.ts`,
    `messages.controller.spec.ts` (roles / abilities / audit metadata), DTO specs (blank body
    rejected after trim, > 4000 rejected), `realtime.service.spec.ts` (new helpers).
  - `prisma/seed.ts` — `seed-thread-1` owner ↔ agent on `seed-property-1` (subject = property
    name, 5 messages over the last 2 days, the last one from the agent and unread by the owner),
    `seed-thread-2` owner ↔ `admin@demo.ro` on `seed-property-2` (2 messages, all read). Stable ids,
    dates relative to the run (decision 12).
  - New `test/messages.e2e-spec.ts` (own org `e2e-messages`: OWNER, AGENT assigned to a listing of
    the owner's property, a second AGENT not assigned, ORG_ADMIN, a user of another org): agent
    starts a thread without `recipientId` → owner is the recipient; the owner's list shows it with
    `unread_count: 1` and `meta.unread: 1`; a second start by the same agent on the same property →
    same thread id, 2 messages; owner starts without `recipientId` → the assigned agent's thread;
    owner replies via `POST /:id/messages`; mark read → `unread_count: 0`, `meta.unread: 0`;
    unassigned agent / org admin (non-participant) → 404 on get / messages / send / read; other org
    → 404; OWNER on another owner's property → 404; explicit unrelated `recipientId` → 400; empty
    body → 400; paging of messages newest first; audit rows `message.thread_start` (thread id),
    `message.send`, `message.mark_read`; sockets: the recipient receives `message:new` with the
    message, the reader receives `message:read`, a non-participant receives nothing (use
    `collect` + a short wait).
  - Docs: `api/CLAUDE.md` §2 (participant index), new §3 **MESSAGES MODULE** section (table, wire
    shapes of decision 9, recipient rules, unread semantics), §8 rows `message:new` /
    `message:read`, §3 AUDIT action list (`message.*`), §2 cheat sheet (`PropertyMessage` → note it
    is replaced by `MessageThread` / `Message` via `ui/src/services/messages.service.ts`), §10
    tree, §12 e2e list, §13 service mapping rows for `bookings.service.ts` /
    `messages.service.ts` (planned UI callers).
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass; migration has no
  drift; `npm run prisma:seed` re-runs cleanly; `npm run test:e2e -- messages realtime bookings`
  pass locally.

### Task 5.3 — UI: booking + message types, services, query hooks, mock stores, realtime handlers

- **Branch:** `task/step5-ui-services`
- **Depends on:** 5.1, 5.2 (API contracts in `api/CLAUDE.md` §3 / §8).
- **Scope (ui/ only + docs):**
  - `src/types/booking.types.ts` — `BookingStatus`, `BookingSource` (= the OTA platform union used
    in `types/ota.types.ts`), `Booking` (= `BookingResponse`), `CalendarBlock`, `BookingCalendar
    { bookings; blocks }`, `BookingsQuery { propertyId?; listingId?; from?; to?; status?; page?;
    limit? }`, `BookingsPage { data; meta: { total; page; limit } }`, `CreateBookingInput`,
    `UpdateBookingInput`. `src/types/message.types.ts` — `MessageParticipant`, `Message` (with the
    demo-only optional `body_key`), `MessageThread` (= `ThreadSummary`), `ThreadsPage` (`meta.unread`),
    `MessagesPage`, `StartThreadInput { propertyId; recipientId?; subject?; body }`.
    `src/types/realtime.types.ts` — `BookingChangedPayload`, `MessageNewPayload`,
    `MessageReadPayload`.
  - `src/data/mock-bookings.ts`, `src/data/mock-messages.ts` — decision 13.
  - `src/services/bookings.service.ts` — `list(query)` (`GET /bookings?…`), `getCalendar({ from,
    to, propertyId? })` (unwraps `data`), `getById` (unwraps), `create`, `update`, `cancel(id,
    reason?)` (`POST /bookings/:id/cancel`). Mock: filters (overlap, status, property), pagination
    (20), overlap → `ApiError(409, …, { code: "BOOKING_OVERLAP" })`, cancel twice → 409.
    `src/services/messages.service.ts` — `listThreads(query)`, `getThread(id)`, `listMessages(id,
    { page, limit })`, `startThread(input)`, `send(threadId, body)`, `markRead(threadId)` (all
    unwrap `data` except the paged lists). Mock: decision 13 store; `startThread` resolves the
    recipient like decision 8 from mock properties / listings (`NO_RECIPIENT` → `ApiError(422)`),
    send / start set the thread's `last_message` / `last_message_at`, the sender never gets unread,
    `markRead` zeroes `unread_count`, `meta.unread` counts threads with unread for the demo user.
  - `src/hooks/queries/use-bookings.ts` — `bookingKeys` (`all = ["bookings"]`, `list(query)`,
    `calendar(range)`, `detail(id)`), `useBookings(query, { enabled? })` (`keepPreviousData`),
    `useBookingCalendar({ from, to, propertyId? })`, `useBooking(id)`, `useCreateBooking`,
    `useUpdateBooking`, `useCancelBooking` (invalidate `["bookings"]` + `["reports"]`).
    `src/hooks/queries/use-messages.ts` — `messageKeys` (`all = ["messages"]`, `threads(query)`,
    `preview`, `thread(id)`, `messages(id)`), `useMessageThreads(query)`,
    `useUnreadThreadCount()` (`listThreads({ page: 1, limit: 1 })` → `meta.unread`),
    `useThreadMessages(id)` (`useInfiniteQuery`, page size 50, next page from meta like
    `nextNotificationsPage`), `useStartThread`, `useSendMessage`, `useMarkThreadRead` (all
    invalidate `["messages"]`).
  - `src/lib/realtime/realtime-events.ts` — cases `booking:changed` (needs `bookingId`; invalidate
    `bookings`, `reports`), `message:new` (needs `threadId`; invalidate `messages`), `message:read`
    (needs `threadId`; invalidate `messages`); malformed payloads ignored.
  - Pure helpers with tests (used by 5.4 / 5.5, written here so they are covered once):
    `src/lib/booking-calendar.ts` — `toYmd(date)` (local calendar day), `monthRange(year,
    month)` → `{ from, to }`, `bookingOnDay(bookings, ymd)` (`check_in ≤ d < check_out`),
    `isBlockedDay(blocks, ymd)` (`start_date ≤ d ≤ end_date`), `monthStats(bookings, year,
    month)` → `{ bookedDays, availableDays, estimatedRevenue }` (per-night share, the current
    route's formula), `occupancyPct(bookings, year, month)`, `guestShort(name)`.
    `src/lib/report-months.ts` — `lastMonthsRange(n, today)`, `aggregateMonthly(series, "sum" |
    "mean")` → `{ monthKey /* "jan".."dec" */, year, value }[]`, `monthOverMonthPct(current,
    previous)` (null when previous is 0), `transactionRow(booking, today)` → `{ type, status }`
    (decision 15). `src/lib/message-display.ts` — `counterpart(thread, myId)`, `avatarColor(id)`
    (stable class from a fixed palette), `messagePreview(text, 60)`.
  - Tests: `bookings.service.test.ts` (query strings incl. `status`, calendar unwrap, cancel body,
    409 surfaced as `ApiError` code), `bookings.service.mock.test.ts`, `messages.service.test.ts`,
    `messages.service.mock.test.ts` (find-or-create, unread, mark read), `use-messages.test.ts`
    (next-page helper), `realtime-events.test.ts` (three new cases + malformed),
    `booking-calendar.test.ts`, `report-months.test.ts`, `message-display.test.ts`.
  - Docs: `ui/CLAUDE.md` §6 mock data + services tables, §8 hooks table and lib table, §5 realtime
    events list.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no route changed yet
  (pure addition); no `any`.

### Task 5.4 — UI: /owner/calendar and /owner/reports on bookings + reports

- **Branch:** `task/step5-ui-calendar-reports`
- **Depends on:** 5.3 (hooks / helpers), 5.1 (API + seed for verification).
- **Scope (ui/ + docs):**
  - `routes/owner.calendar.tsx` — drop the `@/data/mockData` import, `PROPERTY_CALENDARS` and the
    fake skeleton timer. Properties from `useProperties()` (the API scopes an OWNER; in mock mode
    filter by `owner_id === currentUser.id` as today); the visible month from
    `useBookingCalendar(monthRange(viewYear, viewMonth))` (one call for all the owner's
    properties; the route filters by the selected property). Cells via `bookingOnDay` /
    `isBlockedDay`, mini-card occupancy via `occupancyPct` for the visible month, summary via
    `monthStats`. Popover: guest name, check-in / check-out (date-only), total with the booking's
    currency, source (`—` when null), blocked days show the block `reason` (or the "blocked"
    label) in a tooltip / title. Skeleton while either query loads, `QueryErrorState` on error,
    the existing empty states. Month navigation keeps the previous month's data while the next
    loads (`placeholderData`).
  - `routes/owner.reports.tsx` — decision 15: drop `TRANSACTIONS`, `CHART_MONTHS`,
    `REVENUE_VALUES`, `OCCUPANCY_VALUES`, the hard-coded card values and the fake timer. Org id =
    `currentUser.organization_id`. Cards: revenue this month (current-month sum of the 6-month
    series) with the computed month-over-month change (hidden when not computable), revenue this
    year, bookings this month (`useBookings({ from, to, status: "CONFIRMED" }).meta.total`),
    average booking value (sum / count of those bookings, `0` when none). Charts from
    `aggregateMonthly`. Transactions: `useBookings({ limit: 10, from: 6 months ago })` newest
    first (sort client side by `check_in` desc if the API order is ascending), rows via
    `transactionRow`, property name from `property_name`. Loading skeleton / `QueryErrorState` /
    empty state ("no bookings yet") per section. Keep the export button as is.
  - i18n (both locales): `reports.revenueChangeVsLastMonth` ("{{value}}% vs last month", signed),
    `reports.noTransactions`, `calendar.blockedReason`, `calendar.noSource` as needed; remove
    `reports.revenueChange`.
  - Tests: extend `booking-calendar.test.ts` / `report-months.test.ts` for any helper added here.
  - Docs: `ui/CLAUDE.md` route notes for `/owner/calendar` and `/owner/reports`.
  - **Verification (record in the PR body):** real mode (`cd api && npm run db:up && npm run
    prisma:seed && npm run start:dev`; `cd ui && VITE_USE_MOCKS=false npm run dev`), log in as
    `owner@demo.ro`: calendar shows the seeded bookings and the block on `seed-property-1`,
    navigating months works, occupancy per card matches; `/owner/reports` shows 6 months of non-zero
    revenue, the cancelled seed booking appears as "refunded" and is not in the revenue; the owner
    dashboard revenue card agrees with `/owner/reports` for the current month. Demo mode: both
    pages render from mock data without network.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no `@/data/*` import
  left in `owner.calendar.tsx` / `owner.reports.tsx`; verification list reported pass / fail.

### Task 5.5 — UI: /owner/messages, contact dialogs and unread badge on the messages API; step-5 docs pass and end-to-end verification

- **Branch:** `task/step5-ui-messages`
- **Depends on:** 5.2, 5.3, 5.4.
- **Scope (ui/ + docs):**
  - `routes/owner.messages.tsx` — drop `INITIAL_MOCK`, the local types and local send. Threads
    from `useMessageThreads({})` (newest first); selection defaults to the first thread (and
    respects a `?thread=` search param if trivial to add with the TanStack route — optional);
    list row = counterpart avatar (`avatarColor`, `initials`), name, property name,
    relative time of `last_message_at`, preview of `last_message` (`t(body_key)` when present),
    unread dot when `unread_count > 0`. Conversation = `useThreadMessages(id)` rendered oldest →
    newest with a "load older" button when there are more pages, own messages on the right
    (`from_user.id === currentUser.id`), time per message. Opening a thread with
    `unread_count > 0` calls `useMarkThreadRead` once (and again when a `message:new` refetch
    brings new unread messages into the open thread). Send = `useSendMessage` (input disabled while
    pending, draft kept and error toast on failure, cleared on success). Header per decision 14.
    Empty state when there are no threads; `QueryErrorState` on errors; keep the mobile
    list ↔ chat toggle and the scroll-to-bottom behaviour.
  - `routes/owner.properties.tsx` `ContactAgentDialog` and `routes/agent.properties.tsx`
    `ContactOwnerDialog` — `useStartThread({ propertyId, body })` (recipient resolved by the API),
    success toast as today, `NO_RECIPIENT` → a specific toast key ("no agent assigned to this
    property yet" / "property has no owner"), other errors → `errors.generic`; button disabled while
    pending. Remove `PropertyMessage`, `propertyMessages`, `addPropertyMessage` from
    `data/mockData.ts`.
  - Nav badge — `lib/roles.ts` drop the static OWNER messages `badge`; add an optional
    `liveBadge?: "unreadMessages"` on `NavItem` set for `/owner/messages`; `components/layout/
    sidebar.tsx` renders it through a small `UnreadMessagesBadge` that uses
    `useUnreadThreadCount()` and renders nothing for 0 / loading / error (same `NavBadge` look,
    tone `info`). Leave the other static badges alone.
  - i18n (both locales): `messages.empty`, `messages.emptyDesc`, `messages.loadOlder`,
    `messages.sendFailed`, `messages.noRecipientAgent`, `messages.noRecipientOwner`, role labels
    if not already available; remove `messages.online`, `messages.lastSeen*`, `messages.time.*`,
    `messages.secondsAgo` (keep `messages.mock.*`).
  - Tests: `message-display.test.ts` additions if helpers change; a mock-mode test that the contact
    dialog's path (`messagesService.startThread`) creates a thread visible in `listThreads`.
  - **Docs pass for the whole step:** `ui/CLAUDE.md` (routes, data layer, hooks, realtime, nav
    badge), `api/CLAUDE.md` (§3 bookings / messages final, §8, §12, §13), `README.md` (seeded demo
    bookings / threads, what owner pages now read from the API). Record remaining gaps in the PR
    notes (staff booking UI, presence, OTA bookings import, PDF export, other mock-only screens).
  - **End-to-end verification against the real API** (`cd api && npm run db:up && npm run
    prisma:seed && npm run start:dev`; `cd ui && VITE_USE_MOCKS=false npm run dev`; Chrome
    DevTools MCP if available): (1) `owner@demo.ro` `/owner/messages` lists the seeded threads, the
    nav badge shows 1, opening `seed-thread-1` clears the dot and the badge; (2) in a second browser
    profile `agent@demo.ro` uses "contact owner" on `seed-property-1` → the owner's open thread shows
    the message live (socket) and the badge increments when another thread is selected; (3) the
    owner replies, the agent's request log shows `201`; (4) owner "contact agent" on
    `seed-property-2` (no listing) shows the `NO_RECIPIENT` toast; (5) calendar / reports from 5.4
    still correct; (6) demo mode (`VITE_USE_MOCKS` unset): messages, contact dialogs, calendar,
    reports work with no network and no `/ws` request. Fix small defects in this PR; list anything
    larger in the PR notes.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no `@/data/*` import
  in `owner.messages.tsx`; `addPropertyMessage` no longer exists; verification checklist reported
  in the PR body with pass / fail per item.
