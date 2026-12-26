import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Building2, Download, FileText, History } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { DashboardSummary, House } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";
import { PageSkeleton } from "../components/LoadingSkeleton";
import {
  formatLocaleDate,
  translateOutcome,
  translateScreeningStatus,
  translateWaterSource,
} from "../i18n/helpers";

export const TenantDashboardPage: React.FC = () => {
  const { t, i18n } = useTranslation(["dashboard", "common", "treatment"]);
  const [houseFilter, setHouseFilter] = useState("");

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const params = new URLSearchParams();
  if (houseFilter) params.set("house_id", houseFilter);

  const { data: summary, isLoading } = useQuery({
    queryKey: ["dashboard", "tenant", houseFilter],
    queryFn: () => apiRequest<DashboardSummary>(`/api/dashboard/summary?${params.toString()}`),
  });

  const handleDownload = async (reportId: string, reportNumber: string) => {
    const blob = await apiDownloadBlob(`/api/reports/${reportId}/download?lang=${i18n.language}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || !summary) {
    return <PageSkeleton cards={3} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("dashboard:tenant.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("dashboard:tenant.subtitle")}
          </p>
        </div>
        <MLStatusBadge
          mlStatus={summary.ml_status.ml_status}
          displayMessage={summary.ml_status.display_message}
        />
      </div>

      {/* Filter */}
      <div className="wc-card p-4 flex items-center gap-4">
        <div className="flex-1 max-w-sm">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t("dashboard:tenant.authorizedHouseLabel")}
          </label>
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="wc-select py-2"
          >
            <option value="">{t("dashboard:filters.allAssignedHouses")}</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_name} ({h.property_id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Authorized Houses */}
      <div className="wc-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Building2 className="w-4 h-4 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("dashboard:tenant.authorizedHousesTitle", { count: houses.length })}
          </h2>
        </div>
        {houses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("dashboard:tenant.noHouses")}
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {houses.map((h) => (
              <Link key={h.id} to={`/houses/${h.id}`} className="wc-card-hover p-4">
                <div className="text-xs font-semibold text-water-600 dark:text-water-400">
                  {h.property_id}
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {h.house_name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {h.district}, {h.state} • {t("dashboard:tenant.sourcePrefix")}{" "}
                  {translateWaterSource(h.water_source, t)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Latest Assessments & Reports */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-water-600 dark:text-water-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t("dashboard:tenant.latestAssessmentsTitle")}
              </h2>
            </div>
            <Link
              to="/history"
              className="text-xs font-semibold text-water-600 dark:text-water-400 hover:underline"
            >
              {t("dashboard:tenant.fullHistory")}
            </Link>
          </div>
          {summary.recent_tests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("dashboard:tenant.noAssessments")}
            </p>
          ) : (
            <div className="space-y-3">
              {summary.recent_tests.map((testItem) => (
                <Link key={testItem.id} to={`/tests/${testItem.id}`} className="wc-card-hover block p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {testItem.house_name}
                    </span>
                    <ScreeningBadge status={testItem.overall_screening_result} />
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      pH {testItem.ph} • {testItem.turbidity_ntu} NTU • {testItem.tds_ppm} ppm
                    </span>
                    <DataSourceBadge
                      sourceType={testItem.data_source_type}
                      isSample={testItem.is_sample_data}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="wc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-water-600 dark:text-water-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t("dashboard:tenant.authorizedReportsTitle")}
              </h2>
            </div>
            <Link
              to="/reports"
              className="text-xs font-semibold text-water-600 dark:text-water-400 hover:underline"
            >
              {t("dashboard:owner.recentReports.allReports")}
            </Link>
          </div>
          {summary.recent_reports.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("dashboard:tenant.noReports")}
            </p>
          ) : (
            <div className="space-y-3">
              {summary.recent_reports.map((rep) => (
                <div
                  key={rep.id}
                  className="wc-card-muted p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <Link
                      to={`/reports/${rep.id}/preview`}
                      className="text-sm font-semibold text-water-700 dark:text-water-400 hover:underline"
                    >
                      {rep.report_number}
                    </Link>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {rep.house_name} • {formatLocaleDate(rep.generated_at, i18n.language)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDownload(rep.id, rep.report_number)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 hover:bg-water-100 dark:hover:bg-water-900/50 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t("dashboard:tenant.pdfBtn")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {summary.treatment_summary && summary.treatment_summary.recent_comparisons.length > 0 && (
        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("dashboard:tenant.comparisonsTitle")}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.treatment_summary.recent_comparisons.map((cmp) => (
              <Link key={cmp.id} to={`/comparisons/${cmp.id}`} className="wc-card-hover p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-water-700 dark:text-water-400">
                    {cmp.comparison_code}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                    {translateOutcome(cmp.overall_outcome, t)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {cmp.house_name} • {translateScreeningStatus(cmp.post_treatment_screening_result, t)}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <LimitationBanner />
    </div>
  );
};
