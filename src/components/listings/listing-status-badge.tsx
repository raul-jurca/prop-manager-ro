import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ListingStatus } from "@/data/mockData";

interface StatusMeta {
  label: string;
  className: string;
}

const STATUS_META: Record<ListingStatus, StatusMeta> = {
  DRAFT: {
    label: "Ciornă",
    className:
      "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
  },
  IN_PROGRESS: {
    label: "În lucru",
    className:
      "bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-900",
  },
  READY_FOR_APPROVAL: {
    label: "Gata de aprobare",
    className:
      "bg-yellow-100 text-yellow-800 border-yellow-200 hover:bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-200 dark:border-yellow-900",
  },
  PENDING_APPROVAL: {
    label: "Așteaptă aprobare",
    className:
      "bg-orange-100 text-orange-700 border-orange-200 hover:bg-orange-100 dark:bg-orange-950 dark:text-orange-200 dark:border-orange-900",
  },
  APPROVED: {
    label: "Aprobat",
    className:
      "bg-teal-100 text-teal-700 border-teal-200 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-900",
  },
  LIVE: {
    label: "Publicat",
    className:
      "bg-green-100 text-green-700 border-green-200 hover:bg-green-100 dark:bg-green-950 dark:text-green-200 dark:border-green-900",
  },
  RETURNED_TO_AGENT: {
    label: "Întors la agent",
    className:
      "bg-red-100 text-red-700 border-red-200 hover:bg-red-100 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  },
  SUSPENDED: {
    label: "Suspendat",
    className:
      "bg-red-100 text-red-700 border-red-200 hover:bg-red-100 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  },
  ARCHIVED: {
    label: "Arhivat",
    className:
      "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export function getListingStatusLabel(status: ListingStatus): string {
  return STATUS_META[status].label;
}

interface ListingStatusBadgeProps {
  status: ListingStatus;
  className?: string;
}

export function ListingStatusBadge({ status, className }: ListingStatusBadgeProps) {
  const meta = STATUS_META[status];
  return (
    <Badge
      variant="outline"
      className={cn("font-medium", meta.className, className)}
    >
      {meta.label}
    </Badge>
  );
}
