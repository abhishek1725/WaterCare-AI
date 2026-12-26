import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CheckCircle2, Cpu, FlaskConical } from "lucide-react";
import { apiRequest } from "../services/api";
import type { IoTDevice, TreatmentComparison, TreatmentRecord, WaterTest } from "../types";
import { LimitationBanner } from "../components/LimitationBanner";
import { ScreeningBadge } from "../components/StatusBadge";
import {
  formatLocaleDateTime,
  translateTreatmentMethod,
  translateTreatmentStatus,
} from "../i18n/helpers";

export const PostTreatmentTestPage: React.FC = () => {
  const { t, i18n } = useTranslation(["treatment", "common"]);
  const { treatmentId } = useParams<{ treatmentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: treatment, isLoading } = useQuery({
    queryKey: ["treatment", treatmentId],
    queryFn: () => apiRequest<TreatmentRecord>(`/api/treatments/${treatmentId}`),
    enabled: Boolean(treatmentId),
  });

  const { data: origTest } = useQuery({
    queryKey: ["water-test", treatment?.original_test_id],
    queryFn: () => apiRequest<WaterTest>(`/api/water-tests/${treatment?.original_test_id}`),
    enabled: Boolean(treatment?.original_test_id),
  });

  const { data: devices = [] } = useQuery({
    queryKey: ["iot-devices", treatment?.house_id],
    queryFn: () => apiRequest<IoTDevice[]>(`/api/iot/devices?house_id=${treatment?.house_id}`),
    enabled: Boolean(treatment?.house_id),
  });

  const now = new Date();
  const [readingMode, setReadingMode] = useState<"MANUAL" | "IOT">("MANUAL");
  const [ph, setPh] = useState("7.2");
  const [turbidity, setTurbidity] = useState("0.8");
  const [tds, setTds] = useState("240");
  const [sampleQty, setSampleQty] = useState("1");
  const [treatmentQty, setTreatmentQty] = useState("20");
  const [testDate, setTestDate] = useState(now.toISOString().slice(0, 10));
  const [testTime, setTestTime] = useState(now.toTimeString().slice(0, 5));
  const [iotDeviceId, setIotDeviceId] = useState("");
  const [simulateIot, setSimulateIot] = useState(true);
  const [iotScenario, setIotScenario] = useState<"normal" | "attention" | "outside" | "random">("normal");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (treatment) {
      setTreatmentQty(String(treatment.treatment_quantity_liters));
    }
  }, [treatment]);

  useEffect(() => {
    if (!iotDeviceId && devices.length > 0) {
      setIotDeviceId(devices[0].id);
    }
  }, [devices, iotDeviceId]);

  const submitMutation = useMutation({
    mutationFn: (payload: Record<string, any>) =>
      apiRequest<TreatmentComparison>(`/api/treatments/${treatmentId}/post-test`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (comp) => {
      void queryClient.invalidateQueries({ queryKey: ["water-tests"] });
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["comparisons"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate(`/comparisons/${comp.id}`);
    },
    onError: (err: any) => setError(err?.message || t("treatment:postTest.errors.saveFailed")),
  });

  if (isLoading || !treatment) {
    return (
      <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
        {t("treatment:postTest.loading")}
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const combinedIso = new Date(`${testDate}T${testTime}:00`).toISOString();

    if (readingMode === "IOT") {
      if (!iotDeviceId) {
        setError(t("treatment:postTest.errors.noDevice"));
        return;
      }
      submitMutation.mutate({
        reading_mode: "IOT",
        iot_device_id: iotDeviceId,
        simulate_iot: simulateIot,
        iot_scenario: iotScenario,
        sample_quantity_liters: Number(sampleQty) || 1.0,
        treatment_quantity_liters: Number(treatmentQty) || treatment.treatment_quantity_liters,
        tested_at: combinedIso,
        ph: simulateIot ? null : Number(ph),
        turbidity_ntu: simulateIot ? null : Number(turbidity),
        tds_ppm: simulateIot ? null : Number(tds),
        notes,
      });
      return;
    }

    const numPh = Number(ph);
    const numTurb = Number(turbidity);
    const numTds = Number(tds);
    const numSample = Number(sampleQty);
    const numTrt = Number(treatmentQty);

    if (
      !Number.isFinite(numPh) ||
      !Number.isFinite(numTurb) ||
      !Number.isFinite(numTds) ||
      !Number.isFinite(numSample) ||
      !Number.isFinite(numTrt)
    ) {
      setError(t("treatment:postTest.errors.invalidNumbers"));
      return;
    }
    if (numSample <= 0 || numTrt <= 0) {
      setError(t("treatment:postTest.errors.positiveQty"));
      return;
    }
    if (numPh < 0 || numPh > 14) {
      setError(t("treatment:postTest.errors.phRange"));
      return;
    }
    if (numTurb < 0 || numTds < 0) {
      setError(t("treatment:postTest.errors.negativeTurbTds"));
      return;
    }

    submitMutation.mutate({
      reading_mode: "MANUAL",
      ph: numPh,
      turbidity_ntu: numTurb,
      tds_ppm: numTds,
      sample_quantity_liters: numSample,
      treatment_quantity_liters: numTrt,
      tested_at: combinedIso,
      notes,
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Link
        to={`/tests/${treatment.original_test_id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t("treatment:postTest.backToOriginal")}
      </Link>

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t("treatment:postTest.title")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t("treatment:postTest.subtitle")}
        </p>
      </div>

      {/* Linked Original Test & Treatment Card */}
      <div className="wc-card p-5 grid sm:grid-cols-2 gap-4">
        <div className="wc-card-muted p-4 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("treatment:postTest.origRefTitle")}
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {treatment.house_name} ({treatment.property_id})
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {t("treatment:postTest.testPrefix")} <strong>{treatment.original_test_code}</strong>
          </div>
          {origTest && (
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <span>
                pH {origTest.ph} • {origTest.turbidity_ntu} NTU • {origTest.tds_ppm} ppm
              </span>
              <ScreeningBadge status={origTest.overall_screening_result} />
            </div>
          )}
        </div>

        <div className="rounded-xl bg-water-50/70 dark:bg-water-950/40 border border-water-200 dark:border-water-800/70 p-4 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-water-700 dark:text-water-400">
            {t("treatment:postTest.completedTrtTitle")}
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {treatment.treatment_code} — {translateTreatmentMethod(treatment.treatment_method, t)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {t("treatment:postTest.volumeTreatedPrefix")}{" "}
            <strong>
              {treatment.treatment_quantity_liters} {t("common:units.L")}
            </strong>{" "}
            • {t("treatment:postTest.statusPrefix")}{" "}
            <strong>{translateTreatmentStatus(treatment.status, t)}</strong>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t("treatment:postTest.datePrefix")} {formatLocaleDateTime(treatment.treatment_date, i18n.language)}
          </div>
        </div>
      </div>

      {/* Post-Treatment Entry Form */}
      <form onSubmit={handleSubmit} className="wc-card p-6 sm:p-8 shadow-elevated space-y-6">
        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Reading Source Toggle */}
        <div>
          <label className="wc-label mb-2">{t("treatment:postTest.sourceLabel")}</label>
          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setReadingMode("MANUAL")}
              className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                readingMode === "MANUAL"
                  ? "border-water-500 bg-water-50 dark:bg-water-950/60 text-water-900 dark:text-water-100"
                  : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              <FlaskConical className="w-5 h-5 text-water-600 dark:text-water-400 shrink-0" />
              <div>
                <div className="text-sm font-bold">{t("treatment:postTest.manualTitle")}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("treatment:postTest.manualDesc")}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setReadingMode("IOT")}
              className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                readingMode === "IOT"
                  ? "border-purple-500 bg-purple-50 dark:bg-purple-950/50 text-purple-900 dark:text-purple-100"
                  : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              <Cpu className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0" />
              <div>
                <div className="text-sm font-bold">{t("treatment:postTest.iotTitle")}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("treatment:postTest.iotDesc")}
                </div>
              </div>
            </button>
          </div>
        </div>

        {readingMode === "IOT" && (
          <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/35 border border-purple-200 dark:border-purple-800/70 p-4 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t("treatment:postTest.iotDeviceLabel")}
                </label>
                <select
                  value={iotDeviceId}
                  onChange={(e) => setIotDeviceId(e.target.value)}
                  className="wc-select py-2"
                >
                  {devices.length === 0 ? (
                    <option value="">{t("treatment:postTest.noDevicesOption")}</option>
                  ) : (
                    devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.device_name} ({d.device_uid})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t("treatment:postTest.simScenarioLabel")}
                </label>
                <select
                  value={iotScenario}
                  onChange={(e) => setIotScenario(e.target.value as any)}
                  disabled={!simulateIot}
                  className="wc-select py-2"
                >
                  <option value="normal">{t("treatment:postTest.simNormal")}</option>
                  <option value="attention">{t("treatment:postTest.simAttention")}</option>
                  <option value="outside">{t("treatment:postTest.simOutside")}</option>
                  <option value="random">{t("treatment:postTest.simRandom")}</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-purple-900 dark:text-purple-200">
              <input
                type="checkbox"
                checked={simulateIot}
                onChange={(e) => setSimulateIot(e.target.checked)}
              />
              {t("treatment:postTest.useSimCheckbox")}
            </label>
          </div>
        )}

        {(readingMode === "MANUAL" || !simulateIot) && (
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="wc-label">{t("treatment:postTest.postPh")}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="14"
                required
                value={ph}
                onChange={(e) => setPh(e.target.value)}
                className="wc-input"
              />
            </div>
            <div>
              <label className="wc-label">{t("treatment:postTest.postTurb")}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={turbidity}
                onChange={(e) => setTurbidity(e.target.value)}
                className="wc-input"
              />
            </div>
            <div>
              <label className="wc-label">{t("treatment:postTest.postTds")}</label>
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={tds}
                onChange={(e) => setTds(e.target.value)}
                className="wc-input"
              />
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t("treatment:postTest.sampleQty")}
            </label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={sampleQty}
              onChange={(e) => setSampleQty(e.target.value)}
              className="wc-input py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t("treatment:postTest.treatedQty")}
            </label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={treatmentQty}
              onChange={(e) => setTreatmentQty(e.target.value)}
              className="wc-input py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t("treatment:postTest.testDate")}
            </label>
            <input
              type="date"
              required
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="wc-input py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t("treatment:postTest.testTime")}
            </label>
            <input
              type="time"
              required
              value={testTime}
              onChange={(e) => setTestTime(e.target.value)}
              className="wc-input py-2"
            />
          </div>
        </div>

        <div>
          <label className="wc-label">{t("treatment:postTest.notesLabel")}</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("treatment:postTest.notesPlaceholder")}
            className="wc-input py-2"
          />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={submitMutation.isPending} className="wc-btn-primary px-6 py-3">
            <CheckCircle2 className="w-4 h-4" />
            {submitMutation.isPending ? t("treatment:postTest.submitting") : t("treatment:postTest.submit")}
          </button>
        </div>
      </form>

      <LimitationBanner />
    </div>
  );
};
