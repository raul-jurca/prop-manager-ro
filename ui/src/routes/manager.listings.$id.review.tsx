import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  MapPin,
  MessageSquare,
  Pencil,
  RotateCcw,
  Rocket,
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { DocumentMissingBadge } from "@/components/listings/listing-documents-tab";

import { FormSkeleton } from "@/components/ui/loading-skeletons";
import {
  useApproveListing,
  usePublishListing,
  useReturnListing,
  useSuspendListing,
} from "@/hooks/queries/use-approvals";
import { useDownloadDocument } from "@/hooks/queries/use-files";
import { useListing } from "@/hooks/queries/use-listings";
import { useProperty } from "@/hooks/queries/use-properties";
import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format-date";
import { documentsFromDetail } from "@/lib/listing-form";
import { RETURN_REASON_MIN, reviewActions, SUSPEND_REASON_MIN } from "@/lib/listing-review";
import { fileErrorMessage } from "@/lib/mutation-errors";
import { formatFileSize } from "@/lib/upload-rules";
import { USE_MOCKS } from "@/lib/use-mocks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/manager/listings/$id/review")({
  component: ManagerReviewPage,
});

const REQUIRED_DOCS = [
  { key: "contract", nameKey: "manager.review.requiredDocs.contract" },
  { key: "autorizatie", nameKey: "manager.review.requiredDocs.autorizatie" },
  { key: "energetic", nameKey: "manager.review.requiredDocs.energetic" },
  { key: "buletin", nameKey: "manager.review.requiredDocs.buletin" },
  { key: "iban", nameKey: "manager.review.requiredDocs.iban" },
] as const;

const CHECKLIST_ITEMS = [
  { key: "general", labelKey: "manager.review.checklist.general" },
  { key: "photos", labelKey: "manager.review.checklist.photos" },
  { key: "amenities", labelKey: "manager.review.checklist.amenities" },
  { key: "pricing", labelKey: "manager.review.checklist.pricing" },
  { key: "rules", labelKey: "manager.review.checklist.rules" },
  { key: "calendar", labelKey: "manager.review.checklist.calendar" },
  { key: "documents", labelKey: "manager.review.checklist.documents" },
] as const;

const AMENITY_KEYS = ["wifi", "parking", "ac", "tv", "kitchen", "washer"] as const;

const HOUSE_RULE_KEYS = ["checkin", "checkout", "noSmoking", "pets", "quiet"] as const;

type HistoryEvent = {
  id: number;
  date: string;
  time: string;
  relativeKey: string;
  user: string;
  roleKey: "agent" | "manager" | "system";
  actionKey: string;
  noteKey?: string;
  type: "agent" | "manager" | "system";
};

const HISTORY_EVENTS: HistoryEvent[] = [
  {
    id: 1,
    date: "May 24, 2025",
    time: "10:30",
    relativeKey: "threeDaysAgo",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "createListing",
    type: "agent",
  },
  {
    id: 2,
    date: "May 24, 2025",
    time: "11:15",
    relativeKey: "threeDaysAgo",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "uploadedPhotos",
    type: "agent",
  },
  {
    id: 3,
    date: "May 25, 2025",
    time: "09:00",
    relativeKey: "twoDaysAgo",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "checklist100",
    type: "agent",
  },
  {
    id: 4,
    date: "May 25, 2025",
    time: "14:20",
    relativeKey: "twoDaysAgo",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "submitted",
    type: "agent",
  },
  {
    id: 5,
    date: "May 26, 2025",
    time: "16:45",
    relativeKey: "yesterday",
    user: "Maria Ionescu",
    roleKey: "manager",
    actionKey: "returned",
    noteKey: "returnedNote",
    type: "manager",
  },
  {
    id: 6,
    date: "May 26, 2025",
    time: "18:10",
    relativeKey: "yesterday",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "added2Photos",
    type: "agent",
  },
  {
    id: 7,
    date: "May 27, 2025",
    time: "08:30",
    relativeKey: "threeHoursAgo",
    user: "Ion Popescu",
    roleKey: "agent",
    actionKey: "resubmitted",
    type: "agent",
  },
];

function ManagerReviewPage() {
  const { t, i18n } = useTranslation();
  const { id } = Route.useParams();
  const { role, currentUser } = useAuth();
  const navigate = useNavigate();

  const listingQuery = useListing(id);
  const listing = listingQuery.data;
  const propertyQuery = useProperty(listing?.property_id ?? "");
  const property = propertyQuery.data;

  const approveMutation = useApproveListing();
  const returnMutation = useReturnListing();
  const suspendMutation = useSuspendListing();
  const publishMutation = usePublishListing();
  const isMutating =
    approveMutation.isPending ||
    returnMutation.isPending ||
    suspendMutation.isPending ||
    publishMutation.isPending;
  const downloadDocument = useDownloadDocument();
  const downloadingKey = downloadDocument.isPending ? downloadDocument.variables : undefined;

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
        title={t("common.accessRestricted")}
        description={t("manager.review.accessRestricted")}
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
        title={t("manager.review.listingNotFound")}
        description={t("manager.review.listingNotFoundDesc")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/aprobari" })}>
            {t("manager.review.backToApprovals")}
          </Button>
        }
      />
    );
  }

  const actions = reviewActions(listing.status);
  const noActions = !Object.values(actions).some(Boolean);
  const agentName = listing.assigned_agent_name || "—";
  const photos =
    listing.photos.length > 0
      ? listing.photos.map((p) => p.url)
      : Array.from(
          { length: 8 },
          (_, i) => `https://picsum.photos/seed/${property.id}-rev-${i}/800/600`,
        );

  // Demo listings carry no documents: keep the sample rows there.
  const demoDocs = USE_MOCKS && listing.documents.length === 0;
  const documents = documentsFromDetail(listing);

  const verifiedDocCount = Object.values(verifiedDocs).filter(Boolean).length;
  const checkedCount = Object.values(itemChecked).filter(Boolean).length;
  // Mock QA score: base 80 + manager verifications
  const qaScore = Math.min(
    100,
    80 +
      Math.round((checkedCount / CHECKLIST_ITEMS.length) * 15) +
      Math.round((verifiedDocCount / REQUIRED_DOCS.length) * 5),
  );

  const onMutationError = (error: Error) => {
    toast.error(error instanceof ApiError ? error.message : t("errors.tryAgain"));
  };
  const backToQueue = () => navigate({ to: "/aprobari" });

  const handleApprove = () => {
    approveMutation.mutate(listing.id, {
      onSuccess: () => {
        toast.success(t("manager.review.approveToast"), {
          description: t("manager.review.approveToastDesc"),
        });
        backToQueue();
      },
      onError: onMutationError,
    });
  };

  const handlePublish = () => {
    publishMutation.mutate(listing.id, {
      onSuccess: () => {
        toast.success(t("manager.review.publishToast"), {
          description: t("manager.review.publishToastDesc"),
        });
        backToQueue();
      },
      onError: onMutationError,
    });
  };

  const handleReturn = () => {
    const reason = returnReason.trim();
    if (reason.length < RETURN_REASON_MIN) {
      toast.error(t("manager.review.returnDialog.errorMin"));
      return;
    }
    returnMutation.mutate(
      { id: listing.id, reason },
      {
        onSuccess: () => {
          toast.success(t("manager.review.returnDialog.returnedToast"));
          setReturnOpen(false);
          backToQueue();
        },
        onError: onMutationError,
      },
    );
  };

  const handleSuspend = () => {
    const reason = suspendReason.trim();
    if (reason.length < SUSPEND_REASON_MIN) {
      toast.error(t("manager.review.suspendDialog.errorMin"));
      return;
    }
    suspendMutation.mutate(
      { id: listing.id, reason },
      {
        onSuccess: () => {
          toast.success(t("manager.review.suspendDialog.suspendedToast"));
          setSuspendOpen(false);
          backToQueue();
        },
        onError: onMutationError,
      },
    );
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
                  {t("manager.review.submittedBy")}{" "}
                  <span className="font-medium text-foreground">{agentName}</span>
                </span>
                <span>·</span>
                <span>
                  {t("manager.review.submittedAgo", {
                    time: t("manager.review.submittedAgoSample"),
                  })}
                </span>
              </div>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            {actions.publish ? (
              <Button
                onClick={handlePublish}
                disabled={isMutating}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Rocket className="h-4 w-4 mr-1.5" />
                {publishMutation.isPending
                  ? t("manager.review.publishing")
                  : t("manager.review.publish")}
              </Button>
            ) : (
              <Button
                onClick={handleApprove}
                disabled={!actions.approve || isMutating}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Check className="h-4 w-4 mr-1.5" />
                {t("manager.review.approve")}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={!actions.return || isMutating}
              onClick={() => setReturnOpen(true)}
              className="border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 dark:hover:bg-orange-950/40"
            >
              <Undo2 className="h-4 w-4 mr-1.5" />
              {t("manager.review.return")}
            </Button>
            <Button variant="ghost" onClick={() => navigate({ to: "/aprobari" })}>
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              {t("manager.review.back")}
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
                    <TabsTrigger value="info">{t("manager.review.tabs.info")}</TabsTrigger>
                    <TabsTrigger value="photos">{t("manager.review.tabs.photos")}</TabsTrigger>
                    <TabsTrigger value="amenities">
                      {t("manager.review.tabs.amenities")}
                    </TabsTrigger>
                    <TabsTrigger value="pricing">{t("manager.review.tabs.pricing")}</TabsTrigger>
                    <TabsTrigger value="rules">{t("manager.review.tabs.rules")}</TabsTrigger>
                    <TabsTrigger value="calendar">{t("manager.review.tabs.calendar")}</TabsTrigger>
                    <TabsTrigger value="documents">
                      {t("manager.review.tabs.documents")}
                    </TabsTrigger>
                  </TabsList>

                  {/* INFO */}
                  <TabsContent value="info" className="mt-6 space-y-5">
                    <ReadField
                      label={t("manager.review.fields.listingTitle")}
                      value={listing.title}
                    />
                    <ReadField
                      label={t("manager.review.fields.shortTitle")}
                      value={t("manager.review.fields.shortTitleSample")}
                    />
                    <ReadField
                      label={t("manager.review.fields.description")}
                      value={listing.description || "—"}
                      multiline
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <ReadField
                        label={t("manager.review.fields.propertyType")}
                        value={property.property_type ?? "—"}
                      />
                      <ReadField
                        label={t("manager.review.fields.offerType")}
                        value={t("manager.review.fields.offerTypeSample")}
                      />
                    </div>
                    <Separator />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <ReadField
                        label={t("manager.review.fields.address")}
                        value={property.address ?? "—"}
                      />
                      <ReadField
                        label={t("manager.review.fields.city")}
                        value={property.city ?? "—"}
                      />
                      <ReadField
                        label={t("manager.review.fields.county")}
                        value={property.county ?? "—"}
                      />
                      <ReadField label={t("manager.review.fields.postal")} value="500001" />
                    </div>
                    <Separator />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <ReadField
                        label={t("manager.review.fields.guests")}
                        value={String(property.max_guests ?? 0)}
                      />
                      <ReadField
                        label={t("manager.review.fields.bedrooms")}
                        value={String(property.rooms ?? 0)}
                      />
                      <ReadField
                        label={t("manager.review.fields.beds")}
                        value={String(property.rooms ?? 0)}
                      />
                      <ReadField
                        label={t("manager.review.fields.bathrooms")}
                        value={String(property.bathrooms ?? 0)}
                      />
                    </div>
                    <ReadField
                      label={t("manager.review.fields.area")}
                      value={t("manager.review.fields.areaValue", {
                        value: property.floor_area ?? 0,
                      })}
                    />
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
                            alt={t("manager.review.photoCaption", { n: i + 1 })}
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
                      {AMENITY_KEYS.map((k) => (
                        <div
                          key={k}
                          className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          {t(`manager.review.amenities.${k}`)}
                        </div>
                      ))}
                    </div>
                  </TabsContent>

                  {/* PRICING */}
                  <TabsContent value="pricing" className="mt-6 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ReadField
                        label={t("manager.review.fields.nightly")}
                        value={t("manager.review.fields.ronValue", { value: 189 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.weekend")}
                        value={t("manager.review.fields.ronValue", { value: 229 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.minPrice")}
                        value={t("manager.review.fields.ronValue", { value: 149 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.maxPrice")}
                        value={t("manager.review.fields.ronValue", { value: 349 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.minStay")}
                        value={t("manager.review.fields.nightSingular")}
                      />
                      <ReadField
                        label={t("manager.review.fields.maxStay")}
                        value={t("manager.review.fields.nightsValue", { count: 30 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.cleaning")}
                        value={t("manager.review.fields.ronValue", { value: 80 })}
                      />
                      <ReadField
                        label={t("manager.review.fields.cityTax")}
                        value={t("manager.review.fields.percentPerNight", { value: 1 })}
                      />
                    </div>
                  </TabsContent>

                  {/* RULES */}
                  <TabsContent value="rules" className="mt-6">
                    <ul className="space-y-2">
                      {HOUSE_RULE_KEYS.map((k) => (
                        <li
                          key={k}
                          className="flex items-start gap-2 text-sm rounded-md border bg-muted/30 px-3 py-2"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-300 mt-0.5 shrink-0" />
                          <span>{t(`manager.review.houseRules.${k}`)}</span>
                        </li>
                      ))}
                    </ul>
                  </TabsContent>

                  {/* CALENDAR */}
                  <TabsContent value="calendar" className="mt-6 space-y-3">
                    <ReadField
                      label={t("manager.review.fields.defaultAvail")}
                      value={
                        listing.defaultAvailability === "available"
                          ? t("agent.editor.calendar.availableTitle")
                          : listing.defaultAvailability === "blocked"
                            ? t("agent.editor.calendar.blockedTitle")
                            : "—"
                      }
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ReadField label={t("manager.review.fields.checkinFrom")} value="15:00" />
                      <ReadField label={t("manager.review.fields.checkoutUntil")} value="11:00" />
                    </div>
                    <ReadField
                      label={t("manager.review.fields.instructions")}
                      value={listing.checkinInfo || "—"}
                      multiline
                    />
                  </TabsContent>

                  {/* DOCUMENTS */}
                  <TabsContent value="documents" className="mt-6 space-y-2">
                    {REQUIRED_DOCS.map((d) => {
                      const verified = verifiedDocs[d.key];
                      const doc = documents[d.key];
                      const docLine = demoDocs
                        ? t("manager.review.docUploaded", {
                            file: `${d.key}-document.pdf`,
                            date: "May 12 2025",
                          })
                        : doc &&
                          [
                            t("manager.review.docUploaded", {
                              file: doc.fileName,
                              date: formatDate(doc.uploadedAt, i18n.language),
                            }),
                            doc.sizeBytes === undefined
                              ? null
                              : formatFileSize(doc.sizeBytes, i18n.language),
                          ]
                            .filter(Boolean)
                            .join(" · ");
                      return (
                        <div
                          key={d.key}
                          className="flex items-center justify-between rounded-md border bg-card p-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{t(d.nameKey)}</div>
                              <div className="text-xs text-muted-foreground break-all">
                                {docLine}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {!demoDocs && !doc && (
                              <DocumentMissingBadge label={t("manager.review.docMissing")} />
                            )}
                            {doc && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={downloadingKey === doc.key}
                                onClick={() =>
                                  downloadDocument.download(doc.key, {
                                    onError: (error) => toast.error(fileErrorMessage(error, t)),
                                  })
                                }
                              >
                                <Download className="h-3.5 w-3.5 mr-1.5" />
                                {t("manager.review.download")}
                              </Button>
                            )}
                            {verified ? (
                              <Badge
                                variant="outline"
                                className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 gap-1"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {t("manager.review.verifiedByInitials", {
                                  initials: currentUser.avatar_initials ?? "MP",
                                })}
                              </Badge>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setVerifiedDocs((p) => ({ ...p, [d.key]: true }))}
                              >
                                <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                                {t("manager.review.check")}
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
                    <CardTitle className="text-base">{t("manager.review.qaCompliance")}</CardTitle>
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
                      {t("manager.review.qaScore", { score: qaScore })}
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
                        <div key={item.key} className="rounded-md border bg-card p-2.5 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                            <span className="text-sm flex-1 truncate">{t(item.labelKey)}</span>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => setEditingNote(isEditing ? null : item.key)}
                                  className="text-muted-foreground hover:text-foreground p-1 rounded"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>{t("manager.review.addNote")}</TooltipContent>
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
                              {checked
                                ? t("manager.review.verifiedShort")
                                : t("manager.review.verifyShort")}
                            </button>
                          </div>
                          {isEditing && (
                            <Textarea
                              autoFocus
                              rows={2}
                              placeholder={t("manager.review.noteForSection")}
                              value={note}
                              onChange={(e) =>
                                setItemNotes((p) => ({ ...p, [item.key]: e.target.value }))
                              }
                              onBlur={() => setEditingNote(null)}
                              className="text-xs"
                            />
                          )}
                          {!isEditing && note && (
                            <p className="text-xs text-muted-foreground italic pl-6">„{note}"</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="internal-note" className="text-sm flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {t("manager.review.internalNote")}
                    </Label>
                    <Textarea
                      id="internal-note"
                      rows={3}
                      placeholder={t("manager.review.internalNotePlaceholder")}
                      value={internalNote}
                      onChange={(e) => setInternalNote(e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {t("manager.review.internalNoteHint")}
                    </p>
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    {noActions && (
                      <p className="text-xs text-muted-foreground text-center">
                        {t("manager.review.noActions")}
                      </p>
                    )}
                    {actions.publish ? (
                      <Button
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                        size="lg"
                        disabled={isMutating}
                        onClick={handlePublish}
                      >
                        <Rocket className="h-4 w-4 mr-1.5" />
                        {publishMutation.isPending
                          ? t("manager.review.publishing")
                          : t("manager.review.publishListing")}
                      </Button>
                    ) : (
                      <Button
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                        size="lg"
                        disabled={!actions.approve || isMutating}
                        onClick={handleApprove}
                      >
                        <Check className="h-4 w-4 mr-1.5" />
                        {t("manager.review.approveListing")}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={!actions.return || isMutating}
                      className="w-full border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 dark:hover:bg-orange-950/40"
                      size="lg"
                      onClick={() => setReturnOpen(true)}
                    >
                      <RotateCcw className="h-4 w-4 mr-1.5" />
                      {t("manager.review.returnWithReasons")}
                    </Button>
                    <button
                      type="button"
                      disabled={!actions.suspend || isMutating}
                      onClick={() => setSuspendOpen(true)}
                      className="w-full disabled:opacity-50 disabled:pointer-events-none text-xs text-red-600 dark:text-red-300 hover:text-red-700 hover:underline pt-1 flex items-center justify-center gap-1"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {t("manager.review.suspendListing")}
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
                          {t("manager.review.actionHistory")}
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
                                      {t(
                                        `manager.review.${evt.roleKey === "manager" ? "managerRole" : "agentRole"}`,
                                      )}
                                    </Badge>
                                  </div>
                                  <p className="text-sm text-foreground">
                                    {t(`manager.review.history.${evt.actionKey}`)}
                                  </p>
                                  {evt.noteKey && (
                                    <p className="text-xs text-muted-foreground border-l-2 border-muted pl-2 italic">
                                      {t(`manager.review.history.${evt.noteKey}`)}
                                    </p>
                                  )}
                                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <Clock className="h-3 w-3" />
                                    <span>
                                      {evt.date} · {evt.time} ·{" "}
                                      {t(`manager.review.history.${evt.relativeKey}`)}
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
              <DialogTitle>{t("manager.review.viewPhoto")}</DialogTitle>
            </DialogHeader>
            {photoZoom !== null && (
              <div className="relative">
                <img
                  src={photos[photoZoom]}
                  alt={t("manager.review.photoCaption", { n: photoZoom + 1 })}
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
                  {t("manager.review.photoCounter", { n: photoZoom + 1, total: photos.length })}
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
              <DialogTitle>{t("manager.review.returnDialog.title")}</DialogTitle>
              <DialogDescription>{t("manager.review.returnDialog.description")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="return-reason">
                {t("manager.review.returnDialog.reasonLabel")}{" "}
                <span className="text-red-600">*</span>
              </Label>
              <Textarea
                id="return-reason"
                rows={5}
                placeholder={t("manager.review.returnDialog.placeholder")}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
              />
              <p
                className={cn(
                  "text-xs tabular-nums",
                  returnReason.trim().length < RETURN_REASON_MIN
                    ? "text-muted-foreground"
                    : "text-emerald-600",
                )}
              >
                {t("manager.review.returnDialog.charsMin", { count: returnReason.trim().length })}
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReturnOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                onClick={handleReturn}
                disabled={returnReason.trim().length < RETURN_REASON_MIN || isMutating}
                className="bg-orange-600 hover:bg-orange-700 text-white"
              >
                <Undo2 className="h-4 w-4 mr-1.5" />
                {t("manager.review.returnDialog.sendBack")}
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
              <DialogTitle>{t("manager.review.suspendDialog.title")}</DialogTitle>
              <DialogDescription>{t("manager.review.suspendDialog.description")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="suspend-reason">
                {t("manager.review.suspendDialog.reasonLabel")}{" "}
                <span className="text-red-600">*</span>
              </Label>
              <Textarea
                id="suspend-reason"
                rows={4}
                placeholder={t("manager.review.suspendDialog.placeholder")}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSuspendOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                onClick={handleSuspend}
                disabled={suspendReason.trim().length < SUSPEND_REASON_MIN || isMutating}
                variant="destructive"
              >
                <X className="h-4 w-4 mr-1.5" />
                {t("manager.review.suspendDialog.suspend")}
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
