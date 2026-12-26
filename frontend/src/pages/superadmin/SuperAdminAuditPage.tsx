import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, FileSearch, Key } from "lucide-react";
import { apiRequest } from "../../services/api";
import type { SupportAccessGrantItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const SuperAdminAuditPage: React.FC = () => {
  const { t, i18n } = useTranslation(["platform", "common"]);
  const queryClient = useQueryClient();
  const [actionFilter, setActionFilter] = useState("");

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["super-admin", "audit-logs", actionFilter],
    queryFn: () =>
      apiRequest<any[]>(
        `/api/super-admin/audit-logs${actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : ""}`
      ),
  });

  const { data: grants = [] } = useQuery({
    queryKey: ["super-admin", "support-grants"],
    queryFn: () => apiRequest<SupportAccessGrantItem[]>("/api/super-admin/support-grants"),
  });

  const revokeMutation = useMutation({
    mutationFn: (grantId: string) =>
      apiRequest(`/api/super-admin/support-grants/${grantId}/revoke`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["super-admin", "support-grants"] }),
  });

  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:audit.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:audit.subtitle")}</p>
      </div>

      {/* Exceptional Audited Support Grants */}
      <div className="wc-card p-5 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Key className="w-4 h-4 text-indigo-500" />
          {t("platform:audit.supportGrantsTitle")}
        </h2>
        {grants.length === 0 ? (
          <p className="text-xs text-slate-500">{t("platform:audit.noSupportGrants")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="wc-table">
              <thead>
                <tr>
                  <th>{t("platform:orgs.colName")}</th>
                  <th>{t("platform:audit.grantScope")}</th>
                  <th>{t("platform:audit.grantReason")}</th>
                  <th>{t("platform:audit.expiresAt")}</th>
                  <th>{t("platform:orgs.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => (
                  <tr key={g.id}>
                    <td className="text-xs font-semibold">{g.organization_name || g.organization_id}</td>
                    <td className="text-xs font-mono">{g.scope}</td>
                    <td className="text-xs">{g.reason}</td>
                    <td className="text-xs">{formatLocaleDateTime(g.expires_at, i18n.language)}</td>
                    <td>
                      {g.is_active && !g.revoked_at ? (
                        <button
                          onClick={() => revokeMutation.mutate(g.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white"
                        >
                          <Ban className="w-3 h-3" />
                          {t("platform:actions.revoke")}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">REVOKED</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Immutable Audit Logs */}
      <div className="wc-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-indigo-500" />
            {t("platform:audit.logsTableTitle")}
          </h2>
          <input
            type="text"
            className="wc-input py-1.5 text-xs sm:w-64"
            placeholder={t("platform:audit.filterPlaceholder")}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead>
              <tr>
                <th>{t("platform:audit.action")}</th>
                <th>{t("platform:audit.entity")}</th>
                <th>{t("platform:audit.actorRole")}</th>
                <th>{t("platform:audit.details")}</th>
                <th>{t("platform:audit.timestamp")}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log: any) => (
                <tr key={log.id}>
                  <td className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">{log.action}</td>
                  <td className="text-xs">{log.entity_type}</td>
                  <td className="text-xs uppercase">{log.actor_role || "-"}</td>
                  <td className="text-xs font-mono text-slate-500 max-w-xs truncate">
                    {JSON.stringify(log.details || {})}
                  </td>
                  <td className="text-xs text-slate-500">{formatLocaleDateTime(log.created_at, i18n.language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
