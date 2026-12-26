import React from "react";
import { useTranslation } from "react-i18next";

interface BrandLogoProps {
  compact?: boolean;
  lightText?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, lightText = false }) => {
  const { t } = useTranslation("common");
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="w-9 h-9 rounded-xl water-gradient flex items-center justify-center shadow-sm shrink-0">
        <svg viewBox="0 0 36 36" className="w-5 h-5" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M18 4C18 4 8.5 15.2 8.5 22C8.5 27.25 12.75 31.5 18 31.5C23.25 31.5 27.5 27.25 27.5 22C27.5 15.2 18 4 18 4Z"
            stroke="white"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M13 22.5C13.5 25.1 15.5 27 18 27.3"
            stroke="white"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="22.5" cy="18.5" r="1.6" fill="#A5F3FC" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <span
            className={`font-bold text-lg tracking-tight ${
              lightText ? "text-white" : "text-slate-900 dark:text-slate-100"
            }`}
          >
            WaterCare <span className={lightText ? "text-cyan-200" : "text-water-600 dark:text-water-400"}>AI</span>
          </span>
          <div className={`text-[11px] font-medium ${lightText ? "text-cyan-100" : "text-slate-500 dark:text-slate-400"}`}>
            {t("brand.tagline")}
          </div>
        </div>
      )}
    </div>
  );
};
