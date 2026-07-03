import type { TFunction } from "i18next";

export function formatTimeAgo(iso: string, t: TFunction): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffMs = Date.now() - then;
  const sec = Math.max(0, Math.floor(diffMs / 1000));

  if (sec < 60) return t("auth.justNow", "just now");

  const min = Math.floor(sec / 60);
  if (min < 60)
    return t("auth.minutesAgo", "{{count}} minutes ago", { count: min });

  const hr = Math.floor(min / 60);
  if (hr < 24)
    return t("auth.hoursAgo", "{{count}} hours ago", { count: hr });

  const day = Math.floor(hr / 24);
  return t("auth.daysAgo", "{{count}} days ago", { count: day });
}
