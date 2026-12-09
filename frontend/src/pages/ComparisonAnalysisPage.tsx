import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  FileText,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { ReportRecord, TreatmentComparison } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

const OutcomeBadge: React.FC<{ outcome: string }> = ({ outcome }) => {
  const cls =
    outcome === "Improved"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : outcome === "Partially Improved"
        ? "bg-water-50 text-water-700 border-water-200"
        : outcome === "Deteriorated"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${cls}`}>
      {outcome === "Improved" && <TrendingUp className="w-3.5 h-3.5" />}
      {outcome === "Deteriorated" && <TrendingDown className="w-3.5 h-3.5" />}
      {outcome}
    </span>
  );
};

export const ComparisonAnalysisPage: React.FC = () => {
  const { comparisonId } = useParams<{ comparisonId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: comp, isLoading } = useQuery({
    queryKey: ["comparison", comparisonId],
    queryFn: () => apiRequest<TreatmentComparison>(`/api/comparisons/${comparisonId}`),
    enabled: Boolean(comparisonId),
  });

  const generateCombinedPdfMutation = useMutation({
    mutationFn: () =>
      apiRequest<ReportRecord>("/api/reports/generate", {
        method: "POST",
        body: JSON.stringify({ comparison_id: comparisonId }),
      }),
    onSuccess: (rep) => {
      navigate(`/reports/${rep.id}/preview`);
    },
  });

  if (isLoading || !comp) {
    return <div className="p-8 text-center text-slate-500">Loading Before-and-After comparison...</div>;
  }

  const s = comp.comparison_summary_json;
  const orig = s.original_test;
  const trt = s.treatment_details;
  const post = s.post_treatment_test;
  const assess = s.comparative_assessment;
  const canGenerate = user && (user.role === "owner" || user.role === "admin");

  const chartData = assess.parameter_comparisons.map((p) => ({
    parameter: p.parameter === "TDS" ? "TDS (×100 ppm)" : p.parameter,
    Before: p.parameter === "TDS" ? Number((p.original_value / 100).toFixed(2)) : p.original_value,
    After:
      p.parameter === "TDS"
        ? Number((p.post_treatment_value / 100).toFixed(2))
        : p.post_treatment_value,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/houses/${comp.house_id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to House Details
        </Link>

        <div className="flex flex-wrap gap-2">
          <Link
            to={`/tests/${orig.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Original Test Report
          </Link>
          <Link
            to={`/tests/${post.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Post-Treatment Test Report
          </Link>
          {comp.combined_report_id ? (
            <Link
              to={`/reports/${comp.combined_report_id}/preview`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
            >
              <FileText className="w-3.5 h-3.5" />
              Open Combined Comparison PDF
            </Link>
          ) : (
            canGenerate && (
              <button
                onClick={() => generateCombinedPdfMutation.mutate()}
                disabled={generateCombinedPdfMutation.isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                {generateCombinedPdfMutation.isPending
                  ? "Generating Combined PDF..."
                  : "Generate Combined Comparison PDF"}
              </button>
            )
          )}
        </div>
      </div>

      {/* Header */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-water-50 text-water-700 border border-water-200">
              {comp.comparison_code}
            </span>
            <OutcomeBadge outcome={comp.overall_outcome} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-2">
            Before-and-After Water Treatment Analysis
          </h1>
          <p className="text-sm text-slate-500">
            {comp.house_name} ({comp.property_id}) • Treatment {trt.treatment_code}
          </p>
        </div>
        <div className="flex flex-col items-start md:items-end gap-1.5">
          <span className="text-xs text-slate-500">Final Post-Treatment BIS Status</span>
          <ScreeningBadge status={comp.post_treatment_screening_result} />
        </div>
      </div>

      {/* Sections A, B, C */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* A. Original Water Test */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            A. Original Water Test
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 text-sm">{orig.test_code}</span>
            <DataSourceBadge sourceType={orig.data_source_type} isSample={orig.is_sample_data} />
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              Readings: <strong>pH {orig.ph}</strong> •{" "}
              <strong>{orig.turbidity_ntu} NTU</strong> • <strong>{orig.tds_ppm} ppm</strong>
            </div>
            <div>Tested: {new Date(orig.tested_at).toLocaleString()}</div>
          </div>
          <ScreeningBadge status={orig.overall_screening_result} />
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <div className="font-semibold text-slate-700">Original ML Classification</div>
            <MLStatusBadge
              mlStatus={orig.ml_status}
              displayMessage={orig.ml_prediction?.display_message}
            />
            {orig.ml_prediction?.predicted_label && (
              <div>
                Class: <strong>{orig.ml_prediction.predicted_label}</strong> (Score:{" "}
                {orig.ml_prediction.probability_score})
              </div>
            )}
          </div>
          {orig.recommendation && (
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>Initial Guidance:</strong> {orig.recommendation.summary}
            </p>
          )}
        </div>

        {/* B. Treatment Details */}
        <div className="rounded-2xl bg-water-50/50 border border-water-200 p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-water-700">
            B. Treatment Details
          </div>
          <div className="text-base font-bold text-slate-900">{trt.treatment_method}</div>
          <div className="text-xs text-slate-700 space-y-1.5">
            <div>
              <strong>Treatment Code:</strong> {trt.treatment_code}
            </div>
            <div>
              <strong>Quantity Treated:</strong> {trt.treatment_quantity_liters} Litres
            </div>
            <div>
              <strong>Date:</strong> {new Date(trt.treatment_date).toLocaleString()}
            </div>
            <div>
              <strong>Status:</strong>{" "}
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                {trt.status}
              </span>
            </div>
            <div>
              <strong>Notes:</strong> {trt.notes || "No additional treatment notes."}
            </div>
          </div>
          <div className="pt-2 flex items-center gap-2 text-xs text-water-700 font-semibold">
            <span>Pre-Treatment</span>
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Treatment</span>
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Post-Treatment</span>
          </div>
        </div>

        {/* C. Post-Treatment Water Test */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-tealcare-700">
            C. Post-Treatment Water Test
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 text-sm">{post.test_code}</span>
            <DataSourceBadge sourceType={post.data_source_type} isSample={post.is_sample_data} />
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              Readings: <strong>pH {post.ph}</strong> •{" "}
              <strong>{post.turbidity_ntu} NTU</strong> • <strong>{post.tds_ppm} ppm</strong>
            </div>
            <div>Tested: {new Date(post.tested_at).toLocaleString()}</div>
          </div>
          <ScreeningBadge status={post.overall_screening_result} />
          <div className="rounded-xl bg-tealcare-50/70 border border-tealcare-200 p-3 text-xs space-y-1">
            <div className="font-semibold text-slate-700">
              Post-Treatment ML ({post.ml_prediction?.validation_status || "DEVELOPMENT_UNVALIDATED"})
            </div>
            {post.ml_prediction?.predicted_label ? (
              <div>
                Class: <strong>{post.ml_prediction.predicted_label}</strong> (Score:{" "}
                {post.ml_prediction.probability_score} — not a safety probability)
              </div>
            ) : (
              <div>ML model integration pending</div>
            )}
            <div className="text-[11px] text-slate-600">
              Synthetic-data development model; never overrides BIS limits.
            </div>
          </div>
        </div>
      </div>

      {/* D. Comparative Assessment Table + Chart */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              D. Comparative Assessment (BIS IS 10500:2012)
            </h2>
            <p className="text-xs text-slate-500">
              Each parameter is evaluated against its acceptable and permissible BIS limits rather
              than assuming lower values are always better.
            </p>
          </div>
          <OutcomeBadge outcome={assess.overall_outcome} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Parameter</th>
                <th className="px-4 py-3 text-left">Before</th>
                <th className="px-4 py-3 text-left">After</th>
                <th className="px-4 py-3 text-left">Difference</th>
                <th className="px-4 py-3 text-left">% Change</th>
                <th className="px-4 py-3 text-left">BIS Limits (Acc / Perm)</th>
                <th className="px-4 py-3 text-left">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assess.parameter_comparisons.map((p) => (
                <tr key={p.parameter}>
                  <td className="px-4 py-3 font-bold text-slate-900">{p.parameter}</td>
                  <td className="px-4 py-3">
                    <div>
                      {p.original_value} {p.unit}
                    </div>
                    <div className="text-[11px] text-slate-500">{p.original_status}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">
                      {p.post_treatment_value} {p.unit}
                    </div>
                    <div className="text-[11px] text-slate-500">{p.post_treatment_status}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {p.absolute_difference > 0 ? `+${p.absolute_difference}` : p.absolute_difference}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {p.percentage_change != null
                      ? `${p.percentage_change > 0 ? "+" : ""}${p.percentage_change}%`
                      : "N/A"}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {p.acceptable_limit} / {p.permissible_limit}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        p.change_direction === "Improved"
                          ? "bg-emerald-50 text-emerald-700"
                          : p.change_direction === "Deteriorated"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {p.change_direction}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-6 border-t border-slate-100 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="parameter" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Before" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="After" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="lg:col-span-6 space-y-3">
            {assess.parameter_comparisons.map((p) => (
              <div key={p.parameter} className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs">
                <strong className="text-slate-900">{p.parameter}:</strong>{" "}
                <span className="text-slate-600">{p.explanation}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* E. Final Conclusion & Additional Recommendations */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">E. Final Conclusion</h2>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">{comp.final_conclusion}</p>
        {assess.additional_recommendations?.summary && (
          <div className="rounded-xl bg-water-50/60 border border-water-200 p-4 text-xs text-slate-700">
            <strong>Additional Post-Treatment Guidance:</strong>{" "}
            {assess.additional_recommendations.summary}
          </div>
        )}
      </div>

      <LimitationBanner text={s.limitation_notice} />
    </div>
  );
};
