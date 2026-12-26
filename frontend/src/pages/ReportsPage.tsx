import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileText, QrCode, Search } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { House, ReportRecord } from "../types";
import { ScreeningBadge } from "../components/StatusBadge";
import { formatLocaleDateTime, translateScreeningStatus } from "../i18n/helpers";

export const ReportsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["reports", "common"]);
  const [houseFilter, setHouseFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [pdfLang, setPdfLang] = useState<"en" | "ml">(i18n.language === "ml" ? "ml" : "en");

  useEffect(() => {
    setPdfLang(i18n.language === "ml" ? "ml" : "en");
  }, [i18n.language]);

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const params = new URLSearchParams();
  if (houseFilter) params.set("house_id", houseFilter);

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ["reports", houseFilter],
    queryFn: () => apiRequest<ReportRecord[]>(`/api/reports?${params.toString()}`),
  });

  const handleDownload = async (id: string, filename: string) => {
    const blob = await apiDownloadBlob(`/api/reports/${id}/download?lang=${pdfLang}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pdfLang === "ml" ? filename.replace(/\.pdf$/i, "-ml.pdf") : filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredReports = reports.filter((rep) => {
    if (statusFilter && rep.overall_screening_result !== statusFilter) return false;
    if (dateFrom && new Date(rep.generated_at) < new Date(dateFrom)) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      rep.report_number.toLowerCase().includes(q) ||
      (rep.house_name || "").toLowerCase().includes(q) ||
      (rep.property_id || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="wc-page-title">{t("reports:list.title")}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
            {t("reports:list.subtitle")}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs self-start">
          <span className="text-slate-500 dark:text-slate-400 font-medium">
            {t("reports:list.pdfLanguage")}
          </span>
          <select
            value={pdfLang}
            onChange={(e) => setPdfLang(e.target.value as "en" | "ml")}
            className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
          >
            <option value="en" className="dark:bg-slate-900">English</option>
            <option value="ml" className="dark:bg-slate-900">മലയാളം</option>
          </select>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="wc-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            className="wc-input pl-9 py-2 text-xs"
            placeholder={t("reports:list.searchPlaceholder")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="wc-select py-2 text-xs"
        >
          <option value="">{t("reports:list.allHouses")}</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="wc-select py-2 text-xs"
        >
          <option value="">{t("reports:list.allStatuses")}</option>
          <option value="Within acceptable limits">
            {translateScreeningStatus("Within acceptable limits", t)}
          </option>
          <option value="Requires attention">
            {translateScreeningStatus("Requires attention", t)}
          </option>
          <option value="Outside reference limits">
            {translateScreeningStatus("Outside reference limits", t)}
          </option>
        </select>
        <input
          type="date"
          aria-label={t("reports:list.fromDate")}
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="wc-input py-2 text-xs"
        />
      </div>

      {isLoading ? (
        <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
          {t("reports:list.loading")}
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="wc-card border-dashed p-12 text-center">
          <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            {t("reports:list.emptyTitle")}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t("reports:list.emptyDesc")}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredReports.map((rep) => (
            <div
              key={rep.id}
              className="wc-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {rep.report_number}
                  </span>
                  {rep.report_type === "COMBINED_COMPARISON" && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70">
                      {t("reports:list.comparisonBadge")}
                    </span>
                  )}
                  <ScreeningBadge status={rep.overall_screening_result} />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {rep.house_name} ({rep.property_id}) • {t("reports:list.generatedPrefix")}{" "}
                  {formatLocaleDateTime(rep.generated_at, i18n.language)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/reports/${rep.id}/preview`}
                  className="wc-btn-secondary px-3.5 py-2 text-xs"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {t("common:actions.preview")}
                </Link>
                <Link
                  to={`/verify/${rep.verification_token}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 hover:bg-water-100 dark:hover:bg-water-900/50 transition-colors"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {t("reports:list.qrVerifyBtn")}
                </Link>
                <button
                  onClick={() => handleDownload(rep.id, rep.pdf_filename)}
                  className="wc-btn-primary px-3.5 py-2 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t("reports:list.downloadPdfBtn")} ({pdfLang.toUpperCase()})
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
