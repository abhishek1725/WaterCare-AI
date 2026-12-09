import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CheckCircle2, Cpu, FlaskConical } from "lucide-react";
import { apiRequest } from "../services/api";
import type { IoTDevice, TreatmentComparison, TreatmentRecord, WaterTest } from "../types";
import { LimitationBanner } from "../components/LimitationBanner";
import { ScreeningBadge } from "../components/StatusBadge";

export const PostTreatmentTestPage: React.FC = () => {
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
    onError: (err: any) => setError(err?.message || "Failed to record post-treatment water test."),
  });

  if (isLoading || !treatment) {
    return <div className="p-8 text-center text-slate-500">Loading treatment context...</div>;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const combinedIso = new Date(`${testDate}T${testTime}:00`).toISOString();

    if (readingMode === "IOT") {
      if (!iotDeviceId) {
        setError("Please register or select an IoT device for this property first.");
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
      setError("All numeric inputs must be valid numbers.");
      return;
    }
    if (numSample <= 0 || numTrt <= 0) {
      setError("Sample and treatment quantities must be greater than zero.");
      return;
    }
    if (numPh < 0 || numPh > 14) {
      setError("pH must be between 0.0 and 14.0.");
      return;
    }
    if (numTurb < 0 || numTds < 0) {
      setError("Turbidity and TDS cannot be negative.");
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Original Test
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-slate-900">Perform Post-Treatment Water Test</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Linked automatically to original test and treatment record to produce a combined
          Before-and-After Analysis
        </p>
      </div>

      {/* Linked Original Test & Treatment Card */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 grid sm:grid-cols-2 gap-4">
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Original Test Reference
          </div>
          <div className="text-sm font-bold text-slate-900">
            {treatment.house_name} ({treatment.property_id})
          </div>
          <div className="text-xs text-slate-600">
            Test: <strong>{treatment.original_test_code}</strong>
          </div>
          {origTest && (
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
              <span>
                pH {origTest.ph} • {origTest.turbidity_ntu} NTU • {origTest.tds_ppm} ppm
              </span>
              <ScreeningBadge status={origTest.overall_screening_result} />
            </div>
          )}
        </div>

        <div className="rounded-xl bg-water-50/70 border border-water-200 p-4 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-water-700">
            Completed Treatment Record
          </div>
          <div className="text-sm font-bold text-slate-900">
            {treatment.treatment_code} — {treatment.treatment_method}
          </div>
          <div className="text-xs text-slate-600">
            Volume Treated: <strong>{treatment.treatment_quantity_liters} L</strong> • Status:{" "}
            <strong>{treatment.status}</strong>
          </div>
          <div className="text-xs text-slate-500">
            Date: {new Date(treatment.treatment_date).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Post-Treatment Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6"
      >
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-sm text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Reading Source Toggle */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            Post-Treatment Reading Source
          </label>
          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setReadingMode("MANUAL")}
              className={`p-3.5 rounded-xl border text-left flex items-center gap-3 ${
                readingMode === "MANUAL"
                  ? "border-water-500 bg-water-50 text-water-900"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <FlaskConical className="w-5 h-5 text-water-600" />
              <div>
                <div className="text-sm font-bold">Manual Reading Entry</div>
                <div className="text-xs text-slate-500">Enter post-treatment readings directly</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setReadingMode("IOT")}
              className={`p-3.5 rounded-xl border text-left flex items-center gap-3 ${
                readingMode === "IOT"
                  ? "border-purple-500 bg-purple-50 text-purple-900"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Cpu className="w-5 h-5 text-purple-600" />
              <div>
                <div className="text-sm font-bold">IoT Sensor Collection</div>
                <div className="text-xs text-slate-500">
                  Collect from ESP32 or pre-hardware simulator
                </div>
              </div>
            </button>
          </div>
        </div>

        {readingMode === "IOT" && (
          <div className="rounded-xl bg-purple-50/70 border border-purple-200 p-4 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Property IoT Device
                </label>
                <select
                  value={iotDeviceId}
                  onChange={(e) => setIotDeviceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {devices.length === 0 ? (
                    <option value="">No IoT device registered for this house</option>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Simulation Scenario (pre-hardware)
                </label>
                <select
                  value={iotScenario}
                  onChange={(e) => setIotScenario(e.target.value as any)}
                  disabled={!simulateIot}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="normal">Improved / Acceptable Range</option>
                  <option value="attention">Requires Attention</option>
                  <option value="outside">Outside Reference Limits</option>
                  <option value="random">Random Realistic Reading</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-purple-900">
              <input
                type="checkbox"
                checked={simulateIot}
                onChange={(e) => setSimulateIot(e.target.checked)}
              />
              Use pre-hardware simulator telemetry (clearly marked SIMULATED)
            </label>
          </div>
        )}

        {(readingMode === "MANUAL" || !simulateIot) && (
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Post-Treatment pH (0–14) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="14"
                required
                value={ph}
                onChange={(e) => setPh(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Post-Treatment Turbidity (NTU) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={turbidity}
                onChange={(e) => setTurbidity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Post-Treatment TDS (ppm) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={tds}
                onChange={(e) => setTds(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sample Qty (L)</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={sampleQty}
              onChange={(e) => setSampleQty(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Treated Qty (L)</label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={treatmentQty}
              onChange={(e) => setTreatmentQty(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Test Date</label>
            <input
              type="date"
              required
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Test Time</label>
            <input
              type="time"
              required
              value={testTime}
              onChange={(e) => setTestTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Post-Treatment Observations (optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Visual clarity, odor, filter run notes..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitMutation.isPending}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitMutation.isPending
              ? "Running Combined Comparison..."
              : "Save Post-Treatment Test & Compare"}
          </button>
        </div>
      </form>

      <LimitationBanner />
    </div>
  );
};
