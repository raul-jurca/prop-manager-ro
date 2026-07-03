import { AlertTriangle, Ban } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

interface Props {
  maxUsers: number;
  currentUserCount: number;
  showNumbers?: boolean;
  showWarning?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function UserLimitBar({
  maxUsers,
  currentUserCount,
  showNumbers = true,
  showWarning = true,
  size = "md",
  className,
}: Props) {
  const { t } = useTranslation();

  const safeMax = Math.max(0, maxUsers);
  const current = Math.max(0, currentUserCount);
  const pct =
    safeMax > 0 ? Math.min(100, Math.round((current / safeMax) * 100)) : 0;
  const remaining = Math.max(0, safeMax - current);
  const isAtLimit = current >= safeMax && safeMax > 0;
  const isNearLimit = pct >= 90 && !isAtLimit;

  const barColor = isAtLimit
    ? "bg-red-500"
    : isNearLimit
      ? "bg-amber-500"
      : "bg-green-500";

  const trackHeight = size === "sm" ? "h-1.5" : "h-2";

  const numbersText = isAtLimit
    ? t("orgAdmin.users.limitBarFull", { max: safeMax })
    : isNearLimit
      ? t("orgAdmin.users.limitBarRemaining", {
          current,
          max: safeMax,
          remaining,
        })
      : t("orgAdmin.users.limitBar", { current, max: safeMax });

  return (
    <div className={cn("space-y-2", className)}>
      <div
        className={cn(
          "w-full overflow-hidden rounded-full bg-muted",
          trackHeight,
        )}
      >
        <div
          className={cn("h-full rounded-full transition-all", barColor)}
          style={{ width: `${isAtLimit ? 100 : pct}%` }}
        />
      </div>
      {showNumbers && (
        <p className="text-xs text-muted-foreground">{numbersText}</p>
      )}
      {showWarning && isNearLimit && (
        <div className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {t("orgAdmin.users.nearLimitWarning", { remaining })}
          </span>
        </div>
      )}
      {showWarning && isAtLimit && (
        <div className="flex items-start gap-2 rounded-md bg-red-50 p-3 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-200">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {t("orgAdmin.users.atLimitWarning", { max: safeMax })}
          </span>
        </div>
      )}
    </div>
  );
}
