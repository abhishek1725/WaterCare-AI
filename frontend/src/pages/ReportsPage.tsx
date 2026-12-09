import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileText, QrCode } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { House, ReportRecord } from "../types";
import { ScreeningBadge } from "../components/StatusBadge";

export const ReportsPage: React.FC = () => {
  const [houseFilter, setHouseFilter] = useState("");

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
    const blob = await apiDownloadBlob(`/api/reports/${id}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Water Quality Screening Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Download official-format screening PDFs with embedded QR verification codes
          </p>
        </div>
        <select
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white min-w-[220px]"
        >
          <option value="">All Houses</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-slate-500">Loading reports...</div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-slate-900">No reports generated yet</h3>
          <p className="text-sm text-slate-500 mt-1">
            Open any completed water-quality test analysis and click "Generate PDF Screening Report".
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-slate-900">{rep.report_number}</span>
                  {rep.report_type === "COMBINED_COMPARISON" && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-water-50 text-water-700 border border-water-200">
                      BEFORE & AFTER COMPARISON
                    </span>
                  )}
                  <ScreeningBadge status={rep.overall_screening_result} />
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {rep.house_name} ({rep.property_id}) • Generated:{" "}
                  {new Date(rep.generated_at).toLocaleString()}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/reports/${rep.id}/preview`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </Link>
                <Link
                  to={`/verify/${rep.verification_token}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-water-50 text-water-700 border border-water-200 hover:bg-water-100"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  QR Verify Page
                </Link>
                <button
                  onClick={() => handleDownload(rep.id, rep.pdf_filename)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
