import React from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw, Server, XCircle } from "lucide-react";
import { apiRequest } from "../../services/api";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const SuperAdminHealthPage: React.FC = () => {
  const { t, i18n } = useTranslation(["platform", "common"]);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["super-admin", "system-health"],
    queryFn: () => apiRequest<any>("/api/super-admin/system-health"),
  });

  if (isLoading || !data) return <PageSkeleton cards={4} />;

  const renderBadge = (status: string) => {
    if (status === "HEALTHY") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-3.5 h-3.5" />
          HEALTHY
        </span>
      );
    }
    if (status === "DEGRADED") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5" />
          DEGRADED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
        <XCircle className="w-3.5 h-3.5" />
        UNAVAILABLE
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:health.title")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:health.subtitle")}</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching} className="wc-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          {t("platform:health.refresh")}
        </button>
      </div>

      <div className="wc-card p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Server className="w-5 h-5 text-indigo-500" />
          <div>
            <div className="text-sm font-semibold">{t("platform:health.overallStatus")}</div>
            <div className="text-xs text-slate-500">
              {t("platform:health.checkedAt")}: {formatLocaleDateTime(data.checked_at, i18n.language)}
            </div>
          </div>
        </div>
        {renderBadge(data.overall_status)}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {(data.services || []).map((svc: any) => (
          <div key={svc.service} className="wc-card p-5 flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{svc.service}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{svc.detail}</div>
            </div>
            {renderBadge(svc.status)}
          </div>
        ))}
      </div>
    </div>
  );
};
