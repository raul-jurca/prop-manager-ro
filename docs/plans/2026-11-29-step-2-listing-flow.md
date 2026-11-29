# Step 2 — Core listing flow on the real API + OTA publish queue

Date: 2026-11-29 · Status: planned · Owner: step-2 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

With `VITE_USE_MOCKS=false` the whole listing workflow runs against the NestJS API:

- **Agent** edits a listing (`/listings/$id/edit`), sees the server checklist
  (`GET /listings/:id/checklist`), saves via `PATCH /listings/:id`, submits via
  `POST /listings/:id/transition` (chained to `PENDING_APPROVAL`).
- **Publishing manager** sees the queue (`/aprobari` ← `GET /approvals/queue`), reviews
  (`/manager/listings/$id/review`) and approves / returns / suspends / publishes via
  `/api/approvals/*`, and manages OTA channels (`/manager/ota` ← `/api/ota/*`).
- **Agent listings table** (`/anunturi`) and **owner preview** (`/owner/listings/$id/preview`) read
  real listings/properties.
- **Backend:** reaching `LIVE` enqueues the real BullMQ `ota-sync` job per platform
  (`OtaModule` provides `OTA_PUBLISH_QUEUE`; `NoopOtaPublishQueue` is deleted), with unit + e2e tests.
- Every status change goes through the UI service layer (`listingsService` / `approvalsService`) and
  TanStack Query hooks — no route mutates `listing.status` any more.
- Mock (demo) mode keeps working exactly as before for every touched screen.

Out of scope (later steps): socket.io client / realtime push (we poll instead), files upload
(photos/documents presign → R2), notifications/audit UI, bookings/messages, dashboards and the other
mock-importing routes listed in gap (c) that are not named above.

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI): `cd ui && npm run lint && npm test && npm run build`;
  `cd api && npm run lint:ci && npm test` (plus `npm run build`). All must pass.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then `gh pr merge --squash --delete-branch` only when green. Never
  force-push `main`, never merge red, never commit secrets (`.env` files stay uncommitted).
- **Mock mode** (`VITE_USE_MOCKS` unset or `"true"`) must behave as before on every touched screen:
  mock service branches return/mutate `src/data/*` exactly like today's inline code did.
- Code style: existing conventions (double quotes, Prettier, NestJS module layout, `@/` imports in
  the UI, no `any`, no relative `../../` imports in the UI). **i18n:** every new user-visible string
  gets a key in **both** `ui/src/locales/en.json` and `ro.json`; never `t(key, "fallback")`.
- Components never call services directly — always through `src/hooks/queries/*` hooks. Query
  errors render inline (no toast); mutation errors toast (`ApiError.message` or `errors.generic`).
- Keep `ui/CLAUDE.md` / `api/CLAUDE.md` / `README.md` in sync with what the task changes.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis
  (`cd api && npm run db:up`); run the specs the task adds/touches locally. Known flake: a full
  e2e run can 401 intermittently (single-session policy) — re-run the single spec before treating
  it as a regression.

## Current state (verified on `main` @ 26a57ca)

### API (`api/`)

- `src/modules/approvals/approvals.module.ts:14-21` — provides
  `{ provide: OTA_PUBLISH_QUEUE, useClass: NoopOtaPublishQueue }` (TODO plan 13). Imports only
  `PrismaModule`, `ListingsModule`.
- `src/modules/approvals/ota-publish-queue.interface.ts` — `OTA_PUBLISH_QUEUE` symbol,
  `OtaPublishQueueInput { listingId, organizationId }` (**no platforms**), `OtaPublishQueue`,
  `NoopOtaPublishQueue`; spec `ota-publish-queue.interface.spec.ts`.
- `src/modules/approvals/approvals.service.ts:65-77` — `publish()` = state-machine transition to
  `LIVE`, then `otaPublishQueue.enqueuePublish({ listingId, organizationId })`. `approve`
  (`:25-35`) → `APPROVED`, `returnToAgent` (`:37-49`) → `RETURNED_TO_AGENT` (reason),
  `suspend` (`:51-63`) → `SUSPENDED` (reason). Spec `approvals.service.spec.ts:13-96` asserts the
  enqueue.
- `src/modules/approvals/approvals.controller.ts` — `@Roles(PUBLISHING_MANAGER)`; raw (no envelope)
  responses. `GET queue` returns **raw Prisma `Listing[]`** (`approvals.repository.ts:14-19`:
  `status in [READY_FOR_APPROVAL, PENDING_APPROVAL]`, `updated_at desc`) — camelCase
  `otaPlatforms`, `returnReason`, Date objects, i.e. **not** the `ListingResponse` shape every other
  listing endpoint returns. `POST :id/approve|return|suspend|publish` return `ListingResponse`
  (`HttpCode 200`); return body `{ reason ≥ 20 }`, suspend `{ reason ≥ 10 }` (DTOs in `dto/`).
- `src/modules/listings/state-machine/listing-state-machine.service.ts:36-131` — the single choke
  point for status changes (validity → role → reason → checklist on `READY_FOR_APPROVAL` (422
  `CHECKLIST_INCOMPLETE` with `items`) → `repo.applyTransition` → realtime
  `listing:status-changed` → notifications). Used by `ApprovalsService` **and** by the generic
  `POST /listings/:id/transition` (`listings.service.ts:106-118`), so an ORG_ADMIN can reach `LIVE`
  through the generic endpoint **without** any OTA enqueue today.
- `src/modules/listings/state-machine/valid-transitions.ts:7-17` — `IN_PROGRESS → READY_FOR_APPROVAL
  → PENDING_APPROVAL`; `RETURNED_TO_AGENT → IN_PROGRESS`; `DRAFT → IN_PROGRESS`;
  `PENDING_APPROVAL → APPROVED|RETURNED_TO_AGENT`; `APPROVED → LIVE|SUSPENDED|RETURNED_TO_AGENT`;
  `LIVE → SUSPENDED|ARCHIVED`; `SUSPENDED → APPROVED|ARCHIVED`. Agent steps require the assigned agent.
- `src/modules/listings/listings.module.ts` — imports `RealtimeModule`, `NotificationsModule`;
  exports `ListingStateMachineService`, `ChecklistEvaluator`.
- `src/modules/listings/listings.controller.ts` — `GET /listings` (owner-filtered for OWNER),
  `GET /listings/:id` → `ListingDetailResponse`, `POST`, `PATCH /:id` (AGENT/ORG_ADMIN;
  `UpdateListingDto` = title, description, ota_platforms, houseRules, defaultAvailability,
  checkinInfo, checkinDays, amenities[], pricing{minPrice, defaultPrice, cleaningFee, cityTax,
  weekendUplift?, currency?}, calendarBlocks[{startDate, endDate, reason?}]; no `status`; first write
  on a DRAFT derives `IN_PROGRESS`), `POST /:id/transition {status, reason?}`,
  `GET /:id/checklist` → `ChecklistItem[]` with ids `general, photos, amenities, pricing, rules,
  calendar, documents` (`checklist.evaluator.ts:70-78`). All raw (no envelope).
- `src/modules/listings/listing.mapper.ts` — `ListingResponse { id, property_id, title, status,
  assigned_agent_id, updated_at (ISO), ota_platforms, return_reason? }`; `ListingDetailResponse`
  adds `photos[{id,url,caption,position}]`, `documents[{id,kind,fileName,mimeType,sizeBytes}]`,
  `amenities: string[]`, `pricing | null`, `calendarBlocks[{id,startDate,endDate,reason}]`.
  `listings.repository.ts:6-13` `DETAIL_INCLUDE` has `property: { select: { owner_id } }` only — no
  agent name, no property name.
- `src/modules/ota/ota.module.ts` — `BullModule.forRootAsync` (REDIS_URL) + `registerQueue("ota-sync")`,
  `OtaService`, `OtaRepository`, `OtaSyncProcessor`; exports `OtaService` only.
- `src/modules/ota/ota.service.ts:65-74` — `enqueuePublish({ organizationId, listingId, platforms })`
  already exists: per platform `repo.upsertPending()` (tenant client) + `queue.add("sync", …,
  { attempts: 3, backoff exp 2000 })` with trigger `"publish"`. Nobody calls it.
- `src/modules/ota/ota.controller.ts` — `GET /ota/channels` → `{ data: OtaChannelGroup[] }`
  (`{ listingId, title, channels: OtaSync[] }`; `OtaSync` = `{ id, organization_id, listing_id,
  platform: "Booking"|"Airbnb"|"VRBO"|"Expedia", externalId, state: PENDING|SYNCING|SYNCED|FAILED,
  lastSyncAt, lastError, created_at, updated_at }`); `POST /ota/listings/:id/connect {platform,
  credentials: object}` → 201 `{ data: OtaSync }`; `POST /ota/listings/:id/resync {platform}` →
  200 `{ data }`; `DELETE /ota/listings/:id/:platform` → 204. All `PUBLISHING_MANAGER`.
- `src/modules/ota/ota-sync.processor.ts:18-46` — simulated push (PENDING → SYNCING → SYNCED, emits
  `ota:sync-state`). Stays simulated in this step (no real channel manager yet).
- `src/modules/users/users.controller.ts` — every endpoint `@Roles(ORG_ADMIN)`: a manager/agent/
  owner **cannot** resolve the assigned agent's name through `/users`.
- `src/modules/properties/properties.controller.ts:18-30` — `GET /properties`, `GET /properties/:id`
  open to every authenticated role (tenant-scoped).
- `prisma/seed.ts:105-137` — one property `seed-property-1` and one listing `seed-listing-1`
  (`DRAFT`, no content). Nothing reviewable/publishable exists in the seed.
- e2e: `test/approvals.e2e-spec.ts` overrides `ApprovalsService` with a mock (routing/guards only).
  No OTA e2e exists.

### UI (`ui/`)

- `src/services/listings.service.ts` — `getAll(orgId?)`, `getById(id)` (typed `Listing`, real API
  actually returns `ListingDetailResponse`), `create`, `update` (mock merges, real `PATCH`),
  `transitionStatus(id, status)` (`:69-74`; **no reason**; mock = `update(id, { status })`),
  `getChecklist(id)` (`:76-88`; mock returns a static 4-item list with wrong ids).
- `src/hooks/queries/use-listings.ts` — `listingKeys { all(orgId), detail(id), checklist(id) }`,
  `useListings`, `useListing`, `useListingChecklist`, `useCreateListing`, `useUpdateListing`,
  `useTransitionListingStatus` (invalidates `["listings"]` + detail).
- `src/types/listing.types.ts` — re-exports `Listing`, `ListingStatus` from `@/data/mockData`;
  `CreateListingDto`, `UpdateListingDto = Partial<CreateListingDto>`, `ChecklistItem`.
- `src/data/mockData.ts:64-73` — `Listing { id, property_id, title, status, assigned_agent_id,
  updated_at, ota_platforms: string[], return_reason? }`; seeded `listings` `:254-311`
  (list-1 LIVE, list-2 PENDING_APPROVAL, list-3 IN_PROGRESS, list-4 RETURNED_TO_AGENT, list-5
  READY_FOR_APPROVAL, list-6 ARCHIVED), `properties`, `users`.
- `src/lib/api-client.ts` — `apiClient.{get,post,put,patch,delete}`, `ApiError(status, message,
  { code?, body? })`, refresh-on-401 (step 1). No envelope unwrapping (callers unwrap `{ data }`).
- Tests: vitest, `src/test/memory-storage.ts` (`stubLocalStorage`, `jsonResponse`), real-mode
  pattern `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }))` + dynamic import + stubbed
  `fetch` (`src/services/auth.service.test.ts:1-25`); mock-mode pattern in
  `auth.service.mock.test.ts`.
- Routes (all import `@/data/mockData` directly):
  - `src/routes/aprobari.tsx:10,30-32,56-57` — queue = `listings.filter(PENDING|READY)`, property
    and agent looked up in mock arrays; PM-only gate `:21-28`.
  - `src/routes/anunturi.tsx:14,49-50` — table of all mock `listings` + property name; shows a
    `placeholder.mockup` badge `:31`.
  - `src/routes/manager.listings.$id.review.tsx:48,168-176` — listing/property/agent from mock
    arrays; `updateListingStatus()` `:236-241` **mutates `listing.status` in place**;
    `handleApprove/handleReturn/handleSuspend` `:243-271` (client-side ≥20 / ≥10 checks, toast,
    navigate to `/aprobari`). No publish action. Photos are picsum placeholders `:222-225`;
    manager checklist/doc verification/notes are local UI state only.
  - `src/routes/listings.$id.edit.tsx` (2065 lines) — `:56` mock import; `:280-300` listing,
    property, owner from mock arrays, `currentStatus` local state, `FormState` from
    `initialState()` `:204-278` (hard-coded demo calendar periods + documents); `sections`
    `:302-403` computed locally (7 keys); "Save now" `:755` only toasts; submit `onConfirm`
    `:1176-1183` sets `listing.status = "PENDING_APPROVAL"` in a `setTimeout`. Photo upload
    `:409-423` inserts picsum URLs. `REQUIRED_DOCS` `:184-202` (key `poze-pro`; API kind is
    `poze_pro`). Many form fields (tagline, street, offer type, deposit, …) have no API column.
  - `src/routes/manager.ota.tsx:40,63-94,96-200` — hard-coded `INITIAL_ROWS`
    (lowercase platforms `airbnb|booking|vrbo|expedia`, states `on|off|error|syncing`), toggles /
    retry / "sync all" are `setTimeout` simulations; per-platform price overrides are local state.
  - `src/routes/owner.listings.$id.preview.tsx:30,94-102` — listing/property/agent from mock
    arrays; OWNER-only gate `:104-117`.
- No `approvals.service.ts`, `ota.service.ts`, `use-approvals.ts`, `use-ota.ts`; no
  `socket.io-client` dependency.

## Design decisions

1. **OTA enqueue lives at the state-machine choke point.** Whatever path reaches `LIVE`
   (`POST /approvals/:id/publish` or the generic `POST /listings/:id/transition` used by ORG_ADMIN),
   the push is queued. Concretely:
   - Move the contract to `api/src/modules/ota/ota-publish-queue.ts`: `OTA_PUBLISH_QUEUE` symbol,
     `OtaPublishQueueInput { listingId; organizationId; platforms: OtaPlatform[] }`,
     `OtaPublishQueue { enqueuePublish(input): Promise<void> }`, and
     `@Injectable() BullOtaPublishQueue implements OtaPublishQueue` delegating to
     `OtaService.enqueuePublish` (no-op when `platforms` is empty).
   - `OtaModule` adds `{ provide: OTA_PUBLISH_QUEUE, useClass: BullOtaPublishQueue }` and exports
     `OTA_PUBLISH_QUEUE` (next to `OtaService`). No module cycle: `OtaModule` imports only Bull +
     `RealtimeModule`.
   - `ListingsModule` imports `OtaModule`; `ListingStateMachineService` injects
     `@Inject(OTA_PUBLISH_QUEUE)` and, **after** `applyTransition` succeeded and only when
     `toStatus === LIVE`, calls `enqueuePublish({ listingId, organizationId:
     listing.organization_id, platforms: updated.otaPlatforms })`. An enqueue failure (e.g. Redis
     down) is caught and logged with Nest `Logger` — the transition is already committed and the
     `OtaSync` rows created by `upsertPending` stay `PENDING`, so the manager can resync from
     `/manager/ota`; the request still returns 200.
   - `ApprovalsService` drops its queue dependency (`publish` = transition only);
     `approvals.module.ts` drops the provider; delete `approvals/ota-publish-queue.interface.ts`
     and its spec. **Approve does not push** — `APPROVED` is a review decision, `APPROVED → LIVE`
     (publish) is the push, matching `OtaService.enqueuePublish`'s doc comment and api/CLAUDE.md
     §3 ("`APPROVED → LIVE` (queues OTA push job)").
   - The processor stays a simulated push (Phase 2 has no channel-manager provider).
2. **Approvals queue returns the standard listing shape plus display fields.**
   `GET /approvals/queue` → `ApprovalQueueItem[]` = `ListingResponse & { agent_name: string;
   property: { id; name; city; thumbnail_url } }` (repository `include`s `assignedAgent
   { firstName, lastName }` and `property { id, name, city, thumbnailUrl }`; mapper in
   `approvals/approval-queue.mapper.ts`). `ListingDetailResponse` gains
   `assigned_agent_name: string` (DETAIL_INCLUDE adds `assignedAgent: { select: { firstName,
   lastName } }`). Reason: managers/agents/owners cannot call `/users` (ORG_ADMIN only) and the UI
   shows the agent name on the queue, review and preview screens.
3. **Seed data for manual verification** (`prisma/seed.ts`, idempotent upserts):
   `seed-listing-ready` (IN_PROGRESS, complete content: 200+ char description, 10 photos,
   3 amenities, pricing, house rules > 20, availability + check-in days + info ≥ 20, the 5 required
   documents — `r2Key`/`url` placeholder strings), `seed-listing-pending` (PENDING_APPROVAL,
   complete), `seed-listing-approved` (APPROVED, complete, `otaPlatforms: [Booking, Airbnb]`).
   All assigned to `agent@demo.ro`, on `seed-property-1`.
4. **UI types.** `src/types/listing.types.ts` keeps `Listing`/`ListingStatus` and adds
   `ListingDetail extends Listing` (photos, documents, amenities, pricing, calendarBlocks,
   `assigned_agent_name?`), `ApprovalQueueItem extends Listing` (`agent_name`, `property`),
   `TransitionListingInput { status; reason? }`. New `src/types/ota.types.ts`:
   `OtaPlatform = "Booking"|"Airbnb"|"VRBO"|"Expedia"`, `OtaSyncState`, `OtaChannel` (the API
   `OtaSync` row), `OtaChannelGroup`. UI-only presentation mapping (lowercase keys, `on/off/error/
   syncing`) lives in the route, derived from `OtaChannel.state`.
5. **Services own every status change** (mock and real), hooks own cache invalidation:
   - `listingsService.transitionStatus(id, status, reason?)` — real `POST /listings/:id/transition
     { status, reason }`; mock keeps today's behaviour and also writes `return_reason` when given.
   - `listingsService.submitForApproval(id)` — real: reads current status and walks the legal agent
     path to `PENDING_APPROVAL` (`DRAFT|RETURNED_TO_AGENT → IN_PROGRESS → READY_FOR_APPROVAL →
     PENDING_APPROVAL`, skipping steps already done) via `transitionStatus`; a 422
     `CHECKLIST_INCOMPLETE` surfaces as `ApiError` (`body.items`). Mock: set `PENDING_APPROVAL`
     (today's behaviour).
   - `listingsService.getById` returns `ListingDetail`; mock returns the mock listing with empty
     detail arrays / `pricing: null`.
   - `listingsService.getChecklist` mock returns the 7 canonical ids (all `done: false` except
     `general` when the mock title is non-empty) — only used in real mode by the editor (decision 7).
   - New `approvalsService` (`src/services/approvals.service.ts`): `getQueue()`, `approve(id)`,
     `returnToAgent(id, reason)`, `suspend(id, reason)`, `publish(id)`. Real → `/approvals/*`.
     Mock → filter `listings` by `READY|PENDING` and enrich with mock property/agent; actions call
     `listingsService.transitionStatus` (single mock mutation path).
   - New `otaService` (`src/services/ota.service.ts`): `getChannels()` (unwraps `{ data }`),
     `connect(listingId, platform, credentials)`, `resync(listingId, platform)`,
     `disconnect(listingId, platform)`. Mock → in-memory store seeded in new
     `src/data/mock-ota.ts` (today's `INITIAL_ROWS` converted to `OtaChannelGroup`s); connect/resync
     set `SYNCED` after `delay`, disconnect removes the row.
   - Hooks: `src/hooks/queries/use-approvals.ts` (`approvalKeys.queue`, `useApprovalQueue`,
     `useApproveListing`, `useReturnListing`, `useSuspendListing`, `usePublishListing`; each
     mutation invalidates `["approvals"]`, `["listings"]`, `["ota"]` for publish) and
     `src/hooks/queries/use-ota.ts` (`otaKeys.channels`, `useOtaChannels` with
     `refetchInterval: 3000` while any channel is `PENDING|SYNCING`, else `false`;
     `useConnectOta`, `useResyncOta`, `useDisconnectOta` invalidating `["ota"]`). Add
     `useSubmitListingForApproval` to `use-listings.ts`; `useTransitionListingStatus` accepts
     `reason?`.
6. **No realtime client in this step.** Freshness comes from query invalidation after mutations and
   the OTA polling above. socket.io-client is a later step.
7. **Editor (`listings.$id.edit.tsx`) — what is real in real mode:**
   - Load: `useListing(id)` (detail) + `useProperty(listing.property_id)`; `initialState` is built
     from the detail (title, description, amenities, pricing, houseRules, defaultAvailability,
     checkinInfo, checkinDays, calendarBlocks; photos/documents from `detail.photos` /
     `detail.documents`, mapping API kind `poze_pro` ↔ UI key `poze-pro`). Mock mode keeps today's
     demo `initialState` (including demo calendar periods/documents).
   - Save ("Save now"): `useUpdateListing` with only the API-backed fields (mapper
     `toUpdateListingDto(state)` in `src/lib/listing-form.ts`, unit-tested). UI-only fields
     (tagline, street, offer type, deposit, pet fee, check-in/out hours, …) stay local and are not
     sent (no columns; documented).
   - Checklist & submit gate: real mode uses `useListingChecklist(id)` (server truth, invalidated
     after save) mapped onto the 7 local section keys; mock mode keeps the local `sections`
     computation. `canSubmit` stays "every section done" (= `overallProgress === 100`). Submit =
     save first, then `useSubmitListingForApproval`; on 422 show the failing items in a toast.
     `currentStatus` comes from the query data, not local state.
   - Photo/document **upload** stays the local demo behaviour in both modes (files/R2 is a later
     step); in real mode the upload buttons are disabled with a `agent.editor.uploadComingSoon`
     tooltip and the tabs show the server photos/documents. Seed listings (decision 3) make the
     submit flow verifiable end to end.
8. **Review page** — `useListing(id)` + `useProperty(listing.property_id)`; agent name from
   `assigned_agent_name` (mock: mock user lookup in the service). Actions through
   `use-approvals` hooks; client-side reason length checks stay; buttons enabled by status
   (approve: `PENDING_APPROVAL` or `SUSPENDED`; return: `PENDING_APPROVAL|APPROVED`; suspend:
   `APPROVED|LIVE`; new **Publish** button: `APPROVED`), disabled while pending; navigate to
   `/aprobari` on success. Photos: `detail.photos` when present, else today's placeholders. Manager
   verification checkboxes / notes remain local UI state (no API).
9. **OTA page** — rows = listings in `APPROVED|LIVE|SUSPENDED` (`useListings`) merged with
   `useOtaChannels()`; cell state: no channel → `off`, `PENDING|SYNCING` → `syncing`, `SYNCED` → `on`,
   `FAILED` → `error` (tooltip `lastError`). Toggle on → `connect(listingId, platform, {})` (empty
   credentials object — real credentials capture is a later step), toggle off → `disconnect`,
   retry → `resync`, "Sync all" → `resync` for every connected channel. "Last sync" = newest
   `lastSyncAt`. Price overrides stay local UI state (no API) — unchanged.

## Tasks (strictly sequential)

### Task 2.1 — API: real OTA publish queue at the LIVE transition, enriched approvals queue, seed

- **Branch:** `task/step2-ota-publish-queue`
- **Depends on:** nothing in this step (step 1 merged).
- **Scope (api/ only + docs):**
  - `src/modules/ota/ota-publish-queue.ts` (new) — token, input (with `platforms`), interface,
    `BullOtaPublishQueue` (decision 1). `ota.module.ts` — provide + export `OTA_PUBLISH_QUEUE`.
  - `src/modules/listings/listings.module.ts` — import `OtaModule`.
  - `src/modules/listings/state-machine/listing-state-machine.service.ts` — inject the queue; enqueue
    after a successful transition to `LIVE`; catch + `Logger.error` on enqueue failure.
  - `src/modules/approvals/approvals.service.ts` / `approvals.module.ts` — remove the queue
    dependency/provider; delete `approvals/ota-publish-queue.interface.ts` + its spec.
  - `src/modules/approvals/approvals.repository.ts` + new `approval-queue.mapper.ts` — queue rows
    with `agent_name` + `property { id, name, city, thumbnail_url }` (decision 2); controller return
    type `ApprovalQueueItem[]`.
  - `src/modules/listings/listings.repository.ts` (`DETAIL_INCLUDE` + `ListingDetailRow`) and
    `listing.mapper.ts` — `assigned_agent_name` on `ListingDetailResponse` (`"First Last"`, trimmed).
  - `prisma/seed.ts` — decision 3 seed listings (idempotent; re-running the seed must not fail).
  - Tests: `ota-publish-queue.spec.ts` (delegates with platforms; empty platforms ⇒ no call);
    `listing-state-machine.service.spec.ts` (LIVE ⇒ `enqueuePublish` called once with
    `{ listingId, organizationId, platforms }` **after** `applyTransition`; non-LIVE targets ⇒ not
    called; enqueue rejection ⇒ transition still resolves); update `approvals.service.spec.ts`
    (no queue; publish = transition only); `approval-queue.mapper` / repository spec for the new
    shape; `listing.mapper.spec.ts` for `assigned_agent_name`; `ota.module` wiring test that
    `OTA_PUBLISH_QUEUE` resolves to `BullOtaPublishQueue` (compile a testing module with
    `OtaService` overridden, or assert the provider metadata).
  - e2e `test/ota-publish.e2e-spec.ts` (new; Postgres + Redis): own org + PUBLISHING_MANAGER +
    AGENT + property + listing in `APPROVED` with `otaPlatforms: [Booking, Airbnb]` (create the rows
    directly with Prisma); `POST /api/approvals/:id/publish` ⇒ 200, `status: "LIVE"`; two `OtaSync`
    rows exist for the listing; poll (≤ 10 s) until both are `SYNCED` (in-process worker);
    `GET /api/ota/channels` ⇒ the listing group with both platforms. Also
    `GET /api/approvals/queue` returns a `PENDING_APPROVAL` listing with `agent_name` and
    `property.name`, `ota_platforms` (snake_case) and ISO `updated_at`. Clean up in `afterAll`.
  - Docs: `api/CLAUDE.md` — approvals section (queue response shape; publish enqueue now happens in
    the state machine on any transition to LIVE), OTA section (`OTA_PUBLISH_QUEUE` provided by
    `OtaModule`, Noop removed), listings detail shape (`assigned_agent_name`), seed listings.
- **Acceptance criteria:**
  - `grep -r NoopOtaPublishQueue api/src` is empty; app boots (`npm run start:dev` with Redis up)
    and `POST /api/approvals/seed-listing-approved/publish` as `manager@demo.ro` creates
    `OtaSync` rows that reach `SYNCED`.
  - Generic `POST /api/listings/:id/transition { status: "LIVE" }` as ORG_ADMIN also enqueues
    (unit-tested via the state machine).
  - `npm run lint:ci`, `npm test`, `npm run build` pass; `npm run test:e2e -- ota-publish approvals
    listings` pass locally.

### Task 2.2 — UI: types, approvals + OTA services and query hooks, listing service extensions

- **Branch:** `task/step2-ui-services`
- **Depends on:** 2.1 (queue/detail response shapes).
- **Scope (ui/ only, no route changes):**
  - `src/types/listing.types.ts` — `ListingDetail`, `ApprovalQueueItem`, pricing/photo/document/
    calendar-block sub-types, `TransitionListingInput` (decision 4). `src/types/ota.types.ts` (new).
  - `src/services/listings.service.ts` — `getById(): Promise<ListingDetail>` (mock adds empty
    detail fields + `assigned_agent_name` from mock users), `transitionStatus(id, status, reason?)`,
    `submitForApproval(id)`, canonical 7-id mock `getChecklist` (decision 5).
  - `src/services/approvals.service.ts` (new), `src/services/ota.service.ts` (new),
    `src/data/mock-ota.ts` (new; seeded from today's `manager.ota.tsx` `INITIAL_ROWS`, mapped to API
    platform names/states: on→SYNCED, error→FAILED with a `lastError`, off→no row).
  - `src/hooks/queries/use-approvals.ts`, `src/hooks/queries/use-ota.ts` (new);
    `use-listings.ts` — `useSubmitListingForApproval`, `reason` on `useTransitionListingStatus`,
    detail typing.
  - Tests (vitest, node env, `fetch` stubbed): `approvals.service.test.ts` (real: each method hits
    the right URL/method/body; mock: queue filter + approve mutates the mock listing),
    `ota.service.test.ts` (real: unwraps `{ data }`, DELETE path uses platform; mock: connect/
    disconnect update the store), `listings.service.test.ts` (real `submitForApproval`: from
    `IN_PROGRESS` posts READY then PENDING; from `RETURNED_TO_AGENT` posts IN_PROGRESS, READY,
    PENDING; from `READY_FOR_APPROVAL` only PENDING; a 422 rejects with `ApiError` carrying
    `body.items`; `transitionStatus` sends `reason`). Pure helper for the OTA polling decision
    (`shouldPollOta(groups)`) exported from `use-ota.ts` or a small lib file and unit-tested.
  - Docs: `ui/CLAUDE.md` §6 services table, §8 query-hooks table, §6 mock-data table
    (`mock-ota.ts`).
- **Acceptance criteria:** no route file changes; `npm run lint`, `npm test`, `npm run build` pass;
  mock mode unchanged (services are additive).

### Task 2.3 — UI: approval queue, manager review, agent listings table and owner preview on hooks

- **Branch:** `task/step2-ui-approvals-screens`
- **Depends on:** 2.2.
- **Scope:**
  - `src/routes/aprobari.tsx` — `useApprovalQueue()`; loading skeleton, inline error with retry,
    empty state; thumbnail/city/agent from the item (`property`, `agent_name`); `updated_at`
    formatted with `date-fns` + current language (mock dates `YYYY-MM-DD` must still render).
  - `src/routes/manager.listings.$id.review.tsx` — decision 8: drop `@/data/mockData` imports and
    `updateListingStatus`/`rerender`; `useListing`, `useProperty`; approve/return/suspend/publish via
    `use-approvals`; status-dependent enabling; mutation error toast; loading/not-found states.
    New i18n keys (both locales): publish button, publish toast, publishing state.
  - `src/routes/anunturi.tsx` — `useListings(organization?.id)` + `useProperties(organization?.id)`
    (property name lookup); loading/error states; remove the `placeholder.mockup` badge when
    `!USE_MOCKS`.
  - `src/routes/owner.listings.$id.preview.tsx` — `useListing`, `useProperty`; agent name from
    `assigned_agent_name`; photos from `detail.photos` when present (else today's placeholders);
    loading/not-found states.
  - Tests: extract any non-trivial pure logic added here (e.g. `reviewActions(status)` → which
    buttons are enabled) into `src/lib/listing-review.ts` with a vitest spec.
  - Docs: `ui/CLAUDE.md` §4 (manager transitions now go through `approvalsService`; remove the
    "Phase 1 caveat" for the review route; add publish), §3 notes if needed.
- **Acceptance criteria:**
  - Mock mode: `/aprobari` lists list-2 and list-5; approving list-2 from the review page shows the
    toast, returns to `/aprobari`, and list-2 is gone from the queue (cache invalidation, not a
    reload); return/suspend reason minimums still enforced.
  - Real mode (`VITE_USE_MOCKS=false`, API + seed from 2.1): `manager@demo.ro` sees
    `seed-listing-pending` in `/aprobari` with agent name and property; approve ⇒ `APPROVED`;
    publish ⇒ `LIVE` (OTA rows created, visible via `GET /api/ota/channels`); `owner@demo.ro`
    opens `/owner/listings/seed-listing-approved/preview`; `agent@demo.ro` sees the seed listings
    in `/anunturi`.
  - `grep -n "@/data/mockData" ` on the four routes returns nothing.
  - `npm run lint`, `npm test`, `npm run build` pass.

### Task 2.4 — UI: listing editor on the real API (load, save, server checklist, submit)

- **Branch:** `task/step2-ui-listing-editor`
- **Depends on:** 2.2 (2.3 merged before it, but no code dependency).
- **Scope:**
  - `src/lib/listing-form.ts` (new) — `formStateFromDetail(detail, property)` and
    `toUpdateListingDto(state)` (API-backed fields only; numeric strings → integers; calendar blocks
    → ISO dates; amenities → keys; documents kind mapping `poze_pro` ↔ `poze-pro`), plus
    `checklistToSections(items)` mapping server ids to the 7 section keys. Export `FormState` (and
    the types it needs) from here or a sibling `listing-form.types.ts` so the route and lib share it.
  - `src/routes/listings.$id.edit.tsx` — decision 7: drop `@/data/mockData` imports; `useListing`,
    `useProperty`; initialise form state once data arrives (mock: today's demo `initialState`);
    "Save now" → `useUpdateListing` (+ toast, invalidates detail + checklist); real-mode checklist
    from `useListingChecklist`; submit dialog `onConfirm` → save then `useSubmitListingForApproval`
    (phases confirm → loading → success; on error back to confirm + toast; 422 lists failing
    sections); `currentStatus` from query data; upload buttons disabled in real mode with tooltip.
    Keep the agent-only gate and `canSubmit = overallProgress === 100`.
  - i18n (both locales): `agent.editor.uploadComingSoon`, save error / checklist-incomplete toasts.
  - Tests: `src/lib/listing-form.test.ts` — round trip detail → form → DTO keeps API fields;
    UI-only fields absent from the DTO; empty price strings omitted or rejected consistently;
    `checklistToSections` marks a section done only when the server item is done.
  - Docs: `ui/CLAUDE.md` §4 (submit goes through `listingsService.submitForApproval`, the
    READY_FOR_APPROVAL step is now real, checklist source in real mode, upload still demo).
- **Acceptance criteria:**
  - Mock mode: the editor behaves as today (local checklist, demo photos/documents, submit sets
    `PENDING_APPROVAL` and the listing then appears in `/aprobari`).
  - Real mode: `agent@demo.ro` opens `/listings/seed-listing-ready/edit`, the form shows the seeded
    content, the checklist is 100 %, submit ⇒ listing `PENDING_APPROVAL` (visible to the manager in
    `/aprobari`); editing `seed-listing-1` and saving a description persists after reload and moves
    it `DRAFT → IN_PROGRESS`; its checklist stays incomplete and submit stays disabled.
  - `grep -n "@/data/mockData" src/routes/listings.\$id.edit.tsx` returns nothing.
  - `npm run lint`, `npm test`, `npm run build` pass.

### Task 2.5 — UI: OTA management on `/api/ota` + docs pass and end-to-end verification

- **Branch:** `task/step2-ui-ota`
- **Depends on:** 2.1–2.4.
- **Scope:**
  - `src/routes/manager.ota.tsx` — decision 9: drop `INITIAL_ROWS` and `@/data/mockData`; rows from
    `useListings` (APPROVED|LIVE|SUSPENDED) + `useOtaChannels`; toggle/confirm/retry/sync-all through
    `use-ota` mutations (cells show `syncing` while a mutation or a PENDING/SYNCING channel is in
    flight); error list from `FAILED` channels with `lastError`; last sync from `lastSyncAt`
    (`formatTimeAgo`); price overrides unchanged (local). Pure mapping helpers
    (`toCellState(channel?)`, `buildOtaRows(listings, groups)`) in `src/lib/ota-rows.ts` with vitest.
  - Docs: `ui/CLAUDE.md` (§4 LIVE now real via publish; §12 Phase 3 bullets updated; §3 notes),
    `README.md` (real-mode listing flow: Redis required for OTA, seed listings, how to verify),
    `api/CLAUDE.md` only if contracts changed.
  - End-to-end verification (real mode, `npm run db:up`, `cd api && npm run prisma:seed`, API on 7003, UI on 8080): agent submits `seed-listing-ready` → manager approves and
    publishes it → `/manager/ota` shows its Booking/Airbnb channels go syncing → on; toggle a third
    platform on/off; trigger retry. Note results in the PR description. Fix small defects found in
    2.1–2.4 code paths inside this PR (keep them listed in the PR body).
- **Acceptance criteria:**
  - Mock mode `/manager/ota` looks and behaves as before (same seeded rows/states via
    `mock-ota.ts`, toggles/retry still animate through `syncing`).
  - Real mode flow above works without page reloads (polling stops once nothing is
    PENDING/SYNCING).
  - `grep -rn "@/data/mockData" ui/src/routes/{aprobari,anunturi,manager.ota,manager.listings.\$id.review,owner.listings.\$id.preview,listings.\$id.edit}.tsx`
    returns nothing.
  - `npm run lint`, `npm test`, `npm run build` (ui) and `npm run lint:ci`, `npm test` (api) pass.
