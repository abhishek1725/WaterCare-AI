import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FlaskConical } from "lucide-react";
import { apiRequest } from "../services/api";
import type { House, HouseDetail, WaterTest } from "../types";
import { LimitationBanner } from "../components/LimitationBanner";

export const WaterTestingPage: React.FC = () => {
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
    onError: (err: any) => setError(err?.message || "Failed to save water test."),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!houseId) {
      setError("Please select a registered house.");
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
      setError("All parameter and quantity inputs must be valid numeric values.");
      return;
    }
    if (numSample <= 0 || numTreatment <= 0) {
      setError("Sample quantity and treatment quantity must be greater than zero.");
      return;
    }
    if (numPh < 0 || numPh > 14) {
      setError("pH must be within the instrument supported range (0.0 to 14.0).");
      return;
    }
    if (numTurb < 0) {
      setError("Turbidity cannot be negative.");
      return;
    }
    if (numTds < 0) {
      setError("TDS cannot be negative.");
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
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Water Quality Testing & Screening</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Record measured pH, turbidity, and TDS readings alongside sample and treatment quantities
        </p>
      </div>

      {housesLoading ? (
        <div className="p-8 text-center text-slate-500">Loading registered properties...</div>
      ) : houses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
          <p className="text-sm text-slate-600">
            Register at least one house before conducting a water-quality test.
          </p>
          <button
            onClick={() => navigate("/houses/new")}
            className="mt-4 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient"
          >
            Register a House
          </button>
        </div>
      ) : (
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

          {/* Property & Water Source */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 mb-3">
              1. Property & Water Source
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Registered House *
                </label>
                <select
                  required
                  value={houseId}
                  onChange={(e) => setHouseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.house_name} ({h.property_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Water Source *
                </label>
                <select
                  value={waterSourceId}
                  onChange={(e) => setWaterSourceId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {(selectedHouseDetail?.water_sources || []).map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.source_name} ({src.source_type})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quantities */}
          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 mb-1">
              2. Sample & Treatment Quantities
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Quantities support treatment recommendations and reporting only; they are never passed
              into the Random Forest ML feature vector.
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Sample Quantity (Litres) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={sampleQty}
                  onChange={(e) => setSampleQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Treatment Quantity (Litres) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={treatmentQty}
                  onChange={(e) => setTreatmentQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Water Parameters */}
          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 mb-3">
              3. Measured Water Parameters
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  pH (0.0 – 14.0) *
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
                <span className="text-[11px] text-slate-400">BIS Acceptable: 6.5 – 8.5</span>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Turbidity (NTU) *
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
                <span className="text-[11px] text-slate-400">BIS: ≤ 1 Acc / ≤ 5 Perm</span>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  TDS (ppm / mg/L) *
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
                <span className="text-[11px] text-slate-400">BIS: ≤ 500 Acc / ≤ 2,000 Perm</span>
              </div>
            </div>
          </div>

          {/* Testing Metadata */}
          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-sm font-bold uppercase tracking-wider text-water-700 mb-3">
              4. Testing Details
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Testing Date *</label>
                <input
                  type="date"
                  required
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Testing Time *</label>
                <input
                  type="time"
                  required
                  value={testTime}
                  onChange={(e) => setTestTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Testing Method *
                </label>
                <select
                  value={testingMethod}
                  onChange={(e) => setTestingMethod(e.target.value as "MANUAL" | "IOT")}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="MANUAL">Manual Instrument Reading</option>
                  <option value="IOT">IoT Reference Entry</option>
                </select>
              </div>
            </div>
            <div className="mt-4">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Observations / Notes (optional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any visual color, odor, or weather conditions..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={submitMutation.isPending}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <FlaskConical className="w-4 h-4" />
              {submitMutation.isPending ? "Running BIS Screening..." : "Save Reading & Analyze"}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      <LimitationBanner />
    </div>
  );
};
