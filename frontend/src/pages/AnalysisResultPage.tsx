import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Cpu, FilePlus2, FlaskConical, Sparkles, ThumbsDown, ThumbsUp, Wrench } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { ReportRecord, TreatmentComparison, TreatmentRecord, WaterTest } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";
import {
  formatLocaleDateTime,
  translateParameterName,
  translateSystemText,
  translateTreatmentMethod,
  translateTreatmentStatus,
  translateWaterSource,
} from "../i18n/helpers";

const TREATMENT_METHODS = [
  "Sediment Filtration",
  "Boiling",
  "Activated Carbon Filtration",
  "RO Membrane Filtration",
  "UV Disinfection",
  "Chlorination",
  "pH Neutralization Media",
  "Multi-Stage Filtration",
  "Other",
];

export const AnalysisResultPage: React.FC = () => {
  const { t, i18n } = useTranslation(["waterQuality", "common", "treatment"]);
  const { testId } = useParams<{ testId: string }>();
  const { user, hasOrgPermission } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [decisionNote, setDecisionNote] = useState("");

  const [showTreatmentForm, setShowTreatmentForm] = useState(false);
  const [trtMethod, setTrtMethod] = useState(TREATMENT_METHODS[0]);
  const [trtTargetParam, setTrtTargetParam] = useState("Turbidity");
  const [trtQty, setTrtQty] = useState("20");
  const [trtStatus, setTrtStatus] = useState<"COMPLETED" | "IN_PROGRESS" | "PLANNED" | "CANCELLED">("COMPLETED");
  const [trtPerformedBy, setTrtPerformedBy] = useState("");
  const [trtMaterials, setTrtMaterials] = useState("");
  const [trtNotes, setTrtNotes] = useState("");
  const [trtError, setTrtError] = useState("");

  const { data: test, isLoading } = useQuery({
    queryKey: ["water-test", testId],
    queryFn: () => apiRequest<WaterTest>(`/api/water-tests/${testId}`),
    enabled: Boolean(testId),
  });

  const { data: treatments = [] } = useQuery({
    queryKey: ["treatments", "by-test", testId],
    queryFn: () => apiRequest<TreatmentRecord[]>(`/api/treatments?original_test_id=${testId}`),
    enabled: Boolean(testId),
  });

  const { data: comparisons = [] } = useQuery({
    queryKey: ["comparisons", "by-house", test?.house_id],
    queryFn: () => apiRequest<TreatmentComparison[]>(`/api/comparisons?house_id=${test?.house_id}`),
    enabled: Boolean(test?.house_id),
  });

  const generateReportMutation = useMutation({
    mutationFn: () =>
      apiRequest<ReportRecord>("/api/reports/generate", {
        method: "POST",
        body: JSON.stringify({ test_id: testId }),
      }),
    onSuccess: (report) => {
      navigate(`/reports/${report.id}/preview`);
    },
  });

  const createTreatmentMutation = useMutation({
    mutationFn: () =>
      apiRequest<TreatmentRecord>("/api/treatments", {
        method: "POST",
        body: JSON.stringify({
          house_id: test?.house_id,
          original_test_id: test?.id,
          treatment_method: trtMethod,
          target_parameter: trtTargetParam,
          treatment_quantity_liters: Number(trtQty) || test?.treatment_quantity_liters || 20,
          status: trtStatus,
          performed_by: trtPerformedBy,
          materials_used: trtMaterials,
          notes: trtNotes,
        }),
      }),
    onSuccess: () => {
      setShowTreatmentForm(false);
      setTrtPerformedBy("");
      setTrtMaterials("");
      setTrtNotes("");
      setTrtError("");
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => setTrtError(err?.message || t("common:states.error")),
  });

  const markCompletedMutation = useMutation({
    mutationFn: (treatmentId: string) =>
      apiRequest(`/api/treatments/${treatmentId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const recommendationDecisionMutation = useMutation({
    mutationFn: (decision_status: "ACCEPTED" | "REJECTED") =>
      apiRequest(`/api/water-tests/${testId}/recommendation/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision_status,
          decision_notes: decisionNote.trim(),
        }),
      }),
    onSuccess: () => {
      setDecisionNote("");
      void queryClient.invalidateQueries({ queryKey: ["water-test", testId] });
    },
  });

  if (isLoading || !test) {
    return (
      <div className="p-8 text-center text-slate-500 dark:text-slate-400">
        {t("waterQuality:analysis.loading")}
      </div>
    );
  }

  const canGenerateReport =
    Boolean(user && (user.role === "owner" || user.role === "admin")) ||
    hasOrgPermission("generate_reports");
  const canDecideRecommendation =
    Boolean(user && (user.role === "owner" || user.role === "admin")) ||
    hasOrgPermission("manage_treatment_records") ||
    hasOrgPermission("verify_treatment_entries");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("waterQuality:analysis.backToHistory")}
        </Link>
        {canGenerateReport && (
          <button
            onClick={() => generateReportMutation.mutate()}
            disabled={generateReportMutation.isPending}
            className="wc-btn-primary"
          >
            <FilePlus2 className="w-4 h-4" />
            {generateReportMutation.isPending
              ? t("waterQuality:analysis.generatingPdf")
              : t("waterQuality:analysis.generatePdf")}
          </button>
        )}
      </div>

      {/* Summary Header Card */}
      <div className="wc-card p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-water-700 dark:text-water-300 bg-water-50 dark:bg-water-950/60 border border-water-200 dark:border-water-800/70 px-2.5 py-0.5 rounded-md">
                {test.test_code}
              </span>
              <DataSourceBadge sourceType={test.data_source_type} isSample={test.is_sample_data} />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {formatLocaleDateTime(test.tested_at, i18n.language)}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">
              {test.house_name} ({test.property_id})
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {t("waterQuality:analysis.sourcePrefix")}{" "}
              <strong className="text-slate-900 dark:text-slate-200">
                {translateWaterSource(test.water_source_label, t)}
              </strong>{" "}
              • {t("waterQuality:analysis.samplePrefix")}{" "}
              <strong className="text-slate-900 dark:text-slate-200">
                {test.sample_quantity_liters} {t("common:units.L")}
              </strong>{" "}
              • {t("waterQuality:analysis.treatmentVolumePrefix")}{" "}
              <strong className="text-slate-900 dark:text-slate-200">
                {test.treatment_quantity_liters} {t("common:units.L")}
              </strong>
            </p>
          </div>
          <div className="flex flex-col items-start md:items-end gap-2">
            <ScreeningBadge status={test.overall_screening_result} />
            <MLStatusBadge
              mlStatus={test.ml_status}
              displayMessage={test.ml_prediction?.display_message}
            />
          </div>
        </div>
      </div>

      {/* Parameter-by-Parameter BIS Assessment */}
      <div className="wc-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("waterQuality:analysis.bisHeading")}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {test.rule_assessment_summary.standard_reference}
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {test.rule_assessment_summary.parameters.map((param) => (
            <div key={param.parameter} className="p-5 grid md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {translateParameterName(param.parameter, t)}
                </div>
                <div className="text-2xl font-extrabold text-water-700 dark:text-water-400 mt-1">
                  {param.measured_value}{" "}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {param.unit}
                  </span>
                </div>
              </div>
              <div className="md:col-span-3 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-semibold">{t("waterQuality:analysis.acceptablePrefix")}</span>{" "}
                  {translateSystemText(param.acceptable_limit, i18n.language)}
                </div>
                <div>
                  <span className="font-semibold">{t("waterQuality:analysis.permissiblePrefix")}</span>{" "}
                  {translateSystemText(param.permissible_limit, i18n.language)}
                </div>
              </div>
              <div className="md:col-span-6 space-y-2">
                <ScreeningBadge status={param.status} />
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {translateSystemText(param.explanation, i18n.language)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ML Integration Card & Recommendations */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 wc-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("waterQuality:analysis.mlHeading")}
            </h2>
          </div>
          <MLStatusBadge
            mlStatus={test.ml_status}
            displayMessage={test.ml_prediction?.display_message}
          />
          {test.ml_status === "AVAILABLE" && test.ml_prediction?.predicted_label ? (
            <div className="rounded-xl bg-tealcare-50 dark:bg-tealcare-900/30 border border-tealcare-200 dark:border-tealcare-800/70 p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-200 space-y-2">
              <div>
                <strong>{t("waterQuality:analysis.mlResult")}</strong>{" "}
                <span className="font-bold">
                  {translateSystemText(test.ml_prediction.predicted_label, i18n.language)}
                </span>
              </div>
              {test.ml_prediction.probability_score != null && (
                <div>
                  <strong>{t("waterQuality:analysis.mlClassScore")}</strong>{" "}
                  {(test.ml_prediction.probability_score * 100).toFixed(1)}%{" "}
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {t("waterQuality:analysis.mlScoreDisclaimer")}
                  </span>
                </div>
              )}
              <div>
                <strong>{t("waterQuality:analysis.mlValidationStatus")}</strong>{" "}
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200">
                  {test.ml_prediction.validation_status || "DEVELOPMENT_UNVALIDATED"}
                </span>
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-tealcare-200/70 dark:border-tealcare-800/60 leading-relaxed">
                {t("waterQuality:analysis.mlDevDisclaimer")}
              </div>
            </div>
          ) : (
            <div className="wc-card-muted p-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
              <p>{t("waterQuality:analysis.mlPendingStatus")}</p>
              <p>
                <strong>{t("waterQuality:analysis.mlFeatureContract")}</strong>{" "}
                <code>{(test.ml_prediction?.feature_order || ["pH", "Turbidity_NTU", "TDS_ppm"]).join(", ")}</code>
                {" "}{t("waterQuality:analysis.mlQuantitiesExcluded")}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 wc-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-tealcare-600 dark:text-tealcare-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t("waterQuality:analysis.recHeading")}
              </h2>
            </div>
            {test.recommendation?.requires_lab_testing && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
                {t("waterQuality:analysis.labAdvised")}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {translateSystemText(test.recommendation?.summary, i18n.language)}
          </p>
          <div className="space-y-3">
            {(test.recommendation?.items || []).map((item, idx) => (
              <div key={idx} className="wc-card-muted p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {translateSystemText(item.title, i18n.language)}
                  </div>
                  {item.parameter && (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70">
                      {translateParameterName(item.parameter, t)}
                    </span>
                  )}
                </div>
                {item.measured_value && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    <strong>{t("waterQuality:analysis.measuredPrefix")}</strong> {item.measured_value} •{" "}
                    <strong>{t("waterQuality:analysis.bisRefPrefix")}</strong>{" "}
                    {translateSystemText(item.reference_limits, i18n.language)}
                  </div>
                )}
                {item.recommended_approach && (
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    <strong>{t("waterQuality:analysis.approachPrefix")}</strong>{" "}
                    {translateSystemText(item.recommended_approach, i18n.language)}
                  </div>
                )}
                {item.treatment_objective && (
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    <strong>{t("waterQuality:analysis.objectivePrefix")}</strong>{" "}
                    {translateSystemText(item.treatment_objective, i18n.language)}
                  </div>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {translateSystemText(item.guidance, i18n.language)}
                </p>
                {item.precautions && (
                  <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 rounded-lg p-2">
                    <strong>{t("waterQuality:analysis.precautionsPrefix")}</strong>{" "}
                    {translateSystemText(item.precautions, i18n.language)}
                  </p>
                )}
                <p className="text-[11px] text-water-700 dark:text-water-400 font-medium">
                  {translateSystemText(item.treatment_context, i18n.language)}
                </p>
              </div>
            ))}
          </div>

          {test.recommendation && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t("waterQuality:analysis.recDecisionLabel")}:
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    test.recommendation.decision_status === "ACCEPTED"
                      ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      : test.recommendation.decision_status === "REJECTED"
                        ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {t(`waterQuality:analysis.recDecisions.${test.recommendation.decision_status || "PENDING"}`, {
                    defaultValue: test.recommendation.decision_status || "PENDING",
                  })}
                </span>
              </div>
              {test.recommendation.decision_notes && (
                <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                  {test.recommendation.decision_notes}
                </p>
              )}
              {canDecideRecommendation && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    className="wc-input py-1.5 text-xs flex-1"
                    placeholder={t("waterQuality:analysis.recDecisionNotePlaceholder")}
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={recommendationDecisionMutation.isPending}
                      onClick={() => recommendationDecisionMutation.mutate("ACCEPTED")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {t("waterQuality:analysis.acceptRecommendation")}
                    </button>
                    <button
                      type="button"
                      disabled={recommendationDecisionMutation.isPending}
                      onClick={() => recommendationDecisionMutation.mutate("REJECTED")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      {t("waterQuality:analysis.rejectRecommendation")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <LimitationBanner text={test.rule_assessment_summary.limitation_notice} />

      {/* Historical Change Detection (kept strictly separate from BIS & ML) */}
      <div className="wc-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("waterQuality:analysis.changeHeading")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("waterQuality:analysis.changeSubtitle", {
                source: translateWaterSource(test.water_source_label, t),
              })}
            </p>
          </div>
          <Link
            to={`/analytics?houseId=${test.house_id}`}
            className="text-xs font-semibold text-water-600 dark:text-water-400 hover:underline"
          >
            {t("waterQuality:analysis.openAnalytics")}
          </Link>
        </div>

        {!(test.anomalies && test.anomalies.length > 0) ? (
          <div className="wc-card-muted p-4 text-xs text-slate-600 dark:text-slate-300">
            {t("waterQuality:analysis.noAnomalies")}
          </div>
        ) : (
          <div className="space-y-2.5">
            {test.anomalies.map((an) => (
              <div
                key={an.id}
                className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                  an.classification_kind === "SENSOR_DATA_QUALITY"
                    ? "bg-purple-50/70 dark:bg-purple-950/35 border-purple-200 dark:border-purple-800/70 text-purple-950 dark:text-purple-100"
                    : "bg-amber-50/70 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm">
                    {translateParameterName(an.parameter, t)} — {an.anomaly_type.replace(/_/g, " ")}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/80 dark:bg-slate-900/80 border border-current/20">
                    {an.classification_kind.replace(/_/g, " ")}
                  </span>
                </div>
                <p>{translateSystemText(an.detection_reason, i18n.language)}</p>
                <div className="text-[11px] opacity-85">
                  {t("waterQuality:analysis.prevPrefix")} <strong>{an.previous_value}</strong> (
                  {formatLocaleDateTime(an.previous_tested_at, i18n.language)}) →{" "}
                  {t("waterQuality:analysis.currPrefix")} <strong>{an.current_value}</strong> (
                  {formatLocaleDateTime(an.current_tested_at, i18n.language)}) •{" "}
                  {t("waterQuality:analysis.diffPrefix")}{" "}
                  <strong>
                    {an.absolute_difference > 0 ? `+${an.absolute_difference}` : an.absolute_difference}
                  </strong>
                  {an.percentage_change != null ? ` (${an.percentage_change}%)` : ""}
                </div>
                <div className="text-[11px] font-semibold">
                  {t("waterQuality:analysis.nextStepPrefix")}{" "}
                  {translateSystemText(an.suggested_next_step, i18n.language)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Treatment & Before-and-After Retesting Section */}
      <div className="wc-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-water-600 dark:text-water-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t("waterQuality:analysis.treatmentHeading")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("waterQuality:analysis.treatmentSubtitle")}
              </p>
            </div>
          </div>
          {canGenerateReport && test.test_stage !== "POST_TREATMENT" && (
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/treatments?houseId=${test.house_id}&testId=${test.id}`}
                className="wc-btn-primary px-3.5 py-2 text-xs"
              >
                <Wrench className="w-3.5 h-3.5" />
                {t("waterQuality:analysis.openVerificationForm")}
              </Link>
              <button
                onClick={() => {
                  setTrtQty(String(test.treatment_quantity_liters));
                  setShowTreatmentForm(!showTreatmentForm);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 hover:bg-water-100 dark:hover:bg-water-900/50 transition-colors"
              >
                <Wrench className="w-3.5 h-3.5" />
                {showTreatmentForm
                  ? t("waterQuality:analysis.closeQuickForm")
                  : t("waterQuality:analysis.quickRecord")}
              </button>
            </div>
          )}
        </div>

        {test.test_stage === "POST_TREATMENT" && (
          <div className="rounded-xl bg-tealcare-50 dark:bg-tealcare-900/25 border border-tealcare-200 dark:border-tealcare-800/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800 dark:text-slate-200">
            <span>{t("waterQuality:analysis.postTestBanner")}</span>
            <div className="flex gap-2">
              {test.original_test_id && (
                <Link
                  to={`/tests/${test.original_test_id}`}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-tealcare-300 dark:border-tealcare-700 font-semibold text-tealcare-800 dark:text-tealcare-300"
                >
                  {t("waterQuality:analysis.viewOriginalTest")}
                </Link>
              )}
              {comparisons
                .filter((c) => c.post_treatment_test_id === test.id)
                .map((c) => (
                  <Link
                    key={c.id}
                    to={`/comparisons/${c.id}`}
                    className="px-3 py-1.5 rounded-lg text-white water-gradient font-semibold"
                  >
                    {t("waterQuality:analysis.openComparison")}
                  </Link>
                ))}
            </div>
          </div>
        )}

        {showTreatmentForm && canGenerateReport && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTreatmentMutation.mutate();
            }}
            className="wc-card-muted p-4 space-y-3"
          >
            {trtError && (
              <div className="text-xs text-rose-700 dark:text-rose-300 font-medium">{trtError}</div>
            )}
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.methodLabel")}
                </label>
                <select
                  value={trtMethod}
                  onChange={(e) => setTrtMethod(e.target.value)}
                  className="wc-select py-2"
                >
                  {TREATMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {translateTreatmentMethod(m, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.qtyLabel")}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  value={trtQty}
                  onChange={(e) => setTrtQty(e.target.value)}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.statusLabel")}
                </label>
                <select
                  value={trtStatus}
                  onChange={(e) => setTrtStatus(e.target.value as any)}
                  className="wc-select py-2"
                >
                  <option value="COMPLETED">{translateTreatmentStatus("COMPLETED", t)}</option>
                  <option value="IN_PROGRESS">{translateTreatmentStatus("IN_PROGRESS", t)}</option>
                  <option value="PLANNED">{translateTreatmentStatus("PLANNED", t)}</option>
                  <option value="CANCELLED">{translateTreatmentStatus("CANCELLED", t)}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.targetLabel")}
                </label>
                <select
                  value={trtTargetParam}
                  onChange={(e) => setTrtTargetParam(e.target.value)}
                  className="wc-select py-2"
                >
                  {["Turbidity", "pH", "TDS", "Multiple Parameters", "General"].map((p) => (
                    <option key={p} value={p}>
                      {translateParameterName(p, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.performedByLabel")}
                </label>
                <input
                  type="text"
                  value={trtPerformedBy}
                  onChange={(e) => setTrtPerformedBy(e.target.value)}
                  placeholder={t("waterQuality:analysis.performedByPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t("waterQuality:analysis.materialsLabel")}
                </label>
                <input
                  type="text"
                  value={trtMaterials}
                  onChange={(e) => setTrtMaterials(e.target.value)}
                  placeholder={t("waterQuality:analysis.materialsPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={trtNotes}
              onChange={(e) => setTrtNotes(e.target.value)}
              placeholder={t("waterQuality:analysis.notesPlaceholder")}
              className="wc-input py-2"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createTreatmentMutation.isPending}
                className="wc-btn-primary px-4 py-2 text-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {createTreatmentMutation.isPending
                  ? t("common:actions.saving")
                  : t("waterQuality:analysis.saveTreatment")}
              </button>
            </div>
          </form>
        )}

        {treatments.length > 0 && (
          <div className="space-y-3">
            {treatments.map((tr) => (
              <div
                key={tr.id}
                className="wc-card-muted p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tr.treatment_code} — {translateTreatmentMethod(tr.treatment_method, t)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        tr.status === "COMPLETED"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {translateTreatmentStatus(tr.status, t)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {tr.treatment_quantity_liters} {t("common:units.L")} •{" "}
                    {formatLocaleDateTime(tr.treatment_date, i18n.language)}
                    {tr.notes ? ` • ${tr.notes}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tr.latest_comparison_id && (
                    <Link
                      to={`/comparisons/${tr.latest_comparison_id}`}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-tealcare-50 dark:bg-tealcare-900/40 text-tealcare-800 dark:text-tealcare-300 border border-tealcare-200 dark:border-tealcare-800/70"
                    >
                      {t("waterQuality:analysis.viewComparisonCount", { count: tr.comparison_count })}
                    </Link>
                  )}
                  {canGenerateReport && tr.status !== "COMPLETED" && (
                    <button
                      onClick={() => markCompletedMutation.mutate(tr.id)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                    >
                      {t("waterQuality:analysis.markCompleted")}
                    </button>
                  )}
                  {canGenerateReport && tr.status === "COMPLETED" && (
                    <Link to={`/treatments/${tr.id}/post-test`} className="wc-btn-primary px-3.5 py-2 text-xs">
                      <FlaskConical className="w-3.5 h-3.5" />
                      {t("waterQuality:analysis.performPostTest")}
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
