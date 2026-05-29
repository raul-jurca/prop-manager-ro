import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  MapPin,
  MessageSquare,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Undo2,
  X,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";

import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { listings, properties, users, type ListingStatus } from "@/data/mockData";

export const Route = createFileRoute("/manager/listings/$id/review")({
  component: ManagerReviewPage,
});

const REQUIRED_DOCS = [
  { key: "contract", name: "Contract proprietate" },
  { key: "autorizatie", name: "Autorizație regim hotelier" },
  { key: "energetic", name: "Certificat energetic" },
  { key: "buletin", name: "Buletin proprietar" },
  { key: "iban", name: "IBAN proprietar" },
] as const;

const CHECKLIST_ITEMS = [
  { key: "general", label: "Informații generale" },
  { key: "photos", label: "Poze (minim 8)" },
  { key: "amenities", label: "Facilități" },
  { key: "pricing", label: "Prețuri" },
  { key: "rules", label: "Reguli casă" },
  { key: "calendar", label: "Calendar & check-in" },
  { key: "documents", label: "Documente obligatorii" },
] as const;

const AMENITIES = [
  "WiFi rapid",
  "Parcare gratuită",
  "Aer condiționat",
  "Smart TV",
  "Bucătărie utilată",
  "Mașină de spălat",
];

const HOUSE_RULES = [
  "Check-in: după ora 15:00",
  "Check-out: înainte de ora 11:00",
  "Fumatul interzis în interior",
  "Animale acceptate cu acord prealabil",
  "Liniște între 22:00 și 08:00",
];

type HistoryEvent = {
  id: number;
  date: string;
  time: string;
  relativeTime: string;
  user: string;
  role: string;
  action: string;
  note?: string;
  type: "agent" | "manager" | "system";
};

const HISTORY_EVENTS: HistoryEvent[] = [
  {
    id: 1,
    date: "24 mai 2025",
    time: "10:30",
    relativeTime: "3 zile în urmă",
    user: "Ion Popescu",
    role: "Agent",
    action: "a creat listing-ul",
    type: "agent",
  },
  {
    id: 2,
    date: "24 mai 2025",
    time: "11:15",
    relativeTime: "3 zile în urmă",
    user: "Ion Popescu",
    role: "Agent",
    action: "a încărcat 8 poze",
    type: "agent",
  },
  {
    id: 3,
    date: "25 mai 2025",
    time: "09:00",
    relativeTime: "2 zile în urmă",
    user: "Ion Popescu",
    role: "Agent",
    action: "a completat checklist-ul 100%",
    type: "agent",
  },
  {
    id: 4,
    date: "25 mai 2025",
    time: "14:20",
    relativeTime: "2 zile în urmă",
    user: "Ion Popescu",
    role: "Agent",
    action: "a trimis spre aprobare",
    type: "agent",
  },
  {
    id: 5,
    date: "26 mai 2025",
    time: "16:45",
    relativeTime: "ieri",
    user: "Maria Ionescu",
    role: "Manager",
    action: "a returnat pentru corecții",
    note: "Lipsesc 2 poze din dormitorul 2",
    type: "manager",
  },
  {
    id: 6,
    date: "26 mai 2025",
    time: "18:10",
    relativeTime: "ieri",
    user: "Ion Popescu",
    role: "Agent",
    action: "a adăugat 2 poze",
    type: "agent",
  },
  {
    id: 7,
    date: "27 mai 2025",
    time: "08:30",
    relativeTime: "acum 3 ore",
    user: "Ion Popescu",
    role: "Agent",
    action: "a retrimis spre aprobare",
    type: "agent",
  },
];

function ManagerReviewPage() {
  const { id } = Route.useParams();
  const { role, currentUser } = useAuth();
  const navigate = useNavigate();

  const listing = useMemo(() => listings.find((l) => l.id === id), [id]);
  const property = useMemo(
    () => (listing ? properties.find((p) => p.id === listing.property_id) : undefined),
    [listing],
  );
  const agent = useMemo(
    () => (listing ? users.find((u) => u.id === listing.assigned_agent_id) : undefined),
    [listing],
  );

  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);

  const [verifiedDocs, setVerifiedDocs] = useState<Record<string, boolean>>({});
  const [itemChecked, setItemChecked] = useState<Record<string, boolean>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [internalNote, setInternalNote] = useState("");
  const [photoZoom, setPhotoZoom] = useState<number | null>(null);

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState("");

  if (role !== "PUBLISHING_MANAGER") {
    return (
      <EmptyState
        title="Acces restricționat"
        description="Această pagină este disponibilă doar pentru rolul Manager Publicare."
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
          <Button variant="outline" onClick={() => navigate({ to: "/aprobari" })}>
            Înapoi la aprobări
          </Button>
        }
      />
    );
  }

  const photos = Array.from({ length: 8 }, (_, i) =>
    `https://picsum.photos/seed/${property.id}-rev-${i}/800/600`,
  );

  const verifiedDocCount = Object.values(verifiedDocs).filter(Boolean).length;
  const checkedCount = Object.values(itemChecked).filter(Boolean).length;
  // Mock QA score: base 80 + manager verifications
  const qaScore = Math.min(
    100,
    80 +
      Math.round((checkedCount / CHECKLIST_ITEMS.length) * 15) +
      Math.round((verifiedDocCount / REQUIRED_DOCS.length) * 5),
  );

  const updateListingStatus = (status: ListingStatus, reason?: string) => {
    listing.status = status;
    if (reason) listing.return_reason = reason;
    listing.updated_at = new Date().toISOString().slice(0, 10);
    rerender();
  };

  const handleApprove = () => {
    updateListingStatus("APPROVED");
    toast.success("Listing aprobat cu succes", {
      description: "Listing-ul a fost mutat în coada de publicare.",
    });
    setTimeout(() => navigate({ to: "/aprobari" }), 700);
  };

  const handleReturn = () => {
    if (returnReason.trim().length < 20) {
      toast.error("Motivul trebuie să aibă cel puțin 20 de caractere.");
      return;
    }
    updateListingStatus("RETURNED_TO_AGENT", returnReason.trim());
    toast.success("Listing returnat agentului pentru corecții.");
    setReturnOpen(false);
    setTimeout(() => navigate({ to: "/aprobari" }), 700);
  };

  const handleSuspend = () => {
    if (suspendReason.trim().length < 10) {
      toast.error("Motivul suspendării este obligatoriu.");
      return;
    }
    updateListingStatus("SUSPENDED", suspendReason.trim());
    toast.success("Listing suspendat.");
    setSuspendOpen(false);
    setTimeout(() => navigate({ to: "/aprobari" }), 700);
  };

  const propertyAddress = `${property.address ?? ""}${property.address ? ", " : ""}${property.city ?? ""}${property.county ? ", " + property.county : ""}`;

  return (
    <TooltipProvider>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <Button asChild variant="ghost" size="icon" className="mt-1">
              <Link to="/aprobari">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground truncate">
                  {listing.title}
                </h1>
                <ListingStatusBadge status={listing.status} />
              </div>
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground mt-1">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{propertyAddress}</span>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2 flex-wrap">
                <span>
                  Trimis de:{" "}
                  <span className="font-medium text-foreground">{agent?.name ?? "—"}</span>
                </span>
                <span>·</span>
                <span>Trimis acum 3 ore</span>
              </div>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button
              onClick={handleApprove}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Check className="h-4 w-4 mr-1.5" />
              Aprobă
            </Button>
            <Button
              variant="outline"
              onClick={() => setReturnOpen(true)}
              className="border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 dark:hover:bg-orange-950/40"
            >
              <Undo2 className="h-4 w-4 mr-1.5" />
              Returnează
            </Button>
            <Button variant="ghost" onClick={() => navigate({ to: "/aprobari" })}>
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Înapoi
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          {/* LEFT 60% — content review */}
          <div className="lg:col-span-3">
            <Card>
              <CardContent className="p-6">
                <Tabs defaultValue="info">
                  <TabsList className="flex flex-wrap h-auto gap-1">
                    <TabsTrigger value="info">Informații</TabsTrigger>
                    <TabsTrigger value="photos">Poze</TabsTrigger>
                    <TabsTrigger value="amenities">Facilități</TabsTrigger>
                    <TabsTrigger value="pricing">Prețuri</TabsTrigger>
                    <TabsTrigger value="rules">Reguli</TabsTrigger>
                    <TabsTrigger value="calendar">Calendar</TabsTrigger>
                    <TabsTrigger value="documents">Documente</TabsTrigger>
                  </TabsList>

                  {/* INFO */}
                  <TabsContent value="info" className="mt-6 space-y-5">
                    <ReadField label="Titlu listing" value={listing.title} />
                    <ReadField
                      label="Titlu scurt (tagline)"
                      value="Vilă elegantă cu vedere panoramică"
                    />
                    <ReadField
                      label="Descriere completă"
                      value="Proprietate elegantă, perfect amenajată pentru a oferi confort și relaxare. Spațiul este luminos, modern și complet utilat. Locație excelentă, aproape de principalele atracții turistice și mijloace de transport."
                      multiline
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <ReadField label="Tip proprietate" value={property.property_type ?? "—"} />
                      <ReadField label="Tip ofertă" value="Toată proprietatea" />
                    </div>
                    <Separator />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <ReadField label="Adresă" value={property.address ?? "—"} />
                      <ReadField label="Oraș" value={property.city ?? "—"} />
                      <ReadField label="Județ" value={property.county ?? "—"} />
                      <ReadField label="Cod poștal" value="500001" />
                    </div>
                    <Separator />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <ReadField label="Oaspeți" value={String(property.max_guests ?? 0)} />
                      <ReadField label="Dormitoare" value={String(property.rooms ?? 0)} />
                      <ReadField label="Paturi" value={String(property.rooms ?? 0)} />
                      <ReadField label="Băi" value={String(property.bathrooms ?? 0)} />
                    </div>
                    <ReadField label="Suprafață" value={`${property.floor_area ?? 0} mp`} />
                  </TabsContent>

                  {/* PHOTOS */}
                  <TabsContent value="photos" className="mt-6">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {photos.map((src, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setPhotoZoom(i)}
                          className="relative aspect-[4/3] rounded-md overflow-hidden border bg-muted group"
                        >
                          <img
                            src={src}
                            alt={`Poza ${i + 1}`}
                            className="w-full h-full object-cover transition-transform group-hover:scale-105"
                            loading="lazy"
                          />
                          <div className="absolute top-1.5 left-1.5 text-[10px] font-medium bg-black/60 text-white px-1.5 py-0.5 rounded">
                            #{i + 1}
                          </div>
                        </button>
                      ))}
                    </div>
                  </TabsContent>

                  {/* AMENITIES */}
                  <TabsContent value="amenities" className="mt-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {AMENITIES.map((a) => (
                        <div
                          key={a}
                          className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          {a}
                        </div>
                      ))}
                    </div>
                  </TabsContent>

                  {/* PRICING */}
                  <TabsContent value="pricing" className="mt-6 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ReadField label="Preț pe noapte" value="189 RON" />
                      <ReadField label="Preț weekend" value="229 RON" />
                      <ReadField label="Preț minim" value="149 RON" />
                      <ReadField label="Preț maxim" value="349 RON" />
                      <ReadField label="Durată minimă" value="1 noapte" />
                      <ReadField label="Durată maximă" value="30 nopți" />
                      <ReadField label="Taxă curățenie" value="80 RON" />
                      <ReadField label="Taxă oraș" value="1% / noapte" />
                    </div>
                  </TabsContent>

                  {/* RULES */}
                  <TabsContent value="rules" className="mt-6">
                    <ul className="space-y-2">
                      {HOUSE_RULES.map((r) => (
                        <li
                          key={r}
                          className="flex items-start gap-2 text-sm rounded-md border bg-muted/30 px-3 py-2"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-300 mt-0.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </TabsContent>

                  {/* CALENDAR */}
                  <TabsContent value="calendar" className="mt-6 space-y-3">
                    <ReadField
                      label="Disponibilitate implicită"
                      value="Blocată — activare manuală pe perioade"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ReadField label="Check-in de la" value="15:00" />
                      <ReadField label="Check-out până la" value="11:00" />
                    </div>
                    <ReadField
                      label="Instrucțiuni check-in"
                      value="Cheia este în cutia poștală cu codul 1234. Parcare gratuită în fața casei."
                      multiline
                    />
                  </TabsContent>

                  {/* DOCUMENTS */}
                  <TabsContent value="documents" className="mt-6 space-y-2">
                    {REQUIRED_DOCS.map((d) => {
                      const verified = verifiedDocs[d.key];
                      return (
                        <div
                          key={d.key}
                          className="flex items-center justify-between rounded-md border bg-card p-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{d.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {d.key}-document.pdf · încărcat 12 mai 2025
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {verified ? (
                              <Badge
                                variant="outline"
                                className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 gap-1"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Verificat · {currentUser.avatar_initials ?? "MP"}
                              </Badge>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setVerifiedDocs((p) => ({ ...p, [d.key]: true }))
                                }
                              >
                                <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                                Verifică
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          {/* RIGHT 40% — QA panel */}
          <div className="lg:col-span-2">
            <div className="lg:sticky lg:top-6 space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">QA & Compliance</CardTitle>
                    <Badge
                      variant="outline"
                      className={cn(
                        "font-mono",
                        qaScore >= 90
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200"
                          : qaScore >= 70
                            ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200"
                            : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200",
                      )}
                    >
                      Scor QA: {qaScore}/100
                    </Badge>
                  </div>
                  <Progress value={qaScore} className="mt-2 h-1.5" />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1">
                    {CHECKLIST_ITEMS.map((item) => {
                      const checked = !!itemChecked[item.key];
                      const isEditing = editingNote === item.key;
                      const note = itemNotes[item.key] ?? "";
                      return (
                        <div
                          key={item.key}
                          className="rounded-md border bg-card p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                            <span className="text-sm flex-1 truncate">{item.label}</span>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingNote(isEditing ? null : item.key)
                                  }
                                  className="text-muted-foreground hover:text-foreground p-1 rounded"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>Adaugă notă</TooltipContent>
                            </Tooltip>
                            <button
                              type="button"
                              onClick={() =>
                                setItemChecked((p) => ({ ...p, [item.key]: !checked }))
                              }
                              className={cn(
                                "text-xs font-medium px-2 py-0.5 rounded-full border transition-colors",
                                checked
                                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200"
                                  : "bg-muted text-muted-foreground border-border hover:bg-muted/70",
                              )}
                            >
                              {checked ? "✓ Verificat" : "Verifică"}
                            </button>
                          </div>
                          {isEditing && (
                            <Textarea
                              autoFocus
                              rows={2}
                              placeholder="Notă pentru această secțiune..."
                              value={note}
                              onChange={(e) =>
                                setItemNotes((p) => ({ ...p, [item.key]: e.target.value }))
                              }
                              onBlur={() => setEditingNote(null)}
                              className="text-xs"
                            />
                          )}
                          {!isEditing && note && (
                            <p className="text-xs text-muted-foreground italic pl-6">
                              „{note}"
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="internal-note" className="text-sm flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Notă internă
                    </Label>
                    <Textarea
                      id="internal-note"
                      rows={3}
                      placeholder="Scrie o notă internă..."
                      value={internalNote}
                      onChange={(e) => setInternalNote(e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Vizibilă doar pentru manager și super user. Agentul nu o va vedea.
                    </p>
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Button
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                      size="lg"
                      onClick={handleApprove}
                    >
                      <Check className="h-4 w-4 mr-1.5" />
                      Aprobă listing-ul
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 dark:hover:bg-orange-950/40"
                      size="lg"
                      onClick={() => setReturnOpen(true)}
                    >
                      <RotateCcw className="h-4 w-4 mr-1.5" />
                      Returnează cu motive
                    </Button>
                    <button
                      type="button"
                      onClick={() => setSuspendOpen(true)}
                      className="w-full text-xs text-red-600 dark:text-red-300 hover:text-red-700 hover:underline pt-1 flex items-center justify-center gap-1"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Suspendă listing-ul
                    </button>
                  </div>
                </CardContent>
              </Card>

              {/* Action History */}
              <Collapsible defaultOpen>
                <Card>
                  <CardHeader className="pb-3">
                    <CollapsibleTrigger asChild>
                      <button className="w-full flex items-center justify-between text-left">
                        <CardTitle className="text-base flex items-center gap-2">
                          <History className="h-4 w-4 text-muted-foreground" />
                          Istoric acțiuni
                        </CardTitle>
                        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform data-[state=open]:rotate-180" />
                      </button>
                    </CollapsibleTrigger>
                  </CardHeader>
                  <CollapsibleContent>
                    <CardContent>
                      <div className="relative pl-4">
                        {/* Vertical line */}
                        <div className="absolute left-[11px] top-2 bottom-2 w-px bg-border" />
                        <div className="space-y-5">
                          {HISTORY_EVENTS.map((evt) => {
                            const dotColor =
                              evt.type === "agent"
                                ? "bg-blue-500"
                                : evt.type === "manager"
                                  ? "bg-purple-500"
                                  : "bg-gray-400";
                            const roleBadgeColor =
                              evt.type === "agent"
                                ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200"
                                : evt.type === "manager"
                                  ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200"
                                  : "bg-gray-50 dark:bg-gray-950/40 text-gray-700 dark:text-gray-300 border-gray-200";
                            return (
                              <div key={evt.id} className="relative">
                                {/* Dot */}
                                <div
                                  className={cn(
                                    "absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-background",
                                    dotColor,
                                  )}
                                />
                                <div className="space-y-1 pl-4">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-medium text-foreground">
                                      {evt.user}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={cn("text-[10px] px-1.5 py-0", roleBadgeColor)}
                                    >
                                      {evt.role}
                                    </Badge>
                                  </div>
                                  <p className="text-sm text-foreground">
                                    {evt.action}
                                  </p>
                                  {evt.note && (
                                    <p className="text-xs text-muted-foreground border-l-2 border-muted pl-2 italic">
                                      {evt.note}
                                    </p>
                                  )}
                                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <Clock className="h-3 w-3" />
                                    <span>
                                      {evt.date} · {evt.time} · {evt.relativeTime}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            </div>
          </div>
        </div>

        {/* Photo zoom modal */}
        <Dialog open={photoZoom !== null} onOpenChange={(o) => !o && setPhotoZoom(null)}>
          <DialogContent className="max-w-4xl p-2">
            <DialogHeader className="sr-only">
              <DialogTitle>Vizualizare poză</DialogTitle>
            </DialogHeader>
            {photoZoom !== null && (
              <div className="relative">
                <img
                  src={photos[photoZoom]}
                  alt={`Poza ${photoZoom + 1}`}
                  className="w-full max-h-[80vh] object-contain rounded"
                />
                <div className="absolute inset-y-0 left-0 flex items-center">
                  <Button
                    size="icon"
                    variant="secondary"
                    className="ml-2"
                    onClick={() =>
                      setPhotoZoom((p) =>
                        p === null ? null : (p - 1 + photos.length) % photos.length,
                      )
                    }
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
                <div className="absolute inset-y-0 right-0 flex items-center">
                  <Button
                    size="icon"
                    variant="secondary"
                    className="mr-2"
                    onClick={() =>
                      setPhotoZoom((p) => (p === null ? null : (p + 1) % photos.length))
                    }
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
                <div className="absolute top-2 left-2 bg-black/60 text-white text-xs px-2 py-1 rounded">
                  {photoZoom + 1} / {photos.length}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Return dialog */}
        <Dialog
          open={returnOpen}
          onOpenChange={(o) => {
            if (!o) setReturnReason("");
            setReturnOpen(o);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Returnează listing-ul agentului</DialogTitle>
              <DialogDescription>
                Explică agentului exact ce trebuie corectat. Motivul va fi afișat în
                editorul de listing.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="return-reason">
                Motiv returnare <span className="text-red-600">*</span>
              </Label>
              <Textarea
                id="return-reason"
                rows={5}
                placeholder="Ex: Pozele dormitorului sunt prea întunecate. Reîncarcă poze făcute pe timpul zilei..."
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
              />
              <p
                className={cn(
                  "text-xs tabular-nums",
                  returnReason.trim().length < 20
                    ? "text-muted-foreground"
                    : "text-emerald-600",
                )}
              >
                {returnReason.trim().length}/20 caractere minime
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReturnOpen(false)}>
                Anulează
              </Button>
              <Button
                onClick={handleReturn}
                disabled={returnReason.trim().length < 20}
                className="bg-orange-600 hover:bg-orange-700 text-white"
              >
                <Undo2 className="h-4 w-4 mr-1.5" />
                Trimite înapoi
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Suspend dialog */}
        <Dialog
          open={suspendOpen}
          onOpenChange={(o) => {
            if (!o) setSuspendReason("");
            setSuspendOpen(o);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Suspendă listing-ul</DialogTitle>
              <DialogDescription>
                Suspendarea oprește orice activitate pe listing și notifică agentul și
                proprietarul.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="suspend-reason">
                Motiv suspendare <span className="text-red-600">*</span>
              </Label>
              <Textarea
                id="suspend-reason"
                rows={4}
                placeholder="Ex: Documentele nu pot fi verificate cu autoritățile..."
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSuspendOpen(false)}>
                Anulează
              </Button>
              <Button
                onClick={handleSuspend}
                disabled={suspendReason.trim().length < 10}
                variant="destructive"
              >
                <X className="h-4 w-4 mr-1.5" />
                Suspendă
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

function ReadField({
  label,
  value,
  multiline,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </div>
      <div
        className={cn(
          "text-sm text-foreground rounded-md border bg-muted/30 px-3 py-2",
          multiline ? "whitespace-pre-wrap leading-relaxed" : "truncate",
        )}
      >
        {value}
      </div>
    </div>
  );
}
