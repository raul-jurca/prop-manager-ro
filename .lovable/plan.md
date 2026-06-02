# Sidebar polish — active states, large icon-tiles, and user profile at bottom

## Goals
1. Make the active nav item read as *intentional* — clear indicator, contrasted icon, optional badge slot.
2. Fill the empty lower half of the sidebar with a section of **large icon tiles + short captions** (decorative-but-functional shortcuts).
3. Move the user identity + dropdown from the topbar into the **bottom of the sidebar**, sitting just above the existing version footer.

## 1. Active-state styling — `src/components/layout/sidebar.tsx`

Each `Link` becomes a row with three pieces:

```
[ 3px primary accent bar ] [ icon in tinted square ] [ label ]  [ optional badge ]
```

- **Inactive**: icon in a `bg-sidebar-accent/40` rounded-md 28×28 square, muted foreground, no accent bar.
- **Active**:
  - Left accent bar: `w-[3px] h-6 rounded-r-full bg-primary` absolutely positioned at `-left-3`.
  - Icon square: `bg-primary/15 text-primary`, ring `ring-1 ring-primary/25`.
  - Row background: `bg-sidebar-accent text-sidebar-accent-foreground font-medium`.
  - Subtle `shadow-sm`.
- **Hover (inactive)**: icon square brightens to `bg-sidebar-accent`, row gets `bg-sidebar-accent/60`.

Add an optional `badge?: { value: string | number; tone?: "default" | "warning" | "info" }` field on `NavItem` (in `src/lib/roles.ts`). Render as a small pill on the right (`ml-auto h-5 px-1.5 text-[10px]`). Seed a few realistic badges (e.g. AGENT → Trimitere "2", PUBLISHING_MANAGER → Aprobări "8", notifications counts) so the UI shows the feature without faking everywhere.

Transitions: `transition-colors duration-150` on row, icon square, and text.

## 2. Large icon-tile shortcuts block

New component `src/components/layout/sidebar-shortcuts.tsx`, rendered in the sidebar **between the main nav list and the user/profile block**.

Layout:
- Section label: "Acces rapid" / "Quick access" (`px-2 text-[11px] uppercase tracking-wider text-sidebar-foreground/50`).
- **2-column grid** of tiles, 2–4 tiles per role.
- Each tile:
  ```
  flex flex-col items-center justify-center gap-1.5
  rounded-lg border border-sidebar-border bg-sidebar-accent/30
  px-2 py-3 text-center
  hover:bg-sidebar-accent hover:border-primary/40 transition
  ```
  - Icon: `h-6 w-6 text-primary` inside a 36×36 `rounded-md bg-primary/10` square.
  - Title: `text-[12px] font-medium leading-tight`.
  - Caption: `text-[10px] text-sidebar-foreground/60 leading-tight line-clamp-2`.

Shortcut sets per role (all point to existing routes — no new routes introduced):

- **OWNER**: Calendar ("Vezi rezervări"), Comunicare ("Mesaje noi"), Venituri ("Raport luna"), Proprietăți ("Adaugă").
- **AGENT**: Fotografii ("Încarcă set"), Checklist ("Finalizează"), Trimitere ("Spre aprobare"), Anunțuri ("Editează").
- **PUBLISHING_MANAGER**: Aprobări ("Cozi azi"), Publicate ("Status OTA"), Platforme OTA ("Conectări"), Notificări ("Alerte").
- **ORG_ADMIN**: Utilizatori ("Invită membru"), Proprietăți ("Listă"), Organizația mea ("Branding"), Anunțuri ("Toate").
- **DEVELOPER**: Loguri ("Ultimele erori"), Notificări ("Alerte sistem").

Each entry is a `<Link to=...>` so the tiles are real shortcuts, not decoration.

## 3. User profile block at the bottom — `src/components/layout/sidebar.tsx`

New sub-component `SidebarUserMenu` rendered just above the existing version footer. Visual:

```
[ Avatar 36×36 ] [ name / org (truncate) ]   [ ChevronUp ]
```

- Container: `mt-auto border-t border-sidebar-border p-3`.
- Wrap in a `DropdownMenu` with `side="top" align="start"` so it opens upward.
- Menu items: "Setări cont" (→ `/settings/profile`), "Schimbă rolul" (submenu listing roles, mirrors existing role switcher), Separator, "Logout" (destructive).
- Use `useAuth()` for `currentUser`, `organization`, `role`, `setRole`, `logout`. Reuse `ROLES`, `ROLE_ORDER`.
- Hover state: `hover:bg-sidebar-accent rounded-md`.

### Topbar cleanup — `src/components/layout/topbar.tsx`
- Remove the avatar dropdown block (lines ~85–125) and the role switcher dropdown (lines ~44–81).
- Keep `MobileSidebarTrigger`, page title, Demo badge, and `NotificationsBell`.
- On mobile (`md:hidden`), keep a compact avatar button in the topbar that opens the same dropdown (since the desktop sidebar is hidden on mobile — the `Sheet` already mounts the full sidebar including the user menu, so this can simply be the `MobileSidebarTrigger` showing the avatar instead of menu icon — out of scope; minimum: keep current `MobileSidebarTrigger`, users open the sheet to access profile on mobile).

## 4. Mobile sheet — `MobileSidebarTrigger`
No changes needed. `Sheet` renders the same `SidebarNav`, so shortcuts + user menu appear inside the mobile drawer automatically. Verify scrolling: wrap nav+shortcuts in `overflow-y-auto`, keep user menu + footer as `shrink-0` blocks.

## 5. Layout structure (final sidebar)

```
┌─ brand header (h-16, shrink-0)
├─ role label
├─ nav list (grows, overflow-y-auto)
├─ shortcuts grid (shrink-0)
├─ user menu block (shrink-0, border-t)
└─ version footer (shrink-0)
```

Use `flex flex-col` on the aside (already present) and `flex-1 min-h-0 overflow-y-auto` on the scrollable middle so the bottom blocks always stay pinned.

## Out of scope
- Real notification counts (badge values stay seeded constants).
- Collapsible sidebar / icon-only mode.
- Topbar redesign beyond removing the moved controls.
- Hydration mismatch from `localStorage` role (pre-existing, separate issue).

## Files touched
- `src/lib/roles.ts` — add optional `badge` field, seed values.
- `src/components/layout/sidebar.tsx` — restructure layout, active styling, mount shortcuts + user menu.
- `src/components/layout/sidebar-shortcuts.tsx` *(new)* — tile grid + per-role shortcut config.
- `src/components/layout/sidebar-user-menu.tsx` *(new)* — bottom profile dropdown.
- `src/components/layout/topbar.tsx` — remove role switcher + avatar menu.
- `src/locales/{en,ro}.json` — add `nav.quickAccess`, tile titles/captions, `auth.switchRole`.
