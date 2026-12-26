import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, FileSearch, Key, Save, Shield } from "lucide-react";
import { apiRequest } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import type { OrganizationItem, SupportAccessGrantItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const OrgProfilePage: React.FC = () => {
  const { t, i18n } = useTranslation(["organization", "common"]);
  const { activeOrgId, hasOrgPermission } = useAuth();
  const queryClient = useQueryClient();

  const canManageProfile = hasOrgPermission("manage_org_profile");
  const canViewAudit = hasOrgPermission("view_audit_history");

  const { data: org, isLoading } = useQuery({
    queryKey: ["org", "profile", activeOrgId],
    queryFn: () => apiRequest<OrganizationItem>(`/api/orgs/${activeOrgId}/profile`),
    enabled: Boolean(activeOrgId),
  });

  const { data: grants = [] } = useQuery({
    queryKey: ["org", "support-grants", activeOrgId],
    queryFn: () => apiRequest<SupportAccessGrantItem[]>(`/api/orgs/${activeOrgId}/support-grants`),
    enabled: Boolean(activeOrgId) && canManageProfile,
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ["org", "audit-logs", activeOrgId],
    queryFn: () => apiRequest<any[]>(`/api/orgs/${activeOrgId}/audit-logs`),
    enabled: Boolean(activeOrgId) && canViewAudit,
  });

  const [form, setForm] = useState({
    name: "",
    registration_number: "",
    email: "",
    phone: "",
    address: "",
    district: "",
    state: "",
    postal_code: "",
    authorized_representative: "",
    description: "",
  });
  const [grantForm, setGrantForm] = useState({
    reason: "",
    scope: "READ_ONLY_SUPPORT" as "READ_ONLY_SUPPORT" | "ADMIN_TROUBLESHOOTING",
    duration_hours: 24,
  });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (org) {
      setForm({
        name: org.name || "",
        registration_number: org.registration_number || "",
        email: org.email || "",
        phone: org.phone || "",
        address: org.address || "",
        district: org.district || "",
        state: org.state || "",
        postal_code: org.postal_code || "",
        authorized_representative: org.authorized_representative || "",
        description: org.description || "",
      });
    }
  }, [org]);

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      apiRequest<OrganizationItem>(`/api/orgs/${activeOrgId}/profile`, {
        method: "PUT",
        body: JSON.stringify(form),
      }),
    onSuccess: (updated) => {
      setError("");
      setNotice(
        updated.pending_identity_update_json
          ? t("organization:profile.pendingIdentitySaved")
          : t("organization:profile.savedSuccess")
      );
      void queryClient.invalidateQueries({ queryKey: ["org"] });
    },
    onError: (err: any) => setError(err?.message || "Failed to update organization profile."),
  });

  const issueGrantMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/support-grants`, {
        method: "POST",
        body: JSON.stringify(grantForm),
      }),
    onSuccess: () => {
      setGrantForm({ reason: "", scope: "READ_ONLY_SUPPORT", duration_hours: 24 });
      setNotice(t("organization:profile.supportGrantIssued"));
      void queryClient.invalidateQueries({ queryKey: ["org", "support-grants", activeOrgId] });
    },
    onError: (err: any) => setError(err?.message || "Failed to create support grant."),
  });

  const revokeGrantMutation = useMutation({
    mutationFn: (grantId: string) =>
      apiRequest(`/api/orgs/${activeOrgId}/support-grants/${grantId}/revoke`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org", "support-grants", activeOrgId] }),
  });

  if (!activeOrgId) return null;
  if (isLoading || !org) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("organization:profile.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {org.org_code} · {org.organization_type_name}
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {org.pending_identity_update_json && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
          <strong>{t("organization:profile.pendingReviewBanner")}:</strong>{" "}
          {JSON.stringify(org.pending_identity_update_json)}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateProfileMutation.mutate();
        }}
        className="wc-card p-6 space-y-4"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="wc-label">{t("organization:onboarding.orgNameLabel")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="wc-label">{t("organization:fields.regNumber")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.registration_number}
              onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="wc-label">{t("organization:fields.email")}</label>
            <input
              type="email"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className="wc-label">{t("organization:fields.phone")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label className="wc-label">{t("organization:fields.address")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div>
            <label className="wc-label">{t("organization:fields.district")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
            />
          </div>
          <div>
            <label className="wc-label">{t("organization:fields.state")}</label>
            <input
              type="text"
              disabled={!canManageProfile}
              className="wc-input"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="wc-label">{t("organization:fields.authorizedRep")}</label>
          <input
            type="text"
            disabled={!canManageProfile}
            className="wc-input"
            value={form.authorized_representative}
            onChange={(e) => setForm({ ...form, authorized_representative: e.target.value })}
          />
        </div>
        {canManageProfile && (
          <div className="flex justify-end">
            <button type="submit" disabled={updateProfileMutation.isPending} className="wc-btn-primary text-sm">
              <Save className="w-4 h-4" />
              {t("common:actions.save")}
            </button>
          </div>
        )}
      </form>

      {/* Time-Limited Audited Support Access Grants */}
      {canManageProfile && (
        <div className="wc-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-water-600" />
            <div>
              <h2 className="text-sm font-semibold">{t("organization:profile.supportAccessTitle")}</h2>
              <p className="text-xs text-slate-500">{t("organization:profile.supportAccessSubtitle")}</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              issueGrantMutation.mutate();
            }}
            className="grid sm:grid-cols-4 gap-3"
          >
            <input
              type="text"
              required
              minLength={5}
              className="wc-input py-2 text-xs sm:col-span-2"
              placeholder={t("organization:profile.supportReasonPlaceholder")}
              value={grantForm.reason}
              onChange={(e) => setGrantForm({ ...grantForm, reason: e.target.value })}
            />
            <select
              className="wc-select py-2 text-xs"
              value={grantForm.scope}
              onChange={(e) => setGrantForm({ ...grantForm, scope: e.target.value as any })}
            >
              <option value="READ_ONLY_SUPPORT">READ_ONLY_SUPPORT</option>
              <option value="ADMIN_TROUBLESHOOTING">ADMIN_TROUBLESHOOTING</option>
            </select>
            <button type="submit" disabled={issueGrantMutation.isPending} className="wc-btn-secondary text-xs">
              <Shield className="w-3.5 h-3.5" />
              {t("organization:profile.grantSupportBtn")}
            </button>
          </form>

          {grants.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {grants.map((g) => (
                <div key={g.id} className="flex items-center justify-between text-xs py-1.5">
                  <div>
                    <span className="font-mono font-semibold">{g.scope}</span> · {g.reason} · Expires:{" "}
                    {formatLocaleDateTime(g.expires_at, i18n.language)}
                  </div>
                  {g.is_active && !g.revoked_at ? (
                    <button
                      onClick={() => revokeGrantMutation.mutate(g.id)}
                      className="inline-flex items-center gap-1 text-rose-600 font-semibold"
                    >
                      <Ban className="w-3 h-3" />
                      Revoke
                    </button>
                  ) : (
                    <span className="text-slate-400">REVOKED</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Organization Audit Logs */}
      {canViewAudit && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-tealcare-600" />
            {t("organization:profile.auditTitle")}
          </h2>
          <div className="overflow-x-auto">
            <table className="wc-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Role</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((a: any) => (
                  <tr key={a.id}>
                    <td className="font-mono text-xs font-semibold">{a.action}</td>
                    <td className="text-xs">{a.entity_type}</td>
                    <td className="text-xs uppercase">{a.actor_role || "-"}</td>
                    <td className="text-xs text-slate-500">{formatLocaleDateTime(a.created_at, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
