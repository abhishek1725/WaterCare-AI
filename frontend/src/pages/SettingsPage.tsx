import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Cpu, Settings } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { MLStatusBadge } from "../components/StatusBadge";

interface ModelStatusResponse {
  available: boolean;
  ml_status: string;
  display_message: string;
  model_name: string;
  model_version: string;
  validation_status?: string;
  expected_features: string[];
}

export const SettingsPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const [emailEnabled, setEmailEnabled] = useState(user?.email_notifications_enabled ?? false);
  const [unitSystem, setUnitSystem] = useState(user?.preferred_unit_system ?? "metric");
  const [saved, setSaved] = useState(false);

  const { data: mlStatus } = useQuery({
    queryKey: ["model-status"],
    queryFn: () => apiRequest<ModelStatusResponse>("/api/model/status", {}, false),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/auth/me", {
        method: "PUT",
        body: JSON.stringify({
          email_notifications_enabled: emailEnabled,
          preferred_unit_system: unitSystem,
        }),
      }),
    onSuccess: async () => {
      await refreshProfile();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System & Account Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure preferences and inspect live ML integration readiness
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">Notification & Display Preferences</h2>
        </div>

        {saved && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Preferences saved.
          </div>
        )}

        <label className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Email Notifications (Architecture Ready)
            </div>
            <div className="text-xs text-slate-500">
              Opt-in flag for future SMTP/Resend alerts alongside in-app notifications.
            </div>
          </div>
          <input
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => setEmailEnabled(e.target.checked)}
            className="w-4 h-4"
          />
        </label>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Unit System</label>
          <select
            value={unitSystem}
            onChange={(e) => setUnitSystem(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="metric">Metric (Litres, ppm / mg/L, NTU)</option>
            <option value="imperial">Imperial Display Reference</option>
          </select>
        </div>

        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white water-gradient"
        >
          {saveMutation.isPending ? "Saving..." : "Save Preferences"}
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">Random Forest ML Adapter Status</h2>
          </div>
          <MLStatusBadge
            mlStatus={mlStatus?.ml_status}
            displayMessage={mlStatus?.display_message}
          />
        </div>
        <div className="text-xs text-slate-600 space-y-1">
          <div>
            <strong>Configured Model:</strong> {mlStatus?.model_name} ({mlStatus?.model_version})
          </div>
          <div>
            <strong>Validation Status:</strong>{" "}
            <code>{mlStatus?.validation_status || "PENDING_ARTIFACT"}</code>
          </div>
          <div>
            <strong>Strict Feature Order:</strong>{" "}
            <code>{(mlStatus?.expected_features || ["pH", "Turbidity_NTU", "TDS_ppm"]).join(", ")}</code>
          </div>
          <p className="text-slate-500 pt-1">
            This development model was trained on synthetic threshold-labeled data and is not
            validated for real-world drinking-water safety. BIS IS 10500:2012 screening rules remain
            independent and authoritative.
          </p>
        </div>
      </div>
    </div>
  );
};
