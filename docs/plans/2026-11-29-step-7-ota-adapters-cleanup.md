# Step 7: OTA adapters with sandbox, legacy routes, cleanup (final step)

Date: 2026-11-30 · Status: planned · Owner: step-7 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

Steps 1–6 made every main screen real. This last step does three things:

- **OTA channel adapters.** `OtaSyncProcessor` today only pretends to push a listing
  (PENDING → SYNCING → SYNCED). This step adds a per-platform **adapter interface**
  (`Booking`, `Airbnb`, `VRBO`, `Expedia`) that the processor calls. It ships one
  implementation, a **sandbox adapter** selected by env, because no partner credentials exist. The
  sandbox is deterministic, can be configured to fail, and signs and parses webhooks. Real
  connectors plug in later without touching the processor, the controller or the UI.
- **Inbound webhooks.** `POST /api/ota/webhooks/:platform` (public, signature-verified through the
  adapter, idempotent per event) **imports OTA bookings** into the step-5 `Booking` model. It
  creates, modifies and cancels bookings, keeping the overlap rule. It also applies channel status
  events to `OtaSync`, emitting `booking:changed` and `ota:sync-state`, and writes audit rows with
  the organization id.
- **UI cleanup.** The 11 legacy Romanian placeholder routes and `/admin/settings/commissions`
  redirect to their modern equivalent, or are deleted when none exists. `ROLE_NAV` and
  `resolveDashboardPath` are updated. `/agent/properties` (still reading `@/data/mockData` in real
  mode, so its contact-owner dialog sends mock ids and gets a 404) and the listing status /
  occupancy / revenue cards on `/owner/properties` move to the API. Mock-data exports nothing
  references any more are removed (demo mode must keep working). The final docs pass marks Phase 2
  as live.

With `VITE_USE_MOCKS` unset / `"true"` (demo mode) every touched screen keeps working with no
network.

Out of scope (record as follow-ups in the final PR): real partner connectors (Booking.com
Connectivity, Airbnb API, VRBO / Expedia via a channel manager), encrypted per-channel credential
storage (connect still validates and discards `credentials`), rate / availability (ARI) push,
price overrides per platform, guest messaging import, a staff booking management screen, report
PDF export, `/system/logs`, `/system/security`, `/system/access-control`, `/system/activity`,
`/system/users`, `/system/settings`, `/admin/settings/` (General) — these stay placeholders.

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, and fix the real findings.
- Local gates (same as CI, plus the UI tests and the API build): `cd ui && npm run lint && npm test
  && npm run build`; `cd api && npm run lint:ci && npm test && npm run build`. All must pass for
  the app(s) the task touches.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  Run `gh pr checks --watch`. The main session merges (`gh pr merge --squash --delete-branch`)
  only when checks are green. Never force-push `main`, never merge red, never commit secrets
  (`.env` stays uncommitted; the sandbox webhook secret in `.env.example` is a documented dev-only
  value).
- **Never run Prisma commands that can reset or drop a database** (`migrate reset`, `db push
  --force-reset`, `migrate dev` answering "yes" to a reset prompt). Only **task 7.2** adds a
  migration, and it is **additive only** (one new table plus two unique indexes; see decision 6).
  Generate it with `npx prisma migrate dev --create-only --name ota_webhooks`. If Prisma reports
  drift or offers a reset, **stop and report**. Do not answer yes. Fallback: write the SQL with
  `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel
  prisma/schema.prisma --script`, put it in a new `prisma/migrations/<ts>_ota_webhooks/
  migration.sql`, then run `npx prisma migrate deploy`. No other task may change
  `schema.prisma`.
- **CI must not need Redis, Postgres, storage or partner credentials.** API unit tests mock the
  adapters, repositories and queue. The API boots with every new `OTA_*` var unset (defaults:
  sandbox mode, webhooks disabled until a secret is set).
- **Mock mode** must keep working on every touched screen (no network, no socket).
- API conventions (`api/CLAUDE.md` §6, §9, §10, §12):
  - `organization_id` comes from the JWT via `@OrganizationId()`.
  - The tenant client `this.prisma.tenant.*` is used in repositories only. **Public / worker
    paths have no tenant context** (`TenantInterceptor` sets `bypass: true` when there is no user,
    `common/interceptors/tenant.interceptor.ts:15-17`), so they must use the base client with an
    explicit `organization_id` filter. The pattern to copy is `OtaRepository.setState`,
    `ota.repository.ts:79-96`.
  - No Prisma in services. class-validator DTOs. `@Roles(...)` on every authenticated route.
  - Errors are `{ statusCode, code, message }`. No `any`.
  - Credentials and webhook secrets never go to Postgres, Redis job payloads or logs
    (`ota.service.ts:40-41`).
- UI conventions: double quotes, Prettier, `@/` imports, no `any`, no `../../`.
  - **i18n:** every new user-visible string gets a key in **both** `ui/src/locales/en.json` and
    `ro.json`, and keys that are no longer used are removed from both. Never
    `t(key, "fallback")`.
  - Components never call services directly; they always go through `src/hooks/queries/*`.
    Query errors render inline (`QueryErrorState`); mutation errors toast.
  - **Never hand-edit `src/routeTree.gen.ts`**. Deleting / adding route files regenerates it
    (`npm run build` / `npm run dev`); commit the regenerated file.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis (`npm run db:up`).
  Run the specs the task adds or touches locally and list the result in the PR body.
  - Known flake: a full e2e run can 401 intermittently (single-session policy). Re-run the single
    spec before treating it as a regression.
  - Each spec uses its own org subdomain / email suffix and cleans up after itself (pattern:
    `test/ota-publish.e2e-spec.ts`, `test/bookings.e2e-spec.ts`).
- UI tests: vitest, node env.
  - Real-mode pattern: `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }))` + a dynamic
    import + a stubbed `fetch` (`src/services/*.service.test.ts`).
  - Mock-mode pattern: `*.mock.test.ts`.
  - Pure helpers go in `src/lib/*` with their own `*.test.ts`.

## Current state (verified on `main` @ e628788)

### API (`api/`)

- **OTA module**: `src/modules/ota/`.
  - `ota-sync.processor.ts:20-47`: `@Processor("ota-sync")`. It sets `SYNCING` (emits
    `ota:sync-state`), then lines `:26-34` contain the **simulation**: "Phase 2: no live
    channel-manager integration yet. Simulate a successful push". This immediately sets
    `SYNCED { lastSyncAt: now, lastError: null }` and emits. On a throw it sets
    `FAILED { lastError }`, emits and rethrows so BullMQ retries (job options
    `ota.service.ts:112-117`: 3 attempts, exponential 2 s). No listing data is read. `externalId`
    is never written, although `setState` accepts it (`ota.repository.ts:84`).
  - `ota.service.ts`:
    - `connect` (`:35-45`) checks the listing is in the tenant, then **discards**
      `dto.credentials` (`:40-41`) and calls `upsertPending` + `enqueue("connect")`.
    - `resync` (`:47-55`).
    - `disconnect` (`:57-62`) deletes the row only and makes no channel call.
    - `enqueuePublish` (`:70-98`) runs on → LIVE through `OTA_PUBLISH_QUEUE`.
  - `ota.types.ts:4-10`: `OtaSyncJobData { otaSyncId, organizationId, listingId, platform,
    trigger: "connect" | "resync" | "publish" }` (no credentials).
  - `OTA_REALTIME` (`:28`) = `RealtimeService` (`ota.module.ts:43`).
  - `ota.repository.ts`: tenant reads (`listForOrg`, `findChannel`, `findListing`),
    `upsertPending` (explicit org id), and the worker-only `setState` on the base client with
    `{ id, organization_id }` (`:79-96`).
  - `ota.controller.ts`: 4 PM-only routes (channels, connect, resync, disconnect) with
    `@CheckAbilities` + `@Audit`.
  - `ota.module.ts`: `BullModule.forRootAsync` from `REDIS_URL`, `registerQueue("ota-sync")`,
    `RealtimeModule`. Exports `OtaService` and `OTA_PUBLISH_QUEUE`.
  - Specs: one per file + `test/ota-publish.e2e-spec.ts` (needs Postgres and Redis; real
    worker).
- **Schema** (`prisma/schema.prisma`):
  - `enum OtaPlatform { Booking Airbnb VRBO Expedia }` (`:86-91`), `OtaSyncState` (`:98-103`).
  - `Booking` (`:451-476`): `source OtaPlatform?`, `externalRef String?`, `status`,
    `cancelledAt`, `cancelReason`, indexes on org / `(property_id, checkIn)` /
    `(organization_id, status)`. There is **no uniqueness on `(source, externalRef)`**, so an
    import cannot be idempotent without one.
  - `OtaSync` (`:478-493`): `externalId String?`, `@@unique([listing_id, platform])`. There is
    **no index on `(platform, externalId)`**, so a webhook cannot find its channel.
  - There is no webhook / inbound event table.
  - `AuditLog.organization_id` / `actor_id` are nullable (`:562-578`).
- **Bookings** (step 5): `src/modules/bookings/`.
  - `BookingsRepository.createChecked` / `updateChecked` (`bookings.repository.ts:127-208`) run
    in one `$transaction` on the **base** client with an explicit `organization_id`, after
    `lockTenantProperty` (`FOR UPDATE`). They return a `CheckedWrite` union (`ok | overlap |
    cancelled | not_found | invalid_stay`).
  - `cancel` (`:211-221`) uses the **tenant** client, so it is unusable without a tenant context.
  - `BookingsService` (`bookings.service.ts:61-65`) has an optional `RealtimeService`.
    `create` / `update` / `cancel` emit `booking:changed` (`emit(...)`). `findProperty` /
    `findListing` / `findById` use the tenant client.
  - `bookings.module.ts` exports **nothing**.
  - The seed's bookings have `externalRef: null` (`prisma/seed.ts:459,485`), so a unique index on
    it is safe.
- **HTTP plumbing**:
  - `main.ts:9` `NestFactory.create(AppModule)` has **no `rawBody`**, so HMAC over the exact
    bytes is impossible today.
  - Global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` (`:19-25`).
  - Global guards / interceptors (`app.module.ts:59-66`): `JwtAccessGuard` (`@Public()` skips it,
    `common/decorators/public.decorator.ts`), `RolesGuard`, `AbilityGuard`, then
    `TenantInterceptor` → `AuditInterceptor` → `EnvelopeInterceptor`.
  - `AuditInterceptor` writes `organization_id: user?.organization_id ?? null`
    (`audit.interceptor.ts:59-60`), so on a public route an `@Audit` row has **no org**. Webhook
    audit rows must be written explicitly.
  - There is no throttler module.
- **Env**: `src/config/env.validation.ts:4-38` validates only DB / JWT / PORT / NODE_ENV / CORS /
  FRONTEND_URL / REDIS_URL. `.env.example` has no `OTA_*` vars.
- **Realtime**: `RealtimeService.emitOtaSyncState(orgId, otaSync)` (`realtime.service.ts:137`) and
  `emitBookingChanged(orgId, { bookingId, propertyId, action })` (`:142`). `api/CLAUDE.md` §8
  rows for both exist.
- **Docs**: `api/CLAUDE.md` §3 OTA (`:800-812`) ends with "`OtaSyncProcessor` still simulates the
  push". §1 "Current phase" (`:38-39`) says "Phase 2 — replacing all mock services". §12 E2E list
  (`:1476-1485`).

### UI (`ui/`)

- **Legacy routes**: 11 files of 17 lines each render `<PagePlaceholder>` with
  `placeholder.routes.<name>.*` keys: `calendar.tsx`, `loguri.tsx`, `platforme.tsx`,
  `publicate.tsx`, `trimitere.tsx`, `venituri.tsx`, `fotografii.tsx`, `checklist.tsx`,
  `proprietati.tsx`, `organizatii.tsx`, `setari.tsx`.
  - `admin.settings.commissions.tsx` (placeholder) is linked from the `admin.settings.tsx:17`
    side nav (`Percent` icon, `admin.commissions`).
  - Functional legacy routes that **stay**: `/anunturi`, `/aprobari`, `/utilizatori`.
  - Existing redirect pattern: `org.settings.branding.tsx` = `component: () => <Navigate
    to="/org/details" replace />`.
  - `ui/CLAUDE.md:257-275` documents them ("Do not delete them without first updating
    `ROLE_NAV`").
- **`ROLE_NAV`** (`src/lib/roles.ts:90-284`; consumed by `components/layout/sidebar.tsx`):
  - AGENT: `/fotografii` (`:163-170`), `/checklist` (`:171-178`), `/trimitere` with a **static**
    `badge: { value: 2 }` (`:179-187`).
  - PUBLISHING_MANAGER: `/aprobari` with a static `badge: { value: 8 }` (`:198-206`),
    `/publicate` (`:207-214`).
  - DEVELOPER: `/loguri` (`:275-282`).
  - Unused icon imports will follow (`Camera`, `ListChecks`, `Send`, `Globe2`, `ScrollText`).
  - `src/lib/auth-routing.ts:13-14`: DEVELOPER lands on `/loguri`.
- **`/agent/properties`** (`routes/agent.properties.tsx`, 494 lines):
  - Imports `listings, properties, users` from `@/data/mockData` (`:46-54`).
  - Rows are hard-coded `prop-1..4` (`:112-128`) with mock `LAST_ACTIVITY` / `CHECKLIST_PROGRESS`
    maps (`:61-76`).
  - `ContactOwnerDialog` (`:402-430`) sends `useStartThread({ propertyId: property.id })`, so in
    real mode it posts mock ids and gets a **404**.
  - The "edit" action navigates to `/listings/$id/edit` with a mock listing id.
- **`/owner/properties`** (`routes/owner.properties.tsx`, 751 lines):
  - The list is already `useProperties()` (5.5).
  - The listing status comes from mock `listings` (`:48`, `getListingStatus` `:82-84`).
  - Occupancy / revenue come from constant maps (`OCCUPANCY` / `REVENUE` `:67-78`, used at
    `:285-286`, `:372-373`, `:646-647`).
  - Helpers to reuse: `lib/booking-calendar.ts` (`monthRange` `:12`, `monthStats` `:38`,
    `occupancyPct` `:56`) + `useBookingCalendar` (5.4).
- **Mock data**: `src/data/mockData.ts` exports `organizations`, `users`, `properties`,
  `listings`, `listingDefaultPrices`, `getUserByRole`, `getOrganization`, `addProperty`,
  `addUserToMock`, `removeUserFromMock`, `updateUserInMock` + types.
  - Outside `src/services`, `src/data` and `src/types`, the only value importers are
    `agent.properties.tsx`, `owner.properties.tsx` (`listings` only, `:48`),
    `lib/auth-context.tsx` (`getOrganization`, `getUserByRole`: demo auth, **keep**),
    `components/shared/demo-config-panel.tsx`, `components/system/organization-form-drawer.tsx`
    (`mock-system-organizations`), and `lib/user-avatar.ts` + `hooks/use-user-avatar.ts`
    (`mock-files`).
  - Every service mock branch imports the stores, and those stay.
- **OTA UI**: `/manager/ota` (`routes/manager.ota.tsx`, 602 lines) already shows
  `channel.lastError` (`:422`, `:585`). `lib/realtime/realtime-events.ts:88-91` already handles
  `ota:sync-state` (invalidate `["ota"]`) and `booking:changed` (invalidate `["bookings"]`,
  `["reports"]`).
- **Docs**:
  - `ui/CLAUDE.md` §1 "Current phase" (`:21-22`: "many routes … still import `src/data/*`").
  - §2 role route lists (`:132`, `:140`, `:155-156`).
  - §12 Phase 2 "in progress" (`:970-983`) lists "Still mock: the `/agent/properties` list …" and
    contains a wrong instruction: "Add webhook receivers under `app/routes/api/public/*`".
  - `README.md:275-285` "Status" block.
  - `.superpowers/sdd/progress.md` is a **stale** ledger of the original login slice
    (`task/login-endpoint`, every box unchecked although merged in #4).

## Design decisions

1. **Adapter contract.** File: `src/modules/ota/adapters/ota-channel-adapter.ts`.
   ```ts
   export interface OtaListingSnapshot {
     listingId: string; organizationId: string; title: string; description: string | null;
     propertyName: string; city: string | null; basePrice: number | null; currency: string;
     photoUrls: string[]; amenities: string[];
   }
   export interface OtaPushInput {
     otaSyncId: string; trigger: OtaSyncJobData["trigger"]; externalId: string | null;
     listing: OtaListingSnapshot;
   }
   export interface OtaPushResult { externalId: string; }
   export type OtaWebhookEvent =
     | { eventId: string; type: "booking.upsert"; externalListingId: string;
         booking: { externalRef: string; guestName: string; guestEmail: string | null;
                    checkIn: string /* YYYY-MM-DD */; checkOut: string; totalAmount: number;
                    currency: string } }
     | { eventId: string; type: "booking.cancel"; externalListingId: string;
         externalRef: string; reason: string | null }
     | { eventId: string; type: "channel.status"; externalListingId: string;
         state: "SYNCED" | "FAILED"; message: string | null };
   export interface OtaWebhookRequest { headers: Record<string, string | undefined>; rawBody: Buffer; }
   export interface OtaChannelAdapter {
     readonly platform: OtaPlatform;
     readonly mode: "sandbox" | "live";
     /** Create or update the listing on the channel; returns the channel's listing id. Throw to fail the job. */
     pushListing(input: OtaPushInput): Promise<OtaPushResult>;
     /** Best effort: take the listing off the channel. Never throws for "already gone". */
     unpublishListing(input: { externalId: string; organizationId: string }): Promise<void>;
     /** Signature hook: true only when the request is authentic. Must be timing-safe. */
     verifyWebhook(req: OtaWebhookRequest): boolean;
     /** Normalise a verified payload. Throws OtaWebhookPayloadError for malformed bodies. */
     parseWebhook(req: OtaWebhookRequest): OtaWebhookEvent[];
   }
   ```
   - Errors: `OtaAdapterError(message, { retryable: boolean })`.
   - The processor rethrows retryable errors (BullMQ retries). A non-retryable error sets `FAILED`
     and calls `job.discard()` before rethrowing, so a credential / validation failure is not
     retried 3 times.
   - Amounts are whole currency units (the `Booking.totalAmount` convention). The adapter converts.
2. **Registry and selection.**
   - `OtaAdapterRegistry` (`adapters/ota-adapter.registry.ts`, injectable) is built from the DI
     token `OTA_ADAPTERS` (`OtaChannelAdapter[]`). `get(platform)` throws
     `OtaAdapterError("No adapter for <platform>")` (non-retryable) when one is missing.
     `mode()` reports the mode.
   - `OtaModule` provides `OTA_ADAPTERS` with a factory on `ConfigService`:
     - `OTA_ADAPTER` = `"sandbox"` (default and the **only accepted value today**) → four
       `SandboxOtaAdapter(platform, options)` instances.
     - Any other value fails boot through `env.validation.ts` (`@IsIn(["sandbox"])`,
       `@IsOptional`), with a comment explaining how to add `"live"`.
   - Real connectors later: implement `OtaChannelAdapter` per platform in
     `adapters/<platform>.adapter.ts`, read their own `OTA_<PLATFORM>_*` env, and return them
     from the factory when `OTA_ADAPTER=live` (mixing sandbox and live per platform is allowed by
     the registry). Documented in `api/CLAUDE.md` §3 OTA "Plugging in a real connector".
3. **Sandbox adapter** (`adapters/sandbox-ota.adapter.ts`). No network.
   - **Push:** waits `OTA_SANDBOX_LATENCY_MS` (default `0`, max 10 000).
     - When the platform is listed in `OTA_SANDBOX_FAIL_PLATFORMS` (comma-separated
       `OtaPlatform` values, default empty), it throws a **retryable**
       `OtaAdapterError("Sandbox: <platform> rejected the listing")`.
     - A snapshot without a title, or with zero photos, throws a **non-retryable**
       `OtaAdapterError("Sandbox: listing has no title/photos")`. This mimics partner validation.
     - Otherwise it returns `externalId = input.externalId ?? "sbx-<platform lowercase>-<listingId>"`,
       which is stable across resyncs.
   - **Unpublish:** no-op plus a debug log.
   - **Webhook signature:**
     - Header `X-Ota-Signature: t=<unix seconds>,v1=<hex>`.
     - `v1 = HMAC-SHA256(OTA_SANDBOX_WEBHOOK_SECRET, "<t>.<rawBody>")` (Stripe-style, so a
       timestamp tolerance is possible).
     - Reject when the header is missing or malformed, when `|now - t| > 300 s`, or when the
       hex lengths differ.
     - Compare with `crypto.timingSafeEqual`.
     - A pure `signSandboxPayload(secret, body, t)` helper is exported for tests and the dev
       script.
   - **Webhook payload** (JSON, sandbox-defined and documented in §3):
     ```json
     { "events": [ { "id": "evt_1", "type": "booking.created" | "booking.modified" | "booking.cancelled" | "listing.status",
                    "listing_id": "<externalId>", "reservation": { "id", "guest": { "name", "email" },
                    "arrival": "YYYY-MM-DD", "departure": "YYYY-MM-DD", "total": 123.45, "currency": "RON" },
                    "reason": "…", "status": "active" | "error", "message": "…" } ] }
     ```
     It is mapped to `OtaWebhookEvent`:
     - `created` / `modified` → `booking.upsert`. The total is rounded to an integer.
     - `cancelled` → `booking.cancel`.
     - `listing.status` → `channel.status` (`active` → `SYNCED`, `error` → `FAILED`).
     - Validation uses class-validator on a sandbox-internal DTO, or a hand-written guard, with no
       `any`. At most 50 events per request.
4. **Processor flow** (`ota-sync.processor.ts` rewritten, keeping the existing emit semantics):
   1. `setState(SYNCING)` + emit.
   2. `repo.findListingSnapshot(listingId, organizationId)` (base client, explicit org, includes
      property name / city, pricing base price + currency, photos by position, amenities). When
      it is missing, set `FAILED "Listing not found"` and discard.
   3. `repo.findChannelById(otaSyncId, organizationId)` for the current `externalId`. When it is
      missing (disconnected meanwhile), return silently with no state write.
   4. `registry.get(platform).pushListing(...)`.
   5. `setState(SYNCED, { lastSyncAt, lastError: null, externalId })` + emit.
   6. On an error, `setState(FAILED, { lastError: message (truncated to 500) })` + emit. Then
      rethrow (retryable), or `discard` + rethrow (non-retryable).

   The job payload stays credential-free and unchanged.
   - `OtaService.disconnect` reads the channel first. When it has an `externalId`, it calls
     `registry.get(platform).unpublishListing(...)` **best effort** (a failure is logged and does
     not block the delete), then deletes the row.
   - `disconnect` gains `organizationId` (from the controller's `@OrganizationId()`) for the
     adapter call.
5. **Webhook receiver** (`ota-webhooks.controller.ts` + `ota-webhooks.service.ts` in the OTA
   module):
   - Route: `POST /api/ota/webhooks/:platform`, `@Public()`, `@HttpCode(200)`,
     `ParseEnumPipe(OtaPlatform)`. There is **no** `@Roles`: it is public, so an explicit comment
     records the exception in §6.
   - The body is read from `req.rawBody`. `NestFactory.create(AppModule, { rawBody: true })` in
     `main.ts`, and the same option goes in every e2e app that hits this route. The parsed
     `@Body()` is **not** used, so the global whitelist pipe never strips adapter fields: the
     handler takes `@Req() req: RawBodyRequest<Request>` only.
   - Order of checks:
     1. Webhooks are disabled when the adapter's secret is unset (sandbox:
        `OTA_SANDBOX_WEBHOOK_SECRET` empty). Answer **503
        `{ code: "OTA_WEBHOOKS_DISABLED" }`**.
     2. Missing raw body / not JSON → 400 `VALIDATION_ERROR`.
     3. `verifyWebhook` false → **401 `{ code: "INVALID_SIGNATURE" }`**. Nothing is logged
        beyond the platform and the IP.
     4. `parseWebhook` throws → 400 `VALIDATION_ERROR`.
   - Then each event is handled **independently**:
     - **Dedupe.** Insert `OtaWebhookEvent { platform, eventId, type, status: "PROCESSING" }`
       (unique `(platform, eventId)`). On a unique violation, report it as `duplicate` and skip.
     - **Resolve the channel** with `findChannelByExternalId(platform, externalListingId)` (base
       client, unique `(platform, externalId)`), which gives `organization_id`, `listing_id` and
       the listing's `property_id`. When there is none, mark the event `IGNORED` ("unknown
       listing").
     - **`booking.upsert`.** Look up `Booking` by `(organization_id, source = platform,
       externalRef)`.
       - New booking: `BookingsService.importFromChannel` →
         `BookingsRepository.createChecked(orgId, stay, { listing_id, guestName, guestEmail,
         totalAmount, currency, source, externalRef })`.
       - Existing `CONFIRMED` booking: `updateChecked` with the new stay and fields.
       - Existing `CANCELLED` booking: `IGNORED` ("booking cancelled").
       - `ok` → `PROCESSED` + `booking:changed` (`created` / `updated`).
       - `overlap` / `invalid_stay` → `FAILED`. The channel gets `lastError = "Imported booking
         <externalRef> overlaps booking <id>"` (state unchanged) + `ota:sync-state`. See risk R2.
     - **`booking.cancel`.** A new `BookingsRepository.cancelInOrg(orgId, id, reason, at)` (base
       client, explicit org, `status: CONFIRMED` guard).
       - Not found / already cancelled → `IGNORED`.
       - Otherwise → `PROCESSED` + `booking:changed` (`cancelled`). `cancelReason` = the reason,
         or `"Cancelled on <platform>"`.
     - **`channel.status`.** `setState(state, { lastError: message, lastSyncAt: now when
       SYNCED })` + `ota:sync-state`.
     - After each event, set the event row's `status` / `error` / `processedAt`.
     - Write one audit row per processed or failed event **explicitly** (base client,
       `organization_id` = the channel's org, `actor_id: null`, `action` =
       `ota.webhook.booking_import` | `ota.webhook.booking_cancel` |
       `ota.webhook.channel_status`, `entity` `Booking` / `OtaSync`, `entityId`,
       `after: { platform, eventId, result }`, IP / user agent from the request). Use a small
       `OtaWebhookAuditWriter` in the OTA repository. Guest name / email are **not** put in
       `after`.
     - A processed booking import also bumps the channel's `lastSyncAt` + emits `ota:sync-state`.
   - **Response** 200: `{ data: { received, processed, duplicates, ignored, failed, results: {
     eventId, status, bookingId? }[] } }`. Every authentic request gets 200, even when some
     events failed, so the OTA does not retry what will never succeed. A thrown unexpected error
     → 500, and the event row stays `PROCESSING` with an `error`; a retry of the same `eventId`
     with status `PROCESSING` older than 5 minutes is re-processed (see repository).
   - **Body size**: the Express default JSON limit (100 kb) applies to the raw body too, so a
     larger body is answered 413. Documented.
6. **Migration `ota_webhooks`** (additive; task 7.2 only):
   - `OtaSync`: `@@unique([platform, externalId])`. Postgres allows many NULLs. Existing rows
     have `externalId = NULL` (never written), so it is safe.
   - `Booking`: `@@unique([organization_id, source, externalRef])`. Seeded rows are `NULL` refs
     (safe). Manual bookings with a duplicated non-null `(source, externalRef)` would fail the
     migration. Check with a `SELECT … GROUP BY … HAVING count(*) > 1` before applying and
     record the result in the PR. The manual `POST /bookings` path then maps a P2002 on that
     index to **409 `{ code: "BOOKING_EXTERNAL_REF_TAKEN" }`**, with a unit test and a §3 note.
   - A new model:
     ```prisma
     enum OtaWebhookEventStatus { PROCESSING PROCESSED IGNORED FAILED }
     model OtaWebhookEvent {
       id              String                @id @default(cuid())
       platform        OtaPlatform
       eventId         String
       type            String
       organization_id String?
       status          OtaWebhookEventStatus @default(PROCESSING)
       error           String?
       bookingId       String?
       receivedAt      DateTime              @default(now())
       processedAt     DateTime?
       @@unique([platform, eventId])
       @@index([organization_id, receivedAt])
     }
     ```
   - The raw payload is **not stored** (guest PII). §2 of `api/CLAUDE.md` is updated with the
     model.
7. **Env (all optional, documented in `.env.example` + §11):**
   - `OTA_ADAPTER` (`sandbox`).
   - `OTA_SANDBOX_WEBHOOK_SECRET` (empty → webhooks 503). `.env.example` gets a dev-only value
     `sandbox-dev-secret-change-me`, and `env.validation.ts` requires ≥ 16 chars when set.
   - `OTA_SANDBOX_FAIL_PLATFORMS` (empty).
   - `OTA_SANDBOX_LATENCY_MS` (`0`).
   - Plus a `GET /api/ota/adapter` (PM, `read OtaSync`) → `{ data: { mode: "sandbox",
     webhooksEnabled: boolean, platforms: OtaPlatform[] } }`. The UI uses it for a "Sandbox"
     badge on `/manager/ota` (task 7.4).
8. **Local tooling.** `api/scripts/ota-sandbox-webhook.ts` (`npm run ota:webhook -- --platform
   Booking --listing <externalId> --type booking.created [--ref R1] [--arrival …] [--departure …]
   [--total 450]`) builds a sandbox payload, signs it with `OTA_SANDBOX_WEBHOOK_SECRET` from
   `api/.env` and POSTs it to `http://localhost:${PORT}/api/ota/webhooks/<platform>`. It uses
   ts-node, already a devDependency (`package.json:26,78`). It is excluded from the Nest build
   (`tsconfig.build.json`), and `lint:ci` covers it only if its glob includes `scripts/` (leave
   the glob alone).
9. **Legacy route map** (pure, `ui/src/lib/legacy-routes.ts`, `legacyRedirect(path, role)` →
   target, unit-tested for every path × role):

   | Legacy path | Target | Why |
   | --- | --- | --- |
   | `/calendar` | `/owner/calendar` | owner calendar (others hit its OWNER guard as today) |
   | `/venituri` | `/owner/reports` | revenue = owner reports |
   | `/proprietati` | OWNER `/owner/properties`, AGENT `/agent/properties`, ORG_ADMIN `/org/properties`, else `/` | role-specific property lists |
   | `/organizatii` | SYSTEM_ADMINISTRATOR `/system/organizations`, ORG_ADMIN `/org/details`, else `/` | |
   | `/setari` | `/settings/profile` | personal settings |
   | `/loguri` | SYSTEM_ADMINISTRATOR `/system/logs`, else `/` | no logs page for DEVELOPER (risk R4) |
   | `/platforme` | `/manager/ota` | OTA channels |
   | `/publicate` | `/aprobari` | its "approved and published" list (`MANAGED_STATUSES`) |
   | `/trimitere` | `/anunturi` | submit happens in the editor reached from the listings table |
   | `/fotografii` | `/anunturi` | photos are per listing (editor) |
   | `/checklist` | `/anunturi` | checklist is per listing (editor) |
   | `/admin/settings/commissions` | — **deleted** (route file, side-nav item, `admin.commissions` + its placeholder keys) | no equivalent |

   - Each legacy file becomes a thin redirect: `component: LegacyRedirect` with
     `<Navigate to={legacyRedirect(path, role)} replace />`. It is role-aware through `useAuth()`,
     the same pattern as `org.settings.branding.tsx`.
   - A redirect is used, rather than deleting the files, so bookmarks and old notification links
     keep working.
   - In real mode, `AuthGate` runs first (an unauthenticated visitor goes to `/login`, then lands
     on the redirect).
   - The `placeholder.routes.<11 names>` and `placeholder.routes.adminCommissions` (`en.json:1974`) i18n keys are deleted. `PagePlaceholder` stays (used by `/admin/settings/`).
10. **`ROLE_NAV`**:
    - AGENT = dashboard, `/agent/properties`, `/anunturi`. `/fotografii`, `/checklist` and
      `/trimitere` are removed together with the fake badge.
    - PUBLISHING_MANAGER = dashboard, `/aprobari` (the **static `badge: 8` is removed**: it is
      fake, and a live approvals badge is out of scope), `/manager/ota`. `/publicate` is removed.
    - DEVELOPER = dashboard only. `resolveDashboardPath("DEVELOPER")` → `/`, with the
      `DashboardPath` type updated and the `auth-routing` test updated.
    - Unused icons and `navCaption.*` / `nav.*` keys used only by the removed items are dropped
      (grep both locales).
    - A `roles.test.ts` asserts that every `ROLE_NAV` `to` is a non-legacy route, i.e. not in
      `LEGACY_PATHS`.
11. **`/agent/properties` on the API:**
    - Data: `useProperties()` + `useListings(orgId)`.
    - Rows = properties that have at least one listing with `assigned_agent_id ===
      currentUser.id` (an agent's "assigned" properties; the API returns the whole org to an
      agent).
    - Row fields:
      - listing = the most recently `updated_at` assigned listing of that property;
      - owner name = `listing.owner_name` (`ListingListItem`);
      - last activity = `listing.updated_at` (`formatDate`);
      - checklist % = a per-row `ChecklistProgress` that calls `useListingChecklist(listing.id)`
        only for agent-editable statuses (`DRAFT`, `IN_PROGRESS`, `RETURNED_TO_AGENT`,
        `READY_FOR_APPROVAL`). Other statuses show 100 %. These are cached queries, and an agent
        has a handful of rows.
    - Pure `buildAgentPropertyRows(properties, listings, agentId)` in
      `lib/agent-properties.ts` with tests (sort priority kept: `STATUS_PRIORITY`).
    - Skeleton while pending, inline `QueryErrorState`, the existing empty state. Edit →
      `/listings/$id/edit` with the real id. `ContactOwnerDialog` gets real property ids.
    - Demo mode: the same hooks read the mock stores. If the demo agent has no assigned listing,
      adjust the mock store's `assigned_agent_id`s, **not** the page.
12. **`/owner/properties` on the API:**
    - Listing status = the owner's listing of that property from `useListings()` (most recent
      `updated_at`; `DRAFT` when none).
    - Occupancy / revenue = the current month from one `useBookingCalendar(monthRange(year,
      month))` call, grouped by `property_id` → `occupancyPct` / `monthStats().revenue` (the
      same numbers as `/owner/calendar`'s mini-cards). "—" while pending.
    - `OCCUPANCY` / `REVENUE` / `getListingStatus` and the `@/data/mockData` import are removed.
13. **Mock-data cleanup rule:**
    - After 7.3 + 7.4, remove every export of `src/data/*` that nothing imports any more,
      **including** the service mock branches and tests. Verify per export with
      `grep -rn "\b<name>\b" src`.
    - **Keep** everything the demo mode uses (`getUserByRole`, `getOrganization`, every store a
      service mock branch reads) and the types re-exported by `src/types/*`.
    - Expected candidates: anything only `agent.properties.tsx` / `owner.properties.tsx` used.
    - Do not move types in this step.
    - The rule is "only unreferenced exports" because removing `src/data` entirely would end demo
      mode, which the user wants kept.

## Risks / open points

- **R1 (migration).** Task 7.2 adds the step's only migration (decision 6). It is additive, but
  `Booking @@unique([organization_id, source, externalRef])` fails on a DB that already holds
  duplicated manual refs. Run the duplicate check first. If any exist, stop and ask the user
  rather than editing data.
- **R2 (overlapping imports).** An OTA booking is already sold on the channel. The local overlap
  rule (step 5) rejects it, and this plan records the event as `FAILED` plus channel `lastError`
  instead of storing an overlapping stay. An overbooking therefore shows up on `/manager/ota` but
  not on the calendar. The alternative is to import anyway and flag it, which needs a schema
  flag. **User decision**: keep reject-and-flag (default in this plan) or import-and-flag.
- **R3 (public endpoint abuse).**
  - The webhook is unauthenticated apart from the signature. The defences are HMAC + a 300 s
    timestamp window + per-event dedupe + the 100 kb body limit + 50 events per request.
  - There is no rate limiter in the app (no `@nestjs/throttler`). Adding one is out of scope;
    production should rate-limit `/api/ota/webhooks/*` at the edge. This is documented.
- **R4 (DEVELOPER landing).** No DEVELOPER page exists outside the placeholder `/loguri`.
  `/system/logs` is sysadmin-gated. This plan sends DEVELOPER to `/` (the generic dashboard) and
  drops the nav item. If the user prefers, `/loguri` could instead redirect DEVELOPER to a new
  `/developer/logs` placeholder (not planned).
- **R5 (raw body).** `rawBody: true` buffers every JSON request body once more in memory. This is
  negligible at these sizes. e2e apps created with `Test.createTestingModule(...)
  .createNestApplication()` must pass `{ rawBody: true }`, otherwise `req.rawBody` is undefined
  and the handler answers 400. Unit-test that branch explicitly.
- **R6 (sandbox in production).** `OTA_ADAPTER` defaults to `sandbox` even when
  `NODE_ENV=production`: a production deployment would "publish" to nothing while showing
  `SYNCED`.
  - Mitigation: a startup `Logger.warn("OTA adapters run in SANDBOX mode — nothing is sent to the
    channels")` when production + sandbox.
  - The `/manager/ota` "Sandbox" badge (decision 7).
  - Do **not** fail boot, because there is no live adapter yet.

## Tasks (strictly sequential)

### Task 7.1: API OTA adapter interface, sandbox adapter, processor on adapters

- **Branch:** `task/step7-ota-adapters`
- **Depends on:** nothing in this step (steps 1–6 merged).
- **Scope (api/ only + docs):**
  - `src/modules/ota/adapters/`:
    - `ota-channel-adapter.ts` (decision 1 types + `OtaAdapterError`);
    - `sandbox-ota.adapter.ts` (decision 3 push / unpublish; **webhook verify / parse are
      implemented here too**, but nothing calls them until 7.2);
    - `sandbox-signature.ts` (`signSandboxPayload`, `parseSignatureHeader`);
    - `ota-adapter.registry.ts` (decision 2);
    - `ota-adapters.provider.ts` (factory on `ConfigService`, `OTA_ADAPTERS` token).
  - `src/config/env.validation.ts`: optional `OTA_ADAPTER` (`@IsIn(["sandbox"])`),
    `OTA_SANDBOX_WEBHOOK_SECRET` (`@MinLength(16)` when set), `OTA_SANDBOX_FAIL_PLATFORMS`
    (comma list of `OtaPlatform`, custom validator), `OTA_SANDBOX_LATENCY_MS` (int 0..10000). Boot
    must still pass with all of them unset.
  - `ota.repository.ts`: `findListingSnapshot(listingId, organizationId)` and
    `findChannelById(id, organizationId)` (base client, explicit org filter, like `setState`).
  - `ota-sync.processor.ts`: decision 4 (inject `OtaAdapterRegistry`; non-retryable →
    `job.discard()`; `lastError` truncated to 500 chars).
  - `ota.service.ts`: `disconnect(organizationId, listingId, platform)` with best-effort
    `unpublishListing` (decision 4). `ota.controller.ts` passes `@OrganizationId()`.
    `getAdapterInfo()` + `GET /api/ota/adapter` (decision 7; `@Roles(PUBLISHING_MANAGER)`,
    `@CheckAbilities({ action: "read", subject: "OtaSync" })`, declared before any `:param`
    route).
  - `ota.module.ts`: provide the registry + adapters, plus the production-sandbox startup warning
    (R6).
  - `.env.example`: an "OTA channel adapters" block (decision 7, dev-only secret value,
    comments).
- **Tests (unit):**
  - `sandbox-ota.adapter.spec.ts`:
    - push returns a stable `externalId` and keeps the given one;
    - the fail list throws a retryable error;
    - no title / no photos throws a non-retryable error;
    - latency is honoured (fake timers);
    - verify: valid, wrong secret, tampered body, stale `t`, malformed header, missing header,
      length mismatch (no throw);
    - parse: each event type mapping, rounding, > 50 events, malformed body / dates.
  - `sandbox-signature.spec.ts`.
  - `ota-adapter.registry.spec.ts`: get / missing / mode.
  - `ota-adapters.provider.spec.ts`: defaults, fail list parsing.
  - `ota-sync.processor.spec.ts` rewritten:
    - SYNCING → push called with the snapshot → SYNCED with `externalId`, emits twice;
    - retryable error → FAILED + rethrow, no discard;
    - non-retryable → FAILED + `discard` + rethrow;
    - missing listing → FAILED;
    - channel deleted meanwhile → no SYNCED write;
    - long error truncated.
  - `ota.service.spec.ts`:
    - disconnect calls `unpublishListing` only when `externalId` is set;
    - an adapter failure is logged and the row is still deleted;
    - `getAdapterInfo`.
  - `ota.controller.spec.ts`: the new route and the disconnect signature.
  - `src/config/env.validation.spec.ts` (exists, extend it): unset OK, a bad `OTA_ADAPTER`
    throws, a short secret throws.
  - `ota.module.spec.ts`: the registry is resolvable.
- **e2e:** update `test/ota-publish.e2e-spec.ts`:
  - publish → every channel `SYNCED` with `externalId` `sbx-…`;
  - a second app instance (or `overrideProvider(OTA_ADAPTERS)`) with
    `OTA_SANDBOX_FAIL_PLATFORMS=VRBO` → VRBO `FAILED` with `lastError` after the retries, the
    others `SYNCED`;
  - `GET /api/ota/adapter` 200 for the PM, 403 for an agent;
  - disconnect still 204.
- **Docs:**
  - `api/CLAUDE.md` §3 OTA: adapter architecture, sandbox behaviour, the new route, the
    `disconnect` unpublish, and "Plugging in a real connector" (steps: implement the interface,
    env, register in the factory for `OTA_ADAPTER=live`, credentials storage TODO, contract tests
    to copy from the sandbox spec).
  - §10 tree (`adapters/`), §11 (`OTA_*`), and remove "still simulates the push".
- **Acceptance criteria:**
  - `npm run lint:ci`, `npm test`, `npm run build` pass with no `OTA_*` set.
  - `npm run test:e2e -- ota-publish` passes locally.
  - No migration. The job payload is unchanged and credential-free.
- **Verification (PR body):** `npm run db:up && npm run start:dev`. As `manager@demo.ro`, publish /
  resync a seeded listing via curl or the UI. Check the `OtaSync` rows (`SYNCED`,
  `externalId sbx-…`). Set `OTA_SANDBOX_FAIL_PLATFORMS=Airbnb`, restart and resync → Airbnb
  `FAILED` with the sandbox message visible on `/manager/ota` (real mode).

### Task 7.2: API webhook receiver, booking import, migration, sandbox webhook script

- **Branch:** `task/step7-ota-webhooks`
- **Depends on:** 7.1 (adapters, registry, sandbox verify / parse).
- **Scope (api/ only + docs):**
  - `prisma/schema.prisma` + migration `ota_webhooks` (decision 6, the R1 duplicate check first,
    the rules' safe generation procedure). `npx prisma generate`.
  - `src/main.ts`: `NestFactory.create(AppModule, { rawBody: true })`.
  - `src/modules/ota/ota-webhooks.controller.ts`: decision 5 route (`@Public()`, no `@Audit`
    decorator, `RawBodyRequest<Request>`).
  - `src/modules/ota/ota-webhooks.service.ts`: decision 5 pipeline.
  - `src/modules/ota/ota-webhooks.repository.ts`:
    - `claimEvent(platform, eventId, type)` → `"claimed" | "duplicate"` (P2002 →
      duplicate, except a `PROCESSING` row older than 5 min, which is re-claimed);
    - `finishEvent(id, { status, error?, organizationId?, bookingId? })`;
    - `findChannelByExternalId(platform, externalId)` (with `listing.property_id`);
    - `writeAudit(...)`.
    - All on the base client.
  - `src/modules/bookings/`:
    - `BookingsRepository.findByExternalRef(orgId, source, externalRef)`;
    - `cancelInOrg(orgId, id, reason, at)` (base client, explicit org);
    - `BookingsService.importFromChannel(input)` → `{ result: "created" | "updated" | "ignored" |
      "overlap" | "invalid", booking?, conflictingBookingId?, message? }`. It reuses
      `createChecked` / `updateChecked`, never throws for business outcomes, and emits
      `booking:changed` on success.
    - `cancelFromChannel(...)`.
    - `bookings.module.ts` exports `BookingsService`.
    - `create` / `update` map P2002 on the new index to 409 `BOOKING_EXTERNAL_REF_TAKEN`.
  - `OtaModule` imports `BookingsModule` (check for a module cycle: `BookingsModule` must not
    import `OtaModule`).
  - `api/scripts/ota-sandbox-webhook.ts` + `package.json` script `ota:webhook` (decision 8).
  - `ui/src/lib/audit-display.ts` (**the only UI file in this task**): add the 3
    `ota.webhook.*` actions to `AUDIT_ACTIONS` + labels in both locales, so the audit log shows
    them. Alternatively move this to 7.4 if the implementer prefers a pure-API PR, and say so in
    the PR.
- **Tests (unit):**
  - `ota-webhooks.service.spec.ts`:
    - disabled → 503;
    - bad signature → 401 and nothing written;
    - parse error → 400;
    - duplicate event skipped;
    - unknown listing → IGNORED;
    - create → PROCESSED + audit + `booking:changed` + channel `lastSyncAt` + `ota:sync-state`;
    - modify → `updateChecked`;
    - modify of a cancelled booking → IGNORED;
    - overlap → FAILED + channel `lastError` + `ota:sync-state` (state unchanged);
    - cancel → PROCESSED;
    - cancel of an unknown ref → IGNORED;
    - `channel.status` FAILED / SYNCED;
    - mixed batch counts;
    - an unexpected throw leaves the event `PROCESSING` with an error and returns 500.
  - `ota-webhooks.controller.spec.ts`: `@Public` metadata, missing `rawBody` → 400.
  - `ota-webhooks.repository.spec.ts`: claim / duplicate / stale re-claim.
  - `bookings.service.spec.ts` / `bookings.repository.spec.ts`: `importFromChannel` matrix,
    `cancelInOrg`, P2002 → 409.
- **e2e:** new `test/ota-webhooks.e2e-spec.ts`.
  - Setup: org `e2e-ota-webhooks` + `e2e-ota-webhooks-other`. The app is created with
    `{ rawBody: true }` and `OTA_SANDBOX_WEBHOOK_SECRET` set through `ConfigService` override or
    `process.env` before compile. A LIVE listing's `OtaSync` gets `externalId` set directly in
    the DB.
  - Cases:
    - signed `booking.created` → 200 `processed: 1`, `GET /bookings` (ORG_ADMIN) shows it with
      `source`, `external_ref`;
    - `booking:changed` + `ota:sync-state` on an org member's socket (`test/realtime-helpers.ts`);
    - the same event id again → `duplicates: 1`, still one booking;
    - `booking.modified` moves the dates;
    - an overlapping import → `failed: 1`, channel `lastError` set;
    - `booking.cancelled` → status `CANCELLED`;
    - an unknown `listing_id` → `ignored: 1`;
    - a bad signature → 401;
    - a stale timestamp → 401;
    - no secret (second app) → 503;
    - an audit row `ota.webhook.booking_import` with the org id and no guest PII in `after`;
    - the other org's bookings are untouched;
    - `POST /bookings` with a taken `(source, externalRef)` → 409.
  - Cleanup like the other specs (delete `OtaWebhookEvent` rows by `organization_id` and by
    event ids).
- **Docs:**
  - `api/CLAUDE.md` §2 schema (new model / indexes);
  - §3 OTA (webhook endpoint, signature scheme, payload, response, event statuses, the dev
    script) and BOOKINGS (`BOOKING_EXTERNAL_REF_TAKEN`, import path);
  - §3 AUDIT action list; §6 (public webhook exception, no tenant context);
  - §8 (`booking:changed` / `ota:sync-state` triggers include webhooks);
  - §9 codes (`INVALID_SIGNATURE`, `OTA_WEBHOOKS_DISABLED`, `BOOKING_EXTERNAL_REF_TAKEN`);
  - §10 tree, §11, §12 e2e list;
  - `README.md` "OTA sandbox" quick start (secret, `npm run ota:webhook`).
- **Acceptance criteria:**
  - `npm run lint:ci`, `npm test`, `npm run build` pass.
  - `npm run test:e2e -- ota-webhooks ota-publish bookings audit` pass locally.
  - The migration is additive (the PR shows the SQL), `prisma migrate deploy` applies cleanly on
    a seeded DB, and `npm run prisma:seed` still runs twice.
- **Verification (PR body):** with the API running, `npm run ota:webhook -- --platform Booking
  --listing sbx-booking-<seeded LIVE listing id> --type booking.created --ref R-100 --arrival
  <+10d> --departure <+13d> --total 900`. Check:
  - the booking appears on `/owner/calendar` (real mode, owner of that property) without a
    reload (realtime);
  - repeat → duplicate;
  - `--type booking.cancelled --ref R-100` → gone from the calendar;
  - a wrong secret → 401.

### Task 7.3: UI legacy routes redirected or deleted, ROLE_NAV, DEVELOPER landing

- **Branch:** `task/step7-legacy-routes`
- **Depends on:** nothing in 7.1 / 7.2 (UI-only; sequential for review order).
- **Scope (ui/ only + docs):**
  - `src/lib/legacy-routes.ts`: `LEGACY_PATHS`, `legacyRedirect(path, role)` (decision 9) +
    `legacy-routes.test.ts` (every path × every role).
  - `src/components/layout/legacy-redirect.tsx`: `LegacyRedirect({ path })` = `useAuth()` →
    `<Navigate to=… replace />`. It renders nothing while auth is loading (real mode
    `AuthGate` already covers it, but guard `status !== "authenticated"`).
  - The 11 legacy route files become `createFileRoute("/x")({ component: () => <LegacyRedirect
    path="/x" /> })`.
  - Delete `admin.settings.commissions.tsx`. Remove the commissions item from
    `admin.settings.tsx:14-18` (and the `Percent` import).
  - `src/lib/roles.ts`: decision 10 (nav items, the static badges, unused icons).
    `src/lib/auth-routing.ts`: DEVELOPER → `/`, plus its test.
  - Grep for any `Link` / `navigate` / `href` / notification-link target pointing at a legacy
    path (`notificationHref` in `lib/notification-display.ts` or similar, dashboards, empty
    states) and point it at the modern route.
  - i18n (both locales): delete the `placeholder.routes.{calendar, loguri, platforme, publicate,
    trimitere, venituri, fotografii, checklist, proprietati, organizatii, setari}` keys and the
    commissions placeholder keys. Also delete `admin.commissions`, and the `nav.*` /
    `navCaption.*` keys used only by removed items (`nav.photos`, `nav.checklist`,
    `nav.submitForApproval`, `nav.published`, `nav.systemLogs`, and their `navCaption`s), but only
    after grepping that nothing else uses them.
  - `src/routeTree.gen.ts` is regenerated by the build (commit it).
- **Tests:** `legacy-routes.test.ts`; `roles.test.ts` (no `ROLE_NAV` entry targets a legacy
  path, every entry has a `labelKey` that exists in `en.json` and `ro.json`); `auth-routing`
  test update.
- **Docs:** `ui/CLAUDE.md` §2 (role route lists, DEVELOPER landing), §3 (the "Legacy
  Romanian-named routes" table rewritten as a redirect map; `/admin/settings/commissions`
  removed; the "Do not delete them …" warning replaced by "legacy paths are redirects — see
  `src/lib/legacy-routes.ts`"), §7 `PagePlaceholder` usage note.
- **Acceptance criteria:**
  - `npm run lint`, `npm test`, `npm run build` pass.
  - No `PagePlaceholder` left in the 11 files.
  - `grep -rn "\"/\(fotografii\|checklist\|trimitere\|publicate\|loguri\|venituri\|calendar\|proprietati\|organizatii\|setari\|platforme\)\"" src`
    only hits `legacy-routes.ts`, its test and the route files.
- **Verification (PR body):** demo mode, switch through all 6 roles. Each sidebar item opens a
  real page. Each legacy URL typed in the address bar lands on the mapped page for that role
  (record the matrix). `/admin/settings/commissions` → 404 page. Real mode: the seed has no DEVELOPER, so
  invite one through `/org/users` (or rely on the `auth-routing` unit test) and confirm the
  landing on `/`.

### Task 7.4: UI agent / owner properties on the API, sandbox badge, mock-data cleanup

- **Branch:** `task/step7-properties-cleanup`
- **Depends on:** 7.1 (`GET /api/ota/adapter`), 7.3 (legacy routes gone, so mock imports can be
  removed).
- **Scope (ui/ only + docs):**
  - `src/lib/agent-properties.ts`: `buildAgentPropertyRows` (decision 11) + tests.
  - `routes/agent.properties.tsx`: decision 11. No `@/data/*` import. Remove `LAST_ACTIVITY` /
    `CHECKLIST_PROGRESS`, and the trailing "avoid unused import" hack (`:493`).
    `ChecklistProgress` row component. Skeleton / `QueryErrorState` / empty state. Real ids into
    `ContactOwnerDialog` and the edit link.
  - `routes/owner.properties.tsx`: decision 12, using a pure `ownerPropertyStats(bookings,
    propertyIds, year, month)` in `lib/booking-calendar.ts` (or a new `lib/owner-properties.ts`)
    + tests. No `@/data/*` import.
  - `src/types/ota.types.ts` `OtaAdapterInfo`. `services/ota.service.ts` `getAdapterInfo()` (mock
    branch: `{ mode: "sandbox", webhooksEnabled: false, platforms: all }`).
    `hooks/queries/use-ota.ts` `useOtaAdapterInfo()` (`staleTime` 5 min, key `["ota",
    "adapter"]`). `routes/manager.ota.tsx`: a "Sandbox" badge + tooltip (`manager.ota.sandbox`,
    `manager.ota.sandboxHint`) in the header when `mode === "sandbox"`. Nothing shows while
    loading or on error.
  - **Mock-data cleanup** (decision 13): remove the now-unreferenced exports of `src/data/*`
    (show the per-export grep in the PR body). Delete a whole data file only if nothing imports
    it. If the demo agent had no assigned listing, fix it in the mock store.
  - i18n (both locales): new keys for the agent page states if missing; the sandbox keys.
- **Tests:** `agent-properties.test.ts` (assigned filter, most recent listing per property, sort
  priority, owner name fallback, no listings → empty), owner stats helper tests,
  `ota.service.test.ts` (real: `GET /ota/adapter`) + `ota.service.mock.test.ts`, and existing
  tests kept green after the export removals.
- **Docs:** `ui/CLAUDE.md` §3 route notes (`/agent/properties`, `/owner/properties`,
  `/manager/ota` badge), §6 mock data table (what each data file still feeds), §8 hooks table.
  `api/CLAUDE.md` §13 table (ota.service row: `GET /api/ota/adapter`).
- **Acceptance criteria:**
  - `npm run lint`, `npm test`, `npm run build` pass.
  - `grep -rn "@/data/" src/routes src/components` only returns the demo-only imports listed in
    decision 13 (`demo-config-panel`, `organization-form-drawer`); `src/lib` / `src/hooks` keep
    `auth-context`, `user-avatar`, `use-user-avatar`.
  - Demo mode shows the agent properties, owner properties and OTA page with no network.
- **Verification (PR body):**
  - Real mode with the seed, `agent@demo.ro`: `/agent/properties` lists only properties with
    listings assigned to them, with the real owner names. "Contact owner" sends (201, the thread
    shows up on the owner's `/owner/messages`, no 404). Edit opens the real listing.
  - `owner@demo.ro`: `/owner/properties` statuses match `/anunturi`, occupancy / revenue match
    `/owner/calendar` for the current month.
  - `manager@demo.ro`: `/manager/ota` shows "Sandbox".
  - Demo mode: the same three pages render.

### Task 7.5: Final docs pass, progress ledger, end-to-end verification

- **Branch:** `task/step7-final-docs`
- **Depends on:** 7.1–7.4.
- **Scope (docs + small fixes only):**
  - `ui/CLAUDE.md`:
    - §1 "Current phase" → **Phase 2 live**: every screen except the listed placeholders reads
      the API with `VITE_USE_MOCKS=false`; mock mode = demo.
    - §12 rewritten: Phase 2 done (the full list), "Still mock / placeholder" = `/system/logs`,
      `/system/security`, `/system/access-control`, `/system/activity`, `/system/users`,
      `/system/settings`, `/admin/settings/`, the export button.
    - Phase 3 = what 7.1 / 7.2 delivered + remaining follow-ups. **Delete** the wrong
      "`app/routes/api/public/*`" bullet.
    - Refresh the "VERIFIED BY CLAUDE CODE" block date / summary (route count, legacy redirects).
  - `api/CLAUDE.md`:
    - §1 "Current phase" (all modules implemented; OTA via adapters, sandbox by default);
    - consistency read of §3 OTA / BOOKINGS, §8, §9, §11, §12, §13 after 7.1–7.4.
  - `README.md`:
    - "Status" block (`:275-285`): Phase 2 live, OTA sandbox + how to send a test webhook, and
      what is still a placeholder;
    - port / env table (`OTA_*`);
    - links to both CLAUDE.md files;
    - root `CLAUDE.md`: "The backend is currently a **minimal scaffold only**; no endpoints are
      implemented yet" is wrong. Fix that line (it loads in every session).
  - `.superpowers/sdd/progress.md`: replace the stale login-slice ledger with an accurate
    delivery ledger:
    - one section per step 1–7 with its plan path (`docs/plans/2026-11-29-step-N-*.md`), every
      task id → PR number → ✅ merged (from `git log --oneline main`: step 1 = #5–#9, step 2 =
      #10–#15, step 3 = #16–#22, step 4 = #23–#28, step 5 = #29–#34, step 6 = #35–#40, step 7 =
      this plan's PR + 7.1–7.5);
    - the original login slice (#4) marked done;
    - a "Known follow-ups" list (the out-of-scope items of this plan + R2 / R3 / R4 / R6).
- **End-to-end verification** (real API + Postgres + Redis + MinIO; `cd api && npm run db:up &&
  npm run prisma:seed && npm run start:dev` with `OTA_SANDBOX_WEBHOOK_SECRET` set; `cd ui &&
  VITE_USE_MOCKS=false npm run dev`; Chrome DevTools MCP if available). Record pass / fail per
  item in the PR body:
  1. Agent: edit a listing, upload photos, submit.
  2. PM: approve + publish. `/manager/ota` channels go PENDING → SYNCING → SYNCED live (socket),
     with the Sandbox badge.
  3. `npm run ota:webhook` booking for that listing → the owner's `/owner/calendar` and
     `/owner/reports` update without a reload. The cancel webhook removes it.
  4. `OTA_SANDBOX_FAIL_PLATFORMS=Airbnb` + resync → FAILED with the message.
  5. The overlap webhook → the channel's `lastError` is shown.
  6. The audit log (`/admin/audit-log`) shows the `ota.webhook.*` rows.
  7. Every legacy URL redirects per the 7.3 matrix. Each role's sidebar has no dead link.
  8. `/agent/properties` contact owner works.
  9. Demo mode (`VITE_USE_MOCKS` unset): click through every role's nav with the network tab
     showing no API calls.
  10. `cd api && npm run test:e2e` full run (re-run single flaky specs per the known flake) and
      `cd ui && npm test`, with counts recorded.

  Fix small defects in this PR. List larger ones as follow-ups in the PR notes and in
  `progress.md`.
- **Acceptance criteria:**
  - `npm run lint` / `npm test` / `npm run build` (ui) and `npm run lint:ci` / `npm test` /
    `npm run build` (api) pass.
  - No doc still says "Phase 2 in progress", "still simulates the push" or "minimal scaffold".
  - `progress.md` matches `git log`.
  - The verification checklist is in the PR body.
