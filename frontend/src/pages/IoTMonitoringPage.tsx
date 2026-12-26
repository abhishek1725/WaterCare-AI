import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertCircle, Cpu, Play, RefreshCw } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { IoTDevice, WaterTest } from "../types";
import { DataSourceBadge, ScreeningBadge } from "../components/StatusBadge";
import { formatLocaleDateTime, translateScreeningStatus } from "../i18n/helpers";

export const IoTMonitoringPage: React.FC = () => {
  const { t, i18n } = useTranslation(["iot", "common"]);
  const { user, hasOrgPermission } = useAuth();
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
        text: t("iot:monitoring.simSuccess", {
          code: created.test_code,
          result: translateScreeningStatus(created.overall_screening_result, t),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: ["water-tests"] });
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) =>
      setSimMessage({
        type: "err",
        text: err?.message || t("iot:monitoring.simReject"),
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
        text: t("iot:monitoring.heartbeatMsg", { count: res.newly_disconnected_count }),
      });
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
    },
  });

  const canSimulate =
    Boolean(user && (user.role === "owner" || user.role === "admin")) ||
    hasOrgPermission("manage_iot_devices") ||
    hasOrgPermission("add_manual_readings");

  const sendingCount = devices.filter((d) => d.status === "ONLINE").length;
  const latestIotTest = iotTests[0];
  const abnormalIotCount = iotTests.filter(
    (x) => x.overall_screening_result !== "Within acceptable limits"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="wc-page-title">{t("iot:monitoring.title")}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
            {t("iot:monitoring.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => checkStatusMutation.mutate()}
            className="wc-btn-secondary px-3.5 py-2 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t("iot:monitoring.checkHeartbeats")}
          </button>
          <Link to="/iot/devices" className="wc-btn-primary px-3.5 py-2 text-xs">
            <Cpu className="w-3.5 h-3.5" />
            {t("iot:monitoring.manageDevices")}
          </Link>
        </div>
      </div>

      {/* Live Monitoring Quick Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.summary.sendingDevices")}
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1.5">
            {sendingCount} <span className="text-sm font-normal text-slate-400">/ {devices.length}</span>
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.summary.latestValues")}
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-2">
            {latestIotTest
              ? `pH ${latestIotTest.ph} • ${latestIotTest.turbidity_ntu} NTU • ${latestIotTest.tds_ppm} ppm`
              : t("common:states.na")}
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.summary.abnormalReadings")}
          </div>
          <div
            className={`text-2xl font-extrabold mt-1.5 ${
              abnormalIotCount > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {abnormalIotCount}
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.summary.lastReceived")}
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-2">
            {latestIotTest
              ? formatLocaleDateTime(latestIotTest.tested_at, i18n.language)
              : t("iot:devices.never")}
          </div>
        </div>
      </div>

      {canSimulate && (
        <div className="wc-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t("iot:monitoring.simulatorTitle")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("iot:monitoring.simulatorDesc")}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
              {t("iot:monitoring.simulatorBadge")}
            </span>
          </div>

          {devices.length === 0 ? (
            <div className="wc-card-muted border-dashed p-4 text-sm text-slate-600 dark:text-slate-300">
              {t("iot:monitoring.noDevicesPre")}{" "}
              <Link
                to="/iot/devices"
                className="font-semibold text-water-600 dark:text-water-400 hover:underline"
              >
                {t("iot:monitoring.noDevicesLink")}
              </Link>{" "}
              {t("iot:monitoring.noDevicesPost")}
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {t("iot:monitoring.targetDevice")}
                </label>
                <select
                  value={selectedDeviceId || devices[0]?.id || ""}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="wc-select py-2"
                >
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.device_name} ({d.device_uid}) — {d.house_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {t("iot:monitoring.scenarioLabel")}
                </label>
                <select
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value as any)}
                  className="wc-select py-2 w-auto"
                >
                  <option value="random">{t("iot:monitoring.scenarios.random")}</option>
                  <option value="normal">{t("iot:monitoring.scenarios.normal")}</option>
                  <option value="attention">{t("iot:monitoring.scenarios.attention")}</option>
                  <option value="outside">{t("iot:monitoring.scenarios.outside")}</option>
                  <option value="invalid">{t("iot:monitoring.scenarios.invalid")}</option>
                </select>
              </div>
              <button
                onClick={() => simulateMutation.mutate()}
                disabled={simulateMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60 transition-colors"
              >
                <Play className="w-4 h-4" />
                {simulateMutation.isPending ? t("iot:monitoring.sending") : t("iot:monitoring.sendSimulated")}
              </button>
            </div>
          )}

          {simMessage && (
            <div
              className={`rounded-xl p-3 text-sm flex items-center gap-2 border ${
                simMessage.type === "ok"
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200"
                  : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300"
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{simMessage.text}</span>
            </div>
          )}
        </div>
      )}

      {/* IoT Telemetry Feed */}
      <div className="wc-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Activity className="w-4 h-4 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("iot:monitoring.feedTitle", { count: iotTests.length })}
          </h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.loadingFeed")}
          </div>
        ) : iotTests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t("iot:monitoring.emptyFeed")}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {iotTests.map((tItem) => (
              <Link
                key={tItem.id}
                to={`/tests/${tItem.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tItem.house_name}
                    </span>
                    <DataSourceBadge sourceType={tItem.data_source_type} isSample={tItem.is_sample_data} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {tItem.test_code} • pH {tItem.ph} • {tItem.turbidity_ntu} NTU • {tItem.tds_ppm} ppm •{" "}
                    {formatLocaleDateTime(tItem.tested_at, i18n.language)}
                  </div>
                </div>
                <ScreeningBadge status={tItem.overall_screening_result} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
