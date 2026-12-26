import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Building2,
  CheckCircle2,
  Eye,
  PlayCircle,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { apiRequest } from "../../services/api";
import type { OrganizationItem, OrganizationTypeItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const SuperAdminOrganizationsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["platform", "common"]);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [reasonNote, setReasonNote] = useState("");

  const { data: orgTypes = [] } = useQuery({
    queryKey: ["super-admin", "organization-types"],
    queryFn: () => apiRequest<OrganizationTypeItem[]>("/api/super-admin/organization-types"),
  });

  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (statusFilter) params.set("status", statusFilter);
  if (typeFilter) params.set("organization_type_id", typeFilter);

  const { data: orgs = [], isLoading } = useQuery({
    queryKey: ["super-admin", "organizations", search, statusFilter, typeFilter],
    queryFn: () => apiRequest<OrganizationItem[]>(`/api/super-admin/organizations?${params.toString()}`),
  });

  const { data: detailData } = useQuery({
    queryKey: ["super-admin", "organization-detail", selectedOrgId],
    queryFn: () => apiRequest<any>(`/api/super-admin/organizations/${selectedOrgId}`),
    enabled: Boolean(selectedOrgId),
  });

  const actionMutation = useMutation({
    mutationFn: ({ orgId, action, reason }: { orgId: string; action: string; reason?: string }) =>
      apiRequest(`/api/super-admin/organizations/${orgId}/${action}`, {
        method: "POST",
        body: JSON.stringify({ reason: reason || "" }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["super-admin"] });
      setReasonNote("");
    },
  });

  const identityReviewMutation = useMutation({
    mutationFn: ({ orgId, approve }: { orgId: string; approve: boolean }) =>
      apiRequest(`/api/super-admin/organizations/${orgId}/review-identity-update?approve=${approve}`, {
        method: "POST",
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["super-admin"] }),
  });

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      ACTIVE: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300",
      PENDING_APPROVAL: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300",
      SUSPENDED: "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300",
      REJECTED: "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
      INACTIVE: "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${styles[status] || styles.INACTIVE}`}>
        {status}
      </span>
    );
  };

  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:orgs.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:orgs.subtitle")}</p>
      </div>

      {/* Filters */}
      <div className="wc-card p-4 grid sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            className="wc-input pl-9 py-2"
            placeholder={t("platform:orgs.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="wc-select py-2" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">{t("platform:orgs.allTypes")}</option>
          {orgTypes.map((ot) => (
            <option key={ot.id} value={ot.id}>
              {ot.name}
            </option>
          ))}
        </select>
        <select className="wc-select py-2" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{t("platform:orgs.allStatuses")}</option>
          <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </div>

      {/* Organizations Table */}
      <div className="wc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead>
              <tr>
                <th>{t("platform:orgs.colName")}</th>
                <th>{t("platform:orgs.colType")}</th>
                <th>{t("platform:orgs.colLocation")}</th>
                <th>{t("platform:orgs.colResources")}</th>
                <th>{t("platform:orgs.colStatus")}</th>
                <th>{t("platform:orgs.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((org) => (
                <tr key={org.id}>
                  <td>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-indigo-500 shrink-0" />
                      {org.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">{org.org_code}</div>
                  </td>
                  <td className="text-xs">{org.organization_type_name}</td>
                  <td className="text-xs">
                    {[org.district, org.state].filter(Boolean).join(", ") || "-"}
                  </td>
                  <td className="text-xs text-slate-500 dark:text-slate-400">
                    {org.member_count} members · {org.facility_count} facilities · {org.water_test_count} tests
                  </td>
                  <td>{statusBadge(org.status)}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => setSelectedOrgId(org.id === selectedOrgId ? null : org.id)}
                        className="p-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                        title={t("platform:actions.inspect")}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {org.status === "PENDING_APPROVAL" && (
                        <>
                          <button
                            onClick={() => actionMutation.mutate({ orgId: org.id, action: "approve" })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t("platform:actions.approve")}
                          </button>
                          <button
                            onClick={() =>
                              actionMutation.mutate({
                                orgId: org.id,
                                action: "reject",
                                reason: reasonNote || "Declined by platform administrator",
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {t("platform:actions.reject")}
                          </button>
                        </>
                      )}
                      {org.status === "ACTIVE" && (
                        <button
                          onClick={() =>
                            actionMutation.mutate({
                              orgId: org.id,
                              action: "suspend",
                              reason: reasonNote || "Suspended for administrative review",
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {t("platform:actions.suspend")}
                        </button>
                      )}
                      {org.status === "SUSPENDED" && (
                        <button
                          onClick={() => actionMutation.mutate({ orgId: org.id, action: "reactivate" })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          {t("platform:actions.reactivate")}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Organization Governance Detail Panel (Privacy Preserving — No Silent Reading Access) */}
      {selectedOrgId && detailData && (
        <div className="wc-card p-6 space-y-4 border-indigo-200 dark:border-indigo-800/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{detailData.organization.name}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {detailData.organization.org_code} · {detailData.organization.organization_type_name} ·{" "}
                {t("platform:orgs.privacyNotice")}
              </p>
            </div>
            <input
              type="text"
              className="wc-input py-1.5 text-xs sm:w-72"
              placeholder={t("platform:orgs.reasonPlaceholder")}
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
            />
          </div>

          {detailData.organization.pending_identity_update_json && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <strong>{t("platform:orgs.pendingIdentityChange")}:</strong>{" "}
                {JSON.stringify(detailData.organization.pending_identity_update_json)}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => identityReviewMutation.mutate({ orgId: detailData.organization.id, approve: true })}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white"
                >
                  {t("platform:actions.approve")}
                </button>
                <button
                  onClick={() => identityReviewMutation.mutate({ orgId: detailData.organization.id, approve: false })}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white"
                >
                  {t("platform:actions.reject")}
                </button>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t("platform:orgs.orgAdmins")}
              </h3>
              {(detailData.organization_admins || []).map((a: any) => (
                <div key={a.user_id} className="text-xs flex justify-between">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{a.full_name} ({a.email})</span>
                  <span className="text-slate-400">{a.membership_status}</span>
                </div>
              ))}
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {t("platform:orgs.recentActivity")}
              </h3>
              {(detailData.recent_activity || []).slice(0, 5).map((act: any) => (
                <div key={act.id} className="text-xs flex justify-between">
                  <span className="font-mono">{act.action}</span>
                  <span className="text-slate-400">{formatLocaleDateTime(act.created_at, i18n.language)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
