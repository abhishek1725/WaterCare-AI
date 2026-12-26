import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Search, Shield, UserCheck, UserX } from "lucide-react";
import { apiRequest } from "../../services/api";
import type { PlatformUserItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const SuperAdminUsersPage: React.FC = () => {
  const { t, i18n } = useTranslation(["platform", "common"]);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [feedback, setFeedback] = useState("");

  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (statusFilter === "active") params.set("is_active", "true");
  if (statusFilter === "disabled") params.set("is_active", "false");

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["super-admin", "users", search, statusFilter],
    queryFn: () => apiRequest<PlatformUserItem[]>(`/api/super-admin/users?${params.toString()}`),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: { is_active?: boolean; revoke_sessions?: boolean };
    }) =>
      apiRequest(`/api/super-admin/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setFeedback(t("platform:users.updatedNotice"));
      void queryClient.invalidateQueries({ queryKey: ["super-admin", "users"] });
    },
    onError: (err: any) => setFeedback(err?.message || "Failed to update user."),
  });

  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:users.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:users.subtitle")}</p>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      <div className="wc-card p-4 grid sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            className="wc-input pl-9 py-2"
            placeholder={t("platform:users.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="wc-select py-2" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{t("platform:orgs.allStatuses")}</option>
          <option value="active">{t("platform:status.active")}</option>
          <option value="disabled">{t("platform:status.disabled")}</option>
        </select>
      </div>

      <div className="wc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead>
              <tr>
                <th>{t("platform:users.colAccount")}</th>
                <th>{t("platform:users.colPlatformRole")}</th>
                <th>{t("platform:users.colMemberships")}</th>
                <th>{t("platform:users.colSecurity")}</th>
                <th>{t("platform:orgs.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{u.full_name}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td>
                    {u.is_super_admin ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                        <Shield className="w-3 h-3" />
                        SUPER_ADMIN
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">USER</span>
                    )}
                  </td>
                  <td>
                    {u.memberships.length === 0 ? (
                      <span className="text-xs text-slate-400">{t("platform:users.noOrgs")}</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {u.memberships.map((m) => (
                          <span
                            key={m.organization_id}
                            className="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                          >
                            {m.organization_name} ({m.role_code})
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="text-xs text-slate-500 space-y-0.5">
                    <div>
                      {t("platform:users.lastLogin")}:{" "}
                      {u.last_login_at ? formatLocaleDateTime(u.last_login_at, i18n.language) : "-"}
                    </div>
                    <div>
                      {t("platform:users.failedAttempts")}: {u.failed_login_attempts} · tv:{u.token_version}
                    </div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() =>
                          updateUserMutation.mutate({
                            userId: u.id,
                            payload: { is_active: !u.is_active },
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                          u.is_active
                            ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                            : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        }`}
                      >
                        {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        {u.is_active ? t("platform:actions.disable") : t("platform:actions.activate")}
                      </button>
                      <button
                        onClick={() =>
                          updateUserMutation.mutate({
                            userId: u.id,
                            payload: { revoke_sessions: true },
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {t("platform:users.revokeSessions")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
