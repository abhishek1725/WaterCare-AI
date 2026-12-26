import React from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import { translateSystemText } from "../i18n/helpers";

export const MANDATORY_LIMITATION_TEXT =
  "Assessment is based on pH, turbidity and TDS only. Microbiological and other chemical contaminants have not been tested. This report does not establish complete drinking-water safety.";

export const LimitationBanner: React.FC<{ text?: string }> = ({ text }) => {
  const { t, i18n } = useTranslation("common");
  const body = text ? translateSystemText(text, i18n.language) : t("limitation.text");

  return (
    <div
      role="note"
      className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/85 dark:bg-amber-950/35 p-4 flex items-start gap-3 transition-colors"
    >
      <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center shrink-0 mt-0.5">
        <Info className="w-4 h-4 text-amber-700 dark:text-amber-300" />
      </div>
      <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100/90 leading-relaxed">
        <span className="font-semibold text-amber-900 dark:text-amber-200">
          {t("limitation.prefix")}{" "}
        </span>
        {body}
      </div>
    </div>
  );
};
