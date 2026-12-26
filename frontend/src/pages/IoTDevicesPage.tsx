import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Cpu, KeyRound, PlusCircle, Power, RefreshCw, SlidersHorizontal } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House, IoTDevice } from "../types";
import { formatLocaleDate, formatLocaleDateTime } from "../i18n/helpers";

export const IoTDevicesPage: React.FC = () => {
  const { t, i18n } = useTranslation(["iot", "common"]);
  const { user, hasOrgPermission } = useAuth();
  const queryClient = useQueryClient();

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const { data: devices = [], isLoading } = useQuery({
    queryKey: ["iot-devices"],
    queryFn: () => apiRequest<IoTDevice[]>("/api/iot/devices"),
  });

  const [houseId, setHouseId] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [deviceUid, setDeviceUid] = useState("");
  const [isSimulated, setIsSimulated] = useState(true);
  const [expectedIntervalMinutes, setExpectedIntervalMinutes] = useState(15);
  const [disconnectThresholdMinutes, setDisconnectThresholdMinutes] = useState(30);
  const [calibrationIntervalDays, setCalibrationIntervalDays] = useState(30);
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [editExpectedInterval, setEditExpectedInterval] = useState(15);
  const [editDisconnectThreshold, setEditDisconnectThreshold] = useState(30);
  const [editCalibrationInterval, setEditCalibrationInterval] = useState(30);
  const [provisionedKey, setProvisionedKey] = useState<{ uid: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const registerMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ device: IoTDevice; api_key: string }>("/api/iot/devices/register", {
        method: "POST",
        body: JSON.stringify({
          house_id: houseId || houses[0]?.id,
          device_name: deviceName,
          device_uid: deviceUid.trim() || undefined,
          hardware_type: "ESP32",
          is_simulated: isSimulated,
          expected_interval_minutes: expectedIntervalMinutes,
          disconnect_threshold_minutes: disconnectThresholdMinutes,
          calibration_interval_days: calibrationIntervalDays,
        }),
      }),
    onSuccess: (res) => {
      setProvisionedKey({ uid: res.device.device_uid, key: res.api_key });
      setDeviceName("");
      setDeviceUid("");
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
    },
  });

  const updateDeviceMutation = useMutation({
    mutationFn: (payload: {
      deviceId: string;
      expected_interval_minutes?: number;
      disconnect_threshold_minutes?: number;
      calibration_interval_days?: number;
      is_active?: boolean;
      mark_calibrated_now?: boolean;
    }) => {
      const { deviceId, ...body } = payload;
      return apiRequest<IoTDevice>(`/api/iot/devices/${deviceId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      setEditingDeviceId(null);
      setUpdateError(null);
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
    },
    onError: (err: Error) => {
      setUpdateError(err.message);
    },
  });

  const copyKey = async () => {
    if (!provisionedKey) return;
    await navigator.clipboard.writeText(provisionedKey.key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canManage =
    Boolean(user && (user.role === "owner" || user.role === "admin")) ||
    hasOrgPermission("manage_iot_devices");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="wc-page-title">{t("iot:devices.title")}</h1>
        <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
          {t("iot:devices.subtitle")}
        </p>
      </div>

      {/* Clear Non-Ambiguous Device Status Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:devices.statuses.ONLINE")}
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1.5">
            {devices.filter((d) => d.status === "ONLINE").length}
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:devices.statuses.PROVISIONED")}
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1.5">
            {devices.filter((d) => d.status === "PROVISIONED").length}
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:devices.statuses.DISCONNECTED")}
          </div>
          <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-400 mt-1.5">
            {devices.filter((d) => d.status === "DISCONNECTED" || d.status === "OFFLINE").length}
          </div>
        </div>
        <div className="wc-card p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t("iot:devices.summaryErrorInactive")}
          </div>
          <div className="text-2xl font-extrabold text-rose-700 dark:text-rose-400 mt-1.5">
            {devices.filter((d) => d.status === "ERROR" || d.status === "INACTIVE").length}
          </div>
        </div>
      </div>

      {provisionedKey && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 p-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-bold text-sm">
            <KeyRound className="w-4 h-4" />
            {t("iot:devices.provisionBanner", { uid: provisionedKey.uid })}
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-3 py-2 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto">
              {provisionedKey.key}
            </code>
            <button
              onClick={copyKey}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t("iot:devices.copied") : t("iot:devices.copyKey")}
            </button>
          </div>
        </div>
      )}

      {canManage && houses.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            registerMutation.mutate();
          }}
          className="wc-card p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("iot:devices.registerTitle")}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              value={houseId || houses[0]?.id || ""}
              onChange={(e) => setHouseId(e.target.value)}
              className="wc-select py-2"
            >
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.house_name} ({h.property_id})
                </option>
              ))}
            </select>
            <input
              required
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder={t("iot:devices.deviceNamePlaceholder")}
              className="wc-input py-2"
            />
            <input
              value={deviceUid}
              onChange={(e) => setDeviceUid(e.target.value)}
              placeholder={t("iot:devices.deviceUidPlaceholder")}
              className="wc-input py-2"
            />
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isSimulated}
                onChange={(e) => setIsSimulated(e.target.checked)}
              />
              {t("iot:devices.simulatorCheckbox")}
            </label>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t("iot:devices.expectedInterval")}
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={expectedIntervalMinutes}
                onChange={(e) => setExpectedIntervalMinutes(Math.max(1, Number(e.target.value) || 15))}
                className="wc-input py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t("iot:devices.disconnectThreshold")}
              </label>
              <input
                type="number"
                min={2}
                max={10080}
                value={disconnectThresholdMinutes}
                onChange={(e) => setDisconnectThresholdMinutes(Math.max(2, Number(e.target.value) || 30))}
                className="wc-input py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t("iot:devices.calibrationInterval")}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={calibrationIntervalDays}
                onChange={(e) => setCalibrationIntervalDays(Math.max(1, Number(e.target.value) || 30))}
                className="wc-input py-1.5 text-sm"
              />
            </div>
          </div>
          <button type="submit" disabled={registerMutation.isPending} className="wc-btn-primary">
            <PlusCircle className="w-4 h-4" />
            {registerMutation.isPending ? t("iot:devices.provisioning") : t("iot:devices.registerBtn")}
          </button>
        </form>
      )}

      {updateError && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {updateError}
        </div>
      )}

      <div className="wc-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("iot:devices.registeredTitle", { count: devices.length })}
          </h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400">
            {t("iot:devices.loading")}
          </div>
        ) : devices.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t("iot:devices.empty")}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {devices.map((d) => (
              <div key={d.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                        {d.device_name}
                      </span>
                      <span className="text-xs font-mono text-water-700 dark:text-water-300 bg-water-50 dark:bg-water-950/60 border border-water-200/60 dark:border-water-800/60 px-2 py-0.5 rounded">
                        {d.device_uid}
                      </span>
                      {d.is_simulated && (
                        <span className="text-[10px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 px-2 py-0.5 rounded">
                          {t("iot:devices.simulatedBadge")}
                        </span>
                      )}
                      {(d.consecutive_error_count ?? 0) > 0 && (
                        <span className="text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded">
                          {t("iot:devices.sensorErrorsBadge", { count: d.consecutive_error_count })}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {t("iot:devices.housePrefix")} {d.house_name} • {t("iot:devices.keyPrefix")}{" "}
                      <code>{d.api_key_prefix}...</code> • {t("iot:devices.lastSeenPrefix")}{" "}
                      {d.last_seen_at
                        ? formatLocaleDateTime(d.last_seen_at, i18n.language)
                        : t("iot:devices.never")}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {t("iot:devices.intervalSummary", {
                        interval: d.expected_interval_minutes ?? 15,
                        threshold: d.disconnect_threshold_minutes ?? 30,
                        days: d.calibration_interval_days ?? 30,
                      })}{" "}
                      {d.last_calibrated_at
                        ? t("iot:devices.lastCalibrated", {
                            date: formatLocaleDate(d.last_calibrated_at, i18n.language),
                          })
                        : t("iot:devices.notCalibrated")}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updateDeviceMutation.mutate({
                              deviceId: d.id,
                              is_active: d.is_active === false,
                            })
                          }
                          disabled={updateDeviceMutation.isPending}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Power className="w-3 h-3" />
                          {d.is_active === false ? t("iot:devices.activate") : t("iot:devices.deactivate")}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateDeviceMutation.mutate({
                              deviceId: d.id,
                              mark_calibrated_now: true,
                            })
                          }
                          disabled={updateDeviceMutation.isPending}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {t("iot:devices.markCalibrated")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingDeviceId === d.id) {
                              setEditingDeviceId(null);
                            } else {
                              setEditingDeviceId(d.id);
                              setEditExpectedInterval(d.expected_interval_minutes ?? 15);
                              setEditDisconnectThreshold(d.disconnect_threshold_minutes ?? 30);
                              setEditCalibrationInterval(d.calibration_interval_days ?? 30);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          {t("iot:devices.thresholds")}
                        </button>
                      </>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        d.status === "ONLINE"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : d.status === "DISCONNECTED" || d.status === "ERROR"
                            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            : d.status === "INACTIVE"
                              ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {t(`iot:devices.statuses.${d.status}`, { defaultValue: d.status })}
                    </span>
                  </div>
                </div>

                {canManage && editingDeviceId === d.id && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t("iot:devices.editExpected")}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={editExpectedInterval}
                        onChange={(e) => setEditExpectedInterval(Math.max(1, Number(e.target.value) || 15))}
                        className="wc-input py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t("iot:devices.editDisconnect")}
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={10080}
                        value={editDisconnectThreshold}
                        onChange={(e) => setEditDisconnectThreshold(Math.max(2, Number(e.target.value) || 30))}
                        className="wc-input py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t("iot:devices.editCalibration")}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={editCalibrationInterval}
                        onChange={(e) => setEditCalibrationInterval(Math.max(1, Number(e.target.value) || 30))}
                        className="wc-input py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateDeviceMutation.mutate({
                            deviceId: d.id,
                            expected_interval_minutes: editExpectedInterval,
                            disconnect_threshold_minutes: editDisconnectThreshold,
                            calibration_interval_days: editCalibrationInterval,
                          })
                        }
                        disabled={updateDeviceMutation.isPending}
                        className="wc-btn-primary py-1.5 px-3 text-xs"
                      >
                        {t("common:actions.save")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDeviceId(null)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      >
                        {t("common:actions.cancel")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
