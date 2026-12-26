import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Cpu, Languages, Palette, Settings } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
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
  const { t } = useTranslation(["dashboard", "common"]);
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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t("dashboard:settings.title")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t("dashboard:settings.subtitle")}
        </p>
      </div>

      {/* Language Switcher Card */}
      <div className="wc-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-water-50 dark:bg-water-950/60 text-water-600 dark:text-water-400 border border-water-100 dark:border-water-900/60 flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:settings.languageTitle")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t("dashboard:settings.languageDesc")}
            </p>
          </div>
        </div>
        <LanguageSwitcher />
      </div>

      {/* Appearance / Theme Card */}
      <div className="wc-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-water-50 dark:bg-water-950/60 text-water-600 dark:text-water-400 border border-water-100 dark:border-water-900/60 flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:settings.appearanceTitle")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t("dashboard:settings.appearanceDesc")}
            </p>
          </div>
        </div>
        <ThemeToggle />
      </div>

      <div className="wc-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("dashboard:settings.prefsTitle")}
          </h2>
        </div>

        {saved && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 p-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {t("dashboard:settings.savedMsg")}
          </div>
        )}

        <label className="wc-card-muted flex items-center justify-between p-4 cursor-pointer">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t("dashboard:settings.emailNotifTitle")}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("dashboard:settings.emailNotifDesc")}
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
          <label className="wc-label">{t("dashboard:settings.unitSystem")}</label>
          <select
            value={unitSystem}
            onChange={(e) => setUnitSystem(e.target.value)}
            className="wc-select py-2 w-auto"
          >
            <option value="metric">{t("dashboard:settings.metric")}</option>
            <option value="imperial">{t("dashboard:settings.imperial")}</option>
          </select>
        </div>

        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="wc-btn-primary px-5"
        >
          {saveMutation.isPending ? t("common:actions.saving") : t("dashboard:settings.savePrefs")}
        </button>
      </div>

      <div className="wc-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:settings.mlCardTitle")}
            </h2>
          </div>
          <MLStatusBadge
            mlStatus={mlStatus?.ml_status}
            displayMessage={mlStatus?.display_message}
          />
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <div>
            <strong>{t("dashboard:settings.configuredModel")}</strong> {mlStatus?.model_name} ({mlStatus?.model_version})
          </div>
          <div>
            <strong>{t("dashboard:settings.validationStatus")}</strong>{" "}
            <code>{mlStatus?.validation_status || "PENDING_ARTIFACT"}</code>
          </div>
          <div>
            <strong>{t("dashboard:settings.featureOrder")}</strong>{" "}
            <code>{(mlStatus?.expected_features || ["pH", "Turbidity_NTU", "TDS_ppm"]).join(", ")}</code>
          </div>
          <p className="text-slate-500 dark:text-slate-400 pt-1">
            {t("dashboard:settings.mlDisclaimer")}
          </p>
        </div>
      </div>
    </div>
  );
};
