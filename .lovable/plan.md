
# Service Layer Refactor — Plan

Goal: every component reads/writes data through `src/hooks/queries/*` → `src/services/*` → either mocks (with simulated latency) or `apiClient`. No component imports `@/data/*` directly after the refactor.

## 1. Infrastructure

**`src/lib/api-client.ts`** — fetch wrapper exactly as specified (auth token + `X-Organization-Id` headers, `ApiError` class, `get/post/put/patch/delete`).

**`src/lib/use-mocks.ts`** — `export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';`

**`src/lib/delay.ts`** — small helper `delay(ms)` used by every mock branch (the spec uses `delay(...)` but doesn't define it).

**Env files** — `.env.local` (`VITE_USE_MOCKS=true`, `VITE_API_URL=http://localhost:3000/api`) and `.env.production` (`VITE_USE_MOCKS=false`, `VITE_API_URL=https://api.yourdomain.ro`).

> Note: `.env.local` is `.gitignored` by default in Vite projects; we'll also add `.env` with the dev defaults so the preview works out of the box.

## 2. Types consolidation (`src/types/`)

Today shapes live in `src/data/mockData.ts` and `src/data/mock-system-organizations.ts`. We'll add thin type modules so services don't import from `@/data`:

- `src/types/organization.types.ts` — re-export `Organization`, `SystemOrganization`, `CreateOrganizationDto` (= `Omit<SystemOrganization,'id'|'createdAt'>`).
- `src/types/listing.types.ts` — `Listing`, `ListingStatus`, DTOs.
- `src/types/property.types.ts` — `Property`, `PropertyStatus`, `PropertyType`, DTOs.
- `src/types/user.types.ts` — `User`, `InviteUserDto`.
- `src/types/report.types.ts` — `DateRange`, `RevenueReport`, `OccupancyReport`.
- (existing) `session.types.ts`, `tenant-branding.types.ts` stay.

Mock arrays remain in `src/data/*` as the in-memory store the mock branches mutate.

## 3. Services (`src/services/`)

One file per domain, every method shaped as:

```ts
if (USE_MOCKS) { await delay(...); /* read/mutate mock array */ return ...; }
return apiClient.<verb>(...);
```

Files:
- `organizations.service.ts` — `getAll / getById / create / update / delete` against `SystemOrganization` list in `mock-system-organizations.ts`.
- `listings.service.ts` — `getAll(orgId) / getById / create / update / transitionStatus(id,status) / getChecklist(id)`.
- `properties.service.ts` — `getAll(orgId) / getById / create / update`.
- `users.service.ts` — `getAll(orgId) / getById / invite / updateRole / deactivate`.
- `sessions.service.ts` — `getAll / getConcurrent / terminate / terminateAll / notifyUser` (backed by `mock-sessions.ts`).
- `branding.service.ts` — `getByOrgId / update` (backed by `mock-branding.ts`).
- `reports.service.ts` — `getRevenue(orgId, range) / getOccupancy(orgId, range)` (derived from listings/properties mocks).
- `auth.service.ts` — `login / logout / resetPassword / refreshToken`; mock branch keeps the current demo-role/localStorage behavior so `auth-context` keeps working.

## 4. Query hooks (`src/hooks/queries/`)

One file per service, each exporting a `*Keys` object plus `useX` queries and `useCreate/Update/Delete X` mutations that invalidate the right keys. Files:

- `use-organizations.ts`, `use-listings.ts`, `use-properties.ts`, `use-users.ts`, `use-sessions.ts`, `use-branding.ts`, `use-reports.ts`, `use-auth.ts`.

Mutations use `queryClient.invalidateQueries` on the list + detail keys they affect. Queries default to `staleTime: 5 * 60 * 1000` unless the domain needs fresher data (sessions: 30s).

QueryClientProvider already exists at the root, so hooks just work.

## 5. Component migration

Replace every direct mock import with the hooks. Files to update (from the grep above):

- Routes: `system.organizations.tsx`, `system.sessions.tsx`, `admin.organizations.tsx`, `admin.users.tsx`, `admin.settings.branding.tsx`, `org.details.tsx`, `org.users.tsx`, `org.properties.tsx`, `org.listings.tsx`, `org.settings.branding.tsx`, `agent.properties.tsx`, `owner.properties.tsx`, `owner.calendar.tsx`, `owner.listings.$id.preview.tsx`, `manager.ota.tsx`, `manager.listings.$id.review.tsx`, `listings.$id.edit.tsx`, `anunturi.tsx`, `aprobari.tsx`.
- Components: `components/admin/users-table.tsx`, `components/system/organization-form-drawer.tsx`, `components/properties/add-property-dialog.tsx`, `components/dashboards/*-dashboard.tsx`, `components/shared/demo-config-panel.tsx`, `components/listings/listing-status-badge.tsx` (only types — keep type import, drop value import), `hooks/use-tenant-branding.ts`, `lib/auth-context.tsx` (move to `auth.service` + `users.service`).

Each call site:
- Reads: `const { data, isLoading, error } = useX()` with skeleton + error fallback (reuse existing `loading-skeletons.tsx` and `empty-state`).
- Writes: `const m = useUpdateX(); await m.mutateAsync(...)` instead of mutating `MOCK_*` arrays inline.

Type-only imports from `@/data/mockData` are rewritten to import from the new `@/types/*` modules. After migration, `src/data/*` is only imported by `src/services/*`.

## 6. Verification

- Type-check (auto by harness) passes.
- Navigate the existing pages in preview: list pages still render data, drawers/forms still save, sessions page still flags concurrent logins.
- Grep guard: `rg "from '@/data/" src --glob '!src/services/**'` returns nothing.

## Out of scope

- Real backend wiring (the `else` branches just call `apiClient`; no endpoints are implemented).
- Renaming existing mock files or changing their shapes beyond extracting types.
- Auth flow changes beyond routing them through `auth.service`.
- Replacing TanStack Router loaders with hooks where loaders aren't currently used.
