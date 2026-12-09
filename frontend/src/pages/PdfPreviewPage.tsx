import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { ReportRecord } from "../types";
import { MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

export const PdfPreviewPage: React.FC = () => {
  const { reportId } = useParams<{ reportId: string }>();
  const [qrUrl, setQrUrl] = useState<string>("");

  const { data: report, isLoading } = useQuery({
    queryKey: ["report", reportId],
    queryFn: () => apiRequest<ReportRecord>(`/api/reports/${reportId}`),
    enabled: Boolean(reportId),
  });

  useEffect(() => {
    let objectUrl = "";
    if (reportId) {
      apiDownloadBlob(`/api/reports/${reportId}/qr`)
        .then((blob) => {
          objectUrl = URL.createObjectURL(blob);
          setQrUrl(objectUrl);
        })
        .catch(() => {});
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [reportId]);

  const handleDownloadPdf = async () => {
    if (!report) return;
    const blob = await apiDownloadBlob(`/api/reports/${report.id}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = report.pdf_filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || !report) {
    return <div className="p-8 text-center text-slate-500">Loading screening report preview...</div>;
  }

  const snap = report.snapshot_json || {};

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/reports"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Reports
        </Link>
        <div className="flex gap-2">
          <Link
            to={`/verify/${report.verification_token}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Public Verification
          </Link>
          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white water-gradient shadow-sm"
          >
            <Download className="w-4 h-4" />
            Download Official PDF
          </button>
        </div>
      </div>

      {/* Document Preview Sheet */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="water-gradient px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-cyan-100">WaterCare AI</div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">{report.title}</h1>
          </div>
          <div className="sm:text-right text-xs text-cyan-50">
            <div className="font-bold">{report.report_number}</div>
            <div>Generated: {snap.generated_at_display}</div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid sm:grid-cols-2 gap-4 text-sm bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div>
              <span className="text-xs text-slate-500">Property ID:</span>{" "}
              <strong>{snap.property_id}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500">House Name:</span>{" "}
              <strong>{snap.house_name}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500">Owner:</span>{" "}
              <strong>{snap.owner_name}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500">Water Source:</span>{" "}
              <strong>{snap.water_source}</strong>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500">Address:</span>{" "}
              <span>{snap.address}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500">Sample Quantity:</span>{" "}
              <strong>{snap.sample_quantity_liters} L</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500">Treatment Quantity:</span>{" "}
              <strong>{snap.treatment_quantity_liters} L</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500">Test Date:</span>{" "}
              <span>{snap.tested_at_display}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500">Method:</span>{" "}
              <span>
                {snap.testing_method} ({snap.data_source_type})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 py-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-700">Overall Result:</span>
              <ScreeningBadge status={report.overall_screening_result} />
            </div>
            <MLStatusBadge mlStatus={report.ml_status} />
          </div>

          {report.ml_status === "AVAILABLE" && snap.ml_predicted_label && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
              <strong>ML Classification ({snap.ml_validation_status || "DEVELOPMENT_UNVALIDATED"}):</strong>{" "}
              {snap.ml_predicted_label}
              {snap.ml_probability_score != null &&
                ` • Model Class Score: ${(snap.ml_probability_score * 100).toFixed(1)}% (not a safety probability)`}
              . Trained on synthetic data; BIS screening rules remain independent.
            </div>
          )}

          {/* Parameter Table or Combined Comparison Table */}
          {report.report_type === "COMBINED_COMPARISON" && snap.comparison?.comparative_assessment ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-water-50/70 border border-water-200 p-4 text-xs text-slate-700 space-y-1">
                <div>
                  <strong>Treatment Method:</strong>{" "}
                  {snap.comparison.treatment_details?.treatment_method} (
                  {snap.comparison.treatment_details?.treatment_quantity_liters} L)
                </div>
                <div>
                  <strong>Overall Comparison Outcome:</strong>{" "}
                  {snap.comparison.comparative_assessment.overall_outcome}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-slate-200 rounded-xl overflow-hidden">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Parameter</th>
                      <th className="px-4 py-2.5 text-left">Before</th>
                      <th className="px-4 py-2.5 text-left">After</th>
                      <th className="px-4 py-2.5 text-left">Diff / %</th>
                      <th className="px-4 py-2.5 text-left">Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snap.comparison.comparative_assessment.parameter_comparisons.map((p: any) => (
                      <tr key={p.parameter}>
                        <td className="px-4 py-3 font-semibold">{p.parameter}</td>
                        <td className="px-4 py-3">
                          {p.original_value} {p.unit} ({p.original_status})
                        </td>
                        <td className="px-4 py-3">
                          {p.post_treatment_value} {p.unit} ({p.post_treatment_status})
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {p.absolute_difference > 0 ? `+${p.absolute_difference}` : p.absolute_difference}{" "}
                          ({p.percentage_change != null ? `${p.percentage_change}%` : "N/A"})
                        </td>
                        <td className="px-4 py-3 font-semibold">{p.change_direction}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700">
                <strong>Final Conclusion:</strong> {snap.comparison.final_conclusion}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Parameter</th>
                    <th className="px-4 py-2.5 text-left">Measured</th>
                    <th className="px-4 py-2.5 text-left">Acceptable</th>
                    <th className="px-4 py-2.5 text-left">Permissible</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(snap.parameters || []).map((p: any) => (
                    <tr key={p.parameter}>
                      <td className="px-4 py-3 font-semibold">{p.parameter}</td>
                      <td className="px-4 py-3">
                        {p.measured_value} {p.unit}
                      </td>
                      <td className="px-4 py-3">{p.acceptable_limit}</td>
                      <td className="px-4 py-3">{p.permissible_limit}</td>
                      <td className="px-4 py-3">
                        <ScreeningBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Sections A, B, C for Screening Reports */}
          {report.report_type !== "COMBINED_COMPARISON" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">A. Recommended Treatment</h3>
                {snap.recommendation_summary && (
                  <p className="text-xs text-slate-700">{snap.recommendation_summary}</p>
                )}
                {(snap.recommendation_items || []).map((item: any, idx: number) => (
                  <div key={idx} className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                    <strong>{item.parameter || item.category}:</strong>{" "}
                    {item.recommended_approach || item.title} — {item.treatment_objective || item.guidance}
                    {item.precautions && (
                      <div className="text-amber-800 mt-0.5">Precautions: {item.precautions}</div>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">B. Actual Treatment Details</h3>
                {!(snap.actual_treatments && snap.actual_treatments.length > 0) ? (
                  <p className="text-xs text-slate-600">No treatment record available.</p>
                ) : (
                  snap.actual_treatments.map((trt: any) => (
                    <div key={trt.treatment_code} className="text-xs text-slate-700 space-y-1 border-t border-slate-100 pt-2">
                      <div>
                        <strong>{trt.treatment_code}</strong> — Status: <strong>{trt.status}</strong> | Method:{" "}
                        {trt.treatment_method} | Target: {trt.target_parameter || "General"}
                      </div>
                      <div>
                        Quantity: {trt.treatment_quantity_liters} L | Date: {trt.treatment_date_display} |
                        Performed By: {trt.performed_by || "Not specified"}
                      </div>
                      {trt.notes && <div>Notes: {trt.notes}</div>}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">C. Post-Treatment Assessment</h3>
                {!snap.post_treatment_assessment ? (
                  <p className="text-xs text-slate-600">
                    Post-treatment water-quality verification is pending.
                  </p>
                ) : (
                  <div className="text-xs text-slate-700 space-y-2">
                    <div>
                      <strong>Overall Outcome:</strong>{" "}
                      {snap.post_treatment_assessment.comparative_assessment?.overall_outcome} |{" "}
                      <strong>Updated BIS Status:</strong>{" "}
                      {snap.post_treatment_assessment.comparative_assessment?.final_post_treatment_status}
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2">
                      {(snap.post_treatment_assessment.comparative_assessment?.parameter_comparisons || []).map(
                        (pc: any) => (
                          <div key={pc.parameter} className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                            <div className="font-bold">{pc.parameter}</div>
                            <div>
                              {pc.original_value} → {pc.post_treatment_value} ({pc.change_direction})
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* QR Code Verification */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-center gap-4">
            {qrUrl && (
              <img
                src={qrUrl}
                alt="Report Verification QR Code"
                className="w-28 h-28 rounded-lg border border-slate-200 bg-white p-1"
              />
            )}
            <div className="text-xs text-slate-600 space-y-1">
              <div className="font-bold text-slate-900 text-sm">QR Report Verification</div>
              <p>Scan this QR code or open the link below to verify report authenticity publicly:</p>
              <Link
                to={`/verify/${report.verification_token}`}
                className="text-water-600 font-mono break-all hover:underline"
              >
                {report.qr_payload_url}
              </Link>
            </div>
          </div>

          <LimitationBanner text={snap.limitation_notice} />
        </div>
      </div>
    </div>
  );
};
