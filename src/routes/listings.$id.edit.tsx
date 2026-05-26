import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  CheckCircle2,
  Circle,
  Clock,
  XCircle,
  Image as ImageIcon,
  Upload,
  FileText,
  Send,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Save,
  ShieldCheck,
  Mail,
  X,
  CalendarPlus,
} from "lucide-react";
import { listings, properties, users } from "@/data/mockData";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { FormSkeleton } from "@/components/ui/loading-skeletons";

const PROPERTY_TYPES = ["Apartament", "Vilă", "Casă", "Cameră", "Studio"] as const;
const OFFER_TYPES = ["Toată proprietatea", "Cameră privată", "Cameră comună"] as const;
const ROMANIAN_COUNTIES = [
  "Alba","Arad","Argeș","Bacău","Bihor","Bistrița-Năsăud","Botoșani","Brașov","Brăila","București",
  "Buzău","Caraș-Severin","Călărași","Cluj","Constanța","Covasna","Dâmbovița","Dolj","Galați","Giurgiu",
  "Gorj","Harghita","Hunedoara","Ialomița","Iași","Ilfov","Maramureș","Mehedinți","Mureș","Neamț",
  "Olt","Prahova","Satu Mare","Sălaj","Sibiu","Suceava","Teleorman","Timiș","Tulcea","Vaslui","Vâlcea","Vrancea",
] as const;
const MAX_TITLE = 80;
const MAX_TAGLINE = 40;
const MAX_DESCRIPTION = 1000;

export const Route = createFileRoute("/listings/$id/edit")({
  component: ListingEditorPage,
});

const AMENITIES = [
  "WiFi",
  "Parcare",
  "Piscină",
  "AC",
  "Bucătărie",
  "Mașină spălat",
  "TV",
  "Balcon",
] as const;

const PHOTO_SLOTS = 8;
const REQUIRED_PHOTOS = 10;
const MIN_DESCRIPTION_CHARS = 200;

const MOCK_DOCUMENTS = [
  { name: "Contract proprietate.pdf", size: "245 KB" },
  { name: "Autorizație turism.pdf", size: "182 KB" },
  { name: "Buletin proprietar.pdf", size: "98 KB" },
];

// Mock blocked dates for the calendar (day-of-month ints)
const BLOCKED_DAYS = new Set([3, 4, 5, 12, 13, 18, 25, 26, 27]);

interface FormState {
  title: string;
  tagline: string;
  description: string;
  propertyType: string;
  offerType: string;
  street: string;
  streetNumber: string;
  city: string;
  county: string;
  postalCode: string;
  showExactAddress: boolean;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  area: number;
  photos: (string | null)[];
  amenities: Record<string, boolean>;
  pricing: {
    minPrice: string;
    defaultPrice: string;
    maxPrice: string;
    weekendEnabled: boolean;
    weekendPrice: string;
    minStay: string;
    maxStay: string;
    cleaningFee: string;
    cityTax: string;
    deposit: string;
    petFeeEnabled: boolean;
    petFee: string;
  };
  houseRules: string;
  calendarTouched: boolean;
  calendar: {
    defaultAvailability: "available" | "blocked";
    blockedPeriods: { id: string; start: string; end: string; label?: string }[];
    checkinFrom: string;
    checkoutUntil: string;
    checkinDays: Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", boolean>;
    prepTime: "0" | "1" | "2";
    checkinInfo: string;
    checkoutInfo: string;
  };
}

function initialState(title: string, property?: { city?: string; county?: string; address?: string; property_type?: string; rooms?: number; bathrooms?: number; max_guests?: number; floor_area?: number }): FormState {
  return {
    title,
    tagline: "",
    description: "",
    propertyType: property?.property_type ?? "",
    offerType: "Toată proprietatea",
    street: property?.address ?? "",
    streetNumber: "",
    city: property?.city ?? "",
    county: property?.county ?? "",
    postalCode: "",
    showExactAddress: false,
    maxGuests: property?.max_guests ?? 2,
    bedrooms: property?.rooms ?? 1,
    beds: property?.rooms ?? 1,
    bathrooms: property?.bathrooms ?? 1,
    area: property?.floor_area ?? 50,
    photos: Array(PHOTO_SLOTS).fill(null),
    amenities: AMENITIES.reduce(
      (acc, a) => ({ ...acc, [a]: false }),
      {} as Record<string, boolean>,
    ),
    pricing: {
      minPrice: "",
      defaultPrice: "",
      maxPrice: "",
      weekendEnabled: false,
      weekendPrice: "",
      minStay: "1",
      maxStay: "30",
      cleaningFee: "",
      cityTax: "",
      deposit: "",
      petFeeEnabled: false,
      petFee: "",
    },
    houseRules: "",
    calendarTouched: false,
    calendar: {
      defaultAvailability: "blocked",
      blockedPeriods: [
        { id: "bp-1", start: "2025-07-15", end: "2025-07-20", label: "Blocat" },
        { id: "bp-2", start: "2025-08-01", end: "2025-08-05", label: "Mentenanță" },
      ],
      checkinFrom: "15:00",
      checkoutUntil: "11:00",
      checkinDays: { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, sun: true },
      prepTime: "0",
      checkinInfo: "",
      checkoutInfo: "",
    },
  };
}

function ListingEditorPage() {
  const { id } = Route.useParams();
  const { role, isLoading } = useAuth();
  const listing = listings.find((l) => l.id === id);
  const property = listing ? properties.find((p) => p.id === listing.property_id) : undefined;

  const owner = property ? users.find((u) => u.id === property.owner_id) : undefined;
  const ownerVerified = true;

  const [state, setState] = useState<FormState>(() =>
    initialState(listing?.title ?? "Listare nouă", property),
  );

  const photoCount = state.photos.filter(Boolean).length;
  const amenitiesChecked = Object.values(state.amenities).filter(Boolean).length;

  // Section completion logic
  const sections = useMemo(
    () => {
      const generalDone =
        state.title.trim().length > 0 &&
        state.description.trim().length >= MIN_DESCRIPTION_CHARS;
      const pricingDone =
        Number(state.pricing.minPrice) > 0 &&
        Number(state.pricing.defaultPrice) > 0 &&
        Number(state.pricing.cleaningFee) >= 0 &&
        Number(state.pricing.cityTax) >= 0 &&
        state.pricing.cleaningFee !== "" &&
        state.pricing.cityTax !== "";

      return [
        {
          key: "general",
          label: "Informații generale",
          status: generalDone ? "done" : "missing",
          hint: generalDone ? "completat" : "necompletat",
        },
        {
          key: "photos",
          label: "Poze",
          status:
            photoCount >= REQUIRED_PHOTOS
              ? "done"
              : photoCount > 0
                ? "partial"
                : "missing",
          hint: `${photoCount}/${REQUIRED_PHOTOS}`,
        },
        {
          key: "amenities",
          label: "Facilități",
          status: amenitiesChecked >= 3 ? "done" : "missing",
          hint: amenitiesChecked >= 3 ? "completat" : `${amenitiesChecked} selectate`,
        },
        {
          key: "pricing",
          label: "Prețuri",
          status: pricingDone ? "done" : "missing",
          hint: pricingDone ? "completat" : "necompletat",
        },
        {
          key: "rules",
          label: "Reguli casă",
          status: state.houseRules.trim().length > 20 ? "done" : "missing",
          hint: state.houseRules.trim().length > 20 ? "completat" : "necompletat",
        },
        (() => {
          const cal = state.calendar;
          const hasDays = Object.values(cal.checkinDays).some(Boolean);
          const hasInfo = cal.checkinInfo.trim().length >= 20;
          const calendarDone = !!cal.defaultAvailability && hasDays && hasInfo;
          return {
            key: "calendar",
            label: "Calendar",
            status: calendarDone ? "done" : "missing",
            hint: calendarDone ? "completat" : "necompletat",
          } as const;
        })(),
        {
          key: "documents",
          label: "Documente",
          status: "done" as const,
          hint: `${MOCK_DOCUMENTS.length} încărcate`,
        },
      ] as const;
    },
    [state, photoCount, amenitiesChecked],
  );

  if (role !== "AGENT") {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <h2 className="text-xl font-semibold">Acces restricționat</h2>
        <p className="text-muted-foreground">
          Doar utilizatorii cu rol Agent pot edita listing-uri.
        </p>
        <Button asChild variant="outline">
          <Link to="/">Înapoi la panou</Link>
        </Button>
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <h2 className="text-xl font-semibold">Listare inexistentă</h2>
        <Button asChild variant="outline">
          <Link to="/">Înapoi la panou</Link>
        </Button>
      </div>
    );
  }

  const completedCount = sections.filter((s) => s.status === "done").length;
  const overallProgress = Math.round((completedCount / sections.length) * 100);
  const canSubmit = overallProgress === 100;

  function uploadPhoto(idx: number) {
    setState((s) => {
      const photos = [...s.photos];
      photos[idx] = `https://picsum.photos/seed/photo-${id}-${idx}/600/400`;
      return { ...s, photos };
    });
  }

  function removePhoto(idx: number) {
    setState((s) => {
      const photos = [...s.photos];
      photos[idx] = null;
      return { ...s, photos };
    });
  }

  return (
    <TooltipProvider>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Button asChild variant="ghost" size="icon" className="mt-1">
              <Link to="/">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                Editare listing
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {property?.name ?? listing.title} · {property?.city}
              </p>
            </div>
          </div>
          <Badge variant="outline">Mockup</Badge>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          {/* LEFT: 60% (3 of 5) */}
          <div className="lg:col-span-3">
            <Card>
              <CardContent className="p-6">
                {isLoading ? (
                  <FormSkeleton />
                ) : (
                <Tabs defaultValue="general">
                  <TabsList className="flex flex-wrap h-auto gap-1">
                    <TabsTrigger value="general">Informații generale</TabsTrigger>
                    <TabsTrigger value="photos">Poze</TabsTrigger>
                    <TabsTrigger value="amenities">Facilități</TabsTrigger>
                    <TabsTrigger value="pricing">Prețuri</TabsTrigger>
                    <TabsTrigger value="rules">Reguli casă</TabsTrigger>
                    <TabsTrigger value="calendar">Calendar</TabsTrigger>
                    <TabsTrigger value="documents">Documente</TabsTrigger>
                  </TabsList>

                  {/* General */}
                  <TabsContent value="general" className="mt-6 space-y-6">
                    {/* Titlu listing */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="title">Titlu listing</Label>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {state.title.length}/{MAX_TITLE}
                        </span>
                      </div>
                      <Input
                        id="title"
                        maxLength={MAX_TITLE}
                        value={state.title}
                        onChange={(e) => setState((s) => ({ ...s, title: e.target.value }))}
                      />
                    </div>

                    {/* Tagline */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="tagline">Titlu scurt / tagline</Label>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {state.tagline.length}/{MAX_TAGLINE}
                        </span>
                      </div>
                      <Input
                        id="tagline"
                        maxLength={MAX_TAGLINE}
                        placeholder="Ex: Apartament boutique, 5 min de centru"
                        value={state.tagline}
                        onChange={(e) => setState((s) => ({ ...s, tagline: e.target.value }))}
                      />
                      <p className="text-xs text-muted-foreground">
                        Afișat pe cardurile OTA.
                      </p>
                    </div>

                    {/* Descriere */}
                    <div className="space-y-2">
                      <Label htmlFor="description">Descriere completă</Label>
                      <div className="relative">
                        <Textarea
                          id="description"
                          rows={10}
                          maxLength={MAX_DESCRIPTION}
                          placeholder="Descrie proprietatea, camerele, vecinătatea, atracțiile turistice din apropiere..."
                          value={state.description}
                          onChange={(e) =>
                            setState((s) => ({ ...s, description: e.target.value }))
                          }
                        />
                        <span
                          className={cn(
                            "absolute bottom-2 right-3 text-xs tabular-nums bg-background/80 px-1 rounded",
                            state.description.length < MIN_DESCRIPTION_CHARS
                              ? "text-orange-600"
                              : "text-emerald-600",
                          )}
                        >
                          {state.description.length}/{MAX_DESCRIPTION}
                        </span>
                      </div>
                      {state.description.length < MIN_DESCRIPTION_CHARS && (
                        <p className="text-xs text-muted-foreground">
                          Mai sunt {MIN_DESCRIPTION_CHARS - state.description.length} caractere până la minimul de {MIN_DESCRIPTION_CHARS}.
                        </p>
                      )}
                    </div>

                    {/* Tip proprietate + ofertă */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Tip proprietate</Label>
                        <Select
                          value={state.propertyType}
                          onValueChange={(v) => setState((s) => ({ ...s, propertyType: v }))}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selectează" />
                          </SelectTrigger>
                          <SelectContent>
                            {PROPERTY_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>{t}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Tip ofertă</Label>
                        <Select
                          value={state.offerType}
                          onValueChange={(v) => setState((s) => ({ ...s, offerType: v }))}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selectează" />
                          </SelectTrigger>
                          <SelectContent>
                            {OFFER_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>{t}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Section: Locație */}
                    <div className="space-y-4">
                      <SectionDivider title="Locație" />
                      <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                        <div className="space-y-2 sm:col-span-4">
                          <Label htmlFor="street">Adresă stradă</Label>
                          <Input
                            id="street"
                            value={state.street}
                            onChange={(e) => setState((s) => ({ ...s, street: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="streetNumber">Număr</Label>
                          <Input
                            id="streetNumber"
                            value={state.streetNumber}
                            onChange={(e) => setState((s) => ({ ...s, streetNumber: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="city">Oraș</Label>
                          <Input
                            id="city"
                            value={state.city}
                            onChange={(e) => setState((s) => ({ ...s, city: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label>Județ</Label>
                          <Select
                            value={state.county}
                            onValueChange={(v) => setState((s) => ({ ...s, county: v }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selectează județul" />
                            </SelectTrigger>
                            <SelectContent>
                              {ROMANIAN_COUNTIES.map((c) => (
                                <SelectItem key={c} value={c}>{c}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="postalCode">Cod poștal</Label>
                          <Input
                            id="postalCode"
                            value={state.postalCode}
                            onChange={(e) => setState((s) => ({ ...s, postalCode: e.target.value }))}
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-3 text-sm cursor-pointer">
                        <Checkbox
                          checked={state.showExactAddress}
                          onCheckedChange={(c) =>
                            setState((s) => ({ ...s, showExactAddress: c === true }))
                          }
                        />
                        <span>Afișează adresa exactă pe OTA</span>
                      </label>
                    </div>

                    {/* Section: Capacitate */}
                    <div className="space-y-4">
                      <SectionDivider title="Capacitate" />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <NumberStepper
                          label="Număr maxim oaspeți"
                          value={state.maxGuests}
                          min={1}
                          max={20}
                          onChange={(v) => setState((s) => ({ ...s, maxGuests: v }))}
                        />
                        <NumberStepper
                          label="Dormitoare"
                          value={state.bedrooms}
                          min={0}
                          max={20}
                          onChange={(v) => setState((s) => ({ ...s, bedrooms: v }))}
                        />
                        <NumberStepper
                          label="Paturi"
                          value={state.beds}
                          min={1}
                          max={30}
                          onChange={(v) => setState((s) => ({ ...s, beds: v }))}
                        />
                        <NumberStepper
                          label="Băi"
                          value={state.bathrooms}
                          min={0}
                          max={10}
                          onChange={(v) => setState((s) => ({ ...s, bathrooms: v }))}
                        />
                        <NumberStepper
                          label="Suprafață"
                          value={state.area}
                          min={1}
                          max={2000}
                          suffix="mp"
                          onChange={(v) => setState((s) => ({ ...s, area: v }))}
                        />
                      </div>
                    </div>

                    {/* Section: Proprietar */}
                    <div className="space-y-4">
                      <SectionDivider title="Proprietar" />
                      <div className="rounded-lg border bg-muted/20 p-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-full bg-primary/10 text-primary grid place-content-center text-sm font-semibold shrink-0">
                            {owner?.avatar_initials ?? "?"}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {owner?.name ?? "Proprietar necunoscut"}
                            </div>
                            <div className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                              <Mail className="h-3 w-3 shrink-0" />
                              {owner?.email ?? "—"}
                            </div>
                          </div>
                        </div>
                        {ownerVerified && (
                          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50 gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Date verificate
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Auto-save row */}
                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-xs text-muted-foreground">
                        Salvat automat acum 2 minute
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toast.success("Modificările au fost salvate.")}
                      >
                        <Save className="h-4 w-4 mr-2" />
                        Salvează manual
                      </Button>
                    </div>
                  </TabsContent>

                  {/* Photos */}
                  <TabsContent value="photos" className="mt-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-muted-foreground">
                        Încarcă cel puțin {REQUIRED_PHOTOS} poze de calitate.
                      </p>
                      <span className="text-sm font-medium">
                        {photoCount} / {REQUIRED_PHOTOS}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {state.photos.map((photo, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => (photo ? removePhoto(idx) : uploadPhoto(idx))}
                          className={cn(
                            "group relative aspect-[4/3] rounded-lg border-2 overflow-hidden transition-colors cursor-pointer",
                            photo
                              ? "border-transparent"
                              : "border-dashed border-muted-foreground/30 hover:border-primary hover:bg-primary/5",
                          )}
                        >
                          {photo ? (
                            <>
                              <img
                                src={photo}
                                alt={`Fotografie ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                                <span className="opacity-0 group-hover:opacity-100 text-white text-xs font-medium">
                                  Click pentru a șterge
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
                              <ImageIcon className="h-6 w-6" />
                              <span className="text-xs">Adaugă foto</span>
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </TabsContent>

                  {/* Amenities */}
                  <TabsContent value="amenities" className="mt-6">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {AMENITIES.map((a) => (
                        <label
                          key={a}
                          className={cn(
                            "flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors",
                            state.amenities[a]
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/40",
                          )}
                        >
                          <Checkbox
                            checked={state.amenities[a]}
                            onCheckedChange={(checked) =>
                              setState((s) => ({
                                ...s,
                                amenities: { ...s.amenities, [a]: checked === true },
                              }))
                            }
                          />
                          <span className="text-sm font-medium">{a}</span>
                        </label>
                      ))}
                    </div>
                  </TabsContent>

                  {/* Pricing */}
                  <TabsContent value="pricing" className="mt-6 space-y-6">
                    {(() => {
                      const p = state.pricing;
                      const setP = (patch: Partial<FormState["pricing"]>) =>
                        setState((s) => ({ ...s, pricing: { ...s.pricing, ...patch } }));
                      const nightly = Number(p.defaultPrice) || 189;
                      const cleaning = Number(p.cleaningFee) || 80;
                      const cityTaxPct = Number(p.cityTax) || 0;
                      const nights = 3;
                      const stay = nights * nightly;
                      const cityTaxAmt = Math.round((stay * cityTaxPct) / 100) || 15;
                      const guestTotal = stay + cleaning + cityTaxAmt;
                      const ownerNet = Math.round(guestTotal * 0.81);
                      return (
                        <>
                          <section className="space-y-4">
                            <h3 className="text-base font-semibold">Prețuri de bază</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <PricingField label="Preț pe noapte (RON)" value={p.defaultPrice} onChange={(v) => setP({ defaultPrice: v })} />
                              <PricingField label="Preț minim (RON)" value={p.minPrice} onChange={(v) => setP({ minPrice: v })} />
                              <PricingField label="Preț maxim (RON)" value={p.maxPrice} onChange={(v) => setP({ maxPrice: v })} />
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <Label>Preț weekend</Label>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground">+weekend pricing</span>
                                    <Switch checked={p.weekendEnabled} onCheckedChange={(v) => setP({ weekendEnabled: v })} />
                                  </div>
                                </div>
                                {p.weekendEnabled && (
                                  <div className="relative">
                                    <Input type="number" min={0} value={p.weekendPrice} onChange={(e) => setP({ weekendPrice: e.target.value })} className="pr-12" placeholder="0" />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">RON</span>
                                  </div>
                                )}
                              </div>
                              <div className="space-y-2">
                                <Label>Durată minimă ședere (nopți)</Label>
                                <Input type="number" min={1} value={p.minStay} onChange={(e) => setP({ minStay: e.target.value })} />
                              </div>
                              <div className="space-y-2">
                                <Label>Durată maximă ședere (nopți)</Label>
                                <Input type="number" min={1} value={p.maxStay} onChange={(e) => setP({ maxStay: e.target.value })} />
                              </div>
                            </div>
                          </section>

                          <Separator />

                          <section className="space-y-4">
                            <h3 className="text-base font-semibold">Tarife suplimentare</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <PricingField label="Taxă curățenie (RON)" value={p.cleaningFee} onChange={(v) => setP({ cleaningFee: v })} />
                              <div className="space-y-2">
                                <Label>Taxă oraș / taxă turist (%)</Label>
                                <div className="relative">
                                  <Input type="number" min={0} value={p.cityTax} onChange={(e) => setP({ cityTax: e.target.value })} className="pr-8" placeholder="0" />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                                </div>
                              </div>
                              <PricingField label="Depozit de garanție (RON)" value={p.deposit} onChange={(v) => setP({ deposit: v })} />
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <Label>Taxă animale de companie</Label>
                                  <Switch checked={p.petFeeEnabled} onCheckedChange={(v) => setP({ petFeeEnabled: v })} />
                                </div>
                                {p.petFeeEnabled && (
                                  <div className="relative">
                                    <Input type="number" min={0} value={p.petFee} onChange={(e) => setP({ petFee: e.target.value })} className="pr-12" placeholder="0" />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">RON</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </section>

                          <Separator />

                          <section className="space-y-3">
                            <h3 className="text-base font-semibold">Comisioane platformă</h3>
                            <div className="rounded-lg border bg-muted/50 p-4 space-y-2 text-sm text-muted-foreground">
                              <div className="flex justify-between"><span>Comision Airbnb</span><span className="font-medium text-foreground">3% (calculat automat)</span></div>
                              <div className="flex justify-between"><span>Comision Booking.com</span><span className="font-medium text-foreground">15% (calculat automat)</span></div>
                              <div className="flex justify-between"><span>Comision platformă</span><span className="font-medium text-foreground">10% (configurat de organizație)</span></div>
                            </div>
                          </section>

                          <Separator />

                          <section className="space-y-3">
                            <h3 className="text-base font-semibold">Previzualizare preț</h3>
                            <div className="rounded-lg border p-4 space-y-2 text-sm">
                              <div className="text-xs text-muted-foreground mb-2">Exemplu rezervare 3 nopți</div>
                              <div className="flex justify-between"><span>{nights} × {nightly} RON</span><span>{stay} RON</span></div>
                              <div className="flex justify-between"><span>Taxă curățenie</span><span>{cleaning} RON</span></div>
                              <div className="flex justify-between"><span>Taxă oraș</span><span>{cityTaxAmt} RON</span></div>
                              <Separator className="my-2" />
                              <div className="flex justify-between font-semibold"><span>Total oaspete</span><span>{guestTotal} RON</span></div>
                              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium"><span>Net proprietar (după comisioane)</span><span>{ownerNet} RON</span></div>
                            </div>
                          </section>
                        </>
                      );
                    })()}
                  </TabsContent>


                  {/* House rules */}
                  <TabsContent value="rules" className="mt-6 space-y-2">
                    <Label htmlFor="rules">Reguli casă</Label>
                    <Textarea
                      id="rules"
                      rows={10}
                      placeholder="Ex: Nu se fumează în interior. Animalele de companie sunt acceptate cu acord prealabil. Check-in după ora 15:00..."
                      value={state.houseRules}
                      onChange={(e) =>
                        setState((s) => ({ ...s, houseRules: e.target.value }))
                      }
                    />
                  </TabsContent>

                  {/* Calendar */}
                  <TabsContent value="calendar" className="mt-6">
                    <CalendarTab
                      value={state.calendar}
                      onChange={(updater) =>
                        setState((s) => ({
                          ...s,
                          calendarTouched: true,
                          calendar: updater(s.calendar),
                        }))
                      }
                    />
                  </TabsContent>

                  {/* Documents */}
                  <TabsContent value="documents" className="mt-6 space-y-4">
                    <div className="border-2 border-dashed border-muted-foreground/30 rounded-lg p-8 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer">
                      <Upload className="h-6 w-6" />
                      <span className="text-sm font-medium">
                        Trage fișiere aici sau click pentru a încărca
                      </span>
                      <span className="text-xs">PDF, JPG, PNG · max 10 MB</span>
                    </div>
                    <div className="space-y-2">
                      {MOCK_DOCUMENTS.map((d) => (
                        <div
                          key={d.name}
                          className="flex items-center justify-between rounded-md border bg-muted/20 p-3"
                        >
                          <div className="flex items-center gap-3">
                            <FileText className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <div className="text-sm font-medium">{d.name}</div>
                              <div className="text-xs text-muted-foreground">{d.size}</div>
                            </div>
                          </div>
                          <Badge variant="outline" className="text-emerald-700 border-emerald-200 bg-emerald-50">
                            Încărcat
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </TabsContent>
                </Tabs>
                )}
              </CardContent>
            </Card>
          </div>

          {/* RIGHT: 40% sticky checklist */}
          <div className="lg:col-span-2">
            <div className="lg:sticky lg:top-6 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Checklist completare</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-muted-foreground">Progres total</span>
                      <span className="text-sm font-semibold tabular-nums">
                        {overallProgress}% completat
                      </span>
                    </div>
                    <Progress value={overallProgress} />
                  </div>

                  <div className="space-y-2">
                    {sections.map((s) => (
                      <ChecklistRow
                        key={s.key}
                        label={s.label}
                        status={s.status}
                        hint={s.hint}
                      />
                    ))}
                  </div>

                  <div className="pt-2 border-t">
                    {canSubmit ? (
                      <Button className="w-full" size="lg">
                        <Send className="h-4 w-4 mr-2" />
                        Trimite spre aprobare
                      </Button>
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="block w-full">
                            <Button
                              className="w-full"
                              size="lg"
                              variant="secondary"
                              disabled
                            >
                              <Send className="h-4 w-4 mr-2" />
                              Trimite spre aprobare
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          Completează toate secțiunile pentru a putea trimite ({overallProgress}%
                          / 100%)
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

function PricingField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          type="number"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pr-12"
          placeholder="0"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
          RON
        </span>
      </div>
    </div>
  );
}

type SectionStatus = "done" | "partial" | "missing";

function ChecklistRow({
  label,
  status,
  hint,
}: {
  label: string;
  status: SectionStatus;
  hint: string;
}) {
  const Icon =
    status === "done" ? CheckCircle2 : status === "partial" ? Clock : XCircle;
  const iconColor =
    status === "done"
      ? "text-emerald-600"
      : status === "partial"
        ? "text-amber-600"
        : "text-red-600";
  const hintColor =
    status === "done"
      ? "text-muted-foreground"
      : status === "partial"
        ? "text-amber-600"
        : "text-red-600 font-medium";

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border bg-card px-3 py-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className={cn("h-4 w-4 shrink-0", iconColor)} />
        <span className="text-sm font-medium truncate">{label}</span>
      </div>
      <span className={cn("text-xs tabular-nums", hintColor)}>{hint}</span>
    </div>
  );
}

function MockCalendar({ onInteract }: { onInteract: () => void }) {
  const [monthOffset, setMonthOffset] = useState(0);
  const today = new Date();
  const view = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
  const monthLabel = view.toLocaleDateString("ro-RO", {
    month: "long",
    year: "numeric",
  });
  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  // Monday-first weekday index (0 = Monday)
  const firstDay = (new Date(view.getFullYear(), view.getMonth(), 1).getDay() + 6) % 7;

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            setMonthOffset((m) => m - 1);
            onInteract();
          }}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-sm font-medium capitalize">{monthLabel}</div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            setMonthOffset((m) => m + 1);
            onInteract();
          }}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground mb-1">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <div key={i} className="py-1">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((c, i) => {
          if (c === null) return <div key={i} />;
          const blocked = monthOffset === 0 && BLOCKED_DAYS.has(c);
          return (
            <button
              key={i}
              type="button"
              onClick={onInteract}
              className={cn(
                "aspect-square rounded-md text-sm flex items-center justify-center transition-colors cursor-pointer",
                blocked
                  ? "bg-muted text-muted-foreground line-through cursor-not-allowed"
                  : "hover:bg-primary/10 hover:text-primary",
              )}
              disabled={blocked}
            >
              {c}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-sm bg-muted" /> Indisponibil
        </span>
        <span className="flex items-center gap-2">
          <Circle className="h-3 w-3" /> Disponibil
        </span>
      </div>
    </div>
  );
}

function SectionDivider({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <Separator className="flex-1" />
    </div>
  );
}

function NumberStepper({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={() => onChange(clamp(value - 1))}
          disabled={value <= min}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <div className="relative flex-1">
          <Input
            type="number"
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(clamp(Number(e.target.value) || min))}
            className={cn("text-center", suffix && "pr-10")}
          />
          {suffix && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
              {suffix}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={() => onChange(clamp(value + 1))}
          disabled={value >= max}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
