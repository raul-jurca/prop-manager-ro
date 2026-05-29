import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

import { useAuth } from "@/lib/auth-context";
import { listings, properties, users } from "@/data/mockData";

export const Route = createFileRoute("/owner/listings/$id/preview")({
  component: ListingPreviewPage,
});

type Platform = "airbnb" | "booking" | "vrbo";

const PLATFORMS: { id: Platform; label: string; accent: string; accentBg: string; accentBorder: string; accentText: string; priceBtn: string }[] = [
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

const FACILITIES = [
  { icon: Wifi, label: "WiFi rapid" },
  { icon: Car, label: "Parcare gratuită" },
  { icon: Wind, label: "Aer condiționat" },
  { icon: Tv, label: "Smart TV" },
  { icon: Coffee, label: "Espressor" },
  { icon: Utensils, label: "Bucătărie utilată" },
  { icon: Waves, label: "Mașină de spălat" },
  { icon: Flame, label: "Încălzire" },
];

const HOUSE_RULES = [
  "Check-in: după ora 15:00",
  "Check-out: înainte de ora 11:00",
  "Fumatul este interzis în interior",
  "Nu sunt permise petrecerile sau evenimentele",
  "Animalele de companie nu sunt acceptate",
  "Liniștea trebuie respectată între 22:00 și 08:00",
];

const DESCRIPTION =
  "Bine ai venit în această proprietate elegantă, perfect amenajată pentru a-ți oferi confortul unei case departe de casă. Spațiul este luminos și aerisit, cu mobilier modern și finisaje de calitate superioară. Bucătăria complet utilată îți permite să prepari mese delicioase, iar zona de living invită la relaxare după o zi plină. Dormitorul principal dispune de un pat king-size cu lenjerie premium, garantând un somn odihnitor. Locația este excelentă, la doar câteva minute de principalele atracții turistice, restaurante și magazine. Transportul public este la îndemână, iar zona este sigură și liniștită. Indiferent dacă vii pentru o vacanță cu familia, o escapadă romantică sau o călătorie de afaceri, această proprietate îți va depăși așteptările. Te așteptăm cu drag!";

function ListingPreviewPage() {
  const { id } = Route.useParams();
  const { role, currentUser } = useAuth();
  const navigate = useNavigate();
  const [platform, setPlatform] = useState<Platform>("airbnb");

  const listing = useMemo(() => listings.find((l) => l.id === id), [id]);
  const property = useMemo(
    () => (listing ? properties.find((p) => p.id === listing.property_id) : undefined),
    [listing],
  );
  const agent = useMemo(
    () => (listing ? users.find((u) => u.id === listing.assigned_agent_id) : undefined),
    [listing],
  );

  if (role !== "OWNER") {
    return (
      <EmptyState
        title="Acces restricționat"
        description="Această pagină este disponibilă doar pentru rolul Proprietar."
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            Înapoi la panou
          </Button>
        }
      />
    );
  }

  if (!listing || !property) {
    return (
      <EmptyState
        title="Listing inexistent"
        description="Acest listing nu a fost găsit."
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/owner/properties" })}>
            Înapoi la proprietăți
          </Button>
        }
      />
    );
  }

  // Ownership check
  if (property.owner_id !== currentUser.id) {
    return (
      <EmptyState
        title="Acces restricționat"
        description="Această proprietate nu îți aparține."
      />
    );
  }

  const activePlatform = PLATFORMS.find((p) => p.id === platform)!;

  const heroUrl = property.thumbnail_url;
  const gridPhotos = [
    `https://picsum.photos/seed/${property.id}-a/600/400`,
    `https://picsum.photos/seed/${property.id}-b/600/400`,
    `https://picsum.photos/seed/${property.id}-c/600/400`,
    `https://picsum.photos/seed/${property.id}-d/600/400`,
  ];

  return (
    <div className="-m-6 md:-m-8">
      {/* Preview banner */}
      <div className="bg-yellow-100 dark:bg-yellow-900/40 border-b border-yellow-300 dark:border-yellow-700 text-yellow-900 dark:text-yellow-100 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Eye className="h-4 w-4" />
          <span>Previzualizare — Aceasta este o previzualizare a listing-ului tău (doar citire)</span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="text-yellow-900 dark:text-yellow-100 hover:bg-yellow-200"
          onClick={() => navigate({ to: "/owner/properties" })}
        >
          <X className="h-4 w-4" />
          Închide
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
          <img
            src={heroUrl}
            alt={property.name}
            className="w-full h-[320px] object-cover"
          />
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
                <span>{property.city}, România</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Star className={cn("h-4 w-4 fill-current", activePlatform.accentText)} />
                <span className="font-semibold text-foreground">4.87</span>
                <span className="text-muted-foreground">(124 recenzii)</span>
              </div>
            </div>

            <hr className="border-border" />

            {/* Host */}
            <div className="flex items-center gap-3">
              <Avatar className="h-12 w-12">
                <AvatarFallback className={cn("text-white", activePlatform.accentBg)}>
                  {agent?.avatar_initials ?? "AG"}
                </AvatarFallback>
              </Avatar>
              <div>
                <div className="text-sm text-muted-foreground">Hosted by</div>
                <div className="font-semibold text-foreground">{agent?.name ?? "Agent necunoscut"}</div>
              </div>
            </div>

            {/* Key stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-border">
              <Stat icon={Users} value={property.max_guests ?? 0} label="oaspeți" />
              <Stat icon={Bed} value={property.rooms ?? 0} label="dormitoare" />
              <Stat icon={Bath} value={property.bathrooms ?? 0} label="băi" />
              <Stat icon={Maximize} value={property.floor_area ?? 0} label="mp" />
            </div>

            {/* Description */}
            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">Despre proprietate</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{DESCRIPTION}</p>
            </section>

            <hr className="border-border" />

            {/* Facilities */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">Facilități</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {FACILITIES.map((f) => (
                  <div key={f.label} className="flex items-center gap-2 text-sm text-foreground">
                    <f.icon className={cn("h-5 w-5", activePlatform.accentText)} />
                    <span>{f.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <hr className="border-border" />

            {/* House rules */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">Reguli casei</h2>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {HOUSE_RULES.map((rule, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className={cn("inline-block w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0", activePlatform.accentBg)} />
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
                  <span className="text-sm text-muted-foreground">/ noapte</span>
                </div>
                <div className="text-xs text-muted-foreground border border-border rounded-md p-3 space-y-1">
                  <div className="flex justify-between">
                    <span>189 RON × 5 nopți</span>
                    <span>945 RON</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxă de curățenie</span>
                    <span>80 RON</span>
                  </div>
                  <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border mt-1">
                    <span>Total</span>
                    <span>1.025 RON</span>
                  </div>
                </div>
                <Button
                  className={cn("w-full text-white font-semibold", activePlatform.priceBtn)}
                  disabled
                >
                  Rezervă acum
                </Button>
                <p className="text-xs text-center text-muted-foreground">
                  Buton decorativ — previzualizare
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
