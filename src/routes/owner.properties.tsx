import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Bed,
  LayoutGrid,
  MapPin,
  Maximize,
  Plus,
  Rows3,
  Search,
  Send,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { AddPropertyDialog } from "@/components/properties/add-property-dialog";

import { useAuth } from "@/lib/auth-context";
import {
  addPropertyMessage,
  listings,
  properties,
  type ListingStatus,
  type Property,
} from "@/data/mockData";

export const Route = createFileRoute("/owner/properties")({
  component: OwnerPropertiesPage,
});

type ViewMode = "card" | "table";
const VIEW_STORAGE_KEY = "owner-properties-view";

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "Toate" },
  { value: "ACTIVE", label: "Activ" },
  { value: "ONBOARDING", label: "În aprobare" },
  { value: "INACTIVE", label: "Suspendat" },
];

const CITY_FILTERS = [
  "Toate",
  "Cluj-Napoca",
  "București",
  "Brașov",
  "Timișoara",
];

// Deterministic mock metrics per property
const OCCUPANCY: Record<string, number> = {
  "prop-1": 86,
  "prop-2": 72,
  "prop-3": 54,
  "prop-4": 38,
};
const REVENUE: Record<string, number> = {
  "prop-1": 6240,
  "prop-2": 3240,
  "prop-3": 2030,
  "prop-4": 1480,
};

const ronFormatter = new Intl.NumberFormat("ro-RO");

function getListingStatus(propertyId: string): ListingStatus {
  return listings.find((l) => l.property_id === propertyId)?.status ?? "DRAFT";
}

function OwnerPropertiesPage() {
  const { currentUser, role } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [cityFilter, setCityFilter] = useState<string>("Toate");
  const [addOpen, setAddOpen] = useState(false);
  const [contactProp, setContactProp] = useState<Property | null>(null);
  const [view, setView] = useState<ViewMode>(() => {
    if (typeof window === "undefined") return "card";
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === "table" ? "table" : "card";
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setIsLoading(false), 250);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    }
  }, [view]);

  const ownerProps = useMemo(
    () => properties.filter((p) => p.owner_id === currentUser.id),
    [currentUser.id],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ownerProps.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (cityFilter !== "Toate" && p.city !== cityFilter) return false;
      return true;
    });
  }, [ownerProps, search, statusFilter, cityFilter]);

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

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Proprietățile mele
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Gestionează proprietățile tale și urmărește performanța lor.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          Adaugă proprietate
        </Button>
      </div>

      {isLoading ? (
        <>
          <FilterBarSkeleton />
          <div className="text-sm text-muted-foreground">
            <Skeleton className="h-4 w-32" />
          </div>
          {view === "card" ? <PropertyCardSkeletonGrid /> : <PropertyTableSkeleton />}
        </>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Caută după nume sau adresă..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="md:w-[180px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTERS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={cityFilter} onValueChange={setCityFilter}>
                <SelectTrigger className="md:w-[180px]">
                  <SelectValue placeholder="Oraș" />
                </SelectTrigger>
                <SelectContent>
                  {CITY_FILTERS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="md:ml-auto shrink-0"
                      aria-label={view === "card" ? "Table view" : "Card view"}
                      onClick={() => setView(view === "card" ? "table" : "card")}
                    >
                      {view === "card" ? (
                        <Rows3 className="h-4 w-4" />
                      ) : (
                        <LayoutGrid className="h-4 w-4" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {view === "card" ? "Table view" : "Card view"}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </CardContent>
          </Card>

          <div className="text-sm text-muted-foreground">
            {`${filtered.length} ${filtered.length === 1 ? "proprietate găsită" : "proprietăți găsite"}`}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="Nicio proprietate"
              description="Ajustează filtrele sau adaugă o proprietate nouă."
            />
          ) : view === "card" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((p) => (
                <PropertyCard
                  key={p.id}
                  property={p}
                  onContact={() => setContactProp(p)}
                  onDetails={() => navigate({ to: "/" })}
                />
              ))}
            </div>
          ) : (
            <PropertyTable
              rows={filtered}
              onContact={(p) => setContactProp(p)}
              onDetails={() => navigate({ to: "/" })}
            />
          )}
        </>
      )}


      <AddPropertyDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        ownerId={currentUser.id}
        organizationId={currentUser.organization_id}
      />

      <ContactAgentDialog
        property={contactProp}
        onOpenChange={(open) => !open && setContactProp(null)}
        fromUserId={currentUser.id}
      />
    </div>
  );
}

interface PropertyCardProps {
  property: Property;
  onContact: () => void;
  onDetails: () => void;
}

function PropertyCard({ property, onContact, onDetails }: PropertyCardProps) {
  const occupancy = OCCUPANCY[property.id] ?? 60;
  const revenue = REVENUE[property.id] ?? 2000;
  const listingStatus = getListingStatus(property.id);

  return (
    <Card className="overflow-hidden flex flex-col">
      <img
        src={property.thumbnail_url}
        alt={property.name}
        className="h-[180px] w-full object-cover"
        loading="lazy"
      />
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-foreground leading-tight">
            {property.name}
          </h3>
          <p className="text-sm text-muted-foreground">{property.address}</p>
        </div>

        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Bed className="h-4 w-4" />
            {property.rooms ?? 0} camere
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-4 w-4" />
            {property.max_guests ?? 0} oaspeți
          </span>
          <span className="inline-flex items-center gap-1">
            <Maximize className="h-4 w-4" />
            {property.floor_area ?? 0} mp
          </span>
        </div>

        <ListingStatusBadge status={listingStatus} className="w-fit" />

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Ocupare luna aceasta</span>
            <span className="tabular-nums font-medium text-foreground">{occupancy}%</span>
          </div>
          <Progress value={occupancy} className="h-1.5" />
        </div>

        <div className="text-sm font-semibold text-emerald-600">
          Venituri: {ronFormatter.format(revenue)} RON
        </div>

        <div className="mt-auto flex gap-2 pt-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={onDetails}>
            Vezi detalii
          </Button>
          <Button variant="secondary" size="sm" className="flex-1" onClick={onContact}>
            Contactează agentul
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface PropertyTableProps {
  rows: Property[];
  onContact: (p: Property) => void;
  onDetails: (p: Property) => void;
}

function PropertyTable({ rows, onContact, onDetails }: PropertyTableProps) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proprietate</TableHead>
              <TableHead>Oraș</TableHead>
              <TableHead className="text-right">Camere</TableHead>
              <TableHead className="text-right">Oaspeți</TableHead>
              <TableHead className="text-right">Suprafață</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[180px]">Ocupare</TableHead>
              <TableHead className="text-right">Venituri</TableHead>
              <TableHead className="text-right">Acțiuni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => {
              const occupancy = OCCUPANCY[p.id] ?? 60;
              const revenue = REVENUE[p.id] ?? 2000;
              const listingStatus = getListingStatus(p.id);
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img
                        src={p.thumbnail_url}
                        alt={p.name}
                        className="h-10 w-10 rounded-md object-cover"
                        loading="lazy"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-foreground truncate">{p.name}</div>
                        <div className="text-xs text-muted-foreground truncate">{p.address}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{p.city}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.rooms ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.max_guests ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.floor_area ?? 0} mp</TableCell>
                  <TableCell>
                    <ListingStatusBadge status={listingStatus} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Progress value={occupancy} className="h-1.5 flex-1" />
                      <span className="text-xs tabular-nums text-foreground w-9 text-right">
                        {occupancy}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-sm font-semibold text-emerald-600 tabular-nums">
                    {ronFormatter.format(revenue)} RON
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => onDetails(p)}>
                        Detalii
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => onContact(p)}>
                        Contactează
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function FilterBarSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 md:w-[180px]" />
        <Skeleton className="h-9 md:w-[180px]" />
        <Skeleton className="h-9 w-9 md:ml-auto shrink-0" />
      </CardContent>
    </Card>
  );
}

function PropertyCardSkeletonGrid() {

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i} className="overflow-hidden flex flex-col">
          <Skeleton className="h-[180px] w-full rounded-none" />
          <CardContent className="flex flex-1 flex-col gap-3 p-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <div className="flex gap-3">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-12" />
            </div>
            <Skeleton className="h-5 w-20 rounded-full" />
            <div className="space-y-1">
              <div className="flex justify-between">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-8" />
              </div>
              <Skeleton className="h-1.5 w-full" />
            </div>
            <Skeleton className="h-4 w-32" />
            <div className="mt-auto flex gap-2 pt-2">
              <Skeleton className="h-8 flex-1" />
              <Skeleton className="h-8 flex-1" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function PropertyTableSkeleton() {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proprietate</TableHead>
              <TableHead>Oraș</TableHead>
              <TableHead className="text-right">Camere</TableHead>
              <TableHead className="text-right">Oaspeți</TableHead>
              <TableHead className="text-right">Suprafață</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[180px]">Ocupare</TableHead>
              <TableHead className="text-right">Venituri</TableHead>
              <TableHead className="text-right">Acțiuni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-md" />
                    <div className="space-y-2">
                      <Skeleton className="h-3 w-32" />
                      <Skeleton className="h-3 w-40" />
                    </div>
                  </div>
                </TableCell>
                <TableCell><Skeleton className="h-3 w-20" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-3 w-6" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-3 w-6" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-3 w-10" /></TableCell>
                <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-1.5 flex-1" />
                    <Skeleton className="h-3 w-8" />
                  </div>
                </TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-3 w-20" /></TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Skeleton className="h-8 w-16" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

interface ContactAgentDialogProps {
  property: Property | null;
  onOpenChange: (open: boolean) => void;
  fromUserId: string;
}

function ContactAgentDialog({ property, onOpenChange, fromUserId }: ContactAgentDialogProps) {
  const [message, setMessage] = useState("");

  const handleSend = () => {
    if (!property || !message.trim()) return;
    addPropertyMessage(property.id, fromUserId, message.trim());
    toast.success("Mesaj trimis agentului", {
      description: `Pentru "${property.name}".`,
    });
    setMessage("");
    onOpenChange(false);
  };

  return (
    <Dialog
      open={!!property}
      onOpenChange={(open) => {
        if (!open) setMessage("");
        onOpenChange(open);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Contactează agentul</DialogTitle>
        </DialogHeader>
        {property && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Trimite un mesaj despre <span className="font-medium text-foreground">{property.name}</span>.
            </p>
            <div className="space-y-2">
              <Label htmlFor="contact-message">Mesaj</Label>
              <Textarea
                id="contact-message"
                rows={5}
                placeholder="Scrie mesajul tău aici..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Anulează
          </Button>
          <Button onClick={handleSend} disabled={!message.trim()}>
            <Send className="h-4 w-4" />
            Trimite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
