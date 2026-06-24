import { useTranslation } from "react-i18next";
import {
  changeLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/change-language";

export function useLanguage() {
  const { i18n } = useTranslation();
  const current = (i18n.language?.split("-")[0] as SupportedLanguage) || "en";

  return {
    currentLanguage: current,
    supportedLanguages: SUPPORTED_LANGUAGES,
    changeLanguage,
    isEnglish: current === "en",
    isRomanian: current === "ro",
  };
}
