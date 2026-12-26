import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "./locales/en/common.json";
import enLanding from "./locales/en/landing.json";
import enAuth from "./locales/en/auth.json";
import enDashboard from "./locales/en/dashboard.json";
import enHouses from "./locales/en/houses.json";
import enWaterQuality from "./locales/en/waterQuality.json";
import enTreatment from "./locales/en/treatment.json";
import enAnalytics from "./locales/en/analytics.json";
import enNotifications from "./locales/en/notifications.json";
import enReports from "./locales/en/reports.json";
import enIot from "./locales/en/iot.json";
import enPlatform from "./locales/en/platform.json";
import enOrganization from "./locales/en/organization.json";

import mlCommon from "./locales/ml/common.json";
import mlLanding from "./locales/ml/landing.json";
import mlAuth from "./locales/ml/auth.json";
import mlDashboard from "./locales/ml/dashboard.json";
import mlHouses from "./locales/ml/houses.json";
import mlWaterQuality from "./locales/ml/waterQuality.json";
import mlTreatment from "./locales/ml/treatment.json";
import mlAnalytics from "./locales/ml/analytics.json";
import mlNotifications from "./locales/ml/notifications.json";
import mlReports from "./locales/ml/reports.json";
import mlIot from "./locales/ml/iot.json";
import mlPlatform from "./locales/ml/platform.json";
import mlOrganization from "./locales/ml/organization.json";

export type AppLanguage = "en" | "ml";
export const LANGUAGE_STORAGE_KEY = "watercare_lang";

export function resolveInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === "ml" || saved === "en") {
      return saved;
    }
  } catch {
    // ignore storage restrictions
  }
  return "en";
}

export const resources = {
  en: {
    common: enCommon,
    landing: enLanding,
    auth: enAuth,
    dashboard: enDashboard,
    houses: enHouses,
    waterQuality: enWaterQuality,
    treatment: enTreatment,
    analytics: enAnalytics,
    notifications: enNotifications,
    reports: enReports,
    iot: enIot,
    platform: enPlatform,
    organization: enOrganization,
  },
  ml: {
    common: mlCommon,
    landing: mlLanding,
    auth: mlAuth,
    dashboard: mlDashboard,
    houses: mlHouses,
    waterQuality: mlWaterQuality,
    treatment: mlTreatment,
    analytics: mlAnalytics,
    notifications: mlNotifications,
    reports: mlReports,
    iot: mlIot,
    platform: mlPlatform,
    organization: mlOrganization,
  },
} as const;

const initialLang = resolveInitialLanguage();
if (typeof document !== "undefined") {
  document.documentElement.lang = initialLang;
}

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLang,
  fallbackLng: "en",
  defaultNS: "common",
  ns: [
    "common",
    "landing",
    "auth",
    "dashboard",
    "houses",
    "waterQuality",
    "treatment",
    "analytics",
    "notifications",
    "reports",
    "iot",
    "platform",
    "organization",
  ],
  interpolation: {
    escapeValue: false,
  },
  saveMissing: import.meta.env.DEV,
  missingKeyHandler: (lngs, ns, key) => {
    if (import.meta.env.DEV) {
      console.warn(`[i18n missing key] lng=${lngs.join(",")} ns=${ns} key=${key}`);
    }
  },
});

i18n.on("languageChanged", (lng) => {
  const normalized: AppLanguage = lng === "ml" ? "ml" : "en";
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = normalized;
  }
});

export function setAppLanguage(lng: AppLanguage): void {
  void i18n.changeLanguage(lng);
}

export default i18n;
