import type { LucideIcon } from "lucide-react";
import { useAppTranslation } from "@/hooks/use-app-translation";

interface Props {
  titleKey: string;
  icon: LucideIcon;
}

export function SystemPlaceholder({ titleKey, icon: Icon }: Props) {
  const { t } = useAppTranslation();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center gap-4">
      <div className="h-14 w-14 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center">
        <Icon className="h-6 w-6 text-red-400" />
      </div>
      <div>
        <h1 className="text-2xl font-semibold text-slate-100">{t(titleKey)}</h1>
        <p className="mt-2 text-sm text-slate-500">{t("system.comingSoon")}</p>
      </div>
    </div>
  );
}
