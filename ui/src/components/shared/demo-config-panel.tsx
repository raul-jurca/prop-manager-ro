import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getDemoOrgId,
  setDemoOrgId,
} from "@/hooks/use-tenant-branding";
import { DEFAULT_BRANDING, MOCK_BRANDING } from "@/data/mock-branding";
import { emitSessionTerminated } from "@/lib/session-events";
import { setOrgCurrentUserCount } from "@/data/mock-system-organizations";
import { useLanguage } from "@/hooks/use-language";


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


export function DemoConfigPanel() {
  const { t } = useTranslation();
  const { currentLanguage, supportedLanguages, changeLanguage: setLang } =
    useLanguage();
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(getDemoOrgId());
    const sync = () => setCurrent(getDemoOrgId());
    window.addEventListener("demo-org-id-change", sync);
    return () => window.removeEventListener("demo-org-id-change", sync);
  }, []);

  const choose = (id: string | null) => {
    setDemoOrgId(id);
    setCurrent(id);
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
        <PopoverContent
          align="end"
          side="top"
          className="w-72 p-4"
        >
          <div className="mb-4 pb-3 border-b">
            <div className="text-xs font-semibold text-foreground mb-2">
              {t("demo.language")}
            </div>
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
          <div className="text-sm font-semibold text-foreground">
            {t("demo.brandingTitle")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("demo.brandingSubtitle")}
          </p>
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
                  <span
                    className="h-6 w-6 rounded"
                    style={{ backgroundColor: opt.color }}
                  />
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
            <div className="text-xs font-semibold text-foreground">
              {t("demo.limitsTitle")}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t("demo.limitsSubtitle")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                setOrgCurrentUserCount("sysorg-1", 300);
                toast.success(t("demo.toastFull"));
              }}
            >
              {t("demo.setFull")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                setOrgCurrentUserCount("sysorg-1", 285);
                toast.success(t("demo.toastNear"));
              }}
            >
              {t("demo.setNear")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                setOrgCurrentUserCount("sysorg-1", 150);
                toast.success(t("demo.toastHealthy"));
              }}
            >
              {t("demo.setHealthy")}
            </Button>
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
