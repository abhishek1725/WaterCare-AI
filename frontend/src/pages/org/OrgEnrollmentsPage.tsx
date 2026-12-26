import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Globe2, Lock, Plus, ShieldCheck, XCircle } from "lucide-react";
import { apiRequest } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import type { OrganizationEnrollmentItem, OrganizationSiteItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";

export const OrgEnrollmentsPage: React.FC = () => {
  const { t } = useTranslation(["organization", "common"]);
  const { activeOrgId, activeMembership, hasOrgPermission } = useAuth();
  const queryClient = useQueryClient();

  const isParentBody = Boolean(activeMembership?.allows_sub_organizations);
  const canManage = hasOrgPermission("manage_enrollments");

  const [childOrgCode, setChildOrgCode] = useState("");
  const [wardSiteId, setWardSiteId] = useState("");
  const [consentScope, setConsentScope] = useState<"AGGREGATE_ONLY" | "SUMMARY_AND_ALERTS" | "FULL_SHARED_TESTS">(
    "AGGREGATE_ONLY"
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const { data: enrollments = [], isLoading } = useQuery({
    queryKey: ["org", "enrollments", activeOrgId],
    queryFn: () => apiRequest<OrganizationEnrollmentItem[]>(`/api/orgs/${activeOrgId}/enrollments`),
    enabled: Boolean(activeOrgId),
  });

  const { data: sites = [] } = useQuery({
    queryKey: ["org", "sites", activeOrgId],
    queryFn: () => apiRequest<OrganizationSiteItem[]>(`/api/orgs/${activeOrgId}/sites`),
    enabled: Boolean(activeOrgId) && isParentBody,
  });

  const { data: enrolledOverview } = useQuery({
    queryKey: ["org", "enrolled-overview", activeOrgId],
    queryFn: () => apiRequest<{ enrolled_organizations: any[] }>(`/api/orgs/${activeOrgId}/enrolled-overview`),
    enabled: Boolean(activeOrgId) && isParentBody,
  });

  const requestMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/enrollments`, {
        method: "POST",
        body: JSON.stringify({
          child_org_code: childOrgCode.trim().toUpperCase(),
          ward_site_id: wardSiteId || null,
          consent_scope: consentScope,
          notes,
        }),
      }),
    onSuccess: () => {
      setChildOrgCode("");
      setNotes("");
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["org"] });
    },
    onError: (err: any) => setError(err?.message || "Failed to submit enrollment request."),
  });

  const respondMutation = useMutation({
    mutationFn: ({
      enrollmentId,
      status,
      scope,
    }: {
      enrollmentId: string;
      status: "APPROVED" | "REJECTED" | "REVOKED";
      scope?: "AGGREGATE_ONLY" | "SUMMARY_AND_ALERTS" | "FULL_SHARED_TESTS";
    }) =>
      apiRequest(`/api/orgs/${activeOrgId}/enrollments/${enrollmentId}/respond`, {
        method: "POST",
        body: JSON.stringify({
          status,
          consent_scope: scope,
          share_water_tests: scope === "FULL_SHARED_TESTS",
          share_reports: scope === "FULL_SHARED_TESTS",
        }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org"] }),
    onError: (err: any) => setError(err?.message || "Failed to update enrollment."),
  });

  if (!activeOrgId) return null;
  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("organization:enrollments.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("organization:enrollments.subtitle")}</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Privacy Guarantee Notice */}
      <div className="wc-card p-4 border-water-200 dark:border-water-800 bg-water-50/40 dark:bg-water-950/30 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300">
        <Lock className="w-4 h-4 text-water-600 shrink-0 mt-0.5" />
        <div>{t("organization:enrollments.privacyNotice")}</div>
      </div>

      {/* Panchayat / Municipality Enrollment Invitation Form */}
      {isParentBody && canManage && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-water-600" />
            {t("organization:enrollments.inviteChildTitle")}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              requestMutation.mutate();
            }}
            className="grid sm:grid-cols-4 gap-3"
          >
            <input
              type="text"
              required
              className="wc-input py-2 text-xs font-mono"
              placeholder={t("organization:enrollments.childCodePlaceholder")}
              value={childOrgCode}
              onChange={(e) => setChildOrgCode(e.target.value)}
            />
            <select className="wc-select py-2 text-xs" value={wardSiteId} onChange={(e) => setWardSiteId(e.target.value)}>
              <option value="">{t("organization:enrollments.selectWard")}</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="wc-select py-2 text-xs"
              value={consentScope}
              onChange={(e) => setConsentScope(e.target.value as any)}
            >
              <option value="AGGREGATE_ONLY">AGGREGATE_ONLY</option>
              <option value="SUMMARY_AND_ALERTS">SUMMARY_AND_ALERTS</option>
              <option value="FULL_SHARED_TESTS">FULL_SHARED_TESTS</option>
            </select>
            <button type="submit" disabled={requestMutation.isPending} className="wc-btn-primary text-xs">
              <Plus className="w-3.5 h-3.5" />
              {t("organization:enrollments.sendRequest")}
            </button>
          </form>
        </div>
      )}

      {/* Participating Organizations Overview (for Panchayat / Parent Body) */}
      {isParentBody && enrolledOverview && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">{t("organization:enrollments.wardOverviewTitle")}</h2>
          {enrolledOverview.enrolled_organizations.length === 0 ? (
            <p className="text-xs text-slate-500">{t("organization:enrollments.noApprovedChild")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="wc-table">
                <thead>
                  <tr>
                    <th>{t("organization:enrollments.colParticipant")}</th>
                    <th>{t("organization:enrollments.colConsent")}</th>
                    <th>{t("organization:kpi.waterTests")}</th>
                    <th>{t("organization:kpi.attentionNeeded")}</th>
                    <th>{t("organization:enrollments.colLatestResult")}</th>
                  </tr>
                </thead>
                <tbody>
                  {enrolledOverview.enrolled_organizations.map((item: any) => (
                    <tr key={item.enrollment_id}>
                      <td>
                        <div className="font-semibold text-sm">{item.child_org_name}</div>
                        <div className="text-xs text-slate-500">
                          {item.organization_type} · {item.child_org_code}
                        </div>
                      </td>
                      <td className="text-xs font-mono">{item.consent_scope}</td>
                      <td className="text-xs">{item.total_tests}</td>
                      <td className="text-xs">
                        {item.attention_count} attention · {item.outside_limits_count} outside
                      </td>
                      <td className="text-xs">{item.latest_screening_result || "Aggregate Only"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Enrollments & Consent Approvals Table */}
      <div className="wc-card p-5 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-tealcare-600" />
          {t("organization:enrollments.listTitle")}
        </h2>
        {enrollments.length === 0 ? (
          <p className="text-xs text-slate-500">{t("organization:enrollments.noneFound")}</p>
        ) : (
          <div className="space-y-3">
            {enrollments.map((enr) => {
              const isChild = enr.child_organization_id === activeOrgId;
              return (
                <div
                  key={enr.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {isChild ? `Parent Body: ${enr.parent_org_name}` : `${enr.child_org_name} (${enr.child_org_code})`}
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: <strong>{enr.status}</strong> · Consent: <span className="font-mono">{enr.consent_scope}</span>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {isChild && enr.status === "PENDING" && (
                        <>
                          <button
                            onClick={() =>
                              respondMutation.mutate({
                                enrollmentId: enr.id,
                                status: "APPROVED",
                                scope: enr.consent_scope,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve ({enr.consent_scope})
                          </button>
                          <button
                            onClick={() => respondMutation.mutate({ enrollmentId: enr.id, status: "REJECTED" })}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                      {enr.status === "APPROVED" && (
                        <button
                          onClick={() => respondMutation.mutate({ enrollmentId: enr.id, status: "REVOKED" })}
                          className="px-3 py-1 rounded-lg text-xs font-semibold bg-amber-600 text-white"
                        >
                          Revoke Sharing
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
