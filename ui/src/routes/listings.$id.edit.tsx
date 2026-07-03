import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { listings, properties, users, type ListingStatus } from "@/data/mockData";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { FormSkeleton } from "@/components/ui/loading-skeletons";

const PROPERTY_TYPES = ["Apartment", "Villa", "House", "Room", "Studio"] as const;
const OFFER_TYPES = ["Entire property", "Private room", "Shared room"] as const;
const ROMANIAN_COUNTIES = [
  "Alba",
  "Arad",
  "Argeș",
  "Bacău",
  "Bihor",
  "Bistrița-Năsăud",
  "Botoșani",
  "Brașov",
  "Brăila",
  "București",
  "Buzău",
  "Caraș-Severin",
  "Călărași",
  "Cluj",
  "Constanța",
  "Covasna",
  "Dâmbovița",
  "Dolj",
  "Galați",
  "Giurgiu",
  "Gorj",
  "Harghita",
  "Hunedoara",
  "Ialomița",
  "Iași",
  "Ilfov",
  "Maramureș",
  "Mehedinți",
  "Mureș",
  "Neamț",
  "Olt",
  "Prahova",
  "Satu Mare",
  "Sălaj",
  "Sibiu",
  "Suceava",
  "Teleorman",
  "Timiș",
  "Tulcea",
  "Vaslui",
  "Vâlcea",
  "Vrancea",
] as const;
const MAX_TITLE = 80;
const MAX_TAGLINE = 40;
const MAX_DESCRIPTION = 1000;

export const Route = createFileRoute("/listings/$id/edit")({
  component: ListingEditorPage,
});

const AMENITIES = [
  "WiFi",
  "Parking",
  "Pool",
  "AC",
  "Kitchen",
  "Washing machine",
  "TV",
  "Balcony",
] as const;

const PHOTO_SLOTS = 8;
const REQUIRED_PHOTOS = 10;
const MIN_DESCRIPTION_CHARS = 200;

const MOCK_DOCUMENTS = [
  { name: "Contract proprietate.pdf", size: "245 KB" },
  { name: "Tourism authorization.pdf", size: "182 KB" },
  { name: "Buletin proprietar.pdf", size: "98 KB" },
];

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
  documents: Record<string, { fileName: string; uploadedAt: string } | null>;
}

export const REQUIRED_DOCS = [
  {
    key: "contract",
    name: "Property contract",
    desc: "Ownership deed or rental contract",
    required: true,
  },
  { key: "autorizatie", name: "Hotel authorization", desc: "Operating license", required: true },
  { key: "energetic", name: "Energy certificate", desc: "Property energy class", required: true },
  { key: "buletin", name: "Owner ID card", desc: "Copy of owner's ID", required: true },
  { key: "iban", name: "Owner IBAN", desc: "Bank document for payments", required: true },
  { key: "asigurare", name: "Property insurance", desc: "Insurance policy", required: false },
  {
    key: "poze-pro",
    name: "Professional interior photos",
    desc: "Photos by professional photographer",
    required: false,
  },
] as const;

function initialState(
  title: string,
  property?: {
    city?: string;
    county?: string;
    address?: string;
    property_type?: string;
    rooms?: number;
    bathrooms?: number;
    max_guests?: number;
    floor_area?: number;
  },
): FormState {
  return {
    title,
    tagline: "",
    description: "",
    propertyType: property?.property_type ?? "",
    offerType: "Entire property",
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
        { id: "bp-1", start: "2025-07-15", end: "2025-07-20", label: "Blocked" },
        { id: "bp-2", start: "2025-08-01", end: "2025-08-05", label: "Maintenance" },
      ],
      checkinFrom: "15:00",
      checkoutUntil: "11:00",
      checkinDays: { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, sun: true },
      prepTime: "0",
      checkinInfo: "",
      checkoutInfo: "",
    },
    documents: {
      contract: { fileName: "Contract-proprietate.pdf", uploadedAt: "2025-04-12" },
      autorizatie: { fileName: "Autorizatie-turism.pdf", uploadedAt: "2025-04-14" },
      energetic: { fileName: "Certificat-energetic.pdf", uploadedAt: "2025-04-15" },
      buletin: null,
      iban: null,
      asigurare: null,
      "poze-pro": null,
    },
  };
}

function ListingEditorPage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const { role, isLoading } = useAuth();
  const listing = listings.find((l) => l.id === id);
  const property = listing ? properties.find((p) => p.id === listing.property_id) : undefined;

  const owner = property ? users.find((u) => u.id === property.owner_id) : undefined;
  const ownerVerified = true;

  const [currentStatus, setCurrentStatus] = useState<ListingStatus | undefined>(listing?.status);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<"confirm" | "loading" | "success">("confirm");

  const [state, setState] = useState<FormState>(() =>
    initialState(listing?.title ?? "New listing", property),
  );

  const photoCount = state.photos.filter(Boolean).length;
  const amenitiesChecked = Object.values(state.amenities).filter(Boolean).length;

  // Section completion logic
  const sections = useMemo(() => {
    const generalDone =
      state.title.trim().length > 0 && state.description.trim().length >= MIN_DESCRIPTION_CHARS;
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
        label: t("agent.editor.sections.general"),
        status: generalDone ? "done" : "missing",
        hint: generalDone ? t("agent.editor.hints.complete") : t("agent.editor.hints.incomplete"),
      },
      {
        key: "photos",
        label: t("agent.editor.sections.photos"),
        status: photoCount >= REQUIRED_PHOTOS ? "done" : photoCount > 0 ? "partial" : "missing",
        hint: `${photoCount}/${REQUIRED_PHOTOS}`,
      },
      {
        key: "amenities",
        label: t("agent.editor.sections.amenities"),
        status: amenitiesChecked >= 3 ? "done" : "missing",
        hint:
          amenitiesChecked >= 3
            ? t("agent.editor.hints.complete")
            : t("agent.editor.hints.selected", { count: amenitiesChecked }),
      },
      {
        key: "pricing",
        label: t("agent.editor.sections.pricing"),
        status: pricingDone ? "done" : "missing",
        hint: pricingDone ? t("agent.editor.hints.complete") : t("agent.editor.hints.incomplete"),
      },
      {
        key: "rules",
        label: t("agent.editor.sections.rules"),
        status: state.houseRules.trim().length > 20 ? "done" : "missing",
        hint:
          state.houseRules.trim().length > 20
            ? t("agent.editor.hints.complete")
            : t("agent.editor.hints.incomplete"),
      },
      (() => {
        const cal = state.calendar;
        const hasDays = Object.values(cal.checkinDays).some(Boolean);
        const hasInfo = cal.checkinInfo.trim().length >= 20;
        const calendarDone = !!cal.defaultAvailability && hasDays && hasInfo;
        return {
          key: "calendar",
          label: t("agent.editor.sections.calendar"),
          status: calendarDone ? "done" : "missing",
          hint: calendarDone
            ? t("agent.editor.hints.complete")
            : t("agent.editor.hints.incomplete"),
        } as const;
      })(),
      (() => {
        const requiredKeys = REQUIRED_DOCS.filter((d) => d.required).map((d) => d.key);
        const uploadedReq = requiredKeys.filter((k) => state.documents[k]).length;
        const done = uploadedReq === requiredKeys.length;
        return {
          key: "documents",
          label: t("agent.editor.sections.documents"),
          status: (done ? "done" : uploadedReq > 0 ? "partial" : "missing") as
            | "done"
            | "partial"
            | "missing",
          hint: t("agent.editor.hints.requiredCount", {
            n: uploadedReq,
            total: requiredKeys.length,
          }),
        } as const;
      })(),
    ] as const;
  }, [state, photoCount, amenitiesChecked, t]);

  if (role !== "AGENT") {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <h2 className="text-xl font-semibold">{t("agent.editor.accessRestricted")}</h2>
        <p className="text-muted-foreground">{t("agent.editor.accessRestrictedAgent")}</p>
        <Button asChild variant="outline">
          <Link to="/">{t("agent.editor.backToDashboard")}</Link>
        </Button>
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <h2 className="text-xl font-semibold">{t("agent.editor.listingNotFound")}</h2>
        <Button asChild variant="outline">
          <Link to="/">{t("agent.editor.backToDashboard")}</Link>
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
                {t("agent.editor.title")}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {property?.name ?? listing.title} · {property?.city}
              </p>
            </div>
          </div>
          <Badge variant="outline">{t("common.demo")}</Badge>
        </div>

        {currentStatus === "RETURNED_TO_AGENT" && listing.return_reason && (
          <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4 space-y-2">
            <div className="flex items-center gap-2 text-red-800 dark:text-red-300 font-semibold">
              <AlertTriangle className="h-4 w-4" />
              {t("agent.editor.returnedBanner")}
            </div>
            <blockquote className="border-l-4 border-red-400 pl-3 text-sm text-red-900/90 dark:text-red-200/90 italic">
              {listing.return_reason}
            </blockquote>
            <p className="text-xs text-red-700 dark:text-red-300/80">
              {t("agent.editor.returnedHint")}
            </p>
          </div>
        )}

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
                      <TabsTrigger value="general">
                        {t("agent.editor.sections.general")}
                      </TabsTrigger>
                      <TabsTrigger value="photos">{t("agent.editor.sections.photos")}</TabsTrigger>
                      <TabsTrigger value="amenities">
                        {t("agent.editor.sections.amenities")}
                      </TabsTrigger>
                      <TabsTrigger value="pricing">
                        {t("agent.editor.sections.pricing")}
                      </TabsTrigger>
                      <TabsTrigger value="rules">{t("agent.editor.sections.rules")}</TabsTrigger>
                      <TabsTrigger value="calendar">
                        {t("agent.editor.sections.calendar")}
                      </TabsTrigger>
                      <TabsTrigger value="documents">
                        {t("agent.editor.sections.documents")}
                      </TabsTrigger>
                    </TabsList>

                    {/* General */}
                    <TabsContent value="general" className="mt-6 space-y-6">
                      {/* Titlu listing */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="title">{t("agent.editor.general.title")}</Label>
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
                          <Label htmlFor="tagline">{t("agent.editor.general.tagline")}</Label>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {state.tagline.length}/{MAX_TAGLINE}
                          </span>
                        </div>
                        <Input
                          id="tagline"
                          maxLength={MAX_TAGLINE}
                          placeholder={t("agent.editor.general.taglinePlaceholder")}
                          value={state.tagline}
                          onChange={(e) => setState((s) => ({ ...s, tagline: e.target.value }))}
                        />
                        <p className="text-xs text-muted-foreground">
                          {t("agent.editor.general.taglineHint")}
                        </p>
                      </div>

                      {/* Descriere */}
                      <div className="space-y-2">
                        <Label htmlFor="description">{t("agent.editor.general.description")}</Label>
                        <div className="relative">
                          <Textarea
                            id="description"
                            rows={10}
                            maxLength={MAX_DESCRIPTION}
                            placeholder={t("agent.editor.general.descriptionPlaceholder")}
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
                            {t("agent.editor.general.charsRemaining", {
                              count: MIN_DESCRIPTION_CHARS - state.description.length,
                              min: MIN_DESCRIPTION_CHARS,
                            })}
                          </p>
                        )}
                      </div>

                      {/* Property type + offer */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>{t("agent.editor.general.propertyType")}</Label>
                          <Select
                            value={state.propertyType}
                            onValueChange={(v) => setState((s) => ({ ...s, propertyType: v }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder={t("agent.editor.general.select")} />
                            </SelectTrigger>
                            <SelectContent>
                              {PROPERTY_TYPES.map((pt) => (
                                <SelectItem key={pt} value={pt}>
                                  {t(`agent.editor.propertyTypes.${pt}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>{t("agent.editor.general.offerType")}</Label>
                          <Select
                            value={state.offerType}
                            onValueChange={(v) => setState((s) => ({ ...s, offerType: v }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder={t("agent.editor.general.select")} />
                            </SelectTrigger>
                            <SelectContent>
                              {OFFER_TYPES.map((ot) => (
                                <SelectItem key={ot} value={ot}>
                                  {t(`agent.editor.offerTypes.${ot}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* Section: Location */}
                      <div className="space-y-4">
                        <SectionDivider title={t("agent.editor.general.location")} />
                        <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                          <div className="space-y-2 sm:col-span-4">
                            <Label htmlFor="street">{t("agent.editor.general.street")}</Label>
                            <Input
                              id="street"
                              value={state.street}
                              onChange={(e) => setState((s) => ({ ...s, street: e.target.value }))}
                            />
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="streetNumber">{t("agent.editor.general.number")}</Label>
                            <Input
                              id="streetNumber"
                              value={state.streetNumber}
                              onChange={(e) =>
                                setState((s) => ({ ...s, streetNumber: e.target.value }))
                              }
                            />
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="city">{t("common.city")}</Label>
                            <Input
                              id="city"
                              value={state.city}
                              onChange={(e) => setState((s) => ({ ...s, city: e.target.value }))}
                            />
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label>{t("agent.editor.general.county")}</Label>
                            <Select
                              value={state.county}
                              onValueChange={(v) => setState((s) => ({ ...s, county: v }))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder={t("agent.editor.general.selectCounty")} />
                              </SelectTrigger>
                              <SelectContent>
                                {ROMANIAN_COUNTIES.map((c) => (
                                  <SelectItem key={c} value={c}>
                                    {c}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="postalCode">
                              {t("agent.editor.general.postalCode")}
                            </Label>
                            <Input
                              id="postalCode"
                              value={state.postalCode}
                              onChange={(e) =>
                                setState((s) => ({ ...s, postalCode: e.target.value }))
                              }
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
                          <span>{t("agent.editor.general.showExact")}</span>
                        </label>
                      </div>

                      {/* Section: Capacitate */}
                      <div className="space-y-4">
                        <SectionDivider title={t("agent.editor.general.capacity")} />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <NumberStepper
                            label={t("agent.editor.general.maxGuests")}
                            value={state.maxGuests}
                            min={1}
                            max={20}
                            onChange={(v) => setState((s) => ({ ...s, maxGuests: v }))}
                          />
                          <NumberStepper
                            label={t("agent.editor.general.bedrooms")}
                            value={state.bedrooms}
                            min={0}
                            max={20}
                            onChange={(v) => setState((s) => ({ ...s, bedrooms: v }))}
                          />
                          <NumberStepper
                            label={t("agent.editor.general.beds")}
                            value={state.beds}
                            min={1}
                            max={30}
                            onChange={(v) => setState((s) => ({ ...s, beds: v }))}
                          />
                          <NumberStepper
                            label={t("agent.editor.general.bathrooms")}
                            value={state.bathrooms}
                            min={0}
                            max={10}
                            onChange={(v) => setState((s) => ({ ...s, bathrooms: v }))}
                          />
                          <NumberStepper
                            label={t("agent.editor.general.area")}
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
                        <SectionDivider title={t("agent.editor.general.owner")} />
                        <div className="rounded-lg border bg-muted/20 p-4 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-10 w-10 rounded-full bg-primary/10 text-primary grid place-content-center text-sm font-semibold shrink-0">
                              {owner?.avatar_initials ?? "?"}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">
                                {owner?.name ?? t("agent.editor.general.unknownOwner")}
                              </div>
                              <div className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                                <Mail className="h-3 w-3 shrink-0" />
                                {owner?.email ?? "—"}
                              </div>
                            </div>
                          </div>
                          {ownerVerified && (
                            <Badge className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 gap-1">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {t("agent.editor.general.verifiedDetails")}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Auto-save row */}
                      <div className="flex items-center justify-between pt-2 border-t">
                        <span className="text-xs text-muted-foreground">
                          {t("agent.editor.general.autoSaved")}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => toast.success(t("agent.editor.general.changesSaved"))}
                        >
                          <Save className="h-4 w-4 mr-2" />
                          {t("agent.editor.general.saveNow")}
                        </Button>
                      </div>
                    </TabsContent>

                    {/* Photos */}
                    <TabsContent value="photos" className="mt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">
                          {t("agent.editor.photos.uploadHint", { count: REQUIRED_PHOTOS })}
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
                                  alt={t("agent.editor.photos.altPhoto", { n: idx + 1 })}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                                  <span className="opacity-0 group-hover:opacity-100 text-white text-xs font-medium">
                                    {t("agent.editor.photos.clickToRemove")}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
                                <ImageIcon className="h-6 w-6" />
                                <span className="text-xs">{t("agent.editor.photos.addPhoto")}</span>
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
                            <span className="text-sm font-medium">
                              {t(`listingPreview.amenities.${a}`, a)}
                            </span>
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
                              <h3 className="text-base font-semibold">
                                {t("agent.editor.pricing.basePrices")}
                              </h3>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <PricingField
                                  label={t("agent.editor.pricing.nightlyPrice")}
                                  value={p.defaultPrice}
                                  onChange={(v) => setP({ defaultPrice: v })}
                                />
                                <PricingField
                                  label={t("agent.editor.pricing.minPrice")}
                                  value={p.minPrice}
                                  onChange={(v) => setP({ minPrice: v })}
                                />
                                <PricingField
                                  label={t("agent.editor.pricing.maxPrice")}
                                  value={p.maxPrice}
                                  onChange={(v) => setP({ maxPrice: v })}
                                />
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <Label>{t("agent.editor.pricing.weekendPrice")}</Label>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs text-muted-foreground">
                                        {t("agent.editor.pricing.weekendPricingHint")}
                                      </span>
                                      <Switch
                                        checked={p.weekendEnabled}
                                        onCheckedChange={(v) => setP({ weekendEnabled: v })}
                                      />
                                    </div>
                                  </div>
                                  {p.weekendEnabled && (
                                    <div className="relative">
                                      <Input
                                        type="number"
                                        min={0}
                                        value={p.weekendPrice}
                                        onChange={(e) => setP({ weekendPrice: e.target.value })}
                                        className="pr-12"
                                        placeholder="0"
                                      />
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                        RON
                                      </span>
                                    </div>
                                  )}
                                </div>
                                <div className="space-y-2">
                                  <Label>{t("agent.editor.pricing.minStay")}</Label>
                                  <Input
                                    type="number"
                                    min={1}
                                    value={p.minStay}
                                    onChange={(e) => setP({ minStay: e.target.value })}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>{t("agent.editor.pricing.maxStay")}</Label>
                                  <Input
                                    type="number"
                                    min={1}
                                    value={p.maxStay}
                                    onChange={(e) => setP({ maxStay: e.target.value })}
                                  />
                                </div>
                              </div>
                            </section>

                            <Separator />

                            <section className="space-y-4">
                              <h3 className="text-base font-semibold">
                                {t("agent.editor.pricing.additionalFees")}
                              </h3>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <PricingField
                                  label={t("agent.editor.pricing.cleaningFee")}
                                  value={p.cleaningFee}
                                  onChange={(v) => setP({ cleaningFee: v })}
                                />
                                <div className="space-y-2">
                                  <Label>{t("agent.editor.pricing.cityTax")}</Label>
                                  <div className="relative">
                                    <Input
                                      type="number"
                                      min={0}
                                      value={p.cityTax}
                                      onChange={(e) => setP({ cityTax: e.target.value })}
                                      className="pr-8"
                                      placeholder="0"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                      %
                                    </span>
                                  </div>
                                </div>
                                <PricingField
                                  label={t("agent.editor.pricing.deposit")}
                                  value={p.deposit}
                                  onChange={(v) => setP({ deposit: v })}
                                />
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <Label>{t("agent.editor.pricing.petFee")}</Label>
                                    <Switch
                                      checked={p.petFeeEnabled}
                                      onCheckedChange={(v) => setP({ petFeeEnabled: v })}
                                    />
                                  </div>
                                  {p.petFeeEnabled && (
                                    <div className="relative">
                                      <Input
                                        type="number"
                                        min={0}
                                        value={p.petFee}
                                        onChange={(e) => setP({ petFee: e.target.value })}
                                        className="pr-12"
                                        placeholder="0"
                                      />
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                        RON
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </section>

                            <Separator />

                            <section className="space-y-3">
                              <h3 className="text-base font-semibold">
                                {t("agent.editor.pricing.commissions")}
                              </h3>
                              <div className="rounded-lg border bg-muted/50 p-4 space-y-2 text-sm text-muted-foreground">
                                <div className="flex justify-between">
                                  <span>{t("agent.editor.pricing.airbnbCommission")}</span>
                                  <span className="font-medium text-foreground">
                                    {t("agent.editor.pricing.autoCalc", { pct: 3 })}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span>{t("agent.editor.pricing.bookingCommission")}</span>
                                  <span className="font-medium text-foreground">
                                    {t("agent.editor.pricing.autoCalc", { pct: 15 })}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span>{t("agent.editor.pricing.platformCommission")}</span>
                                  <span className="font-medium text-foreground">
                                    {t("agent.editor.pricing.platformSet", { pct: 10 })}
                                  </span>
                                </div>
                              </div>
                            </section>

                            <Separator />

                            <section className="space-y-3">
                              <h3 className="text-base font-semibold">
                                {t("agent.editor.pricing.preview")}
                              </h3>
                              <div className="rounded-lg border p-4 space-y-2 text-sm">
                                <div className="text-xs text-muted-foreground mb-2">
                                  {t("agent.editor.pricing.exampleStay")}
                                </div>
                                <div className="flex justify-between">
                                  <span>
                                    {t("agent.editor.pricing.stayLine", { nights, nightly })}
                                  </span>
                                  <span>{stay} RON</span>
                                </div>
                                <div className="flex justify-between">
                                  <span>{t("agent.editor.pricing.cleaning")}</span>
                                  <span>{cleaning} RON</span>
                                </div>
                                <div className="flex justify-between">
                                  <span>{t("agent.editor.pricing.cityTaxShort")}</span>
                                  <span>{cityTaxAmt} RON</span>
                                </div>
                                <Separator className="my-2" />
                                <div className="flex justify-between font-semibold">
                                  <span>{t("agent.editor.pricing.guestTotal")}</span>
                                  <span>{guestTotal} RON</span>
                                </div>
                                <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                                  <span>{t("agent.editor.pricing.ownerNet")}</span>
                                  <span>{ownerNet} RON</span>
                                </div>
                              </div>
                            </section>
                          </>
                        );
                      })()}
                    </TabsContent>

                    {/* House rules */}
                    <TabsContent value="rules" className="mt-6 space-y-2">
                      <Label htmlFor="rules">{t("agent.editor.houseRules.label")}</Label>
                      <Textarea
                        id="rules"
                        rows={10}
                        placeholder={t("agent.editor.houseRules.placeholder")}
                        value={state.houseRules}
                        onChange={(e) => setState((s) => ({ ...s, houseRules: e.target.value }))}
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
                    <TabsContent value="documents" className="mt-6">
                      <DocumentsTab
                        documents={state.documents}
                        onChange={(documents) => setState((s) => ({ ...s, documents }))}
                      />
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
                  <CardTitle className="text-base">{t("agent.editor.checklistTitle")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-muted-foreground">
                        {t("agent.editor.overallProgress")}
                      </span>
                      <span className="text-sm font-semibold tabular-nums">
                        {t("agent.editor.percentComplete", { pct: overallProgress })}
                      </span>
                    </div>
                    <Progress value={overallProgress} />
                  </div>

                  <div className="space-y-2">
                    {sections.map((s) => (
                      <ChecklistRow key={s.key} label={s.label} status={s.status} hint={s.hint} />
                    ))}
                  </div>

                  <div className="pt-2 border-t">
                    {currentStatus === "PENDING_APPROVAL" ? (
                      <div className="flex flex-col items-center gap-2 py-2">
                        <Badge
                          variant="outline"
                          className="border-amber-300 dark:border-amber-700 bg-amber-50 text-amber-800 dark:text-amber-200 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 gap-1"
                        >
                          <Clock className="h-3 w-3" />
                          {t("agent.editor.pending")}
                        </Badge>
                        <p className="text-xs text-muted-foreground text-center">
                          {t("agent.editor.pendingHint")}
                        </p>
                      </div>
                    ) : canSubmit ? (
                      <Button
                        className="w-full"
                        size="lg"
                        onClick={() => {
                          setSubmitPhase("confirm");
                          setSubmitOpen(true);
                        }}
                      >
                        <Send className="h-4 w-4 mr-2" />
                        {currentStatus === "RETURNED_TO_AGENT"
                          ? t("agent.editor.resubmit")
                          : t("agent.editor.submit")}
                      </Button>
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="block w-full">
                            <Button className="w-full" size="lg" variant="secondary" disabled>
                              <Send className="h-4 w-4 mr-2" />
                              {currentStatus === "RETURNED_TO_AGENT"
                                ? t("agent.editor.resubmit")
                                : t("agent.editor.submit")}
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t("agent.editor.submitDisabled", { pct: overallProgress })}
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>

                  <SubmitForApprovalDialog
                    open={submitOpen}
                    phase={submitPhase}
                    sections={sections.map((s) => s.label)}
                    propertyName={property?.name ?? listing.title}
                    propertyAddress={`${property?.city ?? ""}${property?.county ? ", " + property.county : ""}`}
                    onClose={() => {
                      setSubmitOpen(false);
                      setTimeout(() => setSubmitPhase("confirm"), 200);
                    }}
                    onConfirm={() => {
                      setSubmitPhase("loading");
                      setTimeout(() => {
                        if (listing) listing.status = "PENDING_APPROVAL";
                        setCurrentStatus("PENDING_APPROVAL");
                        setSubmitPhase("success");
                      }, 1000);
                    }}
                  />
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
  const Icon = status === "done" ? CheckCircle2 : status === "partial" ? Clock : XCircle;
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
        : "text-red-600 dark:text-red-300 font-medium";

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

type CalendarState = FormState["calendar"];

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtRange(start: string, end: string, monthLabels: string[]) {
  const s = new Date(start);
  const e = new Date(end);
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
  if (sameMonth) {
    return s.getDate() === e.getDate()
      ? `${s.getDate()} ${monthLabels[s.getMonth()]}`
      : `${s.getDate()}-${e.getDate()} ${monthLabels[s.getMonth()]}`;
  }
  return `${s.getDate()} ${monthLabels[s.getMonth()]} - ${e.getDate()} ${monthLabels[e.getMonth()]}`;
}

function isInPeriod(iso: string, periods: CalendarState["blockedPeriods"]) {
  return periods.some((p) => iso >= p.start && iso <= p.end);
}

function CalendarTab({
  value,
  onChange,
}: {
  value: CalendarState;
  onChange: (updater: (prev: CalendarState) => CalendarState) => void;
}) {
  const { t } = useTranslation();
  const monthLabels = useMemo(
    () => Array.from({ length: 12 }, (_, i) => t(`agent.editor.months.${i}`)),
    [t],
  );
  const today = new Date();
  const [baseMonth, setBaseMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [dragStart, setDragStart] = useState<string | null>(null);
  const [dragEnd, setDragEnd] = useState<string | null>(null);
  const [rangeDialog, setRangeDialog] = useState(false);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [rangeLabel, setRangeLabel] = useState(t("agent.editor.calendar.blocked"));

  const todayIso = toISODate(today);
  const nextMonth = new Date(baseMonth.getFullYear(), baseMonth.getMonth() + 1, 1);

  function addPeriod(start: string, end: string, label?: string) {
    const [s, e] = start <= end ? [start, end] : [end, start];
    onChange((prev) => ({
      ...prev,
      blockedPeriods: [
        ...prev.blockedPeriods,
        {
          id: `bp-${Date.now()}`,
          start: s,
          end: e,
          label: label ?? t("agent.editor.calendar.blocked"),
        },
      ],
    }));
  }

  function toggleDay(iso: string) {
    onChange((prev) => {
      const single = prev.blockedPeriods.find((p) => p.start === iso && p.end === iso);
      if (single) {
        return { ...prev, blockedPeriods: prev.blockedPeriods.filter((p) => p.id !== single.id) };
      }
      if (isInPeriod(iso, prev.blockedPeriods)) return prev;
      return {
        ...prev,
        blockedPeriods: [
          ...prev.blockedPeriods,
          {
            id: `bp-${Date.now()}`,
            start: iso,
            end: iso,
            label: t("agent.editor.calendar.blocked"),
          },
        ],
      };
    });
  }

  function removePeriod(id: string) {
    onChange((prev) => ({
      ...prev,
      blockedPeriods: prev.blockedPeriods.filter((p) => p.id !== id),
    }));
  }

  const dragRange = (() => {
    if (!dragStart || !dragEnd) return null;
    return dragStart <= dragEnd ? [dragStart, dragEnd] : [dragEnd, dragStart];
  })();

  function commitDrag() {
    if (dragRange && dragRange[0] !== dragRange[1]) {
      addPeriod(dragRange[0], dragRange[1]);
    } else if (dragRange) {
      toggleDay(dragRange[0]);
    }
    setDragStart(null);
    setDragEnd(null);
  }

  const weekdayKeys: Array<keyof CalendarState["checkinDays"]> = [
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
    "sun",
  ];

  return (
    <div
      className="space-y-8"
      onMouseUp={commitDrag}
      onMouseLeave={() => dragStart && commitDrag()}
    >
      {/* Default availability */}
      <section className="space-y-3">
        <SectionDivider title={t("agent.editor.calendar.defaultAvail")} />
        <RadioGroup
          value={value.defaultAvailability}
          onValueChange={(v) =>
            onChange((prev) => ({ ...prev, defaultAvailability: v as "available" | "blocked" }))
          }
          className="gap-3"
        >
          <label className="flex items-start gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/30">
            <RadioGroupItem value="available" id="avail-available" className="mt-0.5" />
            <div>
              <div className="text-sm font-medium">{t("agent.editor.calendar.availableTitle")}</div>
              <div className="text-xs text-muted-foreground">
                {t("agent.editor.calendar.availableHint")}
              </div>
            </div>
          </label>
          <label className="flex items-start gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/30">
            <RadioGroupItem value="blocked" id="avail-blocked" className="mt-0.5" />
            <div>
              <div className="text-sm font-medium">{t("agent.editor.calendar.blockedTitle")}</div>
              <div className="text-xs text-muted-foreground">
                {t("agent.editor.calendar.blockedHint")}
              </div>
            </div>
          </label>
        </RadioGroup>
      </section>

      {/* Configure availability */}
      <section className="space-y-4">
        <SectionDivider title={t("agent.editor.calendar.configure")} />

        <div className="grid gap-6 md:grid-cols-2">
          <MiniMonth
            month={baseMonth}
            onPrev={() =>
              setBaseMonth(new Date(baseMonth.getFullYear(), baseMonth.getMonth() - 1, 1))
            }
            onNext={null}
            todayIso={todayIso}
            blocked={value.blockedPeriods}
            dragRange={dragRange}
            onMouseDownDay={(iso) => {
              setDragStart(iso);
              setDragEnd(iso);
            }}
            onMouseEnterDay={(iso) => {
              if (dragStart) setDragEnd(iso);
            }}
          />
          <MiniMonth
            month={nextMonth}
            onPrev={null}
            onNext={() =>
              setBaseMonth(new Date(baseMonth.getFullYear(), baseMonth.getMonth() + 1, 1))
            }
            todayIso={todayIso}
            blocked={value.blockedPeriods}
            dragRange={dragRange}
            onMouseDownDay={(iso) => {
              setDragStart(iso);
              setDragEnd(iso);
            }}
            onMouseEnterDay={(iso) => {
              if (dragStart) setDragEnd(iso);
            }}
          />
        </div>

        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm bg-muted border" />{" "}
            {t("agent.editor.calendar.legendBlocked")}
          </span>
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm bg-background border" />{" "}
            {t("agent.editor.calendar.legendAvailable")}
          </span>
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm ring-2 ring-primary" />{" "}
            {t("agent.editor.calendar.legendToday")}
          </span>
        </div>

        {/* Blocked period chips */}
        <div className="flex flex-wrap gap-2">
          {value.blockedPeriods.length === 0 && (
            <span className="text-xs text-muted-foreground">
              {t("agent.editor.calendar.noBlockedPeriods")}
            </span>
          )}
          {value.blockedPeriods.map((p) => (
            <Badge
              key={p.id}
              variant="secondary"
              className="gap-2 py-1.5 pl-3 pr-1.5 text-xs font-medium"
            >
              {fmtRange(p.start, p.end, monthLabels)} ·{" "}
              {p.label ?? t("agent.editor.calendar.blocked")}
              <button
                type="button"
                onClick={() => removePeriod(p.id)}
                className="rounded-sm p-0.5 hover:bg-background/60"
                aria-label={t("agent.editor.calendar.removePeriod")}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>

        <Dialog open={rangeDialog} onOpenChange={setRangeDialog}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm">
              <CalendarPlus className="h-4 w-4 mr-2" />
              {t("agent.editor.calendar.addBlockedPeriod")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("agent.editor.calendar.addBlockedPeriod")}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="range-start">{t("agent.editor.calendar.start")}</Label>
                  <Input
                    id="range-start"
                    type="date"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="range-end">{t("agent.editor.calendar.end")}</Label>
                  <Input
                    id="range-end"
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="range-label">{t("agent.editor.calendar.reason")}</Label>
                <Input
                  id="range-label"
                  value={rangeLabel}
                  onChange={(e) => setRangeLabel(e.target.value)}
                  placeholder={t("agent.editor.calendar.reasonPlaceholder")}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setRangeDialog(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                onClick={() => {
                  if (!rangeStart || !rangeEnd) return;
                  addPeriod(rangeStart, rangeEnd, rangeLabel || t("agent.editor.calendar.blocked"));
                  setRangeDialog(false);
                  setRangeStart("");
                  setRangeEnd("");
                  setRangeLabel(t("agent.editor.calendar.blocked"));
                }}
              >
                {t("agent.editor.calendar.add")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>

      {/* Check-in / Check-out */}
      <section className="space-y-4">
        <SectionDivider title={t("agent.editor.calendar.checkinSettings")} />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="checkin-from">{t("agent.editor.calendar.checkinFrom")}</Label>
            <Input
              id="checkin-from"
              type="time"
              value={value.checkinFrom}
              onChange={(e) => onChange((p) => ({ ...p, checkinFrom: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="checkout-until">{t("agent.editor.calendar.checkoutUntil")}</Label>
            <Input
              id="checkout-until"
              type="time"
              value={value.checkoutUntil}
              onChange={(e) => onChange((p) => ({ ...p, checkoutUntil: e.target.value }))}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("agent.editor.calendar.allowedDays")}</Label>
          <div className="flex flex-wrap gap-3">
            {weekdayKeys.map((k) => (
              <label
                key={k}
                className="flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer hover:bg-muted/30"
              >
                <Checkbox
                  checked={value.checkinDays[k]}
                  onCheckedChange={(c) =>
                    onChange((p) => ({
                      ...p,
                      checkinDays: { ...p.checkinDays, [k]: c === true },
                    }))
                  }
                />
                <span className="text-sm">{t(`agent.editor.weekdays.${k}`)}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2 max-w-sm">
          <Label>{t("agent.editor.calendar.prepTime")}</Label>
          <Select
            value={value.prepTime}
            onValueChange={(v) => onChange((p) => ({ ...p, prepTime: v as "0" | "1" | "2" }))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">{t("agent.editor.calendar.prepNone")}</SelectItem>
              <SelectItem value="1">{t("agent.editor.calendar.prepOne")}</SelectItem>
              <SelectItem value="2">{t("agent.editor.calendar.prepTwo")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      {/* Instructions */}
      <section className="space-y-4">
        <SectionDivider title={t("agent.editor.calendar.instructions")} />
        <div className="space-y-2">
          <Label htmlFor="checkin-info">{t("agent.editor.calendar.checkinInfo")}</Label>
          <Textarea
            id="checkin-info"
            rows={5}
            placeholder={t("agent.editor.calendar.checkinInfoPlaceholder")}
            value={value.checkinInfo}
            onChange={(e) => onChange((p) => ({ ...p, checkinInfo: e.target.value }))}
          />
          <div className="text-xs text-muted-foreground text-right">
            {t("agent.editor.calendar.charsMin", { count: value.checkinInfo.length })}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="checkout-info">{t("agent.editor.calendar.checkoutInfo")}</Label>
          <Textarea
            id="checkout-info"
            rows={4}
            placeholder={t("agent.editor.calendar.checkoutInfoPlaceholder")}
            value={value.checkoutInfo}
            onChange={(e) => onChange((p) => ({ ...p, checkoutInfo: e.target.value }))}
          />
        </div>
      </section>
    </div>
  );
}

function MiniMonth({
  month,
  onPrev,
  onNext,
  todayIso,
  blocked,
  dragRange,
  onMouseDownDay,
  onMouseEnterDay,
}: {
  month: Date;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  todayIso: string;
  blocked: CalendarState["blockedPeriods"];
  dragRange: string[] | null;
  onMouseDownDay: (iso: string) => void;
  onMouseEnterDay: (iso: string) => void;
}) {
  const { t } = useTranslation();
  const label = `${t(`agent.editor.months.${month.getMonth()}`)} ${month.getFullYear()}`;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const firstDay = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const weekdayShort = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

  return (
    <div className="rounded-lg border p-3 select-none">
      <div className="flex items-center justify-between mb-2">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onPrev ?? undefined}
          disabled={!onPrev}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-sm font-medium">{label}</div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onNext ?? undefined}
          disabled={!onNext}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground mb-1">
        {weekdayShort.map((k, i) => (
          <div key={i} className="py-1">
            {t(`agent.editor.weekdays.${k}`).slice(0, 1)}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((c, i) => {
          if (c === null) return <div key={i} />;
          const iso = toISODate(new Date(month.getFullYear(), month.getMonth(), c));
          const isBlocked = isInPeriod(iso, blocked);
          const isToday = iso === todayIso;
          const inDrag = dragRange && iso >= dragRange[0] && iso <= dragRange[1];
          return (
            <button
              key={i}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onMouseDownDay(iso);
              }}
              onMouseEnter={() => onMouseEnterDay(iso)}
              className={cn(
                "relative aspect-square rounded-md text-xs flex items-center justify-center transition-colors border",
                isBlocked
                  ? "bg-muted text-muted-foreground border-muted"
                  : "bg-background hover:bg-primary/10 border-transparent",
                isToday && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                inDrag && "bg-primary/20 border-primary/40",
              )}
            >
              {c}
              {isBlocked && (
                <X className="absolute inset-0 m-auto h-3.5 w-3.5 text-muted-foreground/60" />
              )}
            </button>
          );
        })}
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

type DocsState = FormState["documents"];

function DocumentsTab({
  documents,
  onChange,
}: {
  documents: DocsState;
  onChange: (d: DocsState) => void;
}) {
  const { t } = useTranslation();
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const requiredKeys = REQUIRED_DOCS.filter((d) => d.required);
  const uploadedReq = requiredKeys.filter((d) => documents[d.key]).length;
  const totalReq = requiredKeys.length;
  const target = REQUIRED_DOCS.find((d) => d.key === uploadKey);
  const targetName = target ? t(`agent.editor.documents.items.${target.key}`) : "";

  const confirmUpload = () => {
    if (!uploadKey) return;
    onChange({
      ...documents,
      [uploadKey]: {
        fileName: `${uploadKey}-${Date.now().toString().slice(-6)}.pdf`,
        uploadedAt: new Date().toISOString().slice(0, 10),
      },
    });
    toast.success(t("agent.editor.documents.uploadedToast"));
    setUploadKey(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-4">
        <div>
          <div className="text-sm font-medium">{t("agent.editor.documents.progressTitle")}</div>
          <div className="text-xs text-muted-foreground">
            {t("agent.editor.documents.progressHint", { uploaded: uploadedReq, total: totalReq })}
          </div>
        </div>
        <div className="w-48">
          <Progress value={(uploadedReq / totalReq) * 100} />
        </div>
      </div>

      <div className="space-y-3">
        {REQUIRED_DOCS.map((doc) => {
          const uploaded = documents[doc.key];
          return (
            <div
              key={doc.key}
              className="rounded-lg border bg-card p-4 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <FileText className="h-5 w-5 mt-0.5 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">
                      {t(`agent.editor.documents.items.${doc.key}`)}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        doc.required
                          ? "text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 bg-red-50"
                          : "text-muted-foreground"
                      }
                    >
                      {doc.required ? t("common.required") : t("common.optional")}
                    </Badge>
                    {uploaded ? (
                      <Badge
                        variant="outline"
                        className="text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {t("agent.editor.documents.uploaded")}
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 gap-1"
                      >
                        <XCircle className="h-3 w-3" /> {t("agent.editor.documents.missing")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t(`agent.editor.documents.items.${doc.key}Desc`)}
                  </p>
                  {uploaded && (
                    <div className="text-xs text-muted-foreground mt-1.5">
                      {t("agent.editor.documents.fileMeta", {
                        file: uploaded.fileName,
                        date: uploaded.uploadedAt,
                      })}{" "}
                      ·{" "}
                      <button
                        type="button"
                        onClick={() => toast.info(t("agent.editor.documents.downloadMock"))}
                        className="text-primary hover:underline"
                      >
                        {t("agent.editor.documents.download")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                variant={uploaded ? "outline" : "default"}
                onClick={() => setUploadKey(doc.key)}
                className="shrink-0"
              >
                <Upload className="h-3.5 w-3.5 mr-1.5" />
                {uploaded
                  ? t("agent.editor.documents.replace")
                  : t("agent.editor.documents.upload")}
              </Button>
            </div>
          );
        })}
      </div>

      <Dialog open={!!uploadKey} onOpenChange={(o) => !o && setUploadKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("agent.editor.documents.uploadTitle", { name: targetName })}
            </DialogTitle>
          </DialogHeader>
          <div className="border-2 border-dashed border-muted-foreground/30 rounded-lg p-10 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer">
            <Upload className="h-7 w-7" />
            <span className="text-sm font-medium">{t("agent.editor.documents.dragHint")}</span>
            <span className="text-xs">{t("agent.editor.documents.fileTypes")}</span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadKey(null)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={confirmUpload}>{t("agent.editor.documents.confirmUpload")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SubmitForApprovalDialog({
  open,
  phase,
  sections,
  propertyName,
  propertyAddress,
  onClose,
  onConfirm,
}: {
  open: boolean;
  phase: "confirm" | "loading" | "success";
  sections: readonly string[];
  propertyName: string;
  propertyAddress: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && phase !== "loading" && onClose()}>
      <DialogContent className="sm:max-w-md">
        {phase === "success" ? (
          <div className="flex flex-col items-center text-center gap-3 py-4">
            <div className="h-14 w-14 rounded-full bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center animate-in zoom-in-50 duration-300">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
            </div>
            <DialogHeader>
              <DialogTitle className="text-center">
                {t("agent.editor.submitDialog.successTitle")}
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {t("agent.editor.submitDialog.successMsg")}
            </p>
            <Button onClick={onClose} className="mt-2 w-full">
              {t("common.close")}
            </Button>
          </div>
        ) : phase === "loading" ? (
          <div className="flex flex-col items-center gap-3 py-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              {t("agent.editor.submitDialog.loading")}
            </p>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("agent.editor.submitDialog.confirmTitle")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="rounded-lg border bg-muted/30 p-3">
                <div className="text-sm font-semibold">{propertyName}</div>
                {propertyAddress && (
                  <div className="text-xs text-muted-foreground">{propertyAddress}</div>
                )}
              </div>
              <div className="rounded-lg border p-3 space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("agent.editor.submitDialog.completeChecklist")}
                </div>
                <ul className="space-y-1">
                  {sections.map((label) => (
                    <li key={label} className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 px-3 py-2 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-2">
                <Clock className="h-3.5 w-3.5" />
                {t("agent.editor.submitDialog.reviewHint")}
              </div>
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                {t("agent.editor.submitDialog.lockHint")}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button onClick={onConfirm}>
                <Send className="h-4 w-4 mr-2" />
                {t("agent.editor.submitDialog.confirmSubmit")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
