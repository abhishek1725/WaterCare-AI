import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Save, Sliders } from "lucide-react";
import { apiRequest } from "../../services/api";
import { PageSkeleton } from "../../components/LoadingSkeleton";

export const SuperAdminConfigPage: React.FC = () => {
  const { t } = useTranslation(["platform", "common"]);
  const queryClient = useQueryClient();
  const [savedKey, setSavedKey] = useState("");

  const { data: configs, isLoading } = useQuery({
    queryKey: ["super-admin", "config"],
    queryFn: () => apiRequest<Record<string, { config_value_json: Record<string, any>; description: string }>>("/api/super-admin/config"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: Record<string, any> }) =>
      apiRequest(`/api/super-admin/config/${key}`, {
        method: "PUT",
        body: JSON.stringify({ config_value_json: value }),
      }),
    onSuccess: (_, vars) => {
      setSavedKey(vars.key);
      void queryClient.invalidateQueries({ queryKey: ["super-admin", "config"] });
    },
  });

  if (isLoading || !configs) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:config.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:config.subtitle")}</p>
      </div>

      {savedKey && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {t("platform:config.savedNotice")}: <strong>{savedKey}</strong>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {Object.entries(configs).map(([cfgKey, cfgObj]) => (
          <div key={cfgKey} className="wc-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-500" />
              <div>
                <h2 className="font-semibold text-sm font-mono">{cfgKey}</h2>
                <p className="text-xs text-slate-500">{cfgObj.description}</p>
              </div>
            </div>
            <div className="space-y-2 pt-2">
              {Object.entries(cfgObj.config_value_json || {}).map(([fieldKey, val]) => (
                <div key={fieldKey} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-mono text-slate-700 dark:text-slate-300">{fieldKey}</span>
                  {typeof val === "boolean" ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateMutation.mutate({
                          key: cfgKey,
                          value: { ...cfgObj.config_value_json, [fieldKey]: !val },
                        })
                      }
                      className={`px-3 py-1 rounded-lg font-semibold ${
                        val
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {val ? "ENABLED" : "DISABLED"}
                    </button>
                  ) : (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {Array.isArray(val) ? val.join(", ") : String(val)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => updateMutation.mutate({ key: cfgKey, value: cfgObj.config_value_json })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
              >
                <Save className="w-3.5 h-3.5" />
                {t("platform:config.syncBtn")}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
