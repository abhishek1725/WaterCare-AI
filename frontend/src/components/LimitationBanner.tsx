import React from "react";
import { Info } from "lucide-react";

export const MANDATORY_LIMITATION_TEXT =
  "Assessment is based on pH, turbidity and TDS only. Microbiological and other chemical contaminants have not been tested. This report does not establish complete drinking-water safety.";

export const LimitationBanner: React.FC<{ text?: string }> = ({ text }) => {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 flex items-start gap-3">
      <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
      <div className="text-xs sm:text-sm text-amber-900 leading-relaxed">
        <span className="font-semibold">Screening Scope & Limitation: </span>
        {text || MANDATORY_LIMITATION_TEXT}
      </div>
    </div>
  );
};
