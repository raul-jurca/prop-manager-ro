import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bed, MapPin, Maximize, Search, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/lib/auth-context";
import { useProperties } from "@/hooks/queries/use-properties";
import { useUsers } from "@/hooks/queries/use-users";

import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/org/properties")({
  component: OrgPropertiesPage,
});

function OrgPropertiesPage() {
  const { t } = useTranslation();
  const { organization } = useAuth();
  const orgId = organization!.id;
  const [search, setSearch] = useState("");

  const { data: orgProperties = [], isLoading: propsLoading } = useProperties(orgId);
  const { data: allUsers = [], isLoading: usersLoading } = useUsers();
  const isLoading = propsLoading || usersLoading;


  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orgProperties;
    return orgProperties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q),
    );
  }, [orgProperties, search]);

  const ownerName = (id: string) =>
    allUsers.find((u) => u.id === id)?.name ?? "—";

  if (isLoading) return <OrgPropertiesSkeleton />;

  return (
    <div className="space-y-6">
      <div>

        <h1 className="text-2xl font-semibold tracking-tight">{t("orgAdmin.properties.title")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("orgAdmin.properties.subtitle", { count: orgProperties.length })}
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("orgAdmin.properties.searchPlaceholder")}
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={t("orgAdmin.properties.emptyTitle")}
          description={t("orgAdmin.properties.emptyDescription")}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Card key={p.id} className="overflow-hidden flex flex-col">
              <img
                src={p.thumbnail_url}
                alt={p.name}
                className="h-[180px] w-full object-cover"
                loading="lazy"
              />
              <CardContent className="flex flex-1 flex-col gap-3 p-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-foreground leading-tight">
                    {p.name}
                  </h3>
                  <p className="text-sm text-muted-foreground">{p.address}</p>
                </div>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Bed className="h-4 w-4" />
                    {p.rooms ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-4 w-4" />
                    {p.max_guests ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Maximize className="h-4 w-4" />
                    {t("orgAdmin.properties.sqm", { area: p.floor_area ?? 0 })}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-auto">
                  <Badge variant="secondary">{p.property_type}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {t("orgAdmin.properties.owner", { name: ownerName(p.owner_id) })}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function OrgPropertiesSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Card>
        <CardContent className="p-4">
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="overflow-hidden flex flex-col">
            <Skeleton className="h-[180px] w-full rounded-none" />
            <CardContent className="flex flex-1 flex-col gap-3 p-4">
              <div className="space-y-2">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-2/3" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-4 w-10" />
                <Skeleton className="h-4 w-10" />
                <Skeleton className="h-4 w-14" />
              </div>
              <div className="flex items-center justify-between mt-auto">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-3 w-28" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

