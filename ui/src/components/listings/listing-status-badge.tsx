import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ListingStatus } from "@/types/listing.types";

const STATUS_CLASS: Record<ListingStatus, string> = {
  DRAFT:
    "bg-slate-100 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
  IN_PROGRESS:
    "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-900",
  READY_FOR_APPROVAL:
    "bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-200 border-yellow-200 dark:border-yellow-800 hover:bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-200 dark:border-yellow-900",
  PENDING_APPROVAL:
    "bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800 hover:bg-orange-100 dark:bg-orange-950 dark:text-orange-200 dark:border-orange-900",
  APPROVED:
    "bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-900",
  LIVE: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800 hover:bg-green-100 dark:bg-green-950 dark:text-green-200 dark:border-green-900",
  RETURNED_TO_AGENT:
    "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 hover:bg-red-100 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  SUSPENDED:
    "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 hover:bg-red-100 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  ARCHIVED:
    "bg-slate-100 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

import i18n from "@/lib/i18n";

export function getListingStatusLabel(status: ListingStatus): string {
  return i18n.t(`listing.status.${status}`);
}

interface ListingStatusBadgeProps {
  status: ListingStatus;
  className?: string;
}

export function ListingStatusBadge({ status, className }: ListingStatusBadgeProps) {
  const { t } = useTranslation();
  const label = t(`listing.status.${status}`);
  return (
    <Badge
      variant="outline"
      className={cn("font-medium overflow-hidden", STATUS_CLASS[status], className)}
    >
      <span
        key={status}
        className="inline-block animate-in fade-in slide-in-from-top-1 duration-300"
      >
        {label}
      </span>
    </Badge>
  );
}
