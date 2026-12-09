import React from "react";
import { AlertTriangle, CheckCircle2, Cpu, FlaskConical, ShieldAlert } from "lucide-react";

export const ScreeningBadge: React.FC<{ status: string }> = ({ status }) => {
  if (status === "Within acceptable limits") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Within acceptable limits
      </span>
    );
  }
  if (status === "Requires attention") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        <AlertTriangle className="w-3.5 h-3.5" />
        Requires attention
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
      <ShieldAlert className="w-3.5 h-3.5" />
      Outside reference limits
    </span>
  );
};

export const DataSourceBadge: React.FC<{ sourceType: string; isSample?: boolean }> = ({
  sourceType,
  isSample,
}) => {
  if (sourceType === "SIMULATED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
        <Cpu className="w-3 h-3" />
        SIMULATED
      </span>
    );
  }
  if (sourceType === "REAL_IOT") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cyan-50 text-cyan-700 border border-cyan-200">
        <Cpu className="w-3 h-3" />
        REAL IOT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
      <FlaskConical className="w-3 h-3" />
      MANUAL{isSample ? " (SAMPLE)" : ""}
    </span>
  );
};

export const MLStatusBadge: React.FC<{ mlStatus?: string; displayMessage?: string }> = ({
  mlStatus,
  displayMessage,
}) => {
  const isReady = mlStatus === "AVAILABLE";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
        isReady
          ? "bg-teal-50 text-teal-700 border-teal-200"
          : "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${isReady ? "bg-teal-500" : "bg-amber-400"}`} />
      {displayMessage ||
        (isReady
          ? "Random Forest development model active (not independently validated)"
          : "ML model integration pending")}
    </span>
  );
};
