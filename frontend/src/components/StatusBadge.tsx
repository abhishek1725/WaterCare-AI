import React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Cpu, FlaskConical, ShieldAlert } from "lucide-react";
import { translateSystemText } from "../i18n/helpers";

export const ScreeningBadge: React.FC<{ status: string }> = ({ status }) => {
  const { t } = useTranslation("common");
  if (status === "Within acceptable limits") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        {t("screeningStatus.acceptable")}
      </span>
    );
  }
  if (status === "Requires attention") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {t("screeningStatus.attention")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
      {t("screeningStatus.outside")}
    </span>
  );
};

export const DataSourceBadge: React.FC<{ sourceType: string; isSample?: boolean }> = ({
  sourceType,
  isSample,
}) => {
  const { t } = useTranslation("common");
  if (sourceType === "SIMULATED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
        <Cpu className="w-3 h-3 shrink-0" />
        {t("dataSource.simulated")}
      </span>
    );
  }
  if (sourceType === "REAL_IOT") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/70">
        <Cpu className="w-3 h-3 shrink-0" />
        {t("dataSource.realIot")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
      <FlaskConical className="w-3 h-3 shrink-0" />
      {t("dataSource.manual")}
      {isSample ? ` ${t("dataSource.sampleTag")}` : ""}
    </span>
  );
};

export const MLStatusBadge: React.FC<{ mlStatus?: string; displayMessage?: string }> = ({
  mlStatus,
  displayMessage,
}) => {
  const { t, i18n } = useTranslation("common");
  const isReady = mlStatus === "AVAILABLE";
  const label = displayMessage
    ? translateSystemText(displayMessage, i18n.language)
    : isReady
      ? t("mlStatus.available")
      : t("mlStatus.pending");

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
        isReady
          ? "bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70"
          : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
      }`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${isReady ? "bg-teal-500 dark:bg-teal-400" : "bg-amber-400"}`} />
      {label}
    </span>
  );
};
