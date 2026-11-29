import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Eye,
  X,
  Star,
  Users,
  Bed,
  Bath,
  Maximize,
  Wifi,
  Car,
  Wind,
  Tv,
  Coffee,
  Utensils,
  Waves,
  Flame,
  MapPin,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { FormSkeleton } from "@/components/ui/loading-skeletons";
import { useListing } from "@/hooks/queries/use-listings";
import { useProperty } from "@/hooks/queries/use-properties";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/owner/listings/$id/preview")({
  component: ListingPreviewPage,
});

type Platform = "airbnb" | "booking" | "vrbo";

const PLATFORMS: {
  id: Platform;
  label: string;
  accent: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  priceBtn: string;
}[] = [
  {
    id: "airbnb",
    label: "Airbnb",
    accent: "text-rose-600",
    accentBg: "bg-rose-600",
    accentBorder: "border-rose-600",
    accentText: "text-rose-600",
    priceBtn: "bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700",
  },
  {
    id: "booking",
    label: "Booking.com",
    accent: "text-blue-700",
    accentBg: "bg-blue-700",
    accentBorder: "border-blue-700",
    accentText: "text-blue-700",
    priceBtn: "bg-blue-700 hover:bg-blue-800",
  },
  {
    id: "vrbo",
    label: "Vrbo",
    accent: "text-teal-600",
    accentBg: "bg-teal-600",
    accentBorder: "border-teal-600",
    accentText: "text-teal-600",
    priceBtn: "bg-teal-600 hover:bg-teal-700",
  },
];

const FACILITY_KEYS = [
  { icon: Wifi, key: "wifi" },
  { icon: Car, key: "parking" },
  { icon: Wind, key: "ac" },
  { icon: Tv, key: "tv" },
  { icon: Coffee, key: "coffee" },
  { icon: Utensils, key: "kitchen" },
  { icon: Waves, key: "washer" },
  { icon: Flame, key: "heating" },
] as const;

function ListingPreviewPage() {
  const { t, i18n } = useTranslation();
  const { id } = Route.useParams();
  const { role, currentUser } = useAuth();
  const navigate = useNavigate();
  const [platform, setPlatform] = useState<Platform>("airbnb");

  const listingQuery = useListing(id);
  const listing = listingQuery.data;
  const propertyQuery = useProperty(listing?.property_id ?? "");
  const property = propertyQuery.data;

  if (role !== "OWNER") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("common.accessRestrictedOwner")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            {t("common.backToDashboard")}
          </Button>
        }
      />
    );
  }

  if (listingQuery.isPending || (listing && propertyQuery.isPending)) {
    return <FormSkeleton />;
  }

  const notFound =
    (listingQuery.error instanceof ApiError && listingQuery.error.status === 404) ||
    (propertyQuery.error instanceof ApiError && propertyQuery.error.status === 404);
  if (!notFound && (listingQuery.isError || propertyQuery.isError)) {
    return (
      <QueryErrorState
        onRetry={() => {
          if (listingQuery.isError) void listingQuery.refetch();
          if (propertyQuery.isError) void propertyQuery.refetch();
        }}
      />
    );
  }

  if (!listing || !property) {
    return (
      <EmptyState
        title={t("listingPreview.notFoundTitle")}
        description={t("listingPreview.notFoundDesc")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/owner/properties" })}>
            {t("listingPreview.backToProperties")}
          </Button>
        }
      />
    );
  }

  if (property.owner_id !== currentUser.id) {
    return (
      <EmptyState title={t("common.accessRestricted")} description={t("listingPreview.notYours")} />
    );
  }

  const activePlatform = PLATFORMS.find((p) => p.id === platform)!;
  const houseRules = i18n.t("listingPreview.houseRulesList", { returnObjects: true }) as string[];

  const agentName = listing.assigned_agent_name;
  const agentInitials = agentName
    ? agentName
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "AG";
  // The API returns photos ordered by position.
  const detailPhotos = listing.photos.map((p) => p.url);
  const heroUrl = detailPhotos[0] ?? property.thumbnail_url;
  // Four grid cells: the photos after the hero, padded with placeholders.
  const gridPhotos = ["a", "b", "c", "d"].map(
    (k, i) => detailPhotos[i + 1] ?? `https://picsum.photos/seed/${property.id}-${k}/600/400`,
  );

  return (
    <div className="-m-6 md:-m-8">
      {/* Preview banner */}
      <div className="bg-yellow-100 dark:bg-yellow-900/40 border-b border-yellow-300 dark:border-yellow-700 text-yellow-900 dark:text-yellow-100 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Eye className="h-4 w-4" />
          <span>{t("listingPreview.banner")}</span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="text-yellow-900 dark:text-yellow-100 hover:bg-yellow-200"
          onClick={() => navigate({ to: "/owner/properties" })}
        >
          <X className="h-4 w-4" />
          {t("listingPreview.close")}
        </Button>
      </div>

      {/* Platform tabs */}
      <div className="bg-card border-b border-border px-4 md:px-8">
        <div className="max-w-6xl mx-auto flex gap-1">
          {PLATFORMS.map((p) => {
            const isActive = p.id === platform;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlatform(p.id)}
                className={cn(
                  "px-4 py-3 text-sm font-medium transition border-b-2",
                  isActive
                    ? `${p.accentText} ${p.accentBorder}`
                    : "text-muted-foreground border-transparent hover:text-foreground",
                )}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Listing content */}
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 space-y-6">
        {/* Hero photo */}
        <div className="rounded-xl overflow-hidden">
          {heroUrl ? (
            <img src={heroUrl} alt={property.name} className="w-full h-[320px] object-cover" />
          ) : (
            <div className="w-full h-[320px] bg-muted" aria-hidden />
          )}
        </div>

        {/* Photo grid 2x2 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {gridPhotos.map((src, i) => (
            <img
              key={i}
              src={src}
              alt={`${property.name} ${i + 1}`}
              className="w-full h-32 md:h-40 object-cover rounded-lg"
              loading="lazy"
            />
          ))}
        </div>

        {/* Title + meta + sidebar */}
        <div className="grid gap-6 md:grid-cols-[1fr_320px]">
          {/* Main column */}
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-foreground">{property.name}</h1>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4" />
                <span>
                  {property.city}, {t("listingPreview.country")}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Star className={cn("h-4 w-4 fill-current", activePlatform.accentText)} />
                <span className="font-semibold text-foreground">4.87</span>
                <span className="text-muted-foreground">
                  {t("listingPreview.reviews", { count: 124 })}
                </span>
              </div>
            </div>

            <hr className="border-border" />

            {/* Host */}
            <div className="flex items-center gap-3">
              <Avatar className="h-12 w-12">
                <AvatarFallback className={cn("text-white", activePlatform.accentBg)}>
                  {agentInitials}
                </AvatarFallback>
              </Avatar>
              <div>
                <div className="text-sm text-muted-foreground">{t("listingPreview.hostedBy")}</div>
                <div className="font-semibold text-foreground">
                  {agentName || t("listingPreview.unknownAgent")}
                </div>
              </div>
            </div>

            {/* Key stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-border">
              <Stat
                icon={Users}
                value={property.max_guests ?? 0}
                label={t("listingPreview.guests")}
              />
              <Stat icon={Bed} value={property.rooms ?? 0} label={t("listingPreview.bedrooms")} />
              <Stat
                icon={Bath}
                value={property.bathrooms ?? 0}
                label={t("listingPreview.bathrooms")}
              />
              <Stat
                icon={Maximize}
                value={property.floor_area ?? 0}
                label={t("listingPreview.sqm")}
              />
            </div>

            {/* Description */}
            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">
                {t("listingPreview.aboutProperty")}
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t("listingPreview.description")}
              </p>
            </section>

            <hr className="border-border" />

            {/* Facilities */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">
                {t("listingPreview.facilities")}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {FACILITY_KEYS.map((f) => (
                  <div key={f.key} className="flex items-center gap-2 text-sm text-foreground">
                    <f.icon className={cn("h-5 w-5", activePlatform.accentText)} />
                    <span>{t(`listingPreview.facilitiesList.${f.key}`)}</span>
                  </div>
                ))}
              </div>
            </section>

            <hr className="border-border" />

            {/* House rules */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">
                {t("listingPreview.houseRules")}
              </h2>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {houseRules.map((rule, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className={cn(
                        "inline-block w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0",
                        activePlatform.accentBg,
                      )}
                    />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Pricing sidebar */}
          <div className="md:sticky md:top-24 md:self-start">
            <Card className={cn("border-2", activePlatform.accentBorder)}>
              <CardContent className="p-6 space-y-4">
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-foreground">189 RON</span>
                  <span className="text-sm text-muted-foreground">
                    {t("listingPreview.perNight")}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground border border-border rounded-md p-3 space-y-1">
                  <div className="flex justify-between">
                    <span>{t("listingPreview.nightsMath", { price: 189, nights: 5 })}</span>
                    <span>945 RON</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("listingPreview.cleaningFee")}</span>
                    <span>80 RON</span>
                  </div>
                  <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border mt-1">
                    <span>{t("listingPreview.total")}</span>
                    <span>1.025 RON</span>
                  </div>
                </div>
                <Button
                  className={cn("w-full text-white font-semibold", activePlatform.priceBtn)}
                  disabled
                >
                  {t("listingPreview.bookNow")}
                </Button>
                <p className="text-xs text-center text-muted-foreground">
                  {t("listingPreview.decorativeButton")}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, value, label }: { icon: typeof Users; value: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-5 w-5 text-muted-foreground" />
      <div className="text-sm">
        <span className="font-semibold text-foreground">{value}</span>
        <span className="text-muted-foreground ml-1">{label}</span>
      </div>
    </div>
  );
}
