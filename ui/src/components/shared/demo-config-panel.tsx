import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEMO_ORG_EVENT, getDemoOrgId, setDemoOrgId } from "@/lib/demo-org";
import { MOCK_BRANDING } from "@/data/mock-branding";
import { DEFAULT_BRANDING } from "@/lib/tenant-branding";
import { emitSessionTerminated } from "@/lib/session-events";
import { setOrgCurrentUserCount } from "@/data/mock-system-organizations";
import { useLanguage } from "@/hooks/use-language";
import { USE_MOCKS } from "@/lib/use-mocks";

const OPTIONS: { id: string | null; labelKey?: string; label?: string; color: string }[] = [
  { id: null, labelKey: "demo.defaultOption", color: DEFAULT_BRANDING.primaryColor },
  {
    id: "org_001",
    label: MOCK_BRANDING.org_001.organizationName,
    color: MOCK_BRANDING.org_001.primaryColor,
  },
  {
    id: "org_002",
    label: MOCK_BRANDING.org_002.organizationName,
    color: MOCK_BRANDING.org_002.primaryColor,
  },
];

/** Demo-mode user-limit presets for Vila Oana (`sysorg-1`, the ORG_ADMIN demo org). */
const LIMIT_PRESETS = [
  { count: 300, labelKey: "demo.setFull", toastKey: "demo.toastFull" },
  { count: 285, labelKey: "demo.setNear", toastKey: "demo.toastNear" },
  { count: 150, labelKey: "demo.setHealthy", toastKey: "demo.toastHealthy" },
] as const;

/**
 * Floating demo controls (language, branding org, user-limit presets, simulated
 * session end). Mock mode only: it writes the in-memory demo data, then
 * invalidates the queries that read it.
 */
export function DemoConfigPanel() {
  return USE_MOCKS ? <DemoConfigPanelContent /> : null;
}

function DemoConfigPanelContent() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { currentLanguage, supportedLanguages, changeLanguage: setLang } = useLanguage();
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(getDemoOrgId());
    const sync = () => setCurrent(getDemoOrgId());
    window.addEventListener(DEMO_ORG_EVENT, sync);
    return () => window.removeEventListener(DEMO_ORG_EVENT, sync);
  }, []);

  const choose = (id: string | null) => {
    setDemoOrgId(id);
    setCurrent(id);
    void queryClient.invalidateQueries({ queryKey: ["branding"] });
  };

  const applyLimitPreset = (count: number, toastKey: string) => {
    setOrgCurrentUserCount("sysorg-1", count);
    void queryClient.invalidateQueries({ queryKey: ["organizations"] });
    toast.success(t(toastKey));
  };

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size="icon"
            variant="outline"
            className="h-11 w-11 rounded-full shadow-lg bg-white dark:bg-gray-900"
            aria-label={t("demo.panelLabel")}
          >
            <Settings2 className="h-5 w-5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" side="top" className="w-72 p-4">
          <div className="mb-4 pb-3 border-b">
            <div className="text-xs font-semibold text-foreground mb-2">{t("demo.language")}</div>
            <div className="flex gap-2">
              {supportedLanguages.map((l) => {
                const active = currentLanguage === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setLang(l.code)}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                        : "border-gray-200 dark:border-gray-700 hover:bg-muted",
                    )}
                  >
                    <span aria-hidden="true">{l.flag}</span>
                    <span>{l.code.toUpperCase()}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="text-sm font-semibold text-foreground">{t("demo.brandingTitle")}</div>
          <p className="mt-1 text-xs text-muted-foreground">{t("demo.brandingSubtitle")}</p>
          <div className="mt-3 space-y-2">
            {OPTIONS.map((opt) => {
              const selected = current === opt.id;
              const label = opt.labelKey ? t(opt.labelKey) : opt.label;
              return (
                <button
                  key={opt.id ?? "default"}
                  type="button"
                  onClick={() => choose(opt.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md border p-2.5 text-left transition-colors",
                    selected
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                      : "border-gray-200 dark:border-gray-700 hover:bg-muted",
                  )}
                >
                  <span className="h-6 w-6 rounded" style={{ backgroundColor: opt.color }} />
                  <span className="text-sm text-foreground">{label}</span>
                  {selected && (
                    <span className="ml-auto text-xs font-medium text-indigo-600">
                      {t("demo.active")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-4 border-t pt-3 space-y-2">
            <div className="text-xs font-semibold text-foreground">{t("demo.limitsTitle")}</div>
            <p className="text-[11px] text-muted-foreground">{t("demo.limitsSubtitle")}</p>
            {LIMIT_PRESETS.map((preset) => (
              <Button
                key={preset.count}
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={() => applyLimitPreset(preset.count, preset.toastKey)}
              >
                {t(preset.labelKey)}
              </Button>
            ))}
          </div>

          <div className="mt-4 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => emitSessionTerminated()}
            >
              {t("auth.simulateTerminated")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
