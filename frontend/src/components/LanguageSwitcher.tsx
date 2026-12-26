import React from "react";
import { useTranslation } from "react-i18next";
import { Languages } from "lucide-react";
import { type AppLanguage, setAppLanguage } from "../i18n";

interface LanguageSwitcherProps {
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ compact = false }) => {
  const { t, i18n } = useTranslation("common");
  const currentLang: AppLanguage = i18n.language === "ml" ? "ml" : "en";

  return (
    <div
      role="group"
      aria-label={t("language.label")}
      className="inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 transition-colors shrink-0"
    >
      {!compact && (
        <Languages className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 ml-2 mr-1 hidden sm:block shrink-0" />
      )}
      <button
        type="button"
        onClick={() => setAppLanguage("en")}
        aria-pressed={currentLang === "en"}
        aria-label={t("language.switchToEnglish")}
        className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap ${
          currentLang === "en"
            ? "bg-white dark:bg-slate-900 text-water-700 dark:text-water-300 shadow-sm border border-slate-200/70 dark:border-slate-700"
            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
        }`}
      >
        {t("language.english")}
      </button>
      <button
        type="button"
        onClick={() => setAppLanguage("ml")}
        aria-pressed={currentLang === "ml"}
        aria-label={t("language.switchToMalayalam")}
        className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap ${
          currentLang === "ml"
            ? "bg-white dark:bg-slate-900 text-water-700 dark:text-water-300 shadow-sm border border-slate-200/70 dark:border-slate-700"
            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
        }`}
      >
        {t("language.malayalam")}
      </button>
    </div>
  );
};
