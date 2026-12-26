import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FlaskConical } from "lucide-react";
import { apiRequest } from "../services/api";
import type { House, HouseDetail, WaterTest } from "../types";
import { LimitationBanner } from "../components/LimitationBanner";
import { translateWaterSource } from "../i18n/helpers";

export const WaterTestingPage: React.FC = () => {
  const { t } = useTranslation(["waterQuality", "common"]);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: houses = [], isLoading: housesLoading } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const now = new Date();
  const [houseId, setHouseId] = useState(searchParams.get("houseId") || "");
  const [waterSourceId, setWaterSourceId] = useState("");
  const [sampleQty, setSampleQty] = useState("1");
  const [treatmentQty, setTreatmentQty] = useState("20");
  const [ph, setPh] = useState("7.2");
  const [turbidity, setTurbidity] = useState("2.0");
  const [tds, setTds] = useState("350");
  const [testDate, setTestDate] = useState(now.toISOString().slice(0, 10));
  const [testTime, setTestTime] = useState(now.toTimeString().slice(0, 5));
  const [testingMethod, setTestingMethod] = useState<"MANUAL" | "IOT">("MANUAL");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!houseId && houses.length > 0) {
      setHouseId(houses[0].id);
    }
  }, [houses, houseId]);

  const { data: selectedHouseDetail } = useQuery({
    queryKey: ["house", houseId],
    queryFn: () => apiRequest<HouseDetail>(`/api/houses/${houseId}`),
    enabled: Boolean(houseId),
  });

  useEffect(() => {
    if (selectedHouseDetail?.water_sources?.length) {
      const primary =
        selectedHouseDetail.water_sources.find((s) => s.is_primary) ||
        selectedHouseDetail.water_sources[0];
      setWaterSourceId(primary.id);
    } else {
      setWaterSourceId("");
    }
  }, [selectedHouseDetail]);

  const submitMutation = useMutation({
    mutationFn: (payload: Record<string, any>) =>
      apiRequest<WaterTest>("/api/water-tests", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["water-tests"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate(`/tests/${created.id}`);
    },
    onError: (err: any) => setError(err?.message || t("waterQuality:testing.errors.saveFailed")),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!houseId) {
      setError(t("waterQuality:testing.errors.noHouse"));
      return;
    }

    const numSample = Number(sampleQty);
    const numTreatment = Number(treatmentQty);
    const numPh = Number(ph);
    const numTurb = Number(turbidity);
    const numTds = Number(tds);

    if (
      !Number.isFinite(numSample) ||
      !Number.isFinite(numTreatment) ||
      !Number.isFinite(numPh) ||
      !Number.isFinite(numTurb) ||
      !Number.isFinite(numTds)
    ) {
      setError(t("waterQuality:testing.errors.invalidNumbers"));
      return;
    }
    if (numSample <= 0 || numTreatment <= 0) {
      setError(t("waterQuality:testing.errors.positiveQty"));
      return;
    }
    if (numPh < 0 || numPh > 14) {
      setError(t("waterQuality:testing.errors.phRange"));
      return;
    }
    if (numTurb < 0) {
      setError(t("waterQuality:testing.errors.negativeTurbidity"));
      return;
    }
    if (numTds < 0) {
      setError(t("waterQuality:testing.errors.negativeTds"));
      return;
    }

    const combinedIso = new Date(`${testDate}T${testTime}:00`).toISOString();

    submitMutation.mutate({
      house_id: houseId,
      water_source_id: waterSourceId || null,
      sample_quantity_liters: numSample,
      treatment_quantity_liters: numTreatment,
      ph: numPh,
      turbidity_ntu: numTurb,
      tds_ppm: numTds,
      testing_method: testingMethod,
      tested_at: combinedIso,
      notes,
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="wc-page-title">{t("waterQuality:testing.title")}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
            {t("waterQuality:testing.subtitle")}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 self-start">
          <FlaskConical className="w-3.5 h-3.5" />
          {t("waterQuality:testing.startBadge")}
        </span>
      </div>

      {housesLoading ? (
        <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
          {t("waterQuality:testing.loadingHouses")}
        </div>
      ) : houses.length === 0 ? (
        <div className="wc-card p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t("waterQuality:testing.noHouses")}
          </p>
          <button onClick={() => navigate("/houses/new")} className="wc-btn-primary mt-4">
            {t("waterQuality:testing.registerHouseBtn")}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="wc-card p-6 sm:p-8 shadow-elevated space-y-6">
          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Property & Water Source */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 dark:text-water-400 mb-3">
              {t("waterQuality:testing.section1")}
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="wc-label">{t("waterQuality:testing.registeredHouse")}</label>
                <select
                  required
                  value={houseId}
                  onChange={(e) => setHouseId(e.target.value)}
                  className="wc-select"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.house_name} ({h.property_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.waterSource")}</label>
                <select
                  value={waterSourceId}
                  onChange={(e) => setWaterSourceId(e.target.value)}
                  className="wc-select"
                >
                  {(selectedHouseDetail?.water_sources || []).map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.source_name} ({translateWaterSource(src.source_type, t)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quantities */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 dark:text-water-400 mb-1">
              {t("waterQuality:testing.section2")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              {t("waterQuality:testing.section2Note")}
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="wc-label">{t("waterQuality:testing.sampleQty")}</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={sampleQty}
                  onChange={(e) => setSampleQty(e.target.value)}
                  className="wc-input"
                />
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.treatmentQty")}</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={treatmentQty}
                  onChange={(e) => setTreatmentQty(e.target.value)}
                  className="wc-input"
                />
              </div>
            </div>
          </div>

          {/* Water Parameters */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 dark:text-water-400 mb-3">
              {t("waterQuality:testing.section3")}
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="wc-label">{t("waterQuality:testing.phLabel")}</label>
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
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 block">
                  {t("waterQuality:testing.phHint")}
                </span>
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.turbidityLabel")}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={turbidity}
                  onChange={(e) => setTurbidity(e.target.value)}
                  className="wc-input"
                />
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 block">
                  {t("waterQuality:testing.turbidityHint")}
                </span>
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.tdsLabel")}</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={tds}
                  onChange={(e) => setTds(e.target.value)}
                  className="wc-input"
                />
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 block">
                  {t("waterQuality:testing.tdsHint")}
                </span>
              </div>
            </div>
          </div>

          {/* Testing Metadata */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 dark:text-water-400 mb-3">
              {t("waterQuality:testing.section4")}
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="wc-label">{t("waterQuality:testing.testDate")}</label>
                <input
                  type="date"
                  required
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                  className="wc-input"
                />
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.testTime")}</label>
                <input
                  type="time"
                  required
                  value={testTime}
                  onChange={(e) => setTestTime(e.target.value)}
                  className="wc-input"
                />
              </div>
              <div>
                <label className="wc-label">{t("waterQuality:testing.testingMethod")}</label>
                <select
                  value={testingMethod}
                  onChange={(e) => setTestingMethod(e.target.value as "MANUAL" | "IOT")}
                  className="wc-select"
                >
                  <option value="MANUAL">{t("waterQuality:testing.methodManual")}</option>
                  <option value="IOT">{t("waterQuality:testing.methodIot")}</option>
                </select>
              </div>
            </div>
            <div className="mt-4">
              <label className="wc-label">{t("waterQuality:testing.notesLabel")}</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("waterQuality:testing.notesPlaceholder")}
                className="wc-input py-2"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button type="submit" disabled={submitMutation.isPending} className="wc-btn-primary px-6 py-3">
              <FlaskConical className="w-4 h-4" />
              {submitMutation.isPending ? t("waterQuality:testing.submitting") : t("waterQuality:testing.submit")}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      <LimitationBanner />
    </div>
  );
};
