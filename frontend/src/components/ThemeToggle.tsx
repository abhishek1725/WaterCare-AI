import React from "react";
import { useTranslation } from "react-i18next";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../contexts/ThemeContext";

interface ThemeToggleProps {
  compact?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false }) => {
  const { t } = useTranslation("common");
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
        title={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-water-600" />}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("theme.switcherLabel")}
      className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 transition-colors"
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-pressed={!isDark}
        title={t("theme.lightMode")}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
          !isDark
            ? "bg-white text-slate-900 shadow-sm"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        <Sun className={`w-3.5 h-3.5 ${!isDark ? "text-amber-500" : ""}`} />
        <span className="hidden sm:inline">{t("theme.light")}</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-pressed={isDark}
        title={t("theme.darkMode")}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
          isDark
            ? "bg-slate-900 text-slate-100 shadow-sm border border-slate-700"
            : "text-slate-500 hover:text-slate-800"
        }`}
      >
        <Moon className={`w-3.5 h-3.5 ${isDark ? "text-cyan-400" : ""}`} />
        <span className="hidden sm:inline">{t("theme.dark")}</span>
      </button>
    </div>
  );
};
