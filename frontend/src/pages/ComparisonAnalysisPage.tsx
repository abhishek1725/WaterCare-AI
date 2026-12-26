import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { PageSkeleton } from "../components/LoadingSkeleton";
import { useChartTheme } from "../utils/chartTheme";
import {
  formatLocaleDateTime,
  translateDirection,
  translateOutcome,
  translateParameterName,
  translateScreeningStatus,
  translateSystemText,
  translateTreatmentMethod,
  translateTreatmentStatus,
} from "../i18n/helpers";

const OutcomeBadge: React.FC<{ outcome: string }> = ({ outcome }) => {
  const { t } = useTranslation("treatment");
  const cls =
    outcome === "Improved"
      ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70"
      : outcome === "Partially Improved"
        ? "bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border-water-200 dark:border-water-800/70"
        : outcome === "Deteriorated"
          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70"
          : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${cls}`}>
      {outcome === "Improved" && <TrendingUp className="w-3.5 h-3.5" />}
      {outcome === "Deteriorated" && <TrendingDown className="w-3.5 h-3.5" />}
      {translateOutcome(outcome, t)}
    </span>
  );
};

export const ComparisonAnalysisPage: React.FC = () => {
  const { t, i18n } = useTranslation(["treatment", "common"]);
  const { comparisonId } = useParams<{ comparisonId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const chartTheme = useChartTheme();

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
    return <PageSkeleton cards={3} />;
  }

  const s = comp.comparison_summary_json;
  const orig = s.original_test;
  const trt = s.treatment_details;
  const post = s.post_treatment_test;
  const assess = s.comparative_assessment;
  const canGenerate = user && (user.role === "owner" || user.role === "admin");

  const beforeKey = t("treatment:comparison.chartBefore");
  const afterKey = t("treatment:comparison.chartAfter");
  const chartData = assess.parameter_comparisons.map((p) => ({
    parameter: p.parameter === "TDS" ? "TDS (×100 ppm)" : translateParameterName(p.parameter, t),
    [beforeKey]: p.parameter === "TDS" ? Number((p.original_value / 100).toFixed(2)) : p.original_value,
    [afterKey]:
      p.parameter === "TDS"
        ? Number((p.post_treatment_value / 100).toFixed(2))
        : p.post_treatment_value,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/houses/${comp.house_id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("treatment:comparison.backToHouse")}
        </Link>

        <div className="flex flex-wrap gap-2">
          <Link to={`/tests/${orig.id}`} className="wc-btn-secondary px-3 py-2 text-xs">
            {t("treatment:comparison.originalReport")}
          </Link>
          <Link to={`/tests/${post.id}`} className="wc-btn-secondary px-3 py-2 text-xs">
            {t("treatment:comparison.postReport")}
          </Link>
          {comp.combined_report_id ? (
            <Link
              to={`/reports/${comp.combined_report_id}/preview`}
              className="wc-btn-primary px-4 py-2 text-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              {t("treatment:comparison.openCombinedPdf")}
            </Link>
          ) : (
            canGenerate && (
              <button
                onClick={() => generateCombinedPdfMutation.mutate()}
                disabled={generateCombinedPdfMutation.isPending}
                className="wc-btn-primary px-4 py-2 text-xs"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                {generateCombinedPdfMutation.isPending
                  ? t("treatment:comparison.generatingCombinedPdf")
                  : t("treatment:comparison.generateCombinedPdf")}
              </button>
            )
          )}
        </div>
      </div>

      {/* Header */}
      <div className="wc-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70">
              {comp.comparison_code}
            </span>
            <OutcomeBadge outcome={comp.overall_outcome} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">
            {t("treatment:comparison.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {comp.house_name} ({comp.property_id}) •{" "}
            {t("treatment:comparison.treatmentPrefix", { code: trt.treatment_code })}
          </p>
        </div>
        <div className="flex flex-col items-start md:items-end gap-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t("treatment:comparison.finalBisLabel")}
          </span>
          <ScreeningBadge status={comp.post_treatment_screening_result} />
        </div>
      </div>

      {/* Sections A, B, C */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* A. Original Water Test */}
        <div className="wc-card p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("treatment:comparison.secA")}
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              {orig.test_code}
            </span>
            <DataSourceBadge sourceType={orig.data_source_type} isSample={orig.is_sample_data} />
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div>
              {t("treatment:comparison.readingsPrefix")} <strong>pH {orig.ph}</strong> •{" "}
              <strong>{orig.turbidity_ntu} NTU</strong> • <strong>{orig.tds_ppm} ppm</strong>
            </div>
            <div>
              {t("treatment:comparison.testedPrefix")} {formatLocaleDateTime(orig.tested_at, i18n.language)}
            </div>
          </div>
          <ScreeningBadge status={orig.overall_screening_result} />
          <div className="wc-card-muted p-3 text-xs space-y-1">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              {t("treatment:comparison.origMlTitle")}
            </div>
            <MLStatusBadge
              mlStatus={orig.ml_status}
              displayMessage={orig.ml_prediction?.display_message}
            />
            {orig.ml_prediction?.predicted_label && (
              <div className="text-slate-700 dark:text-slate-300">
                {t("treatment:comparison.classPrefix")}{" "}
                <strong>{translateSystemText(orig.ml_prediction.predicted_label, i18n.language)}</strong> (
                {t("treatment:comparison.scorePrefix")} {orig.ml_prediction.probability_score})
              </div>
            )}
          </div>
          {orig.recommendation && (
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-800 dark:text-slate-200">
                {t("treatment:comparison.initialGuidance")}
              </strong>{" "}
              {translateSystemText(orig.recommendation.summary, i18n.language)}
            </p>
          )}
        </div>

        {/* B. Treatment Details */}
        <div className="rounded-2xl bg-water-50/50 dark:bg-water-950/35 border border-water-200 dark:border-water-800/70 p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
            {t("treatment:comparison.secB")}
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100">
            {translateTreatmentMethod(trt.treatment_method, t)}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
            <div>
              <strong>{t("treatment:comparison.codePrefix")}</strong> {trt.treatment_code}
            </div>
            <div>
              <strong>{t("treatment:comparison.qtyTreatedPrefix")}</strong>{" "}
              {trt.treatment_quantity_liters} {t("common:units.litres")}
            </div>
            <div>
              <strong>{t("treatment:comparison.datePrefix")}</strong>{" "}
              {formatLocaleDateTime(trt.treatment_date, i18n.language)}
            </div>
            <div>
              <strong>{t("treatment:comparison.statusPrefix")}</strong>{" "}
              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-semibold">
                {translateTreatmentStatus(trt.status, t)}
              </span>
            </div>
            <div>
              <strong>{t("treatment:comparison.notesPrefix")}</strong>{" "}
              {trt.notes || t("treatment:comparison.noNotes")}
            </div>
          </div>
          <div className="pt-2 flex items-center gap-2 text-xs text-water-700 dark:text-water-400 font-semibold">
            <span>{t("treatment:comparison.stepPre")}</span>
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{t("treatment:comparison.stepTrt")}</span>
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{t("treatment:comparison.stepPost")}</span>
          </div>
        </div>

        {/* C. Post-Treatment Water Test */}
        <div className="wc-card p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-tealcare-700 dark:text-tealcare-400">
            {t("treatment:comparison.secC")}
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              {post.test_code}
            </span>
            <DataSourceBadge sourceType={post.data_source_type} isSample={post.is_sample_data} />
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div>
              {t("treatment:comparison.readingsPrefix")} <strong>pH {post.ph}</strong> •{" "}
              <strong>{post.turbidity_ntu} NTU</strong> • <strong>{post.tds_ppm} ppm</strong>
            </div>
            <div>
              {t("treatment:comparison.testedPrefix")} {formatLocaleDateTime(post.tested_at, i18n.language)}
            </div>
          </div>
          <ScreeningBadge status={post.overall_screening_result} />
          <div className="rounded-xl bg-tealcare-50/70 dark:bg-tealcare-900/25 border border-tealcare-200 dark:border-tealcare-800/70 p-3 text-xs space-y-1">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              {t("treatment:comparison.postMlTitle", {
                status: post.ml_prediction?.validation_status || "DEVELOPMENT_UNVALIDATED",
              })}
            </div>
            {post.ml_prediction?.predicted_label ? (
              <div className="text-slate-700 dark:text-slate-300">
                {t("treatment:comparison.classPrefix")}{" "}
                <strong>{translateSystemText(post.ml_prediction.predicted_label, i18n.language)}</strong> (
                {t("treatment:comparison.scorePrefix")} {post.ml_prediction.probability_score}{" "}
                {t("treatment:comparison.mlScoreSuffix")})
              </div>
            ) : (
              <div>{t("common:mlStatus.pending")}</div>
            )}
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {t("treatment:comparison.mlDevNote")}
            </div>
          </div>
        </div>
      </div>

      {/* D. Comparative Assessment Table + Chart */}
      <div className="wc-table-wrap">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-3 items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("treatment:comparison.secD")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("treatment:comparison.secDDesc")}
            </p>
          </div>
          <OutcomeBadge outcome={assess.overall_outcome} />
        </div>

        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead className="wc-table-head">
              <tr>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colParam")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colBefore")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colAfter")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colDiff")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colPct")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colLimits")}</th>
                <th className="px-4 py-3 text-left">{t("treatment:comparison.colChange")}</th>
              </tr>
            </thead>
            <tbody className="wc-table-body">
              {assess.parameter_comparisons.map((p) => (
                <tr key={p.parameter} className="wc-table-row">
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                    {translateParameterName(p.parameter, t)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-900 dark:text-slate-100">
                      {p.original_value} {p.unit}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {translateScreeningStatus(p.original_status, t)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {p.post_treatment_value} {p.unit}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {translateScreeningStatus(p.post_treatment_status, t)}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                    {p.absolute_difference > 0 ? `+${p.absolute_difference}` : p.absolute_difference}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                    {p.percentage_change != null
                      ? `${p.percentage_change > 0 ? "+" : ""}${p.percentage_change}%`
                      : t("common:states.na")}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {translateSystemText(p.acceptable_limit, i18n.language)} /{" "}
                    {translateSystemText(p.permissible_limit, i18n.language)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        p.change_direction === "Improved"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : p.change_direction === "Deteriorated"
                            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {translateDirection(p.change_direction, t)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-6 border-t border-slate-100 dark:border-slate-800 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                <XAxis dataKey="parameter" tick={chartTheme.axisTick} fontSize={12} />
                <YAxis tick={chartTheme.axisTick} fontSize={12} />
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
                <Legend wrapperStyle={chartTheme.legendStyle} />
                <Bar dataKey={beforeKey} fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey={afterKey} fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="lg:col-span-6 space-y-3">
            {assess.parameter_comparisons.map((p) => (
              <div key={p.parameter} className="wc-card-muted p-3 text-xs">
                <strong className="text-slate-900 dark:text-slate-100">
                  {translateParameterName(p.parameter, t)}:
                </strong>{" "}
                <span className="text-slate-600 dark:text-slate-300">
                  {translateSystemText(p.explanation, i18n.language)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* E. Final Conclusion & Additional Recommendations */}
      <div className="wc-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("treatment:comparison.secE")}
          </h2>
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {translateSystemText(comp.final_conclusion, i18n.language)}
        </p>
        {assess.additional_recommendations?.summary && (
          <div className="rounded-xl bg-water-50/60 dark:bg-water-950/40 border border-water-200 dark:border-water-800/70 p-4 text-xs text-slate-700 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">
              {t("treatment:comparison.additionalGuidance")}
            </strong>{" "}
            {translateSystemText(assess.additional_recommendations.summary, i18n.language)}
          </div>
        )}
      </div>

      <LimitationBanner text={s.limitation_notice} />
    </div>
  );
};
