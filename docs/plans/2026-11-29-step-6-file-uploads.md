# Step 6 — File uploads (R2 presigned URLs)

Date: 2026-11-29 · Status: planned · Owner: step-6 agent (tasks run strictly sequentially, one fresh agent per task)

## Goal

The `files` API module (presign-upload → browser `PUT` to object storage → commit) exists but no
screen uses it, and it is not safe to expose yet. This step hardens it, gives it a local dev
story, and wires every upload surface of the UI to it:

- **Storage infra**: `StorageService` works against Cloudflare R2 **and** any S3-compatible
  endpoint (local MinIO in `docker-compose.yml`), reports whether it is configured, and the files
  endpoints answer **503 `STORAGE_NOT_CONFIGURED`** (never a 500 / a broken presigned URL) when
  credentials are absent. CI keeps running without any storage.
- **Files API hardening**: explicit roles, per-entity authorization (the listing edit rules, branding
  admin, avatar self / admin), commit only accepts keys that belong to the caller's org **and** the
  committed entity, the object is verified (exists, MIME, size) before a DB row is written, a
  `branding-login-image` commit entity, avatars for users without an organization, private
  document download scoped to the listing's visibility, `DELETE` for listing photos, document
  `key` in the listing detail response, cache-safe (uuid) keys for logo / login image / avatar.
- **UI**: `src/services/files.service.ts` + `src/hooks/queries/use-files.ts` implementing the
  3-step flow with client-side validation that mirrors `api/CLAUDE.md` §7 (MIME + size), wired into
  `listings.$id.edit` (photos + documents, counts feed the checklist), private document download
  (editor + manager review), branding logo + login image in `OrgBrandingSection` (used by
  `/org/details` and `/admin/settings/branding`), and the avatar on `/settings/profile` (shown in
  the sidebar user menu too).

With `VITE_USE_MOCKS` unset / `"true"` (demo mode) every touched screen keeps working with no
network: uploads become local object-URL previews held in a module-level mock store.

Out of scope (later steps): photo reordering / captions editing UI, image resizing / thumbnails /
EXIF stripping, virus scanning, deleting a listing document (only replace), removing an avatar /
garbage-collecting orphaned objects (a nightly sweep job), a separate private bucket for documents
(see risk R1), multipart uploads > 20 MB, drag-and-drop reordering, upload progress bars (an
indeterminate spinner is enough).

## Rules every task must follow

- Branch off an up-to-date `main` (`git switch main && git pull && git switch -c <branch>`).
- `gh auth status` must show `raul-jurca` active (`gh auth switch -u raul-jurca` otherwise).
- Before opening the PR: run `/simplify`, then `/code-review medium`, fix the real findings.
- Local gates (same as CI, plus the UI tests and the API build): `cd ui && npm run lint && npm test
  && npm run build`; `cd api && npm run lint:ci && npm test && npm run build`. All must pass for
  the app(s) the task touches.
- PR into `main` using `.github/pull_request_template.md`; tick the affected app(s) and checks.
  `gh pr checks --watch`, then the main session merges (`gh pr merge --squash --delete-branch`)
  only when green. Never force-push `main`, never merge red, never commit secrets (`.env` files
  stay uncommitted; MinIO dev credentials live in `docker-compose.yml` / `.env.example` and are
  documented as dev-only).
- **Never run Prisma commands that can reset or drop a database** (`migrate reset`, `db push
  --force-reset`, `migrate dev` answering "yes" to a reset prompt). This step needs **no
  migration** (all columns exist: `ListingPhoto.r2Key/url`, `ListingDocument.r2Key`,
  `TenantBranding.logoUrl/loginImageUrl`, `User.avatarUrl`); if a task believes it needs one, stop
  and report instead.
- **Mock mode** must keep working on every touched screen (no network, no socket, no storage).
- **CI must not need storage.** API unit tests mock the S3 client / `StorageService`; the boot
  path must not fail when `R2_*` are empty (env validation keeps them optional).
- API conventions (`api/CLAUDE.md` §6, §9, §10, §12): `organization_id` from the JWT via
  `@OrganizationId()` (sysadmin passes `?organizationId=`), tenant client `this.prisma.tenant.*`
  in repositories only, no Prisma in services, class-validator DTOs (global pipe has `whitelist` +
  `forbidNonWhitelisted`), `@Roles(...)` on every route (see decision 4 for `@CheckAbilities`),
  `@Audit({ action, entity })` on every mutation, errors `{ statusCode, code, message }`, no `any`.
  The files endpoints keep their **raw** (non-enveloped) shapes — they are listed in §9
  "Endpoints that deviate from the envelope".
- UI conventions: double quotes, Prettier, `@/` imports, no `any`, no `../../`. **i18n:** every new
  user-visible string gets a key in **both** `ui/src/locales/en.json` and `ro.json`; never
  `t(key, "fallback")`. Components never call services directly — always through
  `src/hooks/queries/*`. Query errors render inline (`components/shared/query-error-state.tsx`);
  mutation errors toast (`lib/mutation-errors.ts` pattern: a specific key for known codes, else
  `errors.generic`).
- The browser `PUT` to storage is a **plain `fetch`** to the presigned URL with exactly the
  returned `headers` — never through `apiClient` (no `Authorization`, no `credentials`, no JSON
  `Content-Type`, no base URL).
- Keep `api/CLAUDE.md` (§3 FILES / LISTINGS, §7, §9, §10, §11, §12, §13), `ui/CLAUDE.md` (data
  layer, hooks, components) and `README.md` in sync with what the task changes.
- api e2e (`npm run test:e2e`) is **not** run in CI and needs Postgres + Redis (`npm run db:up`);
  run the specs the task adds / touches locally and list the result in the PR body. Known flake: a
  full e2e run can 401 intermittently (single-session policy) — re-run the single spec before
  treating it as a regression. Each e2e spec uses its own org subdomain / email suffix and cleans
  up after itself (pattern: `test/notifications.e2e-spec.ts:13-80`).
- UI tests: vitest, node env. Real-mode pattern = `vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS:
  false }))` + dynamic import + stubbed `fetch` (`src/services/notifications.service.test.ts`,
  helpers in `src/test/memory-storage.ts`: `stubLocalStorage`, `jsonResponse`); mock-mode pattern
  in `*.mock.test.ts`. `File` / `Blob` exist in Node 22; `URL.createObjectURL` does **not** — guard
  it and stub it in tests.

## Current state (verified on `main` @ 0197ec6)

### API (`api/`)

- **Storage** — `src/common/services/storage.service.ts:44-56` builds one `S3Client` with
  `endpoint: https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, `region: "auto"`, credentials from
  `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` (empty strings when unset — **no "configured"
  check**: with no credentials it still returns a presigned URL for `https://.r2.cloudflarestorage
  .com`, which fails in the browser). No endpoint override, no `forcePathStyle` (MinIO needs it),
  no `HeadObject` / `DeleteObject`. `buildKey` (`:66-82`): photo / document keys carry a uuid;
  **logo, login image and avatar keys are fixed** (`{org}/branding/logo.{ext}`,
  `{org}/branding/login.{ext}`, `{org}/avatars/{userId}.{ext}`) — a re-upload overwrites the live
  object immediately and the CDN / browser cache keeps serving the old one. `publicUrl` (`:85-87`)
  = `R2_PUBLIC_URL/key`. Presign TTL 300 s (`:8`). Spec: `storage.service.spec.ts`.
- **Env** — `.env.example:34-39` `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (empty),
  `R2_BUCKET_NAME=pms-assets`, `R2_PUBLIC_URL=https://cdn.staymanager.app`; header comment (`:7-9`)
  says uploads need real R2 credentials. `src/config/env.validation.ts` does **not** validate any
  `R2_*` (boot works without them — keep it that way). `api/CLAUDE.md` §11 lists all `R2_*` as
  "required".
- **Compose** — `docker-compose.yml`: `db` (7001), `redis` (7002), `api` (7003, `env_file`
  `api/.env` + `api/.env.docker`), `ui` (8080). No object storage service. `api/package.json`
  `db:up` = `docker compose -f ../docker-compose.yml up -d db redis`. `api/.env.docker` overrides
  `DATABASE_URL` / `REDIS_URL` with in-network hostnames.
- **Files module** — `src/modules/files/`:
  - `files.controller.ts:16-49`: `POST /files/presign-upload` (200), `POST
    /files/presign-download` (200), `POST /files/commit` (201, `@Audit({ action: "file.commit",
    entity: "File" })`). **No `@Roles` / `@CheckAbilities`** on any route (`RolesGuard` lets
    routes without metadata through — `common/guards/roles.guard.ts:17-18` — so every
    authenticated role, incl. `OWNER` / `DEVELOPER`, can call them). All three use
    `@OrganizationId()`, so a `SYSTEM_ADMINISTRATOR` without `?organizationId=` gets 400 — a
    sysadmin cannot upload their **own avatar** (no org).
  - `files.service.ts:24-42` `UPLOAD_RULES` = §7 verbatim (photo jpeg/png/webp 10 MB public;
    document pdf/jpeg/png 20 MB private; logo svg/png/webp 2 MB; login-image jpeg/png/webp 5 MB;
    avatar jpeg/png/webp 2 MB), `MIME_EXT` (`:44-50`), `MAX_PHOTOS_PER_LISTING = 50` (`:52`).
    `presignUpload` (`:86-160`) validates MIME / size / `listingId` / `documentKind` but **does not
    check the listing exists, is in the tenant, or that the caller may edit it**.
    `presignDownload` (`:162-180`) only checks `key.includes("/documents/")` and the org prefix —
    any org member (incl. an `OWNER` of another property) can download any document of the org;
    no DB lookup. `commit` (`:182-197`):
    - **never checks that `dto.key` belongs to the org or to the entity** — a caller can commit
      another org's key / an arbitrary string as a photo / logo / avatar URL;
    - never checks the object exists or that its real `Content-Type` / size match the rules;
    - `listing-photo` (`:199-224`): tenant `findListing`, count < 50 (count-then-insert, not
      atomic), `position` = `meta.position ?? 0` (client-controlled), duplicate commits of the same
      key create duplicate rows; no assigned-agent / locked-status check (`ListingsService.update`
      `listings.service.ts:64-90` enforces those for PATCH);
    - `listing-document` (`:226-260`): upsert by `(listing_id, kind)` from `meta`; the replaced
      object is orphaned;
    - `branding-logo` (`:262-275`): any role may change the org logo; `entityId` ignored;
    - **no `branding-login-image` entity** (`dto/commit.dto.ts:3-8`) although `presign-upload`
      accepts `kind: "login-image"`;
    - `avatar` (`:277-295`): self, `ORG_ADMIN` same org, sysadmin.
  - `files.repository.ts:24-111` — `findListing`, `countListingPhotos`, `createListingPhoto`,
    `upsertListingDocument`, `updateBrandingLogo`, `findUser`, `updateUserAvatar` (`User` is not
    tenant scoped).
  - Tests: `files.service.spec.ts` (unit), `test/files.e2e-spec.ts` (156 lines — controller-only
    module with mocked `StorageService` / `FilesRepository` and a fake `req.user`; no DB, no
    guards).
- **Listings** — `listing.mapper.ts:72-78` `ListingDocumentResponse { id, kind, fileName, mimeType,
  sizeBytes }` — **no key**, so the UI cannot call `presign-download`. `ListingPhotoResponse { id,
  url, caption, position }` (`:65-70`). No photo delete / document delete endpoint
  (`listings.controller.ts` routes: list, get, create, patch, transition, checklist). Checklist
  (`state-machine/checklist.evaluator.ts:49,67-68`): photos done at ≥ `REQUIRED_PHOTOS` (10),
  documents done when every `REQUIRED_DOC_KINDS` kind has a row. `GET /listings/:id` scopes
  `OWNER` to own properties (`listings.service.ts:40-46`). `AGENT_LOCKED_STATUSES`
  (`listings.service.ts:19-24`) = APPROVED, LIVE, SUSPENDED, ARCHIVED.
- **Branding** — `TenantBranding.logoUrl String?`, `loginImageUrl String` (required, default an
  Unsplash URL in `branding/branding.types.ts:47`); `PATCH /branding/:orgId` takes URLs
  (`dto/update-branding.dto.ts:18-27`, `@IsUrl`).
- **Users** — `users.mapper.ts:16,57` already returns `avatarUrl`; `GET /auth/me` returns it via
  `UsersMapper.toResponse` (`auth.service.ts:227-251`).
- **Seed** — `prisma/seed.ts:201-222` creates 10 photos per seeded listing with
  `r2Key: ${org}/photo/...` and URL `https://cdn.staymanager.app/demo/listings/...` (404s), and the
  required documents with `r2Key: ${org}/document/<listing>-<kind>.pdf` — **these keys do not match
  §7** (`/documents/` check rejects them) and no object exists. Nested `create` only runs for new
  listings (`update: {}`).

### UI (`ui/`)

- **No files service / hooks**: `src/services/` and `src/hooks/queries/` have nothing for files;
  `api/CLAUDE.md` §3 FILES notes "the frontend does not have a dedicated `files.service.ts`".
- **Listing editor** — `routes/listings.$id.edit.tsx` (2059 lines): `REQUIRED_PHOTOS = 10`
  (`:141`), `UPLOADS_ENABLED = USE_MOCKS` (`:152-153`) — **uploads are disabled in real mode** and
  wrapped in `UploadComingSoon` tooltips (`:744-782`, `:1909-1922`, component `:1953-1964`).
  State: `useState<FormState>` initialised from `demoFormState` (mock) or `formStateFromDetail`
  (real) (`:214-216`); `photoCount = state.photos.filter(Boolean).length` (`:219`) feeds the local
  sections (`:240-246`); documents section `:286-300`. Real mode: section statuses come from the
  server checklist (`useListingChecklist`, `:205`, `:308-323`) which "only moves on save". Mock
  uploads: `uploadPhoto(idx)` puts a picsum URL in the slot (`:396-402`), `removePhoto` nulls it
  (`:404-410`). Photos tab grid `:733-783`. `DocumentsTab` (`:1801-1950`): fake upload dialog
  (`confirmUpload` writes `{ fileName, uploadedAt }`, `:1818-1829`), download button toasts
  `agent.editor.documents.downloadMock` (`:1900`). The route is `AGENT`-only (`:162-172`).
- **`lib/listing-form.ts`** — `PHOTO_SLOTS` / `FormState.photos: (string | null)[]` (`:103`),
  `documents: Record<string, UploadedDocument | null>` (`:135`), `REQUIRED_DOCS`,
  `documentKeyFromKind` (`poze_pro` → `poze-pro`, `:226-228`), `formStateFromDetail` maps
  `detail.photos` sorted by position into slots and `detail.documents` into `{ fileName,
  uploadedAt: null }` (`:236-249`). `toUpdateListingDto` does **not** send photos / documents (they
  are not part of `PATCH /listings/:id`).
- **Manager review** — `routes/manager.listings.$id.review.tsx:256-262` shows `listing.photos`
  (picsum fallback), documents tab (`:614-660`) lists `REQUIRED_DOCS` with a fake file name
  (`${d.key}-document.pdf`, "May 12 2025") and a local "verified" toggle — never reads
  `listing.documents`, no download.
- **Branding** — `components/org/org-branding-section.tsx` (410 lines, used by `routes/org.details
  .tsx` and `routes/admin.settings.branding.tsx` — the latter is sysadmin-only and edits another
  org): `MAX_LOGO_MB = 2`, `MAX_IMAGE_MB = 5` (`:29-30`, size-only check, no MIME check); picking
  a file sets the draft to `URL.createObjectURL(file)` (`:86-105`) — in real mode the blob URL is
  then PATCHed and rejected / meaningless, so real mode starts in URL-entry mode (`useUrl =
  !USE_MOCKS`, `:79`, hint `admin.urlOnlyHint` `:205`). The draft re-syncs from the query on every
  `initial` change (`useEffect` `:82-85`) — an invalidation of `["branding"]` discards unsaved
  draft edits. Save = `useUpdateBranding` (`hooks/queries/use-branding.ts:33-44`, invalidates
  `["branding"]` + `["organizations"]`).
- **Profile** — `routes/settings.profile.tsx:96-133` `ProfileTab`: `Avatar` with only
  `AvatarFallback` (initials), "change photo" button toasts `settings.profileTab.photoPickerMock`.
  `components/ui/avatar.tsx` exports `AvatarImage`. `components/layout/sidebar-user-menu.tsx` and
  `components/layouts/system-admin-shell.tsx` render initials only. `User.avatarUrl?: string |
  null` exists (`data/mockData.ts:41`). `useAuth().refreshSession()` re-fetches `/auth/me`
  (`lib/auth-context.tsx:46,124-142`; demo mode: no-op).
- **api-client** — `lib/api-client.ts:52-63` `send` always sets JSON `Content-Type`, bearer token,
  `credentials: "include"` and prefixes `BASE_URL` — unusable for the storage `PUT`. `ApiError {
  status, code, body }` (`:21-35`).
- **i18n** — `admin.fileTooLarge`, `admin.urlOnlyHint`, `admin.uploadLogo`,
  `admin.uploadLoginImage`, `agent.editor.uploadComingSoon`, `agent.editor.documents.downloadMock`,
  `settings.profileTab.photoPickerMock` exist (`locales/en.json`).

## Design decisions

1. **Storage configuration and the local story.** `StorageService` reads:
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`
   (unchanged) plus three **optional** new vars:
   - `R2_ENDPOINT` — S3 endpoint the API itself talks to (`HeadObject`, `DeleteObject`). Default
     `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`.
   - `R2_PRESIGN_ENDPOINT` — endpoint used **only** to sign browser URLs (presigning needs no
     network). Default = `R2_ENDPOINT`. Needed when the API runs in the compose network
     (`http://minio:9000`) but the browser must reach `http://localhost:9000`.
   - `R2_FORCE_PATH_STYLE` — `"true"` for MinIO (default `false`).

   Two `S3Client`s (server ops / presign) built from those. `isConfigured()` = access key, secret,
   bucket and an endpoint (explicit or derived from a non-empty account id) are all present.
   Every files endpoint (and the photo delete's object cleanup) checks it first: not configured →
   **503 `{ code: "STORAGE_NOT_CONFIGURED", message }`** for presign / commit / download; object
   deletes are skipped with a warning log. Boot never fails on missing storage vars (CI and
   contributors without storage keep working); a one-line `Logger.warn` at startup says uploads
   are disabled.

   **Local dev = MinIO in `docker-compose.yml`:** service `minio` (pinned `RELEASE.*` tag, ports
   `7004:9000` API and `7005:9001` console — same 700x family as the other host ports),
   `MINIO_ROOT_USER=pms-dev` / `MINIO_ROOT_PASSWORD=pms-dev-secret` (dev-only, documented),
   `MINIO_API_CORS_ALLOW_ORIGIN=http://localhost:8080,http://demo.localhost:8080,http://localhost:5173`,
   volume `prop-manager-miniodata`; one-shot `minio-init` (`minio/mc`, pinned) that waits for
   MinIO, creates bucket `pms-assets` idempotently and applies `docker/minio/bucket-policy.json`:
   anonymous `s3:GetObject` on `pms-assets/*` **with an explicit Deny on
   `pms-assets/*/listings/*/documents/*`** (documents stay private locally). `db:up` becomes
   `up -d db redis minio minio-init`. `.env.example` gets a commented "local MinIO" block:
   `R2_ENDPOINT=http://localhost:7004`, `R2_FORCE_PATH_STYLE=true`, `R2_ACCESS_KEY_ID=pms-dev`,
   `R2_SECRET_ACCESS_KEY=pms-dev-secret`, `R2_BUCKET_NAME=pms-assets`,
   `R2_PUBLIC_URL=http://localhost:7004/pms-assets`. `api/.env.docker` adds
   `R2_ENDPOINT=http://minio:9000` + `R2_PRESIGN_ENDPOINT=http://localhost:7004` (no secrets).
   Production R2 needs a bucket CORS rule (PUT + GET from the UI origins, header
   `Content-Type`) — documented in `api/CLAUDE.md` §7, not automated.
2. **Keys.** Every key carries a uuid so an upload never overwrites a live object and caches stay
   correct: `{org}/listings/{listingId}/photos/{uuid}.{ext}` (unchanged),
   `{org}/listings/{listingId}/documents/{kind}/{uuid}.{ext}` (unchanged),
   `{org}/branding/logo-{uuid}.{ext}`, `{org}/branding/login-{uuid}.{ext}`,
   `{org|"_user"}/avatars/{userId}-{uuid}.{ext}` (`_user` for users without an organization, as §7
   already says). §7 table updated. A pure `parseKey(key)` in `files/file-keys.ts` (unit-tested)
   returns `{ orgSegment, kind, listingId?, documentKind?, userId? }` or `null`; commit and
   download use it instead of substring checks.
3. **Commit verifies, then writes.** `commit` (a) parses the key and requires `orgSegment ===
   organizationId` (or `"_user"` + self for an org-less avatar), the key's kind to match the
   entity (`listing-photo` ↔ photo key of **that** `entityId`; `listing-document` ↔ document key
   of that listing **and** `meta.kind`; `branding-logo` ↔ logo key, `branding-login-image` ↔
   login key, both with `entityId === organizationId`; `avatar` ↔ avatar key of `entityId`) —
   mismatch → 400 `VALIDATION_ERROR` (field `key`); (b) `HeadObject` — missing → 400 `{ code:
   "FILE_NOT_UPLOADED" }`; real `ContentType` not in the kind's MIME list or `ContentLength` >
   max → `DeleteObject` (best effort) + 400 `VALIDATION_ERROR`; (c) then writes the row.
   `listing-document` takes `fileName` / `mimeType` / `sizeBytes` from `meta` but the stored
   `mimeType` / `sizeBytes` are the **HeadObject** values. Commit is idempotent for photos: an
   existing `ListingPhoto` with the same `r2Key` is returned as-is (no duplicate row). Photo
   `position` is computed server-side (`max(position) + 1`, `meta.position` ignored); count check +
   insert run in one `$transaction` in the repository. After a document replace / logo / login
   image / avatar change, the previous object (if its key differs and parses as the same kind) is
   deleted best-effort **after** the DB write.
4. **Access.** All files routes get `@Roles(SYSTEM_ADMINISTRATOR, ORG_ADMIN, PUBLISHING_MANAGER,
   AGENT, OWNER)` (`DEVELOPER` excluded). Authorization is per kind / entity in the service
   (CASL has no `File` subject and the subject depends on the body, so no `@CheckAbilities` here —
   recorded in `api/CLAUDE.md` §6 as a deliberate exception):
   - **photo / document upload + commit, photo delete** — the listing must be in the tenant (404
     otherwise) and the caller must be allowed to edit it exactly like `PATCH /listings/:id`:
     `AGENT` assigned and status not in `AGENT_LOCKED_STATUSES`, `ORG_ADMIN`, sysadmin (with
     `?organizationId=`); anyone else 403. The rule moves to a shared pure helper
     `listings/listing-edit-policy.ts` (`assertCanEditListing(listing, user)`) used by
     `ListingsService.update` and `FilesService` (no behaviour change for PATCH).
     **Checked at presign time too** (no URL is handed out for a listing the caller cannot edit).
   - **logo / login-image** — `ORG_ADMIN` of the org or sysadmin with `?organizationId=`; else
     403.
   - **avatar** — self (any role, incl. sysadmin without org → `_user` prefix, the avatar routes
     accept a missing org for that case only), `ORG_ADMIN` for a same-org user, sysadmin for anyone.
   - **download** — `presign-download { key }` resolves the `ListingDocument` row by `r2Key` in the
     tenant (none → 404) and applies `GET /listings/:id` visibility (`OWNER` only for own
     properties → 404 otherwise); `DEVELOPER` 403. Before signing, `HeadObject` — missing → 404
     `{ code: "FILE_NOT_FOUND" }` (seeded rows have no object). Audit `file.download` (entity
     `ListingDocument`, id of the row).
5. **Wire shapes.** Unchanged for presign-upload / presign-download / commit (raw, §7).
   `CommitDto.entity` gains `"branding-login-image"`. `ListingDocumentResponse` gains `key:
   string` (the `r2Key`, needed for download) and `uploadedAt: string` (`updated_at` ISO).
   New `DELETE /api/listings/:id/photos/:photoId` → 204 (listings module, roles `AGENT`,
   `ORG_ADMIN`, `SYSTEM_ADMINISTRATOR`, `@CheckAbilities({ action: "update", subject: "Listing" })`,
   `@Audit({ action: "listing.photo_delete", entity: "ListingPhoto" })`, edit policy of decision 4,
   photo not on that listing → 404; the object is deleted best-effort after the row; remaining
   photos are **not** renumbered). New error codes: `STORAGE_NOT_CONFIGURED` (503),
   `FILE_NOT_UPLOADED` (400), `FILE_NOT_FOUND` (404) — added to §9's code list.
6. **Seed.** Seeded photo URLs become reachable placeholders (`https://picsum.photos/seed/<listing>-<n>/1200/800`)
   and seeded document keys follow §7 (`{org}/listings/{listing}/documents/{kind}/seed.pdf`), by
   an idempotent `updateMany` per listing after the upserts (existing dev DBs get fixed on
   re-seed). No objects are uploaded: downloading a seeded document returns `FILE_NOT_FOUND`,
   which the UI shows as a toast — documented.
7. **UI client validation** — `src/lib/upload-rules.ts` mirrors `UPLOAD_RULES` exactly (kinds
   `photo | document | logo | login-image | avatar`, MIME lists, max bytes, `MAX_LISTING_PHOTOS =
   50`), `validateUpload(kind, file)` → `{ ok: true } | { ok: false, reason: "type" | "size" |
   "empty", maxMb, accept }` and `acceptAttr(kind)` for `<input accept>`. A unit test asserts the
   table equals the §7 numbers (and a comment points at `files.service.ts:24-42` — change both
   together). Validation runs before any network call; failures toast `files.errors.type` /
   `files.errors.size` (with the allowed list / MB).
8. **UI files service** — `src/services/files.service.ts`:
   - `presignUpload(input, opts?)` → `POST /files/presign-upload` (`opts.organizationId` appends
     `?organizationId=` — used by the branding section so the sysadmin editor works; harmless for
     non-sysadmins, the tenant interceptor ignores it);
   - `putObject(presigned, file, signal?)` → plain `fetch(url, { method: "PUT", headers, body:
     file, signal })`, non-2xx / network error → `ApiError(0 | status, …, { code:
     "UPLOAD_FAILED" })`;
   - `commit(input, opts?)` → `POST /files/commit`;
   - `upload({ kind, file, listingId?, documentKind?, entity, entityId, meta?, organizationId?,
     signal? })` = validate → presign → put → commit, returns `{ key, url }`;
   - `presignDownload(key)` → `POST /files/presign-download`;
   - `deleteListingPhoto(listingId, photoId)` → `DELETE /listings/:id/photos/:photoId` (lives here
     — it is a file operation even though the route is under listings).
   **Mock branch**: same validation, `delay(300)`, returns `{ key: "mock/<kind>/<uuid>", url }`
   where `url = URL.createObjectURL(file)` when available (else a `data:` placeholder), stored in
   `src/data/mock-files.ts` (`mockFiles` map key → `{ url, fileName, mimeType, sizeBytes }`,
   `mockAvatars` map userId → url, `resetMockFiles()`); `presignDownload` returns the stored URL
   (or a sample PDF data URL for demo-seeded documents); `deleteListingPhoto` resolves.
9. **UI hooks** — `src/hooks/queries/use-files.ts`: `useUploadListingPhotos(listingId)` (sequential
   uploads of a `File[]` — sequential, not parallel, so the server-assigned positions follow the
   selection order; returns per-file results, invalidates `listingKeys.detail(id)` + `listingKeys.checklist(id)` once
   at the end, even after partial failure), `useUploadListingDocument(listingId)`,
   `useDeleteListingPhoto(listingId)`, `useDownloadDocument()` (presign then
   `window.open(url, "_blank", "noopener")`), `useUploadBrandingImage(orgId)` (kind `logo` |
   `login-image`; on success **patches** the `["branding", "org", orgId]` cache field with
   `setQueryData` and invalidates `["branding", "slug"]` + `["organizations"]` — not the org entry,
   see decision 10), `useUploadAvatar()` (on success `refreshSession()` and invalidate `["users"]`).
   Error → `fileErrorMessage(err, t)` in `lib/mutation-errors.ts`: `STORAGE_NOT_CONFIGURED` →
   `files.errors.storageNotConfigured`, `UPLOAD_FAILED` → `files.errors.uploadFailed`,
   `FILE_NOT_FOUND` → `files.errors.fileMissing`, `VALIDATION_ERROR` with field `sizeBytes` /
   `mimeType` → size / type keys, 403 → a new `files.errors.forbidden` key, else
   `errors.generic`.
10. **Editor + branding state.** Listing **photos and documents are server state in real mode**:
    the editor reads them from `listing.photos` / `listing.documents` (the `useListing` query,
    refetched after each upload / delete) instead of `FormState`; `FormState.photos/documents`
    stay for demo mode only. Counts → local sections; in real mode the server checklist is
    invalidated after each upload / delete, so the checklist moves immediately (update the
    "only moves on save" comment). Branding uploads **commit immediately** (the URL is persisted
    by the commit, like the avatar) and the section merges only that field into its draft; the
    draft-sync effect re-syncs only when `orgId` changes or after a successful save (a `syncKey`),
    so an upload never discards other unsaved edits. "Remove logo" stays a draft change saved with
    PATCH (`logoUrl: null`); the URL entry stays available as an alternative ("or paste a URL").

## Risks / open points

- **R1 — documents are "private" only by convention on R2.** R2 visibility is bucket-level: if
  `R2_PUBLIC_URL` is a public custom domain on the same bucket, a document is reachable by anyone
  who knows its uuid key. Mitigation for production (not automated here, written into
  `api/CLAUDE.md` §7): a Cloudflare WAF / transform rule blocking `/*/listings/*/documents/*` on
  the public domain, or a follow-up step with a separate private bucket. The local MinIO policy
  already denies anonymous reads of documents.
- **R2 — MinIO image availability.** Pin explicit `RELEASE.*` tags for `minio/minio` and
  `minio/mc` that the implementer verifies pull successfully (MinIO changed its community image
  distribution in 2025). If no maintained image pulls, fall back to another S3-compatible server
  that supports presigned PUT + CORS (document the choice in the PR) — the API code only depends
  on `R2_ENDPOINT` / `R2_FORCE_PATH_STYLE`.
- **R3 — CORS.** Browser PUT/GET to storage needs CORS on the storage side (MinIO env var
  locally, bucket CORS rule on R2). A missing rule shows up as `UPLOAD_FAILED` in the UI;
  verification must include a real browser upload, not only curl.
- **R4 — Size is checked after upload.** The presigned PUT does not bind `Content-Length`, so a
  client could upload a larger object; commit's `HeadObject` check rejects and deletes it.
  Uncommitted objects (abandoned uploads, rejected commits where delete failed) are orphans —
  accepted; a cleanup job is out of scope.
- **R5 — SSR.** `URL.createObjectURL`, `window.open` and `File` handling only run in event
  handlers (never during render) so TanStack Start SSR is unaffected.

## Tasks (strictly sequential)

### Task 6.1 — API: storage configuration, `STORAGE_NOT_CONFIGURED`, local MinIO in docker-compose

- **Branch:** `task/step6-storage-local`
- **Depends on:** nothing in this step (steps 1–5 merged).
- **Scope (api/ + root compose + docs):**
  - `src/common/services/storage.service.ts` — decision 1: optional `R2_ENDPOINT`,
    `R2_PRESIGN_ENDPOINT`, `R2_FORCE_PATH_STYLE`; two clients; `isConfigured()`;
    `assertConfigured()` throwing `ServiceUnavailableException({ code: "STORAGE_NOT_CONFIGURED",
    message })`; `headObject(key)` → `{ contentType, contentLength } | null` (404 / `NotFound` →
    null, other errors rethrown); `deleteObject(key)` (best effort: logs, never throws); startup
    `Logger.warn` when not configured. `buildKey` per decision 2 (uuid for logo / login / avatar,
    `_user` org segment when `organizationId` is null). New `src/modules/files/file-keys.ts`
    `parseKey(key)` (decision 2) + spec.
  - `src/modules/files/files.service.ts` — call `assertConfigured()` at the top of
    `presignUpload`, `presignDownload`, `commit` (no other behaviour change in this task).
  - `src/common/filters/http-exception.filter.ts` — confirm a 503 with a `code` passes through
    as `{ statusCode: 503, code, message }` (spec case if not already covered).
  - `docker-compose.yml` — `minio` + `minio-init` services, `prop-manager-miniodata` volume,
    header comment updated with the new ports (7004 S3 API, 7005 console) and the dev credentials;
    `docker/minio/bucket-policy.json` (public read except documents). `api/package.json` `db:up`
    also starts `minio minio-init`. `api/.env.docker` — `R2_ENDPOINT=http://minio:9000`,
    `R2_PRESIGN_ENDPOINT=http://localhost:7004`.
  - `api/.env.example` — header comment (`:7-9`) rewritten (uploads need either real R2
    credentials or the local MinIO block; without them the files endpoints answer 503), new vars,
    commented MinIO block (decision 1).
  - Tests: `storage.service.spec.ts` — endpoint default vs override, `forcePathStyle`, presign uses
    the presign endpoint (assert on the URL host with the real presigner and fake credentials —
    no network), `isConfigured` matrix (missing key / secret / bucket / endpoint+account),
    `headObject` null on `NotFound` (mock `client.send`), `deleteObject` swallows errors,
    `buildKey` new shapes; `file-keys.spec.ts` (every kind, `_user`, malformed / traversal keys
    like `org1/../org2/...` → null); `files.service.spec.ts` — 503 when not configured for all
    three methods.
  - Docs: `api/CLAUDE.md` §7 (key table with uuids, `_user`, CORS requirement for R2, R1 note),
    §11 (R2_* marked "required for uploads" instead of "required", new optional vars), §9 code list
    (`STORAGE_NOT_CONFIGURED`); `README.md` quick start: "File uploads locally" (`npm run db:up`
    starts MinIO, copy the MinIO block into `api/.env`, console at http://localhost:7005, what
    happens without storage).
- **Tests:** unit as above; no e2e needed (no endpoint contract change besides 503).
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass with **no** `R2_*`
  set; `docker compose config` validates; the API boots with empty `R2_*` and logs the warning;
  presign returns 503 `STORAGE_NOT_CONFIGURED` without storage.
- **Verification (record in the PR body):** `cd api && npm run db:up` → `minio-init` exits 0 and
  the bucket exists (`docker compose logs minio-init`); with the MinIO block in `api/.env` and
  `npm run start:dev`, log in as `agent@demo.ro` via curl, `POST /files/presign-upload` (photo on
  `seed-listing-1`) → `curl -X PUT -H "Content-Type: image/jpeg" --data-binary @x.jpg <url>` → 200;
  `curl <R2_PUBLIC_URL>/<key>` → 200 (public read); a document key → 403 anonymously; same
  presign with `R2_*` removed → 503 `STORAGE_NOT_CONFIGURED`.

### Task 6.2 — API: files authorization + commit verification, login image, avatars without org, document download, photo delete, document key in listing detail, seed fix, files e2e

- **Branch:** `task/step6-api-files`
- **Depends on:** 6.1 (`headObject`, `deleteObject`, `parseKey`, uuid keys).
- **Scope (api/ only + docs):**
  - `src/modules/listings/listing-edit-policy.ts` — `assertCanEditListing({ status,
    assigned_agent_id }, user)` extracted from `listings.service.ts:75-89` (same messages / codes);
    `ListingsService.update` uses it (existing specs stay green) + its own spec.
  - `src/modules/files/files.controller.ts` — `@Roles(...)` per decision 4 on all routes;
    avatar presign / commit work for an org-less sysadmin (read the org id from the tenant store
    without throwing for `kind: "avatar"` / `entity: "avatar"` only — e.g. an
    `@OptionalOrganizationId()` decorator returning `string | null`); `@Audit({ action:
    "file.download", entity: "ListingDocument" })` on presign-download (returns the row id via
    a non-enumerated field or the service returns `{ id, url, expiresAt }` and the controller
    strips `id` — pick whatever `AuditInterceptor.extractId` supports without changing the §7
    response; document the choice).
  - `src/modules/files/files.service.ts` — decisions 3 and 4: presign-time authorization (listing
    edit policy, branding admin, avatar self / admin), commit key ↔ entity validation via
    `parseKey`, `HeadObject` verification (+ delete on mismatch), photo idempotency, server-side
    position, `branding-login-image` commit, old-object cleanup, download scoping (`ListingDocument`
    by `r2Key`, OWNER visibility, `FILE_NOT_FOUND`). `dto/commit.dto.ts` — add
    `"branding-login-image"`.
  - `src/modules/files/files.repository.ts` — `findListingForEdit(id)` (`{ id, status,
    assigned_agent_id }`), `findPhotoByKey(listingId, key)`, `createListingPhotoAtEnd(input)`
    (`$transaction`: count < 50 else throw a typed error mapped to 400, `max(position)+1`, create),
    `upsertListingDocument` returns the previous `r2Key` too, `updateBrandingLogo` /
    `updateBrandingLoginImage` return the previous URL, `updateUserAvatar` returns the previous
    URL, `findDocumentByKey(key)` (tenant client, with `listing.property.owner_id`).
  - `src/modules/listings/` — `ListingDocumentResponse` + mapper: `key`, `uploadedAt` (decision 5);
    `DELETE /listings/:id/photos/:photoId` (controller + service + repository
    `deletePhoto(listingId, photoId)` via `deleteMany` on the tenant client, returns the `r2Key`);
    `ListingsModule` imports `FilesModule` for `StorageService`; specs (mapper, service: policy,
    404, object delete after row, storage not configured → row still deleted, object skip logged).
  - `prisma/seed.ts` — decision 6 (idempotent `updateMany`s; log what was fixed).
  - Tests: `files.service.spec.ts` rewritten around the new rules — presign 403 for an unassigned
    agent / locked listing / OWNER / PUBLISHING_MANAGER on photos, 404 foreign listing; logo by
    AGENT 403, by ORG_ADMIN ok; commit rejects a key of another org / another listing / wrong kind
    / document kind ≠ `meta.kind` (400 field `key`), missing object 400 `FILE_NOT_UPLOADED`, wrong
    real MIME / oversize → 400 + `deleteObject` called; duplicate photo commit → same row, no
    insert; 50-photo limit; login image commit updates `loginImageUrl`; replaced document / logo /
    avatar → previous object deleted, unchanged key → no delete; avatar for org-less sysadmin
    uses `_user`; download: unknown key 404, OWNER of another property 404, missing object 404
    `FILE_NOT_FOUND`, ok → signed URL. `files.controller.spec.ts` (roles / audit metadata),
    `file-keys.spec.ts` additions if needed, `listing-edit-policy.spec.ts`.
  - e2e: replace the controller-only `test/files.e2e-spec.ts` with a full-app spec (org
    `e2e-files` + `e2e-files-other`, users ORG_ADMIN, PM, two AGENTs, OWNER, sysadmin) that
    `overrideProvider(StorageService)` with an **in-memory fake** (presign returns
    `https://fake-storage/<key>`, a test helper "uploads" by putting `{ contentType, contentLength
    }` into the fake's map, `headObject` / `deleteObject` read / write it, `isConfigured` true):
    assigned agent presign → put (fake) → commit photo → appears in `GET /listings/:id` with the
    server position, checklist photos done after 10; unassigned agent / OWNER presign 403;
    commit of another org's key 400; commit without upload 400 `FILE_NOT_UPLOADED`; oversize fake
    object 400 and removed from the fake; document commit → `documents[].key` present →
    presign-download 200 for ORG_ADMIN / assigned agent / the owning OWNER, 404 for another OWNER
    and the other org; `file.commit` / `file.download` audit rows; logo by ORG_ADMIN → branding
    `logoUrl` updated, by AGENT 403; login image commit; sysadmin `?organizationId=` logo ok;
    sysadmin own avatar (no org) ok with a `_user/` key; `DELETE /listings/:id/photos/:photoId` 204
    then 404, locked listing 403 for the agent; a second app instance with `isConfigured` false →
    presign 503. Cleanup like the other specs.
  - Docs: `api/CLAUDE.md` §3 FILES (rewrite: roles, authorization matrix, commit verification,
    entities incl. `branding-login-image`, error codes, remove "frontend does not have a dedicated
    files.service" once 6.3 lands — mark "planned caller `src/services/files.service.ts`"), §3
    LISTINGS (`DELETE …/photos/:photoId`, `documents[].key/uploadedAt`), §6 (files exception to
    `@CheckAbilities`), §3 AUDIT action list (`file.download`, `listing.photo_delete`), §9 codes
    (`FILE_NOT_UPLOADED`, `FILE_NOT_FOUND`), §10 tree, §12 e2e list (files spec description),
    §13 row for `files.service.ts`.
- **Acceptance criteria:** `npm run lint:ci`, `npm test`, `npm run build` pass; `npm run test:e2e
  -- files listings branding audit` pass locally; `npm run prisma:seed` runs twice cleanly; no
  migration added; `PATCH /listings/:id` behaviour unchanged (listings specs green).
- **Verification (PR body):** with MinIO (6.1) and the API on the host, the curl flow of 6.1 now
  also commits (photo, document, logo, login image, avatar) and `presign-download` of the
  committed document returns a URL that downloads the file; an OWNER token on another owner's
  document → 404.

### Task 6.3 — UI: upload rules, files service, hooks, mock store, error mapping

- **Branch:** `task/step6-ui-files-service`
- **Depends on:** 6.2 (API contract in `api/CLAUDE.md` §3 / §7).
- **Scope (ui/ only + docs):**
  - `src/types/file.types.ts` — `UploadKind`, `CommitEntity` (incl. `"branding-login-image"`),
    `DocumentKind` (API enum values), `PresignUploadInput`, `PresignUploadResponse`,
    `CommitInput`, `CommitResponse { key; url }`, `PresignDownloadResponse`, `UploadInput`.
    `src/types/listing.types.ts` — `ListingDocument` gains `key: string; uploadedAt: string`.
  - `src/lib/upload-rules.ts` — decision 7 (+ `documentKindFromKey("poze-pro")` → `"poze_pro"`,
    the inverse of `listing-form.ts` `documentKeyFromKind`, if not already available).
  - `src/data/mock-files.ts` — decision 8 mock store.
  - `src/services/files.service.ts` — decision 8 (real + mock branches).
  - `src/hooks/queries/use-files.ts` — decision 9.
  - `src/lib/mutation-errors.ts` — `fileErrorMessage(err, t)` (decision 9).
  - `src/lib/user-avatar.ts` — `userAvatarUrl(user)` = `user.avatarUrl ?? (USE_MOCKS ?
    mockAvatarFor(user.id) : null)` (used by 6.5).
  - i18n (both locales): `files.errors.type` ("Unsupported file type. Allowed: {{types}}."),
    `files.errors.size` ("File is too large. Max {{size}} MB."), `files.errors.empty`,
    `files.errors.uploadFailed`, `files.errors.storageNotConfigured`, `files.errors.fileMissing`,
    `files.errors.forbidden`,
    `files.uploading`, `files.uploaded`.
  - Tests: `upload-rules.test.ts` (table equals §7 numbers, every kind's accept / reject by type /
    size / empty file), `files.service.test.ts` (real mode: presign body + `?organizationId=`,
    the PUT uses the presigned URL and headers **without** `Authorization` / `credentials`, non-2xx
    PUT → `UPLOAD_FAILED`, commit body per entity, `upload()` order presign → put → commit and stops
    on the first failure, client validation rejects before any `fetch`, presignDownload,
    deleteListingPhoto path + method, 503 surfaced as `ApiError` code `STORAGE_NOT_CONFIGURED`),
    `files.service.mock.test.ts` (object URL stubbed, mock store contents, `resetMockFiles`),
    `mutation-errors.test.ts` (`fileErrorMessage` matrix), `use-files.test.ts` for any pure helper
    exported from the hooks file (e.g. the sequential multi-upload reducer).
  - Docs: `ui/CLAUDE.md` §6 (mock data + services tables: `files.service.ts`, `mock-files.ts`), §8
    hooks + lib tables; `api/CLAUDE.md` §3 FILES "frontend caller" line + §13 row ("none — used
    by …").
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no route changed yet
  (pure addition); no `any`; `upload-rules.ts` numbers identical to `files.service.ts:24-42`.

### Task 6.4 — UI: listing editor photos + documents on the files API, document download (editor + manager review)

- **Branch:** `task/step6-ui-listing-files`
- **Depends on:** 6.3, 6.2.
- **Scope (ui/ + docs):**
  - `routes/listings.$id.edit.tsx`:
    - drop `UPLOADS_ENABLED` and the `UploadComingSoon` wrapper / component (and the
      `agent.editor.uploadComingSoon` key in both locales) — uploads work in both modes; keep
      everything disabled when the listing is `locked`.
    - **Photos (decision 10)**: real mode renders `listing.photos` sorted by `position` (thumbnails
      from `url`) followed by empty "add" slots up to `max(PHOTO_SLOTS, photos + 1)` (hidden at
      50); an "add photos" tile opens a hidden `<input type="file" multiple accept=
      acceptAttr("photo")>`; selected files are validated (`validateUpload`, remaining-slot cap)
      and uploaded with `useUploadListingPhotos` (spinner on the pending tiles, per-file error toast
      via `fileErrorMessage`, one success toast with the count); clicking a photo asks for
      confirmation (existing `clickToRemove` affordance → small confirm) and calls
      `useDeleteListingPhoto`. Demo mode: the same picker, the mock upload's object URL goes into
      the `FormState.photos` slot (the picsum `uploadPhoto` helper is removed), remove nulls the
      slot as today.
    - `photoCount` = real: `listing.photos.length`; demo: `state.photos.filter(Boolean).length` —
      local sections and the `n/10` hint use it; real mode invalidates the server checklist after
      uploads / deletes (done in the hooks), update the "only moves on save" comment (`:1099`).
    - **Documents**: `DocumentsTab` gets `documents` as `Record<docKey, { fileName; uploadedAt;
      key: string | null }>` built from `listing.documents` (real) or `FormState.documents`
      (demo); the upload dialog becomes a real picker (`accept=acceptAttr("document")`, shows the
      chosen file name + size, confirm uploads via `useUploadListingDocument` with
      `documentKind = documentKindFromKey(key)`, pending state on the confirm button, dialog closes
      on success, error toast stays in the dialog); the download button calls
      `useDownloadDocument().mutate(key)` (disabled while pending, `fileErrorMessage` on error —
      `FILE_NOT_FOUND` for seeded rows); demo mode opens the mock store URL.
    - `lib/listing-form.ts` — `formStateFromDetail` keeps mapping photos / documents (demo + any
      remaining consumers) and now carries `uploadedAt`; tests updated.
  - `routes/manager.listings.$id.review.tsx` — documents tab lists `listing.documents` (real file
    name, `uploadedAt` via `lib/format-date.ts`, size) for each `REQUIRED_DOCS` entry, "missing"
    badge when absent, a download button (`useDownloadDocument`); the local "verified" toggle stays
    as is. Demo mode keeps today's fake rows when `listing.documents` is empty.
  - i18n (both locales): `agent.editor.photos.addPhotos`, `agent.editor.photos.uploadingCount`,
    `agent.editor.photos.uploadedCount`, `agent.editor.photos.removeConfirm`,
    `agent.editor.photos.limitReached`, `agent.editor.documents.chooseFile`,
    `agent.editor.documents.selectedFile`, `manager.review.docMissing`,
    `manager.review.download`; remove `agent.editor.documents.downloadMock` and
    `agent.editor.uploadComingSoon`.
  - Tests: `listing-form.test.ts` updates; a pure helper for the photo grid (`photoSlots(photos,
    max)` → ordered urls + empty slot count, cap at 50) in `lib/listing-form.ts` with tests; a
    mock-mode test that `filesService.upload` for a photo returns an object URL that ends up in the
    mock store.
  - Docs: `ui/CLAUDE.md` §3 route notes (`/listings/$id/edit` uploads, `/manager/listings/$id/review`
    documents), §4 checklist note (photos / documents now persist on upload).
  - **Verification (PR body):** MinIO + seed + `npm run start:dev`; `cd ui && VITE_USE_MOCKS=false
    npm run dev`; `agent@demo.ro` on `seed-listing-1`: upload 10 photos (multi-select) → grid
    shows them, checklist "photos" turns done without saving, reload keeps them; remove one →
    9/10, checklist partial; a `.gif` and a > 10 MB file are refused client side with no network
    request; upload the 5 required documents → checklist "documents" done; download one → opens
    the file; replace one → new file name, old object gone from the MinIO console; a seeded
    listing's document download → "file missing" toast; `manager@demo.ro` review page lists the
    real documents and downloads them; with `R2_*` removed and the API restarted → upload shows the
    "storage not configured" toast. Demo mode: picking photos / documents works with no network.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no `UPLOADS_ENABLED` /
  `UploadComingSoon` left; verification list reported pass / fail.

### Task 6.5 — UI: branding logo + login image and profile avatar on the files API; step-6 docs pass and end-to-end verification

- **Branch:** `task/step6-ui-branding-avatar`
- **Depends on:** 6.3, 6.4.
- **Scope (ui/ + docs):**
  - `components/org/org-branding-section.tsx` — decision 10: logo / login-image pickers
    validate with `validateUpload("logo" | "login-image", file)` (replaces the size-only
    `MAX_LOGO_MB` / `MAX_IMAGE_MB` checks), `accept=acceptAttr(...)`, upload via
    `useUploadBrandingImage(orgId)` (passes `organizationId: orgId` so `/admin/settings/branding`
    works for the sysadmin), on success set only that draft field and toast; pending state on
    the buttons; real mode no longer starts in URL-only mode (`useUrl` default false in both modes;
    URL entry stays as an alternative); `admin.urlOnlyHint` replaced by the §7 accept / size help
    (`admin.uploadHelpLogo` / `uploadHelpLogin` already exist — fix "PNG, SVG" to "SVG, PNG,
    WebP" to match §7); the draft-sync effect re-syncs only on `orgId` change / successful save.
    Demo mode: mock upload → object URL in the draft (as today, through the service).
  - `routes/settings.profile.tsx` `ProfileTab` — avatar shows `AvatarImage src=userAvatarUrl
    (currentUser)` with the initials fallback; "change photo" opens a hidden file input (`accept=
    acceptAttr("avatar")`), validates, uploads with `useUploadAvatar()` (`entity: "avatar"`,
    `entityId: currentUser.id`), spinner overlay while pending, success toast, error via
    `fileErrorMessage`. Demo mode: stored in `mockAvatars`, the tab and the sidebar re-render
    (the hook bumps a tiny mock-avatar subscription or invalidates a `["mock-avatar"]` query —
    keep it minimal).
  - `components/layout/sidebar-user-menu.tsx` and `components/layouts/system-admin-shell.tsx` —
    `AvatarImage` from `userAvatarUrl(currentUser)` with the initials fallback.
  - i18n (both locales): `settings.profileTab.photoUpdated`, `admin.logoUploadedToast`,
    `admin.loginImageUploaded`, `admin.orPasteUrl`; remove `settings.profileTab.photoPickerMock`,
    `admin.urlOnlyHint` (and `admin.logoUploaded` if unused).
  - Tests: `tenant-branding.test.ts` / new pure helper tests for anything extracted (e.g. the
    draft merge `applyUploadedBrandingField(draft, field, url)`), `user-avatar.test.ts`.
  - **Docs pass for the whole step:** `ui/CLAUDE.md` (branding system §5: uploads commit
    immediately, URL entry alternative; data layer, hooks; settings/profile avatar), `api/CLAUDE.md`
    (§3 FILES final, §7, §9, §11, §12, §13), `README.md` (local file storage with MinIO, ports
    7004 / 7005, what works without storage, R2 production checklist: CORS rule, public domain,
    documents WAF rule — risk R1). Record remaining gaps in the PR notes (reordering, captions,
    thumbnails, orphan cleanup, private bucket, document delete, avatar removal).
  - **End-to-end verification against the real API + MinIO** (`cd api && npm run db:up && npm
    run prisma:seed && npm run start:dev` with the MinIO block in `api/.env`; `cd ui &&
    VITE_USE_MOCKS=false npm run dev`; Chrome DevTools MCP if available): (1) `admin@demo.ro`
    `/org/details` uploads an SVG logo and a JPG login image → previews update immediately, a
    reload keeps them, an unsaved color change made before the upload is still in the draft, the
    login screen of the `demo` tenant shows the new image; a > 2 MB PNG logo is refused without a
    request; (2) `sysadmin@demo.ro` `/admin/settings/branding` changes the demo org's logo (request
    carries `?organizationId=`); (3) `owner@demo.ro` `/settings/profile` uploads an avatar → the
    sidebar shows it, reload keeps it; sysadmin uploads their own avatar (`_user/` key); (4) the
    6.4 listing flow still works (photo upload + document download); (5) the network tab shows the
    PUT going to `localhost:7004` with no `Authorization` header; (6) API restarted without `R2_*`
    → each surface shows the "storage not configured" toast, nothing crashes; (7) demo mode
    (`VITE_USE_MOCKS` unset): logo, login image, avatar, listing photos and documents all work
    with no network request to the API or storage. Fix small defects in this PR; list larger ones
    in the PR notes.
- **Acceptance criteria:** `npm run lint`, `npm test`, `npm run build` pass; no
  `URL.createObjectURL` left in `org-branding-section.tsx` (it goes through the files service);
  no `photoPickerMock` / `urlOnlyHint` usage; verification checklist reported in the PR body with
  pass / fail per item.
