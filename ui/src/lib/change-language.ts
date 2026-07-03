import i18n, { LANGUAGE_STORAGE_KEY } from "./i18n";

export type AppLanguage = "en" | "ro";
export type SupportedLanguage = AppLanguage;

export const SUPPORTED_LANGUAGES = [
  {
    code: "en" as AppLanguage,
    label: "English",
    nativeLabel: "English",
    flag: "🇬🇧",
  },
  {
    code: "ro" as AppLanguage,
    label: "Romanian",
    nativeLabel: "Română",
    flag: "🇷🇴",
  },
] as const;

export const APP_LANGUAGES: { code: AppLanguage; label: string }[] = SUPPORTED_LANGUAGES.map(
  (l) => ({ code: l.code, label: l.nativeLabel }),
);

export function changeLanguage(lang: AppLanguage) {
  i18n.changeLanguage(lang);
  if (typeof window !== "undefined") {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }
}

export function getCurrentLanguage(): AppLanguage {
  return (i18n.language?.split("-")[0] as AppLanguage) || "en";
}

export function isValidLanguage(lang: string): lang is AppLanguage {
  return lang === "en" || lang === "ro";
}
