import i18n, { LANGUAGE_STORAGE_KEY } from "./i18n";

export type AppLanguage = "en" | "ro";

export const APP_LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ro", label: "Română" },
];

export function changeLanguage(lang: AppLanguage) {
  i18n.changeLanguage(lang);
  if (typeof window !== "undefined") {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  }
}

export function getCurrentLanguage(): AppLanguage {
  return (i18n.language?.split("-")[0] as AppLanguage) || "en";
}
