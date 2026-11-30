import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Upload, Trash2, Link as LinkIcon, Loader2 } from "lucide-react";

import { DEFAULT_BRANDING, type BrandingImageKind } from "@/lib/tenant-branding";
import { brandingSaveErrorMessage, fileErrorMessage } from "@/lib/mutation-errors";
import { acceptAttr, allowedTypesLabel, maxUploadMb } from "@/lib/upload-rules";
import { useBranding, useUpdateBranding } from "@/hooks/queries/use-branding";
import { usePendingBrandingUploads, useUploadBrandingImage } from "@/hooks/queries/use-files";
import type { TenantBranding } from "@/types/tenant-branding.types";
import { LogoBrand } from "@/components/shared/logo-brand";
import { QueryErrorState } from "@/components/shared/query-error-state";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const PRESET_COLORS = [
  { hex: "#4F46E5", name: "Indigo" },
  { hex: "#0EA5E9", name: "Sky" },
  { hex: "#10B981", name: "Emerald" },
  { hex: "#F59E0B", name: "Amber" },
  { hex: "#EF4444", name: "Red" },
];

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

interface OrgBrandingSectionProps {
  orgId: string;
  orgName: string;
  /** Render the section's own title (off when the page already has one). */
  showHeader?: boolean;
  /** Show the read-only organization name card (system admin editor). */
  showIdentity?: boolean;
}

/**
 * Branding editor for one organization (`/org/details`, `/admin/settings/branding`):
 * reads `useBranding(orgId)`, saves through `useUpdateBranding` (which refreshes
 * the login screen via the `["branding"]` invalidation). The logo and the login image upload
 * through the files API (`?organizationId=orgId`, so the system admin editor works) and are
 * committed at once; only that field is merged into the draft. A public URL can be pasted instead.
 */
export function OrgBrandingSection(props: OrgBrandingSectionProps) {
  const { orgId, orgName } = props;
  const brandingQuery = useBranding(orgId);
  const brandingData = brandingQuery.data;

  const initial: TenantBranding = useMemo(() => {
    if (brandingData) return brandingData;
    return {
      ...DEFAULT_BRANDING,
      organizationId: orgId,
      slug: slugify(orgName || orgId),
      organizationName: orgName,
      logoAltText: orgName,
    };
  }, [brandingData, orgId, orgName]);

  // A failed background refetch keeps the editor (and its unsaved draft) on the cached branding.
  if (brandingQuery.isError && !brandingData) {
    return <QueryErrorState onRetry={() => void brandingQuery.refetch()} />;
  }
  if (brandingQuery.isLoading) return <BrandingSkeleton />;
  // Mounted once the branding is loaded and remounted per organization: the draft is seeded from
  // `initial` only then, so a refetch never drops unsaved edits. Only the committed image URLs
  // (an upload patches them into the cache) flow into the draft afterwards.
  return (
    <BrandingEditor
      key={orgId}
      {...props}
      initial={initial}
      committedLogoUrl={initial.logoUrl}
      committedLoginImageUrl={initial.loginImageUrl}
    />
  );
}

function BrandingEditor({
  orgId,
  orgName,
  showHeader = true,
  showIdentity = false,
  initial,
  committedLogoUrl,
  committedLoginImageUrl,
}: OrgBrandingSectionProps & {
  initial: TenantBranding;
  committedLogoUrl: string | null;
  committedLoginImageUrl: string;
}) {
  const { t } = useTranslation();
  const updateBranding = useUpdateBranding();
  const uploadImage = useUploadBrandingImage(orgId);
  // From the mutation cache: an upload started before a remount still shows as pending.
  const uploadingKinds = usePendingBrandingUploads(orgId);
  const [draft, setDraft] = useState<TenantBranding>(initial);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // An upload commits its URL at once and patches it into the cached branding — also one started
  // before this editor (re)mounted — so a changed committed URL replaces that draft field only.
  const [committed, setCommitted] = useState({
    logo: committedLogoUrl,
    loginImage: committedLoginImageUrl,
  });
  if (committed.logo !== committedLogoUrl || committed.loginImage !== committedLoginImageUrl) {
    setCommitted({ logo: committedLogoUrl, loginImage: committedLoginImageUrl });
    setDraft((d) => ({
      ...d,
      ...(committed.logo !== committedLogoUrl && { logoUrl: committedLogoUrl }),
      ...(committed.loginImage !== committedLoginImageUrl && {
        loginImageUrl: committedLoginImageUrl,
      }),
    }));
  }

  const saving = updateBranding.isPending;

  const onPickImage = async (kind: BrandingImageKind, file: File) => {
    try {
      // The service validates the file before any request (format / size → `UploadRejectedError`).
      // The hook patches the committed URL into the cache, which the draft follows (above).
      await uploadImage.mutateAsync({ kind, file });
      // Another organization's editor may be on screen by now: report only to this one.
      if (mountedRef.current) {
        toast.success(t(kind === "logo" ? "admin.logoUploadedToast" : "admin.loginImageUploaded"));
      }
    } catch (err) {
      if (mountedRef.current) toast.error(fileErrorMessage(err, t));
    }
  };

  const onSave = async () => {
    if (!draft.loginImageUrl.trim()) {
      toast.error(t("admin.loginImageRequired"));
      return;
    }
    try {
      // The draft stays as is: it is what was sent, plus anything typed while the request ran.
      await updateBranding.mutateAsync({ orgId, data: draft });
      toast.success(t("admin.brandingSaved"));
    } catch (err) {
      toast.error(brandingSaveErrorMessage(err, t));
    }
  };

  return (
    <section className="space-y-4">
      {showHeader && (
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("admin.brandingTitle")}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t("admin.brandingSubtitle")}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          {showIdentity && (
            <Card>
              <CardContent className="pt-6 space-y-3">
                <h3 className="font-semibold text-sm">{t("admin.organizationIdentity")}</h3>
                <div className="space-y-2">
                  <Label>{t("admin.organizationName")}</Label>
                  <Input value={orgName} readOnly className="bg-muted cursor-not-allowed" />
                  <p className="text-xs text-muted-foreground">{t("admin.orgNameLockHint")}</p>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="pt-6 space-y-3">
              <h3 className="font-semibold text-sm">{t("admin.logo")}</h3>
              <BrandingImagePicker
                kind="logo"
                uploadLabel={t("admin.uploadLogo")}
                uploading={uploadingKinds.includes("logo")}
                disabled={saving}
                onPick={(file) => void onPickImage("logo", file)}
                preview={
                  <div className="rounded-md border border-border p-3 bg-background">
                    <LogoBrand branding={draft} size="md" showName={false} />
                  </div>
                }
                extraAction={
                  draft.logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      disabled={uploadingKinds.includes("logo")}
                      onClick={() => setDraft((d) => ({ ...d, logoUrl: null }))}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("admin.removeLogo")}
                    </Button>
                  )
                }
                urlInput={
                  <div className="space-y-2">
                    <Label>{t("admin.logoUrlLabel")}</Label>
                    <Input
                      type="url"
                      placeholder="https://example.com/logo.png"
                      value={draft.logoUrl ?? ""}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, logoUrl: e.target.value.trim() || null }))
                      }
                    />
                  </div>
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-3">
              <h3 className="font-semibold text-sm">{t("admin.loginImage")}</h3>
              <Label>{t("admin.loginImageLabel")}</Label>
              <BrandingImagePicker
                kind="login-image"
                uploadLabel={t("admin.uploadLoginImage")}
                uploading={uploadingKinds.includes("login-image")}
                disabled={saving}
                onPick={(file) => void onPickImage("login-image", file)}
                preview={
                  <img
                    src={draft.loginImageUrl || DEFAULT_BRANDING.loginImageUrl}
                    alt={draft.loginImageAlt}
                    style={{ width: 160, height: 90 }}
                    className="rounded-md object-cover border border-border"
                  />
                }
                urlInput={
                  <Input
                    type="url"
                    placeholder="https://example.com/your-image.jpg"
                    value={draft.loginImageUrl}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, loginImageUrl: e.target.value.trim() }))
                    }
                  />
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-3">
              <Label>{t("admin.taglineLabel")}</Label>
              <Input
                maxLength={80}
                placeholder="Your properties, managed with excellence."
                value={draft.tagline}
                onChange={(e) => setDraft((d) => ({ ...d, tagline: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground text-right">{draft.tagline.length}/80</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-3">
              <Label>{t("admin.brandColor")}</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={draft.primaryColor}
                  onChange={(e) => setDraft((d) => ({ ...d, primaryColor: e.target.value }))}
                  className="h-10 w-14 rounded border border-input bg-background cursor-pointer"
                />
                <Input
                  value={draft.primaryColor}
                  onChange={(e) => setDraft((d) => ({ ...d, primaryColor: e.target.value }))}
                  className="font-mono max-w-[140px]"
                />
              </div>
              <div className="flex gap-2 pt-1">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() => setDraft((d) => ({ ...d, primaryColor: c.hex }))}
                    style={{ backgroundColor: c.hex }}
                    className={cn(
                      "h-8 w-8 rounded-full border-2 transition-transform hover:scale-110",
                      draft.primaryColor.toLowerCase() === c.hex.toLowerCase()
                        ? "border-foreground"
                        : "border-transparent",
                    )}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          <Button
            type="button"
            onClick={onSave}
            // A save while an upload commits could PATCH the previous image URL over the new one.
            disabled={saving || uploadingKinds.length > 0}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            size="lg"
          >
            {t("admin.saveBranding")}
          </Button>
        </div>

        <div className="lg:sticky lg:top-6 self-start space-y-3">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
            {t("admin.livePreview")}
          </p>
          <LivePreview branding={draft} />
          <p className="text-xs text-muted-foreground text-center">{t("admin.previewUpdates")}</p>
        </div>
      </div>
    </section>
  );
}

interface BrandingImagePickerProps {
  kind: BrandingImageKind;
  uploadLabel: string;
  uploading: boolean;
  /** Disables the upload button (a save is running). */
  disabled: boolean;
  onPick: (file: File) => void;
  preview: ReactNode;
  /** Shown under the toggle ("Or paste a URL"). */
  urlInput: ReactNode;
  extraAction?: ReactNode;
}

/** Preview + hidden file input + upload button (spinner while pending) + "Or paste a URL" toggle. */
function BrandingImagePicker({
  kind,
  uploadLabel,
  uploading,
  disabled,
  onPick,
  preview,
  urlInput,
  extraAction,
}: BrandingImagePickerProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [urlEntry, setUrlEntry] = useState(false);

  return (
    <>
      <div className="flex items-start gap-4">
        {preview}
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={acceptAttr(kind)}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Reset so picking the same file again still fires `change`.
              e.target.value = "";
              if (file) onPick(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading || disabled}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {uploading ? t("files.uploading") : uploadLabel}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={uploading}
            onClick={() => setUrlEntry((v) => !v)}
          >
            <LinkIcon className="h-4 w-4" />
            {t("admin.orPasteUrl")}
          </Button>
          {extraAction}
        </div>
      </div>
      {/* A pasted URL would be overwritten by the upload's commit: locked while it runs. */}
      {urlEntry && <fieldset disabled={uploading}>{urlInput}</fieldset>}
      <p className="text-xs text-muted-foreground">
        {t("files.accepts", { types: allowedTypesLabel(kind), size: maxUploadMb(kind) })}
      </p>
    </>
  );
}

function BrandingSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="pt-6 space-y-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Skeleton className="w-full" style={{ height: 560 * 0.55, maxWidth: 900 * 0.55 }} />
    </div>
  );
}

function LivePreview({ branding }: { branding: TenantBranding }) {
  const SCALE = 0.55;
  const WIDTH = 900;
  const HEIGHT = 560;
  return (
    <div
      className="rounded-lg border border-border overflow-hidden bg-background shadow-sm"
      style={{ width: WIDTH * SCALE, height: HEIGHT * SCALE, maxWidth: "100%" }}
    >
      <div
        style={{
          width: WIDTH,
          height: HEIGHT,
          transform: `scale(${SCALE})`,
          transformOrigin: "top left",
        }}
        className="flex"
      >
        <div className="relative w-2/5 h-full overflow-hidden">
          <img
            src={branding.loginImageUrl || DEFAULT_BRANDING.loginImageUrl}
            alt={branding.loginImageAlt}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
          <p className="absolute bottom-6 left-6 right-6 italic text-white text-lg leading-snug drop-shadow">
            "{branding.tagline}"
          </p>
        </div>
        <div className="w-3/5 h-full bg-white dark:bg-gray-950 flex flex-col items-center justify-center px-10">
          <LogoBrand branding={branding} size="lg" showName />
          <div className="mt-6 w-full max-w-sm space-y-3">
            <div>
              <div className="text-xs text-gray-600 mb-1">Email</div>
              <div className="h-9 rounded-md border border-gray-200 bg-white" />
            </div>
            <div>
              <div className="text-xs text-gray-600 mb-1">Password</div>
              <div className="h-9 rounded-md border border-gray-200 bg-white" />
            </div>
            <button
              type="button"
              disabled
              style={{ backgroundColor: branding.primaryColor }}
              className="w-full h-10 rounded-md text-white font-medium text-sm"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
