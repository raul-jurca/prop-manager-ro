import { cn } from "@/lib/utils";

/**
 * Base skeleton block — animated gray bar that adapts to dark mode.
 * All other skeletons in this file compose this primitive.
 */
export function SkeletonBlock({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-gray-200 dark:bg-gray-700",
        className,
      )}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* TableSkeleton — 5 gray animated rows                                       */
/* -------------------------------------------------------------------------- */
export function TableSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      {/* header */}
      <div
        className="grid gap-4 border-b bg-muted/40 px-4 py-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))` }}
      >
        {Array.from({ length: columns }).map((_, i) => (
          <SkeletonBlock key={i} className="h-4 w-24" />
        ))}
      </div>
      {/* rows */}
      <div className="divide-y">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid gap-4 px-4 py-4"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))` }}
          >
            {Array.from({ length: columns }).map((_, c) => (
              <SkeletonBlock
                key={c}
                className={cn("h-4", c === 0 ? "w-3/4" : "w-1/2")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* CardSkeleton — mimics a KPI card                                           */
/* -------------------------------------------------------------------------- */
export function CardSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-6 shadow">
      <div className="flex items-center justify-between mb-4">
        <SkeletonBlock className="h-4 w-28" />
        <SkeletonBlock className="h-4 w-4 rounded" />
      </div>
      <SkeletonBlock className="h-7 w-20 mb-2" />
      <SkeletonBlock className="h-3 w-32" />
    </div>
  );
}

export function CardSkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* DashboardSkeleton — KPI cards + table                                      */
/* -------------------------------------------------------------------------- */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <SkeletonBlock className="h-7 w-64" />
        <SkeletonBlock className="h-4 w-80" />
      </div>
      <CardSkeletonGrid count={4} />
      <TableSkeleton rows={5} columns={5} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ListingEditorSkeleton                                                      */
/* -------------------------------------------------------------------------- */
export function ListingEditorSkeleton() {
  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBlock className="h-7 w-72" />
          <SkeletonBlock className="h-4 w-48" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-9 w-24" />
          <SkeletonBlock className="h-9 w-32" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* left: tabs + form */}
        <div className="space-y-6">
          <div className="flex gap-2 overflow-x-auto">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-9 w-28 shrink-0" />
            ))}
          </div>

          <div className="rounded-xl border bg-card p-6 space-y-4">
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-24 w-full" />
            <div className="grid grid-cols-2 gap-4">
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
            </div>
          </div>

          {/* photo grid */}
          <div className="rounded-xl border bg-card p-6">
            <SkeletonBlock className="h-4 w-32 mb-4" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <SkeletonBlock key={i} className="aspect-square w-full" />
              ))}
            </div>
          </div>
        </div>

        {/* right: checklist */}
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-6 space-y-3">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-2 w-full" />
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2">
                <SkeletonBlock className="h-4 w-4 rounded" />
                <SkeletonBlock className="h-4 flex-1" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ChatSkeleton — message thread                                              */
/* -------------------------------------------------------------------------- */
export function ChatSkeleton() {
  const rows: Array<"in" | "out"> = ["in", "out", "in", "out", "in", "out", "in"];
  return (
    <div className="rounded-xl border bg-card flex flex-col h-[560px]">
      {/* header */}
      <div className="flex items-center gap-3 border-b p-4">
        <SkeletonBlock className="h-10 w-10 rounded-full" />
        <div className="space-y-2 flex-1">
          <SkeletonBlock className="h-4 w-40" />
          <SkeletonBlock className="h-3 w-24" />
        </div>
      </div>

      {/* messages */}
      <div className="flex-1 overflow-hidden p-4 space-y-4">
        {rows.map((side, i) => (
          <div
            key={i}
            className={cn(
              "flex",
              side === "in" ? "justify-start" : "justify-end",
            )}
          >
            <div className="max-w-[70%] space-y-2">
              <SkeletonBlock
                className={cn(
                  "h-4",
                  side === "in" ? "w-48" : "w-56",
                )}
              />
              <SkeletonBlock
                className={cn(
                  "h-4",
                  side === "in" ? "w-32" : "w-40",
                )}
              />
            </div>
          </div>
        ))}
      </div>

      {/* composer */}
      <div className="border-t p-4 flex items-center gap-2">
        <SkeletonBlock className="h-10 flex-1" />
        <SkeletonBlock className="h-10 w-20" />
      </div>
    </div>
  );
}
