import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Cpu, FilePlus2, FlaskConical, Sparkles, Wrench } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { ReportRecord, TreatmentComparison, TreatmentRecord, WaterTest } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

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
  const { testId } = useParams<{ testId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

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
    onError: (err: any) => setTrtError(err?.message || "Failed to save treatment record."),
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

  if (isLoading || !test) {
    return <div className="p-8 text-center text-slate-500">Loading analysis result...</div>;
  }

  const canGenerateReport = user && (user.role === "owner" || user.role === "admin");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to History
        </Link>
        {canGenerateReport && (
          <button
            onClick={() => generateReportMutation.mutate()}
            disabled={generateReportMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <FilePlus2 className="w-4 h-4" />
            {generateReportMutation.isPending ? "Generating PDF..." : "Generate PDF Screening Report"}
          </button>
        )}
      </div>

      {/* Summary Header Card */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-water-700 bg-water-50 border border-water-200 px-2.5 py-0.5 rounded-md">
                {test.test_code}
              </span>
              <DataSourceBadge sourceType={test.data_source_type} isSample={test.is_sample_data} />
              <span className="text-xs text-slate-500">
                {new Date(test.tested_at).toLocaleString()}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-2">
              {test.house_name} ({test.property_id})
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Source: <strong>{test.water_source_label}</strong> • Sample:{" "}
              <strong>{test.sample_quantity_liters} L</strong> • Treatment Volume:{" "}
              <strong>{test.treatment_quantity_liters} L</strong>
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
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            BIS IS 10500:2012 Parameter-by-Parameter Assessment
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {test.rule_assessment_summary.standard_reference}
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {test.rule_assessment_summary.parameters.map((param) => (
            <div key={param.parameter} className="p-5 grid md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3">
                <div className="text-sm font-bold text-slate-900">{param.parameter}</div>
                <div className="text-2xl font-extrabold text-water-700 mt-1">
                  {param.measured_value}{" "}
                  <span className="text-xs font-medium text-slate-500">{param.unit}</span>
                </div>
              </div>
              <div className="md:col-span-3 text-xs space-y-1 text-slate-600">
                <div>
                  <span className="font-semibold">Acceptable:</span> {param.acceptable_limit}
                </div>
                <div>
                  <span className="font-semibold">Permissible:</span> {param.permissible_limit}
                </div>
              </div>
              <div className="md:col-span-6 space-y-2">
                <ScreeningBadge status={param.status} />
                <p className="text-sm text-slate-600 leading-relaxed">{param.explanation}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ML Integration Card & Recommendations */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">AI / ML Model Adapter</h2>
          </div>
          <MLStatusBadge
            mlStatus={test.ml_status}
            displayMessage={test.ml_prediction?.display_message}
          />
          {test.ml_status === "AVAILABLE" && test.ml_prediction?.predicted_label ? (
            <div className="rounded-xl bg-tealcare-50 border border-tealcare-200 p-4 text-xs sm:text-sm space-y-2">
              <div>
                <strong>ML Classification Result:</strong>{" "}
                <span className="font-bold">{test.ml_prediction.predicted_label}</span>
              </div>
              {test.ml_prediction.probability_score != null && (
                <div>
                  <strong>ML Class Score:</strong>{" "}
                  {(test.ml_prediction.probability_score * 100).toFixed(1)}%{" "}
                  <span className="text-xs text-slate-600">
                    (classifier class score only — not a drinking-water safety probability)
                  </span>
                </div>
              )}
              <div>
                <strong>Model Validation Status:</strong>{" "}
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                  {test.ml_prediction.validation_status || "DEVELOPMENT_UNVALIDATED"}
                </span>
              </div>
              <div className="text-xs text-slate-700 pt-2 border-t border-tealcare-200/70 leading-relaxed">
                This Random Forest development model was trained on synthetic threshold-labeled data
                and is <strong>not validated for real-world drinking-water safety</strong>. BIS IS
                10500:2012 parameter assessments and screening warnings remain independent and are
                never overridden by ML outputs.
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed space-y-2">
              <p>
                <strong>Status:</strong> ML model integration pending. No Random Forest artifact is
                currently loaded, so no fabricated ML prediction is generated.
              </p>
              <p>
                <strong>Prepared Feature Contract:</strong>{" "}
                <code>{(test.ml_prediction?.feature_order || ["pH", "Turbidity_NTU", "TDS_ppm"]).join(", ")}</code>
                {" "}(sample & treatment quantities excluded).
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-tealcare-600" />
              <h2 className="text-base font-bold text-slate-900">
                Quantity-Aware Recommendations
              </h2>
            </div>
            {test.recommendation?.requires_lab_testing && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                Lab Verification Advised
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700">{test.recommendation?.summary}</p>
          <div className="space-y-3">
            {(test.recommendation?.items || []).map((item, idx) => (
              <div key={idx} className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900">{item.title}</div>
                  {item.parameter && (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-water-50 text-water-700 border border-water-200">
                      {item.parameter}
                    </span>
                  )}
                </div>
                {item.measured_value && (
                  <div className="text-[11px] text-slate-500">
                    <strong>Measured:</strong> {item.measured_value} •{" "}
                    <strong>BIS Reference:</strong> {item.reference_limits}
                  </div>
                )}
                {item.recommended_approach && (
                  <div className="text-xs text-slate-700">
                    <strong>Recommended Approach:</strong> {item.recommended_approach}
                  </div>
                )}
                {item.treatment_objective && (
                  <div className="text-xs text-slate-700">
                    <strong>Objective:</strong> {item.treatment_objective}
                  </div>
                )}
                <p className="text-xs text-slate-600 leading-relaxed">{item.guidance}</p>
                {item.precautions && (
                  <p className="text-xs text-amber-800 bg-amber-50/70 border border-amber-200/70 rounded-lg p-2">
                    <strong>Precautions:</strong> {item.precautions}
                  </p>
                )}
                <p className="text-[11px] text-water-700 font-medium">
                  {item.treatment_context}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <LimitationBanner text={test.rule_assessment_summary.limitation_notice} />

      {/* Treatment & Before-and-After Retesting Section */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-water-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Treatment Record & Post-Treatment Retesting
              </h2>
              <p className="text-xs text-slate-500">
                Record the actual water treatment performed and run a linked post-treatment retest
                to compare before-and-after quality.
              </p>
            </div>
          </div>
          {canGenerateReport && test.test_stage !== "POST_TREATMENT" && (
            <button
              onClick={() => {
                setTrtQty(String(test.treatment_quantity_liters));
                setShowTreatmentForm(!showTreatmentForm);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-water-50 text-water-700 border border-water-200 hover:bg-water-100"
            >
              <Wrench className="w-3.5 h-3.5" />
              {showTreatmentForm ? "Close Treatment Form" : "Record Actual Treatment"}
            </button>
          )}
        </div>

        {test.test_stage === "POST_TREATMENT" && (
          <div className="rounded-xl bg-tealcare-50 border border-tealcare-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span>
              This is a <strong>Post-Treatment Test</strong> linked to an initial test.
            </span>
            <div className="flex gap-2">
              {test.original_test_id && (
                <Link
                  to={`/tests/${test.original_test_id}`}
                  className="px-3 py-1.5 rounded-lg bg-white border border-tealcare-300 font-semibold text-tealcare-800"
                >
                  View Original Test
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
                    Open Before-and-After Comparison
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
            className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
          >
            {trtError && <div className="text-xs text-rose-700 font-medium">{trtError}</div>}
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Treatment Method *
                </label>
                <select
                  value={trtMethod}
                  onChange={(e) => setTrtMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {TREATMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Treatment Quantity (L) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  value={trtQty}
                  onChange={(e) => setTrtQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status *</label>
                <select
                  value={trtStatus}
                  onChange={(e) => setTrtStatus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="PLANNED">PLANNED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Target Parameter *
                </label>
                <select
                  value={trtTargetParam}
                  onChange={(e) => setTrtTargetParam(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {["Turbidity", "pH", "TDS", "Multiple Parameters", "General"].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Performed By
                </label>
                <input
                  type="text"
                  value={trtPerformedBy}
                  onChange={(e) => setTrtPerformedBy(e.target.value)}
                  placeholder="Person / Technician name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Materials / Equipment
                </label>
                <input
                  type="text"
                  value={trtMaterials}
                  onChange={(e) => setTrtMaterials(e.target.value)}
                  placeholder="e.g., 5-micron sediment cartridge"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={trtNotes}
              onChange={(e) => setTrtNotes(e.target.value)}
              placeholder="Treatment notes (e.g., filter cartridge replaced, boiled for 5 minutes, RO flush)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createTreatmentMutation.isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {createTreatmentMutation.isPending ? "Saving..." : "Save Treatment Record"}
              </button>
            </div>
          </form>
        )}

        {treatments.length > 0 && (
          <div className="space-y-3">
            {treatments.map((tr) => (
              <div
                key={tr.id}
                className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {tr.treatment_code} — {tr.treatment_method}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        tr.status === "COMPLETED"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {tr.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {tr.treatment_quantity_liters} L •{" "}
                    {new Date(tr.treatment_date).toLocaleString()}
                    {tr.notes ? ` • ${tr.notes}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tr.latest_comparison_id && (
                    <Link
                      to={`/comparisons/${tr.latest_comparison_id}`}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-tealcare-50 text-tealcare-800 border border-tealcare-200"
                    >
                      View Comparison ({tr.comparison_count})
                    </Link>
                  )}
                  {canGenerateReport && tr.status !== "COMPLETED" && (
                    <button
                      onClick={() => markCompletedMutation.mutate(tr.id)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white"
                    >
                      Mark Completed
                    </button>
                  )}
                  {canGenerateReport && tr.status === "COMPLETED" && (
                    <Link
                      to={`/treatments/${tr.id}/post-test`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      Perform Post-Treatment Water Test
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
