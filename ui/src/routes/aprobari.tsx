import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CheckCircle2, ChevronRight } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { useApprovalQueue } from "@/hooks/queries/use-approvals";
import { useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import { useLanguage } from "@/hooks/use-language";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format-date";
import { MANAGED_STATUSES } from "@/lib/listing-review";
import type { Listing } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

export const Route = createFileRoute("/aprobari")({
  component: AprobariPage,
});

function AprobariPage() {
  const { role } = useAuth();
  const { t } = useTranslation();

  if (role !== "PUBLISHING_MANAGER") {
    return (
      <EmptyState
        title={t("aprobari.restrictedTitle")}
        description={t("aprobari.restrictedDesc")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("aprobari.title")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">{t("aprobari.description")}</p>
      </div>

      <Card>
        <CardContent className="p-0">
          <ApprovalQueue />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("aprobari.managedTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("aprobari.managedDesc")}</p>
        </CardHeader>
        <CardContent className="p-0">
          <ManagedListings />
        </CardContent>
      </Card>
    </div>
  );
}

function ApprovalQueue() {
  const { t } = useTranslation();
  const { data: queue, isPending, isError, refetch } = useApprovalQueue();

  if (isPending) return <QueueSkeleton />;

  if (isError) {
    return <QueryErrorState onRetry={() => refetch()} />;
  }

  if (queue.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={CheckCircle2}
          title={t("aprobari.emptyTitle")}
          description={t("aprobari.emptyDesc")}
        />
      </div>
    );
  }

  return (
    <ul className="divide-y">
      {queue.map((item) => (
        <ListingRow
          key={item.id}
          listing={item}
          property={item.property}
          agentName={item.agent_name}
        />
      ))}
    </ul>
  );
}

/** Approved, live and suspended listings: reachable for publish / suspend / reinstate. */
function ManagedListings() {
  const { t } = useTranslation();
  const { organization } = useAuth();
  const listingsQuery = useListings(organization?.id);
  const propertiesQuery = useProperties(organization?.id);

  const managed = useMemo(
    () => (listingsQuery.data ?? []).filter((l) => MANAGED_STATUSES.includes(l.status)),
    [listingsQuery.data],
  );
  const propertiesById = useMemo(
    () => new Map((propertiesQuery.data ?? []).map((p) => [p.id, p])),
    [propertiesQuery.data],
  );

  if (listingsQuery.isPending || propertiesQuery.isPending) {
    return <QueueSkeleton />;
  }
  if (listingsQuery.isError || propertiesQuery.isError) {
    return (
      <QueryErrorState
        onRetry={() => {
          if (listingsQuery.isError) void listingsQuery.refetch();
          if (propertiesQuery.isError) void propertiesQuery.refetch();
        }}
      />
    );
  }
  if (managed.length === 0) {
    return <EmptyState title={t("aprobari.managedEmpty")} />;
  }
  return (
    <ul className="divide-y">
      {managed.map((listing) => (
        <ListingRow
          key={listing.id}
          listing={listing}
          property={propertiesById.get(listing.property_id)}
        />
      ))}
    </ul>
  );
}

function QueueSkeleton() {
  return (
    <ul className="divide-y">
      {Array.from({ length: 3 }, (_, i) => (
        <li key={i} className="flex items-center gap-4 p-4">
          <Skeleton className="h-12 w-16 rounded" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

interface ListingRowProps {
  listing: Listing;
  property?: Pick<Property, "name" | "city" | "thumbnail_url">;
  /** Shown as "Sent by …" (queue items only). */
  agentName?: string;
}

function ListingRow({ listing, property, agentName }: ListingRowProps) {
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  return (
    <li className="flex items-center gap-4 p-4 hover:bg-muted/40 transition-colors">
      {property?.thumbnail_url ? (
        <img
          src={property.thumbnail_url}
          alt={property.name}
          className="h-12 w-16 rounded object-cover"
          loading="lazy"
        />
      ) : (
        <div className="h-12 w-16 rounded bg-muted" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <div className="font-medium truncate">{listing.title}</div>
        <div className="text-xs text-muted-foreground truncate">
          {property?.city ?? "—"}
          {agentName !== undefined && ` · ${t("aprobari.sentBy", { name: agentName || "—" })}`}
        </div>
      </div>
      <ListingStatusBadge status={listing.status} />
      <Badge variant="outline" className="hidden md:inline-flex">
        {formatDate(listing.updated_at, currentLanguage)}
      </Badge>
      <Button asChild size="sm">
        <Link to="/manager/listings/$id/review" params={{ id: listing.id }}>
          {t("aprobari.review")}
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </Button>
    </li>
  );
}
