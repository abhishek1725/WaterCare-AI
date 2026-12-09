import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, Download, FileText, History } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { DashboardSummary, House } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

export const TenantDashboardPage: React.FC = () => {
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
    const blob = await apiDownloadBlob(`/api/reports/${reportId}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || !summary) {
    return <div className="p-8 text-center text-slate-500">Loading tenant portal...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tenant Water-Quality Portal</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            View authorized residences, latest screening assessments, and downloadable PDF reports
          </p>
        </div>
        <MLStatusBadge
          mlStatus={summary.ml_status.ml_status}
          displayMessage={summary.ml_status.display_message}
        />
      </div>

      {/* Filter */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-4">
        <div className="flex-1 max-w-sm">
          <label className="block text-xs font-medium text-slate-500 mb-1">Authorized House</label>
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="">All Assigned Houses</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_name} ({h.property_id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Authorized Houses */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5">
        <div className="flex items-center gap-2 mb-4">
          <Building2 className="w-4 h-4 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">Authorized Houses ({houses.length})</h2>
        </div>
        {houses.length === 0 ? (
          <p className="text-sm text-slate-500">
            No houses have been assigned to your account yet. Ask your property owner to grant access
            using your registered email address.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {houses.map((h) => (
              <Link
                key={h.id}
                to={`/houses/${h.id}`}
                className="rounded-xl border border-slate-200 p-4 hover:border-water-300 transition-colors"
              >
                <div className="text-xs font-semibold text-water-600">{h.property_id}</div>
                <div className="text-base font-bold text-slate-900 mt-1">{h.house_name}</div>
                <div className="text-xs text-slate-500 mt-1">
                  {h.district}, {h.state} • Source: {h.water_source}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Latest Assessments & Reports */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-water-600" />
              <h2 className="text-base font-bold text-slate-900">Latest Available Assessments</h2>
            </div>
            <Link to="/history" className="text-xs font-semibold text-water-600 hover:underline">
              Full History
            </Link>
          </div>
          {summary.recent_tests.length === 0 ? (
            <p className="text-sm text-slate-500">No permitted assessments available yet.</p>
          ) : (
            <div className="space-y-3">
              {summary.recent_tests.map((t) => (
                <Link
                  key={t.id}
                  to={`/tests/${t.id}`}
                  className="block rounded-xl border border-slate-200 p-3.5 hover:border-water-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{t.house_name}</span>
                    <ScreeningBadge status={t.overall_screening_result} />
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500">
                    <span>
                      pH {t.ph} • {t.turbidity_ntu} NTU • {t.tds_ppm} ppm
                    </span>
                    <DataSourceBadge sourceType={t.data_source_type} isSample={t.is_sample_data} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-water-600" />
              <h2 className="text-base font-bold text-slate-900">Authorized Reports</h2>
            </div>
            <Link to="/reports" className="text-xs font-semibold text-water-600 hover:underline">
              All Reports
            </Link>
          </div>
          {summary.recent_reports.length === 0 ? (
            <p className="text-sm text-slate-500">No downloadable screening reports available yet.</p>
          ) : (
            <div className="space-y-3">
              {summary.recent_reports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <Link
                      to={`/reports/${rep.id}/preview`}
                      className="text-sm font-semibold text-water-700 hover:underline"
                    >
                      {rep.report_number}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {rep.house_name} • {new Date(rep.generated_at).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDownload(rep.id, rep.report_number)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-water-50 text-water-700 border border-water-200 hover:bg-water-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {summary.treatment_summary && summary.treatment_summary.recent_comparisons.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Before-and-After Treatment Comparisons
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.treatment_summary.recent_comparisons.map((cmp) => (
              <Link
                key={cmp.id}
                to={`/comparisons/${cmp.id}`}
                className="rounded-xl border border-slate-200 p-3.5 hover:border-water-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-water-700">{cmp.comparison_code}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                    {cmp.overall_outcome}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {cmp.house_name} • {cmp.post_treatment_screening_result}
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
