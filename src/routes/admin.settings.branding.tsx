import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus, Upload, Trash2, Link as LinkIcon } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { organizations } from "@/data/mockData";
import {
  MOCK_BRANDING,
  DEFAULT_BRANDING,
  saveBranding,
} from "@/data/mock-branding";
import type { TenantBranding } from "@/types/tenant-branding.types";
import { LogoBrand } from "@/components/shared/logo-brand";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/settings/branding")({
  component: BrandingPage,
});

const PRESET_COLORS = [
  { hex: "#4F46E5", name: "Indigo" },
  { hex: "#0EA5E9", name: "Sky" },
  { hex: "#10B981", name: "Emerald" },
  { hex: "#F59E0B", name: "Amber" },
  { hex: "#EF4444", name: "Red" },
];

const MAX_LOGO_MB = 2;
const MAX_IMAGE_MB = 5;

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function BrandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role } = useAuth();
  void navigate;

  const orgs = useMemo(() => organizations, []);
  const [activeOrgId, setActiveOrgId] = useState<string>(orgs[0]?.id ?? "");

  const initial: TenantBranding = useMemo(() => {
    return (
      MOCK_BRANDING[activeOrgId] ?? {
        ...DEFAULT_BRANDING,
        organizationId: activeOrgId,
        slug: slugify(
          orgs.find((o) => o.id === activeOrgId)?.name ?? activeOrgId,
        ),
        organizationName:
          orgs.find((o) => o.id === activeOrgId)?.name ?? "Organization",
        logoAltText:
          orgs.find((o) => o.id === activeOrgId)?.name ?? "Organization",
      }
    );
  }, [activeOrgId, orgs]);

  const [draft, setDraft] = useState<TenantBranding>(initial);
  const [useUrl, setUseUrl] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // reset draft when switching tabs
  useEffect(() => {
    setDraft(initial);
    setUseUrl(false);
  }, [initial]);

  const onPickLogo = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_LOGO_MB * 1024 * 1024) {
      toast.error(t("admin.fileTooLarge", { size: MAX_LOGO_MB }));
      return;
    }
    const url = URL.createObjectURL(file);
    setDraft((d) => ({ ...d, logoUrl: url }));
    toast.success(`${t("admin.logoUploaded")}: ${file.name}`);
  };

  const onPickImage = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      toast.error(t("admin.fileTooLarge", { size: MAX_IMAGE_MB }));
      return;
    }
    const url = URL.createObjectURL(file);
    setDraft((d) => ({ ...d, loginImageUrl: url }));
  };

  const onSave = () => {
    saveBranding(activeOrgId, draft);
    toast.success(t("admin.brandingSaved"));
  };

  if (role !== "SYSTEM_ADMINISTRATOR") {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Acces restricționat. Doar Administratorul de Sistem poate vedea această pagină.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("admin.brandingTitle")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("admin.brandingSubtitle")}
        </p>
      </header>

      {/* Org tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border">
        {orgs.map((o) => {
          const active = o.id === activeOrgId;
          return (
            <button
              key={o.id}
              onClick={() => setActiveOrgId(o.id)}
              className={cn(
                "px-4 py-2 text-sm -mb-px border-b-2 transition-colors",
                active
                  ? "border-indigo-600 text-indigo-600 font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {o.name}
            </button>
          );
        })}
        <button
          onClick={() => toast.info(t("admin.addOrgToast"))}
          className="px-4 py-2 text-sm -mb-px border-b-2 border-transparent text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <Plus className="h-4 w-4" />
          {t("admin.addOrganization")}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LEFT — form */}
        <div className="space-y-6">
          {/* Identity */}
          <Card>
            <CardContent className="pt-6 space-y-3">
              <h3 className="font-semibold text-sm">
                {t("admin.organizationIdentity")}
              </h3>
              <div className="space-y-2">
                <Label>{t("admin.organizationName")}</Label>
                <Input
                  value={draft.organizationName}
                  readOnly
                  className="bg-muted cursor-not-allowed"
                />
                <p className="text-xs text-muted-foreground">
                  {t("admin.orgNameLockHint")}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Logo */}
          <Card>
            <CardContent className="pt-6 space-y-3">
              <h3 className="font-semibold text-sm">{t("admin.logo")}</h3>
              <div className="flex items-center gap-4">
                <div className="rounded-md border border-border p-3 bg-background">
                  <LogoBrand branding={draft} size="md" showName={false} />
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    className="hidden"
                    onChange={(e) => onPickLogo(e.target.files?.[0] ?? null)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" />
                    {t("admin.uploadLogo")}
                  </Button>
                  {draft.logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() =>
                        setDraft((d) => ({ ...d, logoUrl: null }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("admin.removeLogo")}
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("admin.logoHelper")}
              </p>
            </CardContent>
          </Card>

          {/* Login image */}
          <Card>
            <CardContent className="pt-6 space-y-3">
              <h3 className="font-semibold text-sm">
                {t("admin.loginImage")}
              </h3>
              <Label>{t("admin.loginImageLabel")}</Label>
              <div className="flex items-start gap-4">
                <img
                  src={draft.loginImageUrl}
                  alt={draft.loginImageAlt}
                  style={{ width: 160, height: 90 }}
                  className="rounded-md object-cover border border-border"
                />
                <div className="flex flex-col gap-2">
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => imgInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" />
                    {t("admin.uploadLoginImage")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setUseUrl((v) => !v)}
                  >
                    <LinkIcon className="h-4 w-4" />
                    {t("admin.useUrlInstead")}
                  </Button>
                </div>
              </div>
              {useUrl && (
                <Input
                  type="url"
                  placeholder="https://example.com/your-image.jpg"
                  defaultValue={draft.loginImageUrl}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v) setDraft((d) => ({ ...d, loginImageUrl: v }));
                  }}
                />
              )}
              <p className="text-xs text-muted-foreground">
                {t("admin.imageHelper")}
              </p>
            </CardContent>
          </Card>

          {/* Tagline */}
          <Card>
            <CardContent className="pt-6 space-y-3">
              <Label>{t("admin.taglineLabel")}</Label>
              <Input
                maxLength={80}
                placeholder="Your properties, managed with excellence."
                value={draft.tagline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, tagline: e.target.value }))
                }
              />
              <p className="text-xs text-muted-foreground text-right">
                {draft.tagline.length}/80
              </p>
            </CardContent>
          </Card>

          {/* Color */}
          <Card>
            <CardContent className="pt-6 space-y-3">
              <Label>{t("admin.brandColor")}</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={draft.primaryColor}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, primaryColor: e.target.value }))
                  }
                  className="h-10 w-14 rounded border border-input bg-background cursor-pointer"
                />
                <Input
                  value={draft.primaryColor}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, primaryColor: e.target.value }))
                  }
                  className="font-mono max-w-[140px]"
                />
              </div>
              <div className="flex gap-2 pt-1">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() =>
                      setDraft((d) => ({ ...d, primaryColor: c.hex }))
                    }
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
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            size="lg"
          >
            {t("admin.saveBranding")}
          </Button>
        </div>

        {/* RIGHT — preview */}
        <div className="lg:sticky lg:top-6 self-start space-y-3">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
            {t("admin.livePreview")}
          </p>
          <LivePreview branding={draft} />
          <p className="text-xs text-muted-foreground text-center">
            {t("admin.previewUpdates")}
          </p>
        </div>
      </div>
    </div>
  );
}

function LivePreview({ branding }: { branding: TenantBranding }) {
  // Scaled-down login page mock.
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
            src={branding.loginImageUrl}
            alt={branding.loginImageAlt}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
          <p className="absolute bottom-6 left-6 right-6 italic text-white text-lg leading-snug drop-shadow">
            “{branding.tagline}”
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
