import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertCircle, Cpu, Play, RefreshCw } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { IoTDevice, WaterTest } from "../types";
import { DataSourceBadge, ScreeningBadge } from "../components/StatusBadge";

export const IoTMonitoringPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [scenario, setScenario] = useState<"random" | "normal" | "attention" | "outside" | "invalid">("random");
  const [simMessage, setSimMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: devices = [] } = useQuery({
    queryKey: ["iot-devices"],
    queryFn: () => apiRequest<IoTDevice[]>("/api/iot/devices"),
  });

  const { data: iotTests = [], isLoading } = useQuery({
    queryKey: ["water-tests", "iot"],
    queryFn: () => apiRequest<WaterTest[]>("/api/water-tests?testing_method=IOT"),
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      apiRequest<WaterTest>("/api/iot/simulate", {
        method: "POST",
        body: JSON.stringify({
          device_id: selectedDeviceId || devices[0]?.id,
          scenario,
          treatment_quantity_liters: 20,
        }),
      }),
    onSuccess: (created) => {
      setSimMessage({
        type: "ok",
        text: `SIMULATED telemetry ingested (${created.test_code}): ${created.overall_screening_result}`,
      });
      void queryClient.invalidateQueries({ queryKey: ["water-tests"] });
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) =>
      setSimMessage({
        type: "err",
        text: err?.message || "Simulated sensor frame was rejected.",
      }),
  });

  const checkStatusMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ newly_disconnected_count: number }>("/api/iot/devices/check-status", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setSimMessage({
        type: "ok",
        text: `Device heartbeat check completed. Newly disconnected: ${res.newly_disconnected_count}`,
      });
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
    },
  });

  const canSimulate = user && (user.role === "owner" || user.role === "admin");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">IoT Telemetry & Sensor Simulation</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor ESP32 water nodes or trigger clearly marked SIMULATED readings prior to hardware
            purchase
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => checkStatusMutation.mutate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Heartbeats
          </button>
          <Link
            to="/iot/devices"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
          >
            <Cpu className="w-3.5 h-3.5" />
            Manage Devices
          </Link>
        </div>
      </div>

      {canSimulate && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pre-Hardware Sensor Simulator (Marked SIMULATED)
              </h2>
              <p className="text-xs text-slate-500">
                Tests the live ingestion pipeline, BIS rule screening, invalid frame rejection, and
                notifications without physical ESP32 hardware.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
              SIMULATOR MODE
            </span>
          </div>

          {devices.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 text-sm text-slate-600">
              No IoT devices registered yet.{" "}
              <Link to="/iot/devices" className="font-semibold text-water-600 hover:underline">
                Provision a virtual or hardware ESP32 device
              </Link>{" "}
              to start simulating telemetry.
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium text-slate-500 mb-1">Target Device</label>
                <select
                  value={selectedDeviceId || devices[0]?.id || ""}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.device_name} ({d.device_uid}) — {d.house_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Scenario</label>
                <select
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="random">Random Realistic Packet</option>
                  <option value="normal">Within Acceptable Limits</option>
                  <option value="attention">Requires Attention</option>
                  <option value="outside">Outside Reference Limits</option>
                  <option value="invalid">Invalid Sensor Packet (Test Rejection)</option>
                </select>
              </div>
              <button
                onClick={() => simulateMutation.mutate()}
                disabled={simulateMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                {simulateMutation.isPending ? "Sending..." : "Send Simulated Reading"}
              </button>
            </div>
          )}

          {simMessage && (
            <div
              className={`rounded-xl p-3 text-sm flex items-center gap-2 border ${
                simMessage.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{simMessage.text}</span>
            </div>
          )}
        </div>
      )}

      {/* IoT Telemetry Feed */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <Activity className="w-4 h-4 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">
            IoT Telemetry Readings ({iotTests.length})
          </h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500">Loading telemetry...</div>
        ) : iotTests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No IoT telemetry readings recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {iotTests.map((t) => (
              <Link
                key={t.id}
                to={`/tests/${t.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{t.house_name}</span>
                    <DataSourceBadge sourceType={t.data_source_type} isSample={t.is_sample_data} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {t.test_code} • pH {t.ph} • {t.turbidity_ntu} NTU • {t.tds_ppm} ppm •{" "}
                    {new Date(t.tested_at).toLocaleString()}
                  </div>
                </div>
                <ScreeningBadge status={t.overall_screening_result} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
