import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FlaskConical,
  History,
  Info,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  ThumbsUp,
  Upload,
  Wrench,
} from "lucide-react";
import { apiDownloadBlob, apiRequest, getStoredToken } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type {
  House,
  RecommendationContext,
  TreatmentCatalog,
  TreatmentRecord,
  WaterTest,
} from "../types";
import {
  formatLocaleDate,
  formatLocaleDateTime,
  translateOutcome,
  translateParameterName,
  translateScreeningStatus,
  translateSystemText,
  translateTreatmentMethod,
  translateTreatmentStatus,
  translateVerificationStatus,
} from "../i18n/helpers";

const FALLBACK_METHODS = [
  "Sediment Filtration",
  "Boiling",
  "Activated Carbon Filtration",
  "RO Membrane Filtration",
  "UV Disinfection",
  "Chlorination",
  "pH Neutralization Media",
  "Multi-Stage Filtration",
  "Routine Monitoring Only",
  "Other",
];

const FALLBACK_UNITS = [
  "cartridges",
  "units",
  "kg",
  "g",
  "L",
  "mL",
  "tablets",
  "cycles",
  "hours",
  "layers",
];

const TARGET_PARAMETERS = ["Turbidity", "pH", "TDS", "Multiple Parameters", "General", "None"];

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const { t } = useTranslation("treatment");
  const cls =
    status === "COMPLETED" || status === "COMPLETED_VERIFIED"
      ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70"
      : status === "COMPLETED_WARNING" || status === "REQUIRES_REVIEW" || status === "PENDING"
        ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70"
        : status === "IN_PROGRESS"
          ? "bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border-water-200 dark:border-water-800/70"
          : status === "CANCELLED" || status === "REJECTED"
            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70"
            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      {translateTreatmentStatus(status, t)}
    </span>
  );
};

const VerificationPill: React.FC<{ status?: string }> = ({ status }) => {
  const { t } = useTranslation("treatment");
  const s = status || "UNVERIFIED";
  const cls =
    s === "VERIFIED_MATCH"
      ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
      : s === "TREATMENT_MISMATCH" || s === "REQUIRES_REVIEW"
        ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
        : s === "MATCH_WITH_WARNINGS" || s === "DOSAGE_NOT_VALIDATED" || s === "INCOMPLETE_RECORD"
          ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700";
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${cls}`}>
      <ClipboardCheck className="w-3 h-3" />
      {translateVerificationStatus(s, t)}
    </span>
  );
};

export const TreatmentsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["treatment", "common"]);
  const { user, hasOrgPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const viewParam = searchParams.get("view") || "all";
  const initialHouseParam = searchParams.get("houseId") || "";
  const initialTestParam = searchParams.get("testId") || "";

  const [houseFilter, setHouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showAddForm, setShowAddForm] = useState(Boolean(initialTestParam));

  // Section 1 & 3: Property, Test, Actual Treatment
  const [selectedHouseId, setSelectedHouseId] = useState(initialHouseParam);
  const [selectedTestId, setSelectedTestId] = useState(initialTestParam);
  const [method, setMethod] = useState(FALLBACK_METHODS[0]);
  const [targetParam, setTargetParam] = useState("Turbidity");
  const [waterVolume, setWaterVolume] = useState("20");
  const [treatmentDate, setTreatmentDate] = useState(new Date().toISOString().slice(0, 16));
  const [status, setStatus] = useState<string>("COMPLETED");
  const [performedBy, setPerformedBy] = useState("");

  // Section 4: Material & Quantity Details
  const [selectedCatalogMaterial, setSelectedCatalogMaterial] = useState("");
  const [materialName, setMaterialName] = useState("");
  const [materialQty, setMaterialQty] = useState("");
  const [materialUnit, setMaterialUnit] = useState("cartridges");
  const [dosageReference, setDosageReference] = useState("");

  // Section 6 & 7: Description, Evidence, Warning Acknowledgement
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [warningAcknowledged, setWarningAcknowledged] = useState(false);
  const [alternativeExplanation, setAlternativeExplanation] = useState("");
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const { data: catalog } = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => apiRequest<TreatmentCatalog>("/api/treatments/catalog"),
  });

  useEffect(() => {
    if (!selectedHouseId && houses.length > 0) {
      setSelectedHouseId(houses[0].id);
    }
  }, [houses, selectedHouseId]);

  const { data: houseTests = [] } = useQuery({
    queryKey: ["house-tests", selectedHouseId],
    queryFn: () => apiRequest<WaterTest[]>(`/api/houses/${selectedHouseId}/water-tests`),
    enabled: Boolean(selectedHouseId),
  });

  useEffect(() => {
    if (houseTests.length > 0) {
      const targetExists = houseTests.some((t) => t.id === selectedTestId);
      const chosen = targetExists ? houseTests.find((t) => t.id === selectedTestId)! : houseTests[0];
      setSelectedTestId(chosen.id);
      setWaterVolume(String(chosen.treatment_quantity_liters || 20));
    } else {
      setSelectedTestId("");
    }
  }, [houseTests]);

  const { data: recContext } = useQuery({
    queryKey: ["treatment-rec-context", selectedTestId],
    queryFn: () =>
      apiRequest<RecommendationContext>(`/api/treatments/recommendation-context/${selectedTestId}`),
    enabled: Boolean(selectedTestId && showAddForm),
  });

  // Live Verification Preview query (server-side rules)
  const { data: previewData } = useQuery({
    queryKey: [
      "treatment-verify-preview",
      selectedHouseId,
      selectedTestId,
      method,
      targetParam,
      waterVolume,
      treatmentDate,
      status,
      performedBy,
      materialName,
      materialQty,
      materialUnit,
      dosageReference,
      description,
    ],
    queryFn: () =>
      apiRequest<{ recommendation: RecommendationContext; verification: any }>(
        "/api/treatments/verify-preview",
        {
          method: "POST",
          body: JSON.stringify({
            house_id: selectedHouseId,
            original_test_id: selectedTestId,
            treatment_method: method,
            target_parameter: targetParam,
            treatment_quantity_liters: Number(waterVolume) || 0,
            water_volume_liters: Number(waterVolume) || 0,
            treatment_date: treatmentDate ? new Date(treatmentDate).toISOString() : null,
            status,
            performed_by: performedBy,
            material_name: materialName,
            materials_used: materialName,
            material_quantity: materialQty ? Number(materialQty) : null,
            material_unit: materialUnit,
            dosage_reference: dosageReference,
            treatment_description: description,
          }),
        }
      ),
    enabled: Boolean(selectedHouseId && selectedTestId && showAddForm),
    retry: false,
  });

  const params = new URLSearchParams();
  if (houseFilter) params.set("house_id", houseFilter);
  if (statusFilter) params.set("status", statusFilter);

  const { data: recentTests = [] } = useQuery({
    queryKey: ["water-tests", "recent-recs"],
    queryFn: () => apiRequest<WaterTest[]>("/api/water-tests?limit=25"),
  });

  const { data: treatments = [], isLoading } = useQuery({
    queryKey: ["treatments", houseFilter, statusFilter],
    queryFn: () => apiRequest<TreatmentRecord[]>(`/api/treatments?${params.toString()}`),
  });

  const canManage =
    Boolean(user && (user.role === "owner" || user.role === "admin")) ||
    hasOrgPermission("manage_treatment_records");
  const canVerify = canManage || hasOrgPermission("verify_treatment_entries");
  const verification = previewData?.verification;

  const acceptRecMutation = useMutation({
    mutationFn: (testId: string) =>
      apiRequest(`/api/water-tests/${testId}/recommendation/decision`, {
        method: "POST",
        body: JSON.stringify({ decision_status: "ACCEPTED", decision_notes: "Accepted from Recommendations view" }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["water-tests"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const flaggedTests = recentTests.filter(
    (tItem) =>
      tItem.overall_screening_result !== "Within acceptable limits" ||
      (tItem.recommendation && tItem.recommendation.items && tItem.recommendation.items.length > 0)
  );

  const visibleTreatments =
    viewParam === "verification"
      ? treatments.filter(
          (tr) => tr.verification_status !== "VERIFIED_MATCH" || !tr.post_treatment_test_id
        )
      : treatments;

  const createMutation = useMutation({
    mutationFn: async () => {
      const volNum = Number(waterVolume) || 20;
      const created = await apiRequest<TreatmentRecord>("/api/treatments", {
        method: "POST",
        body: JSON.stringify({
          house_id: selectedHouseId,
          original_test_id: selectedTestId,
          treatment_method: method,
          target_parameter: targetParam,
          treatment_description: description,
          treatment_quantity_liters: volNum,
          water_volume_liters: volNum,
          treatment_date: new Date(treatmentDate).toISOString(),
          status,
          performed_by: performedBy,
          materials_used: materialName,
          material_name: materialName,
          material_quantity: materialQty !== "" ? Number(materialQty) : null,
          material_unit: materialUnit,
          dosage_reference: dosageReference,
          notes,
          alternative_explanation: alternativeExplanation,
          warning_acknowledged: warningAcknowledged,
          enforce_verification: true,
        }),
      });
      if (docFile) {
        const fd = new FormData();
        fd.append("file", docFile);
        const token = getStoredToken();
        const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "";
        const uploadRes = await fetch(`${apiBase}/api/treatments/${created.id}/document`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        if (!uploadRes.ok) {
          throw new Error(t("treatment:docUploadErr"));
        }
      }
      return created;
    },
    onSuccess: (created) => {
      setShowAddForm(false);
      setDescription("");
      setMaterialName("");
      setSelectedCatalogMaterial("");
      setMaterialQty("");
      setDosageReference("");
      setNotes("");
      setAlternativeExplanation("");
      setWarningAcknowledged(false);
      setDocFile(null);
      setFeedback({
        type: "ok",
        text: t("treatment:savedSuccess", {
          code: created.treatment_code,
          status: translateVerificationStatus(created.verification_status, t),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err: any) =>
      setFeedback({ type: "err", text: err?.message || "Failed to save treatment." }),
  });

  const statusUpdateMutation = useMutation({
    mutationFn: ({ id, newStatus }: { id: string; newStatus: string }) =>
      apiRequest<TreatmentRecord>(`/api/treatments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) =>
      setFeedback({ type: "err", text: err?.message || "Failed to update treatment status." }),
  });

  const handleDownloadDoc = async (id: string, filename: string) => {
    const blob = await apiDownloadBlob(`/api/treatments/${id}/document`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyCatalogSelection = (matId: string) => {
    setSelectedCatalogMaterial(matId);
    const entry = catalog?.materials.find((m) => m.id === matId);
    if (entry) {
      setMaterialName(entry.name);
      if (entry.allowed_units.length > 0) {
        setMaterialUnit(entry.allowed_units[0]);
      }
      setDosageReference(entry.dosage_note);
    }
  };

  const methodsList = catalog?.methods || FALLBACK_METHODS;
  const unitsList = catalog?.units || FALLBACK_UNITS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="wc-page-title">{t("treatment:title")}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
            {t("treatment:subtitle")}
          </p>
        </div>
        {canManage && (
          <button onClick={() => setShowAddForm(!showAddForm)} className="wc-btn-primary">
            <PlusCircle className="w-4 h-4" />
            {showAddForm ? t("treatment:closeForm") : t("treatment:openForm")}
          </button>
        )}
      </div>

      {/* View Switch Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 gap-1">
        {(
          [
            { id: "all", label: t("treatment:views.all") },
            { id: "recommendations", label: t("treatment:views.recommendations") },
            { id: "verification", label: t("treatment:views.verification") },
          ] as const
        ).map((tabOpt) => (
          <button
            key={tabOpt.id}
            type="button"
            onClick={() => {
              if (tabOpt.id === "all") setSearchParams({});
              else setSearchParams({ view: tabOpt.id });
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewParam === tabOpt.id
                ? "bg-water-600 text-white"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            {tabOpt.label}
          </button>
        ))}
      </div>

      {/* Individual AI Recommendation Cards */}
      {(viewParam === "recommendations" || (viewParam === "all" && flaggedTests.length > 0)) && (
        <section className="wc-card p-6 space-y-4">
          <div>
            <h2 className="wc-section-title flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-water-600 dark:text-water-400" />
              {t("treatment:recommendationsFeed.title")}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {t("treatment:recommendationsFeed.subtitle")}
            </p>
          </div>

          {flaggedTests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("treatment:recommendationsFeed.empty")}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {flaggedTests.slice(0, viewParam === "recommendations" ? 10 : 4).map((wt) => {
                const firstItem = wt.recommendation?.items?.[0];
                return (
                  <div
                    key={wt.id}
                    className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {wt.house_name} • {wt.test_code}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          {wt.recommendation?.decision_status || "PENDING"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {translateSystemText(wt.recommendation?.summary || firstItem?.guidance || "", i18n.language)}
                      </p>
                      {firstItem?.precautions && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-200">
                          {translateSystemText(firstItem.precautions, i18n.language)}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      <Link to={`/tests/${wt.id}`} className="wc-btn-secondary py-1.5 px-3 text-xs">
                        {t("common:actions.viewDetails")}
                      </Link>
                      {canVerify && wt.recommendation?.decision_status !== "ACCEPTED" && (
                        <button
                          type="button"
                          onClick={() => acceptRecMutation.mutate(wt.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          {t("treatment:recommendationsFeed.acceptBtn")}
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHouseId(wt.house_id);
                            setSelectedTestId(wt.id);
                            setShowAddForm(true);
                          }}
                          className="wc-btn-primary py-1.5 px-3 text-xs"
                        >
                          {t("treatment:recommendationsFeed.recordBtn")}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm flex items-center gap-2 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showAddForm && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="wc-card p-6 space-y-6 shadow-elevated"
        >
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t("treatment:formTitle")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("treatment:formSubtitle")}
            </p>
          </div>

          {/* 1. Property & Water Test */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
              {t("treatment:sec1")}
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="wc-label">{t("treatment:propertyLabel")}</label>
                <select
                  required
                  value={selectedHouseId}
                  onChange={(e) => setSelectedHouseId(e.target.value)}
                  className="wc-select py-2"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.house_name} ({h.property_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("treatment:testLabel")}</label>
                <select
                  required
                  value={selectedTestId}
                  onChange={(e) => setSelectedTestId(e.target.value)}
                  className="wc-select py-2"
                >
                  {houseTests.length === 0 ? (
                    <option value="">{t("treatment:noTestsOption")}</option>
                  ) : (
                    houseTests.map((tItem) => (
                      <option key={tItem.id} value={tItem.id}>
                        {tItem.test_code} — pH {tItem.ph}, {tItem.turbidity_ntu} NTU, {tItem.tds_ppm} ppm (
                        {translateScreeningStatus(tItem.overall_screening_result, t)})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* 2. Original System Recommended Treatment Panel */}
          {recContext && (
            <div className="rounded-2xl bg-water-50/70 dark:bg-water-950/35 border border-water-200 dark:border-water-800/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-water-700 dark:text-water-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t("treatment:sec2", { testCode: recContext.test_code })}
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {t("treatment:recIdLabel", {
                    id: recContext.recommendation_id || t("common:states.notSpecified"),
                  })}{" "}
                  • {formatLocaleDate(recContext.recommendation_date, i18n.language)}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="bg-white/80 dark:bg-slate-900/70 rounded-xl p-2.5 border border-water-100 dark:border-water-900/60">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t("treatment:targetParam")}
                  </span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateParameterName(recContext.target_parameter, t)}
                  </strong>
                </div>
                <div className="bg-white/80 dark:bg-slate-900/70 rounded-xl p-2.5 border border-water-100 dark:border-water-900/60">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t("treatment:recMethod")}
                  </span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateTreatmentMethod(recContext.recommended_method, t)}
                  </strong>
                </div>
                <div className="bg-white/80 dark:bg-slate-900/70 rounded-xl p-2.5 border border-water-100 dark:border-water-900/60">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t("treatment:appVolume")}
                  </span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {recContext.applicable_water_volume_liters} {t("common:units.L")}
                  </strong>
                </div>
                <div className="bg-white/80 dark:bg-slate-900/70 rounded-xl p-2.5 border border-water-100 dark:border-water-900/60 sm:col-span-2 lg:col-span-3">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t("treatment:recMatDosage")}
                  </span>
                  <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {t("treatment:materialsPrefix")}{" "}
                    {translateSystemText(recContext.recommended_materials_display, i18n.language)}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    {t("treatment:dosagePrefix")}{" "}
                    {translateSystemText(recContext.recommended_quantity_or_dosage, i18n.language)}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                <strong>{t("treatment:instructionsPrefix")}</strong>{" "}
                {translateSystemText(recContext.instructions, i18n.language)}
              </p>
            </div>
          )}

          {/* 3. Actual Treatment Performed */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
              {t("treatment:sec3")}
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="wc-label">{t("treatment:treatmentMethod")}</label>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="wc-select py-2">
                  {methodsList.map((m) => (
                    <option key={m} value={m}>
                      {translateTreatmentMethod(m, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("treatment:targetParamInput")}</label>
                <select
                  value={targetParam}
                  onChange={(e) => setTargetParam(e.target.value)}
                  className="wc-select py-2"
                >
                  {TARGET_PARAMETERS.map((p) => (
                    <option key={p} value={p}>
                      {translateParameterName(p, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("treatment:waterVolumeInput")}</label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  value={waterVolume}
                  onChange={(e) => setWaterVolume(e.target.value)}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="wc-label">{t("treatment:dateTimeInput")}</label>
                <input
                  type="datetime-local"
                  required
                  value={treatmentDate}
                  onChange={(e) => setTreatmentDate(e.target.value)}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="wc-label">{t("treatment:statusInput")}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="wc-select py-2"
                >
                  {(
                    [
                      "COMPLETED",
                      "COMPLETED_VERIFIED",
                      "COMPLETED_WARNING",
                      "IN_PROGRESS",
                      "PLANNED",
                      "PENDING",
                      "REQUIRES_REVIEW",
                      "CANCELLED",
                    ] as const
                  ).map((st) => (
                    <option key={st} value={st}>
                      {translateTreatmentStatus(st, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("treatment:performedByInput")}</label>
                <input
                  type="text"
                  value={performedBy}
                  onChange={(e) => setPerformedBy(e.target.value)}
                  placeholder={t("treatment:performedByPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
            </div>
          </div>

          {/* 4. Material and Quantity Details */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
              {t("treatment:sec4")}
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="wc-label">{t("treatment:catalogMaterial")}</label>
                <select
                  value={selectedCatalogMaterial}
                  onChange={(e) => applyCatalogSelection(e.target.value)}
                  className="wc-select py-2"
                >
                  <option value="">{t("treatment:catalogPlaceholder")}</option>
                  {(catalog?.materials || []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("treatment:materialEntered")}</label>
                <input
                  type="text"
                  value={materialName}
                  onChange={(e) => {
                    setMaterialName(e.target.value);
                    setSelectedCatalogMaterial("");
                  }}
                  placeholder={t("treatment:materialPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="wc-label">{t("treatment:materialQty")}</label>
                <input
                  type="number"
                  step="any"
                  value={materialQty}
                  onChange={(e) => setMaterialQty(e.target.value)}
                  placeholder={t("treatment:materialQtyPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="wc-label">{t("treatment:materialUnit")}</label>
                <select
                  value={materialUnit}
                  onChange={(e) => setMaterialUnit(e.target.value)}
                  className="wc-select py-2"
                >
                  {unitsList.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="wc-label">{t("treatment:dosageRef")}</label>
              <input
                type="text"
                value={dosageReference}
                onChange={(e) => setDosageReference(e.target.value)}
                placeholder={t("treatment:dosageRefPlaceholder")}
                className="wc-input py-2"
              />
            </div>
          </div>

          {/* 5. Live Verification Results */}
          {verification && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
                  {t("treatment:sec5")}
                </h3>
                <VerificationPill status={verification.verification_status} />
              </div>

              {verification.mismatch_banner && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div>
                    <div className="font-bold">{t("treatment:mismatchHeading")}</div>
                    <p className="mt-0.5">{translateSystemText(verification.mismatch_banner, i18n.language)}</p>
                  </div>
                </div>
              )}

              {verification.blocking_errors?.length > 0 && (
                <div className="rounded-xl bg-rose-100/80 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-1">
                  <strong>{t("treatment:blockingErrors")}</strong>
                  {verification.blocking_errors.map((err: string, i: number) => (
                    <div key={i}>• {translateSystemText(err, i18n.language)}</div>
                  ))}
                </div>
              )}

              <div className="wc-table-wrap rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="wc-table">
                  <thead className="wc-table-head">
                    <tr>
                      <th className="px-3.5 py-2 text-left">{t("treatment:colCheck")}</th>
                      <th className="px-3.5 py-2 text-left">{t("treatment:colResult")}</th>
                      <th className="px-3.5 py-2 text-left">{t("treatment:colExplanation")}</th>
                    </tr>
                  </thead>
                  <tbody className="wc-table-body">
                    {verification.checks.map((c: any) => (
                      <tr key={c.check} className="wc-table-row">
                        <td className="px-3.5 py-2 font-semibold text-slate-900 dark:text-slate-100">
                          {c.check}
                        </td>
                        <td className="px-3.5 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              c.severity === "ok"
                                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                : c.severity === "error"
                                  ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                  : c.severity === "warning"
                                    ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {translateSystemText(c.result, i18n.language)}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300">
                          {translateSystemText(c.detail, i18n.language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="wc-card-muted p-3 text-xs space-y-1.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {t("treatment:summaryPrefix")} {translateSystemText(verification.summary, i18n.language)}
                </div>
                {verification.suggestions?.length > 0 && (
                  <div className="text-water-700 dark:text-water-300">
                    <strong>{t("treatment:suggestionsPrefix")}</strong>{" "}
                    {verification.suggestions.map((s: string) => translateSystemText(s, i18n.language)).join(" ")}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. Treatment Description & Evidence */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
              {t("treatment:sec6")}
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="wc-label">{t("treatment:descLabel")}</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("treatment:descPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
              <div>
                <label className="wc-label">{t("treatment:notesLabel")}</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("treatment:notesPlaceholder")}
                  className="wc-input py-2"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t("treatment:docLabel")}
              </label>
              <label className="wc-btn-secondary px-3 py-2 text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{docFile ? docFile.name : t("treatment:chooseFile")}</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* 7. Final Review & Submission */}
          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
              {t("treatment:sec7")}
            </h3>

            {verification?.requires_acknowledgement && (
              <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 p-4 space-y-3">
                <label className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-amber-950 dark:text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={warningAcknowledged}
                    onChange={(e) => setWarningAcknowledged(e.target.checked)}
                    className="mt-1"
                  />
                  <span>{t("treatment:ackText")}</span>
                </label>

                {verification.verification_status === "TREATMENT_MISMATCH" && (
                  <div>
                    <label className="block text-xs font-semibold text-amber-950 dark:text-amber-200 mb-1">
                      {t("treatment:altExplanationLabel")}
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={alternativeExplanation}
                      onChange={(e) => setAlternativeExplanation(e.target.value)}
                      placeholder={t("treatment:altExplanationPlaceholder")}
                      className="wc-input py-2"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  createMutation.isPending ||
                  !selectedTestId ||
                  (verification?.blocking_errors?.length ?? 0) > 0
                }
                className="wc-btn-primary px-6"
              >
                {createMutation.isPending ? t("treatment:submittingBtn") : t("treatment:submitBtn")}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="wc-card p-4 flex flex-wrap gap-3">
        <select
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="wc-select py-2 w-auto min-w-[200px]"
        >
          <option value="">{t("treatment:allHouses")}</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="wc-select py-2 w-auto"
        >
          <option value="">{t("treatment:allStatuses")}</option>
          {(
            [
              "COMPLETED",
              "COMPLETED_VERIFIED",
              "COMPLETED_WARNING",
              "REQUIRES_REVIEW",
              "IN_PROGRESS",
              "PLANNED",
              "PENDING",
              "CANCELLED",
            ] as const
          ).map((st) => (
            <option key={st} value={st}>
              {translateTreatmentStatus(st, t)}
            </option>
          ))}
        </select>
      </div>

      {/* Treatment History List */}
      {isLoading ? (
        <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
          {t("treatment:loadingRecords")}
        </div>
      ) : visibleTreatments.length === 0 ? (
        <div className="wc-card border-dashed p-12 text-center">
          <Wrench className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">
            {t("treatment:emptyRecords")}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleTreatments.map((tr) => {
            const isCompleted =
              tr.status === "COMPLETED" ||
              tr.status === "COMPLETED_VERIFIED" ||
              tr.status === "COMPLETED_WARNING";
            const auditEntries = tr.verification_findings_json?.audit_history || [];
            const evidence = tr.verification_findings_json?.post_treatment_evidence;
            return (
              <div key={tr.id} className="wc-card p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tr.treatment_code} — {translateTreatmentMethod(tr.treatment_method, t)}
                      </span>
                      <StatusPill status={tr.status} />
                      <VerificationPill status={tr.verification_status} />
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                        {t("treatment:targetBadge", { param: translateParameterName(tr.target_parameter, t) })}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {tr.house_name} ({tr.property_id}) • {t("treatment:originalTestPrefix")}{" "}
                      <Link
                        to={`/tests/${tr.original_test_id}`}
                        className="text-water-600 dark:text-water-400 hover:underline"
                      >
                        {tr.original_test_code}
                      </Link>{" "}
                      • {t("treatment:volumePrefix")}{" "}
                      {tr.water_volume_liters ?? tr.treatment_quantity_liters} {t("common:units.L")} •{" "}
                      {formatLocaleDateTime(tr.treatment_date, i18n.language)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && (
                      <select
                        value={tr.status}
                        onChange={(e) =>
                          statusUpdateMutation.mutate({ id: tr.id, newStatus: e.target.value })
                        }
                        className="wc-select py-1.5 w-auto text-xs"
                        aria-label={t("treatment:updateStatusAria")}
                      >
                        {(
                          [
                            "COMPLETED",
                            "COMPLETED_VERIFIED",
                            "COMPLETED_WARNING",
                            "REQUIRES_REVIEW",
                            "IN_PROGRESS",
                            "PLANNED",
                            "PENDING",
                            "CANCELLED",
                          ] as const
                        ).map((st) => (
                          <option key={st} value={st}>
                            {translateTreatmentStatus(st, t)}
                          </option>
                        ))}
                      </select>
                    )}
                    {tr.supporting_document_filename && (
                      <button
                        onClick={() =>
                          handleDownloadDoc(tr.id, tr.supporting_document_filename || "document")
                        }
                        className="wc-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {tr.supporting_document_filename}
                      </button>
                    )}
                    {tr.latest_comparison_id && (
                      <Link
                        to={`/comparisons/${tr.latest_comparison_id}`}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-tealcare-50 dark:bg-tealcare-900/40 text-tealcare-800 dark:text-tealcare-300 border border-tealcare-200 dark:border-tealcare-800/70"
                      >
                        {t("treatment:viewComparison", { count: tr.comparison_count })}
                      </Link>
                    )}
                    {canManage && isCompleted && (
                      <Link
                        to={`/treatments/${tr.id}/post-test`}
                        className="wc-btn-primary px-3.5 py-1.5 text-xs"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        {t("treatment:performPostTest")}
                      </Link>
                    )}
                  </div>
                </div>

                {tr.verification_summary && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-3 text-xs flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 text-slate-700 dark:text-slate-300">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        {tr.verification_status === "TREATMENT_MISMATCH" && (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                        )}
                        {t("treatment:verificationSummaryPrefix")}{" "}
                        {translateSystemText(tr.verification_summary, i18n.language)}
                      </div>
                      {tr.recommendation_snapshot_json?.recommended_method && (
                        <div>
                          <strong>{t("treatment:systemRecommendedPrefix")}</strong>{" "}
                          {translateTreatmentMethod(
                            tr.recommendation_snapshot_json.recommended_method,
                            t
                          )}{" "}
                          (
                          {translateSystemText(
                            tr.recommendation_snapshot_json.recommended_materials_display ||
                              "Not specified",
                            i18n.language
                          )}
                          )
                        </div>
                      )}
                      {tr.alternative_explanation && (
                        <div>
                          <strong>{t("treatment:altExplanationPrefix")}</strong>{" "}
                          {tr.alternative_explanation}
                        </div>
                      )}
                      {evidence && (
                        <div className="text-water-700 dark:text-water-300 font-medium">
                          {t("treatment:postEvidenceLabel", { code: evidence.post_treatment_test_code })}{" "}
                          {translateOutcome(evidence.overall_outcome, t)} —{" "}
                          {translateScreeningStatus(evidence.post_treatment_screening_result, t)}
                        </div>
                      )}
                    </div>
                    {auditEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedAuditId(expandedAuditId === tr.id ? null : tr.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-water-600 dark:text-water-400 hover:underline"
                      >
                        <History className="w-3.5 h-3.5" />
                        {expandedAuditId === tr.id
                          ? t("treatment:hideAudit")
                          : t("treatment:auditHistory", { count: auditEntries.length })}
                      </button>
                    )}
                  </div>
                )}

                {expandedAuditId === tr.id && auditEntries.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-[11px] space-y-1.5 text-slate-600 dark:text-slate-300">
                    {auditEntries.map((ev: any, idx: number) => (
                      <div key={idx} className="flex flex-wrap justify-between gap-2">
                        <span>
                          <strong>{ev.event}</strong> — {t("treatment:auditStatusPrefix")}{" "}
                          {translateTreatmentStatus(ev.status, t)} •{" "}
                          {t("treatment:auditVerificationPrefix")}{" "}
                          {translateVerificationStatus(ev.verification_status, t)}
                          {ev.warning_acknowledged ? ` • ${t("treatment:auditAck")}` : ""}
                        </span>
                        <span className="text-slate-400">
                          {ev.timestamp ? formatLocaleDateTime(ev.timestamp, i18n.language) : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {(tr.treatment_description || tr.performed_by || tr.materials_used || tr.notes) && (
                  <div className="wc-card-muted p-3 text-xs text-slate-600 dark:text-slate-300 grid sm:grid-cols-2 gap-2">
                    {tr.performed_by && (
                      <div>
                        <strong>{t("treatment:performedByCard")}</strong> {tr.performed_by}
                      </div>
                    )}
                    {(tr.material_name || tr.materials_used) && (
                      <div>
                        <strong>{t("treatment:materialQtyCard")}</strong> {tr.material_name || tr.materials_used}
                        {tr.material_quantity != null ? ` (${tr.material_quantity} ${tr.material_unit || ""})` : ""}
                      </div>
                    )}
                    {tr.treatment_description && (
                      <div className="sm:col-span-2">
                        <strong>{t("treatment:descCard")}</strong> {tr.treatment_description}
                      </div>
                    )}
                    {tr.notes && (
                      <div className="sm:col-span-2">
                        <strong>{t("treatment:notesCard")}</strong> {tr.notes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
