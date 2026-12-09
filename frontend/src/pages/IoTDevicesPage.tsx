import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Cpu, KeyRound, PlusCircle } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House, IoTDevice } from "../types";

export const IoTDevicesPage: React.FC = () => {
  const { user } = useAuth();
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
  const [provisionedKey, setProvisionedKey] = useState<{ uid: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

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
        }),
      }),
    onSuccess: (res) => {
      setProvisionedKey({ uid: res.device.device_uid, key: res.api_key });
      setDeviceName("");
      setDeviceUid("");
      void queryClient.invalidateQueries({ queryKey: ["iot-devices"] });
    },
  });

  const copyKey = async () => {
    if (!provisionedKey) return;
    await navigator.clipboard.writeText(provisionedKey.key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canManage = user && (user.role === "owner" || user.role === "admin");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">IoT Device Management</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Provision ESP32 sensor nodes, issue X-Device-API-Key credentials, and monitor online status
        </p>
      </div>

      {provisionedKey && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
            <KeyRound className="w-4 h-4" />
            Device Provisioned: {provisionedKey.uid} (Save this API key now — shown once!)
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white border border-emerald-200 px-3 py-2 rounded-xl text-xs font-mono text-slate-800">
              {provisionedKey.key}
            </code>
            <button
              onClick={copyKey}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy Key"}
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
          className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Register ESP32 / Simulator Node</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              value={houseId || houses[0]?.id || ""}
              onChange={(e) => setHouseId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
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
              placeholder="Device Name (e.g., Sump ESP32)"
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              value={deviceUid}
              onChange={(e) => setDeviceUid(e.target.value)}
              placeholder="UID (optional auto-generated)"
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isSimulated}
                onChange={(e) => setIsSimulated(e.target.checked)}
              />
              Pre-hardware simulator node
            </label>
          </div>
          <button
            type="submit"
            disabled={registerMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient"
          >
            <PlusCircle className="w-4 h-4" />
            {registerMutation.isPending ? "Provisioning..." : "Register Device & Issue Key"}
          </button>
        </form>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">Registered Devices ({devices.length})</h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500">Loading devices...</div>
        ) : devices.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No IoT devices registered yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {devices.map((d) => (
              <div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{d.device_name}</span>
                    <span className="text-xs font-mono text-water-700 bg-water-50 px-2 py-0.5 rounded">
                      {d.device_uid}
                    </span>
                    {d.is_simulated && (
                      <span className="text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded">
                        SIMULATED NODE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    House: {d.house_name} • Key Prefix: <code>{d.api_key_prefix}...</code> • Last seen:{" "}
                    {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString() : "Never"}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                    d.status === "ONLINE"
                      ? "bg-emerald-50 text-emerald-700"
                      : d.status === "DISCONNECTED"
                        ? "bg-rose-50 text-rose-700"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {d.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
