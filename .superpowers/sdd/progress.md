# Delivery ledger — Phase 2 (real API) and the OTA sandbox

Every step was planned in `docs/plans/`, then delivered one task per branch and
PR into `main` (all merged unless marked otherwise). Source of truth:
`gh pr list --state merged` / `git log --oneline main`.

## Login slice (before the step plans)

- ✅ #4 `task/login-endpoint` — Phase 2 backend: auth, all domain modules, Docker stack
  (the original T1–T11 login-slice checklist, plus every Phase 2 module).

## Step 1 — real auth (`docs/plans/2026-11-29-step-1-real-auth.md`)

- ✅ #5 plan
- ✅ 1.1 → #6 — API `GET /api/auth/me` + CORS options test
- ✅ 1.2 → #7 — UI api-client refresh / terminate handling, token storage, real auth.service
- ✅ 1.3 → #8 — UI auth context from `/auth/me`, AuthGate, real-role login and logout
- ✅ 1.4 → #9 — real-auth verification, override fix, docs

## Step 2 — listing flow (`docs/plans/2026-11-29-step-2-listing-flow.md`)

- ✅ #10 plan
- ✅ 2.1 → #11 — API OTA publish queue at `LIVE`, enriched approvals queue, seed listings
- ✅ 2.2 → #12 — UI approvals + OTA services and hooks, listing service extensions
- ✅ 2.3 → #13 — UI approval queue, manager review with publish, listings table, owner preview
- ✅ 2.4 → #14 — UI listing editor on the API (load, save, server checklist, submit)
- ✅ 2.5 → #15 — UI OTA management on `/api/ota`, docs, e2e verification

## Step 3 — organizations, users, branding (`docs/plans/2026-11-29-step-3-org-users-branding.md`)

- ✅ #16 plan
- ✅ 3.1 → #17 — API user edit / resend-invite / restore, remove-count fix, listing names
- ✅ 3.2 → #18 — UI services, hooks and error helpers for orgs, users, branding, limits
- ✅ 3.3 → #19 — UI org users, add-user modal, admin users, user limits as a query
- ✅ 3.4 → #20 — UI org details, organizations admin, branding, pre-login branding by slug
- ✅ 3.5 → #21 — UI system sessions, add-property dialog, owner and agent dashboards
- ✅ 3.6 → #22 — UI publishing-manager and org-admin dashboards, docs, e2e verification

## Step 4 — realtime, notifications, audit (`docs/plans/2026-11-29-step-4-realtime-notifications-audit.md`)

- ✅ #23 plan
- ✅ 4.1 → #24 — API realtime session events and socket auth, realtime + password-reset e2e
- ✅ 4.2 → #25 — API notifications filters / bulk delete / link payload, audit actor + filters
- ✅ 4.3 → #26 — UI socket.io client, token-aware connection, realtime event handling
- ✅ 4.4 → #27 — UI notifications service + hooks, bell and `/notifications` on the API
- ✅ 4.5 → #28 — UI audit service + hooks, `/admin/audit-log`, `/system/audit`, docs

## Step 5 — bookings and messages (`docs/plans/2026-11-29-step-5-bookings-messages.md`)

- ✅ #29 plan
- ✅ 5.1 → #30 — API bookings module, booking status, reports on confirmed bookings
- ✅ 5.2 → #31 — API messages module, threads, realtime, demo threads seed, e2e
- ✅ 5.3 → #32 — UI booking and message types, services, hooks, mock stores, realtime handlers
- ✅ 5.4 → #33 — UI `/owner/calendar` and `/owner/reports` on bookings + reports
- ✅ 5.5 → #34 — UI owner messages, contact dialogs, unread badge, docs

## Step 6 — file uploads (`docs/plans/2026-11-29-step-6-file-uploads.md`)

- ✅ #35 plan
- ✅ 6.1 → #36 — API storage config, `STORAGE_NOT_CONFIGURED`, local MinIO
- ✅ 6.2 → #37 — API files authorization, commit verification, photo delete, document download
- ✅ 6.3 → #38 — UI files service, upload rules, hooks, error mapping
- ✅ 6.4 → #39 — UI listing editor photos and documents on the files API
- ✅ 6.5 → #40 — UI branding logo, login image, profile avatar; docs

## Step 7 — OTA adapters, webhooks, cleanup (`docs/plans/2026-11-29-step-7-ota-adapters-cleanup.md`)

- ✅ #41 plan
- ✅ 7.1 → #42 — API OTA adapter interface, registry, sandbox adapter
- ✅ 7.2 → #43 — API OTA webhook receiver, booking import, sandbox webhook script
- ✅ 7.3 → #44 — UI legacy Romanian routes as role-aware redirects, ROLE_NAV cleanup
- ✅ 7.4 → #45 — UI agent / owner properties on the API, OTA sandbox badge, mock-data cleanup
- 🔄 7.5 → PR `task/step7-final-docs` — final docs pass, this ledger, end-to-end verification
  (open, awaiting merge)

## Known follow-ups

From the step 7 plan (out of scope):

- Real partner connectors (Booking.com Connectivity, Airbnb API, VRBO / Expedia via a channel
  manager) behind `OtaChannelAdapter`; sandbox is the only adapter today.
- Encrypted per-channel credential storage (`connect` validates and discards `credentials`).
- Rate / availability (ARI) push; per-platform price overrides on the API (local UI state today).
- Guest messaging import; a staff booking management screen (service + hooks exist); report PDF
  export (the button only toasts).
- Placeholders in both modes: `/system/logs`, `/system/security`, `/system/access-control`,
  `/system/activity`, `/system/users`, `/system/settings`, `/admin/settings/` (General).

Risks carried forward:

- **R2** — overlapping OTA imports are rejected and flagged on the channel's `lastError`
  (reject-and-flag); an overbooking shows on `/manager/ota`, not on the calendar. Import-and-flag
  would need a schema flag.
- **R3** — no rate limiter in the app (no `@nestjs/throttler`): production must rate-limit
  `/api/ota/webhooks/*` at the edge.
- **R4** — DEVELOPER has no own page (lands on `/`; `/loguri` → `/`).
- **R6** — `OTA_ADAPTER` defaults to `sandbox` in production too (warning logged, badge shown);
  boot does not fail until a live adapter exists.

Other gaps:

- Uploads: no photo reorder / captions, thumbnails, orphan-object cleanup, private documents
  bucket, document delete, avatar removal; the organization drawer and the add-user modal take
  image URLs; SVG logos can carry scripts (`api/CLAUDE.md` §7).
- Listing editor / review: tagline, offer type, street number and postal code are not persisted
  (no API field); the editor's owner card shows "Unknown owner" in real mode; the manager review
  page still shows sample tagline / offer type / postal code / check-in and check-out times /
  "submitted … ago" / action history.
- OTA: an overbooking flag shares the channel's `lastError` with push failures — the UI tells
  them apart by state, but a push finishing after the flag was set (webhook during `SYNCING`) or
  any resync clears it although the conflict remains; a separate import-conflict field on the API
  would fix that.
- Shell: "v0.1 · Mockup demo" footer and "Demo" header badge also show in real mode.
- API: bookings list sorts ascending only (an `order=desc` parameter would help
  `/owner/reports`); no presence.
- Local Docker: the `ui` container's `node_modules` volume can miss newer dependencies
  (`socket.io-client`) until the container is restarted (its command runs `npm install`).
