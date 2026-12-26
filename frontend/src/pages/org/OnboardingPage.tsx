import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, Clock, MailCheck, PlusCircle, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import { apiRequest } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import type {
  OrganizationInvitationItem,
  OrganizationItem,
  OrganizationJoinRequestItem,
  OrganizationPublicSearchItem,
  OrganizationTypeItem,
} from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { getLocalizedOrgTypeName } from "../../utils/orgIcons";

const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";

export const OnboardingPage: React.FC = () => {
  const { t } = useTranslation(["organization", "common"]);
  const { user, refreshProfile, setActiveOrgId } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const requestedOrgTypeCode = (
    searchParams.get("orgType") ||
    (() => {
      try {
        return sessionStorage.getItem(PENDING_ORG_TYPE_STORAGE_KEY) || "";
      } catch {
        return "";
      }
    })()
  ).trim();

  const { data: orgTypes = [], isLoading: loadingTypes } = useQuery({
    queryKey: ["org-registration-types"],
    queryFn: () => apiRequest<OrganizationTypeItem[]>("/api/orgs/registration-types"),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: myOrgs = [] } = useQuery({
    queryKey: ["orgs", "mine"],
    queryFn: () => apiRequest<OrganizationItem[]>("/api/orgs/mine"),
  });

  const { data: invitations = [] } = useQuery({
    queryKey: ["invitations", "pending"],
    queryFn: () => apiRequest<OrganizationInvitationItem[]>("/api/invitations/pending"),
  });

  const { data: myJoinRequests = [] } = useQuery({
    queryKey: ["orgs", "join-requests", "mine"],
    queryFn: () => apiRequest<OrganizationJoinRequestItem[]>("/api/orgs/join-requests/mine"),
  });

  const [selectedTypeId, setSelectedTypeId] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [joinSearch, setJoinSearch] = useState("");
  const [joinNote, setJoinNote] = useState("");
  const [joinRole, setJoinRole] = useState("viewer");
  const [orgForm, setOrgForm] = useState({
    name: "",
    email: user?.email || "",
    phone: user?.phone || "",
    address: "",
    district: user?.district || "",
    state: user?.state || "",
    postal_code: "",
    registration_number: "",
    authorized_representative: user?.full_name || "",
    description: "",
  });
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!selectedTypeId && requestedOrgTypeCode && orgTypes.length > 0) {
      const found = orgTypes.find((ot) => ot.code.toLowerCase() === requestedOrgTypeCode.toLowerCase());
      if (found) {
        setSelectedTypeId(found.id);
      } else {
        setNotice(t("organization:onboarding.unavailableRequestedType"));
      }
    }
  }, [orgTypes, requestedOrgTypeCode, selectedTypeId, t]);

  const activeType = orgTypes.find((ot) => ot.id === selectedTypeId) || orgTypes[0];

  const { data: searchableOrgs = [], isFetching: searchingOrgs } = useQuery({
    queryKey: ["orgs", "search", joinSearch, requestedOrgTypeCode],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (joinSearch.trim()) qs.set("q", joinSearch.trim());
      if (requestedOrgTypeCode) qs.set("org_type_code", requestedOrgTypeCode);
      return apiRequest<OrganizationPublicSearchItem[]>(`/api/orgs/search?${qs.toString()}`);
    },
  });

  const submitJoinMutation = useMutation({
    mutationFn: (orgId: string) =>
      apiRequest<OrganizationJoinRequestItem>(`/api/orgs/${orgId}/join-requests`, {
        method: "POST",
        body: JSON.stringify({
          requested_role_code: joinRole,
          message: joinNote.trim(),
        }),
      }),
    onSuccess: (req) => {
      setError("");
      setJoinNote("");
      setNotice(
        t("organization:onboarding.joinRequestSubmitted", {
          name: req.organization_name || "Organization",
        })
      );
      void queryClient.invalidateQueries({ queryKey: ["orgs", "join-requests", "mine"] });
    },
    onError: (err: any) => setError(err?.message || "Failed to submit join request."),
  });

  const cancelJoinMutation = useMutation({
    mutationFn: (reqId: string) =>
      apiRequest(`/api/orgs/join-requests/${reqId}/cancel`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["orgs", "join-requests", "mine"] });
    },
    onError: (err: any) => setError(err?.message || "Failed to cancel join request."),
  });

  const acceptInviteMutation = useMutation({
    mutationFn: (payload: { invitation_id?: string; token?: string }) =>
      apiRequest<{ message: string; organization_id: string }>("/api/invitations/accept", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setNotice(res.message);
      await refreshProfile();
      setActiveOrgId(res.organization_id);
      void queryClient.invalidateQueries();
      navigate("/org");
    },
    onError: (err: any) => setError(err?.message || "Failed to accept invitation."),
  });

  const registerOrgMutation = useMutation({
    mutationFn: () =>
      apiRequest<OrganizationItem>("/api/orgs/register", {
        method: "POST",
        body: JSON.stringify({
          ...orgForm,
          organization_type_id: activeType?.id,
          custom_fields_json: customFields,
        }),
      }),
    onSuccess: async (org) => {
      setError("");
      try {
        sessionStorage.removeItem(PENDING_ORG_TYPE_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      await refreshProfile();
      setActiveOrgId(org.id);
      void queryClient.invalidateQueries();
      if (org.status === "ACTIVE") {
        navigate("/org");
      } else {
        setNotice(t("organization:onboarding.pendingNotice", { name: org.name }));
      }
    },
    onError: (err: any) => setError(err?.message || "Organization registration failed."),
  });

  if (loadingTypes) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("organization:onboarding.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("organization:onboarding.subtitle")}</p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Pending Invitations */}
      <div className="wc-card p-5 space-y-4">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <MailCheck className="w-4 h-4 text-water-600 dark:text-water-400" />
          {t("organization:onboarding.invitationsTitle")}
        </h2>
        {invitations.length === 0 ? (
          <p className="text-xs text-slate-500">{t("organization:onboarding.noInvitations")}</p>
        ) : (
          <div className="space-y-2.5">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="p-3.5 rounded-xl border border-water-200 dark:border-water-800 bg-water-50/40 dark:bg-water-950/30 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-sm">{inv.organization_name}</div>
                  <div className="text-xs text-slate-500">
                    {inv.organization_type_name} · Role: <strong>{inv.role_code}</strong>
                  </div>
                </div>
                <button
                  onClick={() => acceptInviteMutation.mutate({ invitation_id: inv.id })}
                  className="wc-btn-primary text-xs py-1.5 px-3"
                >
                  {t("organization:onboarding.acceptInvite")}
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            className="wc-input py-2 text-xs font-mono"
            placeholder={t("organization:onboarding.tokenPlaceholder")}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
          />
          <button
            type="button"
            disabled={!tokenInput.trim() || acceptInviteMutation.isPending}
            onClick={() => acceptInviteMutation.mutate({ token: tokenInput.trim() })}
            className="wc-btn-secondary text-xs shrink-0"
          >
            {t("organization:onboarding.acceptByToken")}
          </button>
        </div>
      </div>

      {/* Existing Organizations Status */}
      {myOrgs.length > 0 && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Building2 className="w-4 h-4 text-tealcare-600" />
            {t("organization:onboarding.myOrganizations")}
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {myOrgs.map((org) => (
              <div key={org.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">{org.name}</div>
                  <div className="text-xs text-slate-500">
                    {org.organization_type_name} · {org.org_code}
                  </div>
                </div>
                {org.status === "ACTIVE" ? (
                  <button
                    onClick={() => {
                      setActiveOrgId(org.id);
                      navigate("/org");
                    }}
                    className="wc-btn-primary text-xs py-1.5 px-3"
                  >
                    {t("organization:onboarding.openWorkspace")}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                    <Clock className="w-3 h-3" />
                    {org.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Join Existing Organization */}
      <div className="wc-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-tealcare-600 dark:text-tealcare-400" />
          <div>
            <h2 className="text-base font-semibold">{t("organization:onboarding.joinExistingTitle")}</h2>
            <p className="text-xs text-slate-500">{t("organization:onboarding.joinExistingSubtitle")}</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              className="wc-input pl-9 py-2 text-xs"
              placeholder={t("organization:onboarding.joinSearchPlaceholder")}
              value={joinSearch}
              onChange={(e) => setJoinSearch(e.target.value)}
            />
          </div>
          <select
            className="wc-select py-2 text-xs"
            value={joinRole}
            onChange={(e) => setJoinRole(e.target.value)}
          >
            <option value="viewer">{t("organization:roles.viewer")}</option>
            <option value="monitoring_staff">{t("organization:roles.monitoring_staff")}</option>
            <option value="operator">{t("organization:roles.operator")}</option>
            <option value="inspector">{t("organization:roles.inspector")}</option>
            <option value="location_manager">{t("organization:roles.location_manager")}</option>
          </select>
        </div>

        <input
          type="text"
          className="wc-input py-2 text-xs"
          placeholder={t("organization:onboarding.joinMessagePlaceholder")}
          value={joinNote}
          onChange={(e) => setJoinNote(e.target.value)}
        />

        {searchingOrgs ? (
          <p className="text-xs text-slate-500">{t("common:status.loading")}</p>
        ) : searchableOrgs.length === 0 ? (
          <p className="text-xs text-slate-500">{t("organization:onboarding.joinNoResults")}</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto pr-1">
            {searchableOrgs.map((org) => {
              const alreadyPending = myJoinRequests.some(
                (r) => r.organization_id === org.id && r.status === "PENDING"
              );
              const alreadyMember = myOrgs.some((m) => m.id === org.id);
              return (
                <div
                  key={org.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{org.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {org.organization_type_name} · {org.org_code}
                      {org.district ? ` · ${org.district}` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyPending || alreadyMember || submitJoinMutation.isPending}
                    onClick={() => submitJoinMutation.mutate(org.id)}
                    className="wc-btn-secondary text-xs py-1.5 px-2.5 shrink-0 disabled:opacity-50"
                  >
                    {alreadyMember
                      ? t("organization:onboarding.joinedBadge")
                      : alreadyPending
                        ? t("organization:onboarding.requestedBadge")
                        : t("organization:onboarding.requestJoinBtn")}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {myJoinRequests.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {t("organization:onboarding.myJoinRequestsTitle")}
            </h3>
            <div className="space-y-1.5">
              {myJoinRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60"
                >
                  <div>
                    <span className="font-semibold">{req.organization_name}</span> ({req.org_code}) ·{" "}
                    <span className="font-mono">{req.status}</span> · {req.requested_role_code}
                  </div>
                  {req.status === "PENDING" && (
                    <button
                      type="button"
                      onClick={() => cancelJoinMutation.mutate(req.id)}
                      className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                    >
                      <X className="w-3.5 h-3.5" />
                      {t("common:actions.cancel")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Register New Organization (Dynamic Types from Database) */}
      <div className="wc-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <PlusCircle className="w-5 h-5 text-water-600 dark:text-water-400" />
          <div>
            <h2 className="text-base font-semibold">{t("organization:onboarding.registerOrgTitle")}</h2>
            <p className="text-xs text-slate-500">{t("organization:onboarding.registerOrgSubtitle")}</p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            registerOrgMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="wc-label">{t("organization:onboarding.orgTypeLabel")}</label>
              <select
                className="wc-select"
                value={activeType?.id || ""}
                onChange={(e) => {
                  setSelectedTypeId(e.target.value);
                  setCustomFields({});
                }}
              >
                {orgTypes.map((ot) => (
                  <option key={ot.id} value={ot.id}>
                    {getLocalizedOrgTypeName(ot.code, ot.name, t)}{" "}
                    {ot.requires_approval ? `(${t("organization:onboarding.requiresApproval")})` : `(${t("organization:onboarding.instant")})`}
                  </option>
                ))}
              </select>
              {activeType && (
                <p className="text-[11px] text-slate-500 mt-1">
                  {activeType.description} · Hierarchy: {activeType.location_hierarchy_json.join(" → ")}
                </p>
              )}
            </div>
            <div>
              <label className="wc-label">{t("organization:onboarding.orgNameLabel")}</label>
              <input
                type="text"
                required
                className="wc-input"
                value={orgForm.name}
                onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                placeholder={t("organization:onboarding.orgNamePlaceholder")}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="wc-label">{t("organization:fields.email")}</label>
              <input
                type="email"
                className="wc-input"
                value={orgForm.email}
                onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.phone")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.phone}
                onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.regNumber")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.registration_number}
                onChange={(e) => setOrgForm({ ...orgForm, registration_number: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.authorizedRep")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.authorized_representative}
                onChange={(e) => setOrgForm({ ...orgForm, authorized_representative: e.target.value })}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-5 gap-4">
            <div className="sm:col-span-2">
              <label className="wc-label">{t("organization:fields.address")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.address}
                onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.district")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.district}
                onChange={(e) => setOrgForm({ ...orgForm, district: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.state")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.state}
                onChange={(e) => setOrgForm({ ...orgForm, state: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("organization:fields.postalCode")}</label>
              <input
                type="text"
                className="wc-input"
                value={orgForm.postal_code}
                onChange={(e) => setOrgForm({ ...orgForm, postal_code: e.target.value })}
              />
            </div>
          </div>

          {/* Dynamic Custom Fields for Selected Organization Type */}
          {activeType && activeType.fields.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-water-600" />
                {t("organization:onboarding.dynamicFieldsTitle", { type: activeType.name })}
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {activeType.fields.map((fld) => (
                  <div key={fld.field_key}>
                    <label className="wc-label">
                      {fld.label} {fld.is_required ? "*" : ""}
                    </label>
                    <input
                      type={fld.field_type === "number" ? "number" : "text"}
                      required={fld.is_required}
                      placeholder={fld.placeholder}
                      className="wc-input"
                      value={customFields[fld.field_key] || ""}
                      onChange={(e) =>
                        setCustomFields({ ...customFields, [fld.field_key]: e.target.value })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={registerOrgMutation.isPending} className="wc-btn-primary">
              {registerOrgMutation.isPending ? t("common:status.saving") : t("organization:onboarding.submitOrgBtn")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
