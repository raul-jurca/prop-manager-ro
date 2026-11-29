import { format, isValid, parseISO, type Locale } from "date-fns";
import { enUS, ro } from "date-fns/locale";

/** The date-fns locale for a UI language (`ro*` → Romanian, anything else → English). */
export function dateFnsLocale(language: string): Locale {
  return language.startsWith("ro") ? ro : enUS;
}

/**
 * Formats an ISO date or date-time (`2025-05-24` or `2025-05-24T10:30:00.000Z`)
 * as a medium date in the UI language. An unparseable value is returned as-is.
 */
export function formatDate(value: string, language: string): string {
  const date = parseISO(value);
  if (!isValid(date)) return value;
  return format(date, "PP", { locale: dateFnsLocale(language) });
}
