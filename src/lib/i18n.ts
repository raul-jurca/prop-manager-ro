import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";
import ro from "@/locales/ro.json";

const STORAGE_KEY = "app-language";

const initialLng =
  typeof window !== "undefined"
    ? localStorage.getItem(STORAGE_KEY) || "en"
    : "en";

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      ro: { translation: ro },
    },
    lng: initialLng,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

export default i18n;
export { STORAGE_KEY as LANGUAGE_STORAGE_KEY };
