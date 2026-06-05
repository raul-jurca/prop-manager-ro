## Goal

Create `README.md` at the repo root — a complete developer + stakeholder reference for the platform.

## File

- `README.md` (new, root).

## Sections

1. **Overview** — multi-tenant real-estate / OTA publishing platform. Owners list properties, Agents prepare listings, Publishing Managers approve & publish to OTA channels, Org Admins run their org, System Admins run the platform, Developers inspect logs.

2. **Tech Stack** — TanStack Start v1, React 19, TanStack Router (file-based) + TanStack Query, Vite 7, Tailwind v4 + shadcn/ui, i18next (RO default, EN), React Hook Form + Zod, Recharts, Cloudflare Workers (`@cloudflare/vite-plugin`), TypeScript strict.

3. **Setup**
   - Prereqs: Node 20+, Bun.
   - `bun install`, `bun run dev`.
   - `.env` keys: `VITE_USE_MOCKS=true`, `VITE_API_URL`.
   - Scripts: `dev`, `build`, `build:dev`, `preview`, `lint`, `format`.
   - Demo login: any credentials in mock mode; switch role from the sidebar user menu (persisted to `localStorage` as `demo-role`).

4. **Project Structure** — tree of `src/` (routes/, components/{layout,dashboards,ui}, lib/{auth-context,roles,permissions,i18n}, data/mockData, hooks/queries, services, locales). Note flat-dot route naming (`owner.calendar.tsx` → `/owner/calendar`) and that `src/routeTree.gen.ts` is auto-generated.

5. **Authentication & Role Switching** — describe `useAuth()` / `useRole()`, `setRole`, `startImpersonation`/`stopImpersonation`, `logout`. Include the role-hierarchy table from `src/lib/permissions.ts` (SYSTEM_ADMINISTRATOR 100 > ORG_ADMIN 80 > PUBLISHING_MANAGER 40 > AGENT 20 > OWNER 15 > DEVELOPER 10) and the `hasMinimumRole` helper.

6. **Roles & Permissions Matrix** — single table, columns = roles, rows = capabilities (dashboard, view/edit properties, edit listings, upload photos, run checklist, submit for approval, approve & publish, manage OTA, calendar/bookings, revenue reports, messaging, manage own org, manage org users, manage organizations platform-wide, impersonate, platform users/sessions/audit, security & access control, platform settings, system logs). Cells: ✅ / 🟡 (partial — own scope) / ❌, with footnotes for "own properties only" cases.

7. **Navigation per Role** — one small table per role pulled from `ROLE_NAV` in `src/lib/roles.ts` (Owner, Agent, Publishing Manager, Org Admin, System Administrator under `/system/*`, Developer). Columns: Item, Route, Purpose.

8. **User Flows per Role** — short ASCII flow per role:
   - Owner: Login → Dashboard → Properties → Calendar → Reports → Messages.
   - Agent: Login → Properties → Listing edit → Photos → Checklist → Submit.
   - Publishing Manager: Login → Approvals → Review → Publish → Published list → OTA channels.
   - Org Admin: Login → Org details → Users → Properties → Listings.
   - System Admin: Login → System Dashboard → Organizations (impersonate) → Users/Sessions/Security/Access control/Audit/Activity/Logs/Settings.
   - Developer: Login → Dashboard → System logs.

9. **Listing Lifecycle** — ASCII diagram: Draft (Agent) → Photos & Checklist → Submitted → Approved (Manager) → Live on OTA, with reject loop back to Agent.

10. **Internationalization** — locales in `src/locales/{en,ro}.json`, default RO, `useTranslation()` usage example, reminder to add `labelKey`/`captionKey` for new nav items in both locale files.

11. **Theming** — oklch tokens in `src/styles.css`; sidebar tokens; dark mode via `theme-context`. Rule: never hardcode colors — use semantic tokens.

12. **Data Layer** — mock mode via `src/data/mockData.ts` + `src/services/*.service.ts`; live mode via `VITE_USE_MOCKS=false` and `src/lib/api-client.ts`. React Query hooks under `src/hooks/queries/*` (one file per domain).

13. **Routing** — file-based, flat-dot convention; layout files (`__root.tsx`, `org.tsx`, `system.tsx`, `admin.settings.tsx`) render `<Outlet />`; `/unauthorized` redirect; never edit `routeTree.gen.ts`.

14. **Build & Deploy** — `bun run build` produces a Cloudflare Worker bundle (`wrangler.jsonc`, `@cloudflare/vite-plugin`); `bun run preview` for local prod preview.

15. **Conventions** — strict TS, add routes under `src/routes/` and a `ROLE_NAV` entry, prefer React Query for server state, Tailwind v4 + semantic tokens, run `bun run format` + `bun run lint` before committing.

16. **License** — internal / proprietary.

## Out of scope

- No source-code changes — only the new `README.md`.
- English only (Romanian translation of the README can be a follow-up).
- No screenshots — ASCII diagrams only.
