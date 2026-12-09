import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { apiRequest } from "../services/api";
import type { PublicVerificationResult } from "../types";
import { BrandLogo } from "../components/BrandLogo";
import { MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

export const PublicVerifyPage: React.FC = () => {
  const { reportId } = useParams<{ reportId: string }>();

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-verify", reportId],
    queryFn: () => apiRequest<PublicVerificationResult>(`/api/verify/${reportId}`, {}, false),
    enabled: Boolean(reportId),
    retry: false,
  });

  return (
    <div className="min-h-screen water-hero-bg py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo />
          </Link>
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Public Report Verification
          </span>
        </div>

        {isLoading ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">
            Verifying report authenticity...
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl bg-white border border-rose-200 p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900">Verification Failed</h1>
            <p className="text-sm text-slate-600">
              {(error as Error)?.message || "No screening report matches this verification identifier."}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div
              className={`px-6 py-4 flex items-center justify-between ${
                data.verified
                  ? "bg-emerald-50 border-b border-emerald-200"
                  : "bg-rose-50 border-b border-rose-200"
              }`}
            >
              <div className="flex items-center gap-2.5">
                {data.verified ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600" />
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Status: {data.verification_status}
                  </div>
                  <div className="text-xs text-slate-600">Report ID: {data.report_number}</div>
                </div>
              </div>
              <ScreeningBadge status={data.overall_screening_result} />
            </div>

            <div className="p-6 space-y-5">
              <div className="grid sm:grid-cols-2 gap-4 text-sm bg-slate-50 rounded-xl border border-slate-200 p-4">
                <div>
                  <span className="text-xs text-slate-500">Property ID:</span>{" "}
                  <strong>{data.property_id}</strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Water Source:</span>{" "}
                  <strong>{data.water_source}</strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Test Date:</span>{" "}
                  <span>{new Date(data.tested_at).toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Report Generated:</span>{" "}
                  <span>{new Date(data.generated_at).toLocaleString()}</span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Tested Parameters</span>
                <MLStatusBadge
                  mlStatus={data.ml_status}
                  displayMessage={data.ml_display_message}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-slate-200 rounded-xl overflow-hidden">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Parameter</th>
                      <th className="px-4 py-2.5 text-left">Measured</th>
                      <th className="px-4 py-2.5 text-left">Acceptable</th>
                      <th className="px-4 py-2.5 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.parameters.map((p) => (
                      <tr key={p.parameter}>
                        <td className="px-4 py-2.5 font-semibold">{p.parameter}</td>
                        <td className="px-4 py-2.5">
                          {p.measured_value} {p.unit}
                        </td>
                        <td className="px-4 py-2.5">{p.acceptable_limit}</td>
                        <td className="px-4 py-2.5">
                          <ScreeningBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.treatment_summary && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-700">
                  <div className="text-sm font-bold text-slate-900">
                    Treatment & Verification Status
                  </div>
                  {!data.treatment_summary.has_treatment_record ? (
                    <p>No treatment record available.</p>
                  ) : (
                    <div className="space-y-1">
                      <div>
                        <strong>Treatment Status:</strong> {data.treatment_summary.treatment_status} |{" "}
                        <strong>Method:</strong> {data.treatment_summary.treatment_method} |{" "}
                        <strong>Target:</strong> {data.treatment_summary.target_parameter || "General"}
                      </div>
                      <div>
                        <strong>Quantity Treated:</strong>{" "}
                        {data.treatment_summary.treatment_quantity_liters} L
                      </div>
                    </div>
                  )}
                  <div className="pt-1 border-t border-slate-200/80">
                    <strong>Post-Treatment Verification:</strong>{" "}
                    {data.treatment_summary.post_treatment_status_message}
                  </div>
                  {data.treatment_summary.before_after_parameters &&
                    data.treatment_summary.before_after_parameters.length > 0 && (
                      <div className="grid sm:grid-cols-3 gap-2 pt-1">
                        {data.treatment_summary.before_after_parameters.map((pc) => (
                          <div
                            key={pc.parameter}
                            className="rounded-lg bg-white border border-slate-200 p-2"
                          >
                            <div className="font-bold text-slate-900">{pc.parameter}</div>
                            <div>
                              {pc.original_value} → {pc.post_treatment_value} ({pc.change_direction})
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}

              <LimitationBanner text={data.limitation_notice} />

              <p className="text-[11px] text-slate-400 text-center">
                Personal contact details and street address are withheld for privacy protection.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
