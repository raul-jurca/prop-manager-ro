# Sidebar — replace nav rows with tile-style single-column items

## Changes

### 1. Remove the Quick Access section
- Delete `src/components/layout/sidebar-shortcuts.tsx`.
- In `src/components/layout/sidebar.tsx`: remove the `SidebarShortcuts` import and its render call, and drop the inner `px-3 py-4` wrapper now that the nav fills the scrollable area on its own.

### 2. New nav row visual
`NavRow` becomes a vertical tile (single column, full sidebar width):

```
[ 40×40 icon tile ]  [ Label (sm/medium)        [ badge ]
                      Caption (10–11px muted) ]
```

- Container: `flex items-center gap-3 rounded-lg px-3 py-2.5`, full width.
- Icon tile: 40×40 `rounded-md`, `bg-primary/10 ring-1 ring-primary/20 text-primary` when **active**; `bg-sidebar-accent/40 text-sidebar-foreground/70` when inactive. Hover lifts to `bg-sidebar-accent`.
- Text block: `flex-1 min-w-0 leading-tight`. Label is `text-sm font-medium`; caption is `text-[11px] text-sidebar-foreground/55` truncated.
- Active row: `bg-sidebar-accent shadow-sm` plus the existing 3px left primary accent bar (kept).
- Inactive row: hover → `bg-sidebar-accent/60`.
- Spacing between rows: `space-y-1.5` (slightly looser than before since each row is taller).
- Badge: keep current `NavBadge`, render on the far right (`ml-auto self-start mt-0.5`).

### 3. Captions on nav items
Add an optional `captionKey?: string` + `caption?: string` (fallback) to `NavItem` in `src/lib/roles.ts`, then seed a short caption (2–3 words) per item for every role. Examples:
- OWNER → Dashboard "Vedere generală", My Properties "Listă completă", Calendar "Rezervări & blocuri", Reports "Venituri & rapoarte", Messages "Conversații".
- AGENT → similar short captions for each item.
- PUBLISHING_MANAGER, ORG_ADMIN, DEVELOPER → same.

If `captionKey` is missing, the second line is omitted (label renders centered vertically). Translations added to `src/locales/{en,ro}.json` under `navCaption.<role>.<key>`.

### 4. Section label
Keep the role label at the top of the nav (`uppercase tracking-wider`). No other section dividers.

### 5. Hydration mismatch (pre-existing)
The role label / nav contents come from `localStorage` and mismatch SSR. Suppress hydration warning on the two text nodes that depend on stored role:
- The role label `<div>` → add `suppressHydrationWarning`.
- Render the nav list initially with `role = "OWNER"` SSR default; this already matches the auth-context default, so the mismatch only surfaces after the user switched roles. Adding `suppressHydrationWarning` on the role label `div` and on the nav `<nav>` element is the minimal fix.

## Out of scope
- Captions wording polish beyond initial pass — easy to tweak later.
- Mobile drawer changes (inherits new layout automatically).
- Topbar changes.

## Files touched
- `src/lib/roles.ts` — add `captionKey`/`caption`, seed captions.
- `src/components/layout/sidebar.tsx` — new `NavRow` markup, remove shortcuts mount, hydration suppression.
- `src/components/layout/sidebar-shortcuts.tsx` — delete.
- `src/locales/{en,ro}.json` — add `navCaption.*` keys, remove now-unused `shortcuts.*` and `nav.quickAccess`.
