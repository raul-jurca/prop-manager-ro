## Goal

Make the entire app fully translatable via `react-i18next`. Default and primary language: **English**. The language selector in `Settings → Appearance` toggles between full English and full Romanian and re-renders all UI live.

## Current state

- `src/lib/i18n.ts` is configured with `en` + `ro` (596 keys each across 22 namespaces).
- Only ~13 files actually call `useTranslation`; ~52 files still contain hardcoded Romanian strings (mostly `src/routes/*` and `src/components/{layout,dashboards}`).
- `src/data/*` mock data uses Romanian display labels (statuses, role names, sample text, city names left as-is).
- Toasts (`sonner`) and inline validation strings are hardcoded.

## Approach

Wire every page and shared component through `useTranslation()` and migrate all Romanian strings into the `en.json` / `ro.json` resource files. English becomes the source of truth; Romanian mirrors it. Default i18n language stays `en`.

### 1. Translation key structure

Extend the existing 22 namespaces (don't introduce a new flat scheme). New keys are added under the namespace that matches the screen:
- `owner.*` for owner routes (properties, calendar, messages, reports, listings preview)
- `org.*`, `admin.*`, `system.*`, `manager.*`, `agent.*` for the corresponding role areas
- `listing.*`, `property.*`, `calendar.*`, `inbox.*`, `reports.*`, `approvals.*` for shared domain concepts
- `settings.*` for `settings.profile.tsx` and `setari.tsx`
- `auth.*` for `login.tsx`, `reset-password.tsx`, `unauthorized.tsx`
- `common.*` for buttons, table headers, generic verbs
- `toast.*` (new sub-namespace inside `common`) for sonner messages
- `validation.*` (new sub-namespace inside `common`) for inline form errors

Each route gets one sub-object, e.g. `owner.properties.title`, `owner.properties.filters.status`, `owner.properties.table.columns.revenue`, etc. Lists (status options, role labels) live as objects keyed by their stable id, never by index.

### 2. Files to migrate (52 total)

Routes (44): every file under `src/routes/` listed by the scan, including admin/system/org/owner/manager/agent screens, plus the legacy Romanian-named aliases (`proprietati.tsx`, `anunturi.tsx`, `aprobari.tsx`, `calendar.tsx`, `checklist.tsx`, `fotografii.tsx`, `loguri.tsx`, `organizatii.tsx`, `platforme.tsx`, `publicate.tsx`, `setari.tsx`, `trimitere.tsx`, `utilizatori.tsx`, `venituri.tsx`).

Shared components: `src/components/layout/*` (sidebar, header, breadcrumbs), `src/components/dashboards/*`, plus any badge/dialog/table that currently embeds Romanian copy (`listing-status-badge.tsx`, role pickers, confirmation dialogs, empty states).

Mock data (`src/data/mock-*.ts`, `mockData.ts`): replace Romanian display strings with translation keys referenced at render time. The mock objects keep stable English ids (e.g. `status: "pending"`); the UI maps id → `t("listing.status.pending")`. City/person/property names stay as-is (proper nouns).

### 3. Toasts & validation

- Wrap `toast.success(...)` / `toast.error(...)` calls so the message comes from `t("common.toast.xxx")`.
- Inline form errors (Zod messages, manual `if` checks) read from `t("common.validation.xxx")` with interpolation for field names where needed.

### 4. Settings → Appearance language selector

`src/routes/settings.profile.tsx` already imports `changeLanguage` + `APP_LANGUAGES`. Confirm the section:
- Reads current language from `i18n.language`.
- Calls `changeLanguage("en" | "ro")` on change → persists to `localStorage` (`app-language`) and triggers i18next re-render.
- Section labels (`"Aparență"`, `"Limbă interfață"`, etc.) themselves switch with the language.

No changes to `src/lib/i18n.ts` or `src/lib/change-language.ts` are needed beyond confirming `lng: initialLng` stays `en` by default.

### 5. Defaults & polish

- App default language: **English** (already `fallbackLng: "en"`; initial `lng` falls back to `"en"` when no localStorage entry exists — verify).
- Page `<head>` titles / meta descriptions per route move to translated values via `head()` reading from a small helper that calls `i18n.t(...)`.
- Date / number formatting: switch `Intl.DateTimeFormat` and `Intl.NumberFormat` locales based on `i18n.language` (`en-US` ↔ `ro-RO`), centralised in a tiny `src/lib/formatters.ts`.
- Romanian currency formatting (RON) and percentage formatting reused through the same helper.

## Out of scope

- No routing rename. Legacy Romanian-named route files (`proprietati.tsx`, etc.) keep their URLs; only their UI copy is translated. Removing/redirecting them is a separate task.
- No backend/data-model changes. Mock data ids stay stable; only display labels are keyed.
- No new pages, no business-logic refactors, no design changes.
- Mock proper nouns (people names, property names, city names) stay as-is in both languages.

## Validation

- `bun run build` passes with strict TypeScript.
- Manual sweep: switch language in `Settings → Appearance`, navigate through every role's screens, confirm no Romanian text leaks in EN mode and vice versa.
- Spot-check toasts (create/update/delete flows) and form validation in both languages.

## Deliverable

~52 component/route files migrated to `useTranslation`, `en.json` + `ro.json` expanded with all new keys, mock data labels keyed, formatters helper added, language toggle verified end-to-end.