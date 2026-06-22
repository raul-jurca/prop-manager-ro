## Goal
On `/owner/properties`, add a view-mode toggle (Card / Table) in the filters row, with Card as the default. Ensure loading skeletons match the active view.

## Changes (only `src/routes/owner.properties.tsx`)

1. **View toggle state**
   - Add `const [view, setView] = useState<"card" | "table">("card")`.
   - Persist preference in `localStorage` (`owner-properties-view`) so a refresh keeps the user's choice; default remains `"card"` on first visit.

2. **Toggle UI in the filters row**
   - Add a `ToggleGroup` (shadcn `toggle-group`) at the right end of the existing filters `Card`, after the City select.
   - Two items: `LayoutGrid` icon → "card", `Rows3` icon → "table" (lucide). Tooltips: "Vizualizare card" / "Vizualizare tabel".
   - Sits inline on desktop, wraps below on mobile.

3. **Table view**
   - Use existing `@/components/ui/table` (`Table`, `TableHeader`, `TableRow`, `TableHead`, `TableBody`, `TableCell`).
   - Columns: Proprietate (thumbnail 40x40 + name + address), Oraș, Camere, Oaspeți, Suprafață, Status, Ocupare (Progress + %), Venituri (RON, emerald), Acțiuni (Detalii + Contactează — icon buttons or compact buttons).
   - Reuses `OCCUPANCY`, `REVENUE`, `getListingStatus`, `ListingStatusBadge`, `ronFormatter` already in the file.
   - Wrapped in a `Card` with `overflow-x-auto` for narrow viewports.

4. **Skeletons matching each view**
   - Since data is currently synchronous from `mockData`, introduce a short simulated loading state on mount (`useEffect` + `setTimeout` ~250ms, `isLoading` boolean) so skeletons are actually visible and reusable when the data layer becomes async.
   - `PropertyCardSkeleton`: same card structure — image block (h-[180px]), title/address lines, 3 meta chips, status badge pill, progress row, revenue line, two action buttons. Rendered in the same `grid sm:grid-cols-2 lg:grid-cols-3` (6 placeholders).
   - `PropertyRowSkeleton`: a `TableRow` with skeleton cells matching each column width (thumb + 2 text lines for the first cell, short bars for others). Rendered as 6 rows inside the same `Table` shell with real `TableHeader`.
   - Skeleton view chosen by current `view` value so the placeholder always matches what will render.

5. **Result count line** stays above the results, unchanged.

## Out of scope
No backend, no data-layer changes, no new routes, no changes to other pages or components. Pure presentation work in one file.
