// i18next setup of the web app. Resources are bundled (no HTTP backend) and initialised synchronously, so the first
// render already has its messages. The language comes from the browser; nothing is stored in the browser and
// the language is not read from the URL.
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./locales/en";
import { ja } from "./locales/ja";

export const defaultLocale = "ja";
export const locales = ["ja", "en"] as const;
export type Locale = (typeof locales)[number];

/** The first supported language in the browser's preference list, or the default. */
export function detectLocale(languages: readonly string[] | undefined): Locale {
  for (const language of languages ?? []) {
    const base = language.toLowerCase().split("-")[0];
    const match = locales.find((locale) => locale === base);
    if (match) return match;
  }
  return defaultLocale;
}

const browserLanguages = typeof navigator === "undefined" ? undefined : navigator.languages;

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ja: { translation: ja },
  },
  lng: detectLocale(browserLanguages),
  fallbackLng: defaultLocale,
  supportedLngs: [...locales],
  initAsync: false,
  // React escapes rendered text already.
  interpolation: { escapeValue: false },
});

export default i18n;
