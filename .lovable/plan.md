# Refactor "Super Utilizator" → "Organization Admin"

Rename the role and restrict its scope: an Organization Admin can only see and manage **their own organization** (details, users, properties, listings) and a single Branding settings page for that organization. Platform-wide management stays exclusive to SYSTEM_ADMINISTRATOR.

## 1. Role rename

- `src/lib/roles.ts`: rename `SUPER_USER` → `ORG_ADMIN` in the `Role` union, `ROLES` map, `ROLE_NAV`, and `ROLE_ORDER`.
  - Label: "Organization Admin" (ro: "Administrator Organizație"), shortLabel "Org Admin", initials "OA".
- `src/lib/permissions.ts`: rename the hierarchy key (`ORG_ADMIN: 80`); SYSTEM_ADMINISTRATOR still sits above.
- `src/lib/auth-context.tsx`: update `VALID_ROLES`.
- Update every remaining reference (`src/data/mockData.ts`, `src/data/mock-sessions.ts`, `src/routes/login.tsx`, `src/routes/index.tsx`, `src/routes/admin.audit-log.tsx` mock rows, `src/components/system/organization-form-drawer.tsx`, `src/components/layout/notifications-bell.tsx`, `src/components/dashboards/super-user-dashboard.tsx`, `src/routes/system.sessions.tsx`). Rename `SuperUserDashboard` → `OrgAdminDashboard` (file kept, content relabeled).
- i18n: replace "Super Utilizator" / "Super User" strings in `src/locales/{en,ro}.json` with "Organization Admin" / "Administrator Organizație"; add a new `nav.branding` if missing.

## 2. Sidebar nav for ORG_ADMIN

Replace the current SUPER_USER nav with an org-scoped one:

```
Dashboard            → /
My Organization      → /org/details
Users                → /org/users
Properties           → /org/properties
Listings             → /org/listings
Settings → Branding  → /org/settings/branding
```

Drop "Audit Log", "Platform Settings", "Commissions", and the cross-org "Organizations" list — those become SYSTEM_ADMINISTRATOR-only.

## 3. New org-scoped routes

Add a layout + pages under `src/routes/org.*.tsx`:

- `org.tsx` — pathless layout that guards `role === "ORG_ADMIN"` (redirect to `/unauthorized` otherwise), resolves the current org from `useAuth().organization`, and renders `<Outlet />`. Provides an `OrgScopeContext` with `organizationId`.
- `org.details.tsx` — view/edit own organization (reuse fields from `organization-form-drawer.tsx`, but inline and scoped to the user's org; no plan/limits editing — those stay SYSTEM_ADMINISTRATOR only).
- `org.users.tsx` — wrap `UsersTable`, filtered by `organization_id`. No "create user across orgs" affordance.
- `org.properties.tsx` — list/manage properties filtered by `organization_id` (reuse mock property data + existing property components).
- `org.listings.tsx` — list/manage listings filtered by `organization_id`.
- `org.settings.tsx` — layout with a single "Branding" sidebar item (no General, no Commissions tabs).
- `org.settings.branding.tsx` — copy the existing `admin.settings.branding.tsx` logic but **lock** the org selector to the current user's org (no tab bar across orgs), update the gate to `role === "ORG_ADMIN" || role === "SYSTEM_ADMINISTRATOR"`.

All org-scoped pages read the org id from `useAuth().organization?.id` — never accept it via URL param so users can't pivot to another org by typing a URL.

## 4. Lock down the old `/admin/*` routes

The `/admin/*` routes contain platform-wide tooling (cross-org list, audit log, commissions, platform settings). Restrict them to SYSTEM_ADMINISTRATOR only:

- `admin.organizations.tsx`, `admin.users.tsx`, `admin.audit-log.tsx`, `admin.settings.tsx` (and its children): change the role gate from `role !== "SUPER_USER"` to `!isSystemAdmin(role)` (use `src/lib/permissions.ts`). On fail, `<Navigate to="/unauthorized" />` instead of inline message.
- Leave a follow-up note: SYSTEM_ADMINISTRATOR navigation already lives under `/system/*`; the `/admin/*` set will eventually be merged there. Not in scope for this change.

## 5. Dashboard + landing

`src/routes/index.tsx`:
- Replace `SUPER_USER` branch with `ORG_ADMIN` → renders the renamed dashboard component, but the cards/metrics shown are scoped to the user's org only (filter mock data by `organization_id`). Remove any "all organizations" widgets.

## 6. Cleanup / safety

- Search the repo for any remaining literal `"SUPER_USER"`, `"Super Utilizator"`, `Super User` and replace appropriately (audit-log mock rows can keep historical descriptions but the role enum value must be `ORG_ADMIN`).
- Confirm `src/routes/system.*` references still compile (they currently use `SUPER_USER` only in mock session/audit data).
- `localStorage` key `demo-role`: on load, migrate stored `"SUPER_USER"` → `"ORG_ADMIN"` inside `readStoredRole` so existing demo sessions don't get bounced to OWNER.

## Out of scope

- Real backend authorization / RLS — this is mock-data only.
- Merging `/admin/*` into `/system/*`.
- Changing SYSTEM_ADMINISTRATOR pages.

## Files touched (summary)

- Edit: `src/lib/roles.ts`, `src/lib/permissions.ts`, `src/lib/auth-context.tsx`, `src/routes/index.tsx`, `src/routes/login.tsx`, `src/routes/admin.organizations.tsx`, `src/routes/admin.users.tsx`, `src/routes/admin.audit-log.tsx`, `src/routes/admin.settings.tsx` (+ children), `src/components/dashboards/super-user-dashboard.tsx`, `src/components/system/organization-form-drawer.tsx`, `src/components/layout/notifications-bell.tsx`, `src/data/mockData.ts`, `src/data/mock-sessions.ts`, `src/routes/system.sessions.tsx`, `src/locales/en.json`, `src/locales/ro.json`.
- Create: `src/routes/org.tsx`, `src/routes/org.details.tsx`, `src/routes/org.users.tsx`, `src/routes/org.properties.tsx`, `src/routes/org.listings.tsx`, `src/routes/org.settings.tsx`, `src/routes/org.settings.branding.tsx`.
