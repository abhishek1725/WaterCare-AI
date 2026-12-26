import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Mail, MapPin, Plus, Search, Shield, Trash2, UserCheck, UserPlus, UserX, X } from "lucide-react";
import { apiRequest } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import type {
  House,
  OrganizationInvitationItem,
  OrganizationJoinRequestItem,
  OrganizationLocationAssignmentItem,
  OrganizationMemberItem,
  OrganizationPermissionItem,
  OrganizationRoleItem,
  OrganizationSiteItem,
} from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const OrgMembersPage: React.FC = () => {
  const { t, i18n } = useTranslation(["organization", "common"]);
  const { activeOrgId, hasOrgPermission } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("viewer");
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRolePerms, setNewRolePerms] = useState<string[]>(["view_org_dashboard", "view_water_tests"]);
  const [lastTokenNotice, setLastTokenNotice] = useState("");
  const [error, setError] = useState("");
  const [assignUserId, setAssignUserId] = useState("");
  const [assignSiteId, setAssignSiteId] = useState("");
  const [assignHouseId, setAssignHouseId] = useState("");
  const [assignRoleScope, setAssignRoleScope] = useState("location_manager");
  const [joinRoleOverrides, setJoinRoleOverrides] = useState<Record<string, string>>({});

  const canManage = hasOrgPermission("manage_members");
  const canManageRoles = hasOrgPermission("manage_roles");

  const { data: members = [], isLoading } = useQuery({
    queryKey: ["org", "members", activeOrgId, search],
    queryFn: () =>
      apiRequest<OrganizationMemberItem[]>(
        `/api/orgs/${activeOrgId}/members${search ? `?search=${encodeURIComponent(search)}` : ""}`
      ),
    enabled: Boolean(activeOrgId),
  });

  const { data: roles = [] } = useQuery({
    queryKey: ["org", "roles", activeOrgId],
    queryFn: () => apiRequest<OrganizationRoleItem[]>(`/api/orgs/${activeOrgId}/roles`),
    enabled: Boolean(activeOrgId),
  });

  const { data: permissions = [] } = useQuery({
    queryKey: ["org", "permissions", activeOrgId],
    queryFn: () => apiRequest<OrganizationPermissionItem[]>(`/api/orgs/${activeOrgId}/permissions`),
    enabled: Boolean(activeOrgId),
  });

  const { data: invitations = [] } = useQuery({
    queryKey: ["org", "invitations", activeOrgId],
    queryFn: () => apiRequest<OrganizationInvitationItem[]>(`/api/orgs/${activeOrgId}/invitations`),
    enabled: Boolean(activeOrgId) && canManage,
  });

  const { data: joinRequests = [] } = useQuery({
    queryKey: ["org", "join-requests", activeOrgId],
    queryFn: () => apiRequest<OrganizationJoinRequestItem[]>(`/api/orgs/${activeOrgId}/join-requests?status_filter=PENDING`),
    enabled: Boolean(activeOrgId) && canManage,
  });

  const { data: locationAssignments = [] } = useQuery({
    queryKey: ["org", "location-assignments", activeOrgId],
    queryFn: () => apiRequest<OrganizationLocationAssignmentItem[]>(`/api/orgs/${activeOrgId}/location-assignments`),
    enabled: Boolean(activeOrgId),
  });

  const { data: sites = [] } = useQuery({
    queryKey: ["org", "sites", activeOrgId],
    queryFn: () => apiRequest<OrganizationSiteItem[]>(`/api/orgs/${activeOrgId}/sites`),
    enabled: Boolean(activeOrgId) && canManage,
  });

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
    enabled: Boolean(activeOrgId) && canManage,
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<OrganizationInvitationItem>(`/api/orgs/${activeOrgId}/invitations`, {
        method: "POST",
        body: JSON.stringify({ invited_email: inviteEmail.trim(), role_code: inviteRole }),
      }),
    onSuccess: (res) => {
      setInviteEmail("");
      setError("");
      if (res.dev_invitation_token) {
        setLastTokenNotice(`${res.invited_email}: ${res.dev_invitation_token}`);
      }
      void queryClient.invalidateQueries({ queryKey: ["org", "invitations", activeOrgId] });
    },
    onError: (err: any) => setError(err?.message || "Failed to send invitation."),
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({ memberId, payload }: { memberId: string; payload: { role_code?: string; status?: string } }) =>
      apiRequest(`/api/orgs/${activeOrgId}/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org", "members", activeOrgId] }),
    onError: (err: any) => setError(err?.message || "Failed to update member."),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/api/orgs/${activeOrgId}/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org", "members", activeOrgId] }),
    onError: (err: any) => setError(err?.message || "Failed to remove member."),
  });

  const cancelInviteMutation = useMutation({
    mutationFn: (invId: string) =>
      apiRequest(`/api/orgs/${activeOrgId}/invitations/${invId}/cancel`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org", "invitations", activeOrgId] }),
  });

  const respondJoinMutation = useMutation({
    mutationFn: ({
      reqId,
      status,
      assignedRoleCode,
    }: {
      reqId: string;
      status: "APPROVED" | "REJECTED";
      assignedRoleCode?: string;
    }) =>
      apiRequest(`/api/orgs/${activeOrgId}/join-requests/${reqId}/respond`, {
        method: "POST",
        body: JSON.stringify({
          status,
          assigned_role_code: assignedRoleCode,
        }),
      }),
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["org", "join-requests", activeOrgId] });
      void queryClient.invalidateQueries({ queryKey: ["org", "members", activeOrgId] });
    },
    onError: (err: any) => setError(err?.message || "Failed to process join request."),
  });

  const createAssignmentMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/location-assignments`, {
        method: "POST",
        body: JSON.stringify({
          user_id: assignUserId || members.find((m) => m.role_code !== "org_admin")?.user_id,
          site_id: assignSiteId || null,
          house_id: assignHouseId || null,
          role_scope: assignRoleScope,
        }),
      }),
    onSuccess: () => {
      setError("");
      setAssignSiteId("");
      setAssignHouseId("");
      void queryClient.invalidateQueries({ queryKey: ["org", "location-assignments", activeOrgId] });
    },
    onError: (err: any) => setError(err?.message || "Failed to save location assignment."),
  });

  const removeAssignmentMutation = useMutation({
    mutationFn: (assignmentId: string) =>
      apiRequest(`/api/orgs/${activeOrgId}/location-assignments/${assignmentId}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["org", "location-assignments", activeOrgId] }),
  });

  const createRoleMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/roles`, {
        method: "POST",
        body: JSON.stringify({
          role_code: newRoleCode.trim().toLowerCase(),
          name: newRoleName.trim(),
          permissions_json: newRolePerms,
        }),
      }),
    onSuccess: () => {
      setNewRoleCode("");
      setNewRoleName("");
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["org", "roles", activeOrgId] });
    },
    onError: (err: any) => setError(err?.message || "Failed to save role."),
  });

  if (!activeOrgId) return null;
  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("organization:members.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("organization:members.subtitle")}</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {lastTokenNotice && (
        <div className="p-3.5 rounded-xl bg-water-50 dark:bg-water-950/50 border border-water-200 dark:border-water-800 text-xs text-water-800 dark:text-water-200">
          <strong>{t("organization:members.inviteTokenCreated")}:</strong>{" "}
          <span className="font-mono select-all">{lastTokenNotice}</span>
        </div>
      )}

      {/* Invite New Member */}
      {canManage && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Mail className="w-4 h-4 text-water-600" />
            {t("organization:members.inviteTitle")}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
            }}
            className="grid sm:grid-cols-3 gap-3"
          >
            <input
              type="email"
              required
              className="wc-input py-2"
              placeholder={t("organization:members.emailPlaceholder")}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <select className="wc-select py-2" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              {roles.map((r) => (
                <option key={r.role_code} value={r.role_code}>
                  {r.name} ({r.role_code})
                </option>
              ))}
            </select>
            <button type="submit" disabled={inviteMutation.isPending} className="wc-btn-primary text-sm">
              <Plus className="w-4 h-4" />
              {t("organization:members.sendInvite")}
            </button>
          </form>
        </div>
      )}

      {/* Members Directory */}
      <div className="wc-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("organization:members.directoryTitle")}</h2>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              className="wc-input pl-9 py-1.5 text-xs"
              placeholder={t("organization:members.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead>
              <tr>
                <th>{t("organization:members.colMember")}</th>
                <th>{t("organization:members.colRole")}</th>
                <th>{t("organization:members.colStatus")}</th>
                <th>{t("organization:members.colJoined")}</th>
                {canManage && <th>{t("common:actions.actions")}</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <div className="font-semibold text-sm">{m.user_name}</div>
                    <div className="text-xs text-slate-500">{m.user_email}</div>
                  </td>
                  <td>
                    {canManage ? (
                      <select
                        className="wc-select py-1 text-xs w-auto"
                        value={m.role_code}
                        onChange={(e) =>
                          updateMemberMutation.mutate({
                            memberId: m.id,
                            payload: { role_code: e.target.value },
                          })
                        }
                      >
                        {roles.map((r) => (
                          <option key={r.role_code} value={r.role_code}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-semibold">{m.role_code}</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        m.status === "ACTIVE"
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="text-xs text-slate-500">{formatLocaleDateTime(m.joined_at, i18n.language)}</td>
                  {canManage && (
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            updateMemberMutation.mutate({
                              memberId: m.id,
                              payload: { status: m.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                            })
                          }
                          className="p-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title={m.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                        >
                          {m.status === "ACTIVE" ? <UserX className="w-3.5 h-3.5 text-amber-600" /> : <UserCheck className="w-3.5 h-3.5 text-emerald-600" />}
                        </button>
                        <button
                          onClick={() => removeMemberMutation.mutate(m.id)}
                          className="p-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600"
                          title="Remove from organization"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Join Requests */}
      {canManage && joinRequests.length > 0 && (
        <div className="wc-card p-5 space-y-3 border-water-200 dark:border-water-800">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-tealcare-600" />
            {t("organization:members.joinRequestsTitle", { count: joinRequests.length })}
          </h2>
          <div className="space-y-2.5">
            {joinRequests.map((req) => (
              <div
                key={req.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold">
                    {req.user_name} <span className="text-xs font-normal text-slate-500">({req.user_email})</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {t("organization:members.requestedRole")}: <strong>{req.requested_role_code}</strong>
                    {req.message ? ` · "${req.message}"` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="wc-select py-1 text-xs w-auto"
                    value={joinRoleOverrides[req.id] || req.requested_role_code}
                    onChange={(e) =>
                      setJoinRoleOverrides((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                  >
                    {roles.map((r) => (
                      <option key={r.role_code} value={r.role_code}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      respondJoinMutation.mutate({
                        reqId: req.id,
                        status: "APPROVED",
                        assignedRoleCode: joinRoleOverrides[req.id] || req.requested_role_code,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t("common:actions.approve")}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      respondJoinMutation.mutate({
                        reqId: req.id,
                        status: "REJECTED",
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <X className="w-3.5 h-3.5" />
                    {t("common:actions.reject")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Location-Scoped Member Assignments */}
      {(canManage || locationAssignments.length > 0) && (
        <div className="wc-card p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <MapPin className="w-4 h-4 text-water-600" />
              {t("organization:members.locationAssignTitle")}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t("organization:members.locationAssignSubtitle")}</p>
          </div>
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createAssignmentMutation.mutate();
              }}
              className="grid sm:grid-cols-4 gap-3"
            >
              <select
                className="wc-select py-2 text-xs"
                value={assignUserId || members.find((m) => m.role_code !== "org_admin")?.user_id || ""}
                onChange={(e) => setAssignUserId(e.target.value)}
              >
                {members
                  .filter((m) => m.status === "ACTIVE")
                  .map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.user_name} ({m.role_code})
                    </option>
                  ))}
              </select>
              <select
                className="wc-select py-2 text-xs"
                value={assignSiteId}
                onChange={(e) => setAssignSiteId(e.target.value)}
              >
                <option value="">{t("organization:members.selectSiteOpt")}</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.site_type})
                  </option>
                ))}
              </select>
              <select
                className="wc-select py-2 text-xs"
                value={assignHouseId}
                onChange={(e) => setAssignHouseId(e.target.value)}
              >
                <option value="">{t("organization:members.selectFacilityOpt")}</option>
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.house_name} ({h.property_id})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={(!assignSiteId && !assignHouseId) || createAssignmentMutation.isPending}
                className="wc-btn-secondary text-xs py-2"
              >
                <Plus className="w-3.5 h-3.5" />
                {t("organization:members.assignLocationBtn")}
              </button>
            </form>
          )}
          {locationAssignments.length > 0 && (
            <div className="space-y-2">
              {locationAssignments.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-xl border border-slate-100 dark:border-slate-800"
                >
                  <div>
                    <strong>{a.user_name}</strong> ({a.role_scope}) →{" "}
                    <span className="text-water-700 dark:text-water-300 font-medium">
                      {[a.site_name, a.house_name].filter(Boolean).join(" / ")}
                    </span>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => removeAssignmentMutation.mutate(a.id)}
                      className="text-rose-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      {t("common:actions.delete")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pending Invitations */}
      {canManage && invitations.length > 0 && (
        <div className="wc-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">{t("organization:members.invitationsListTitle")}</h2>
          <div className="space-y-2">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-2 text-xs py-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <span className="font-semibold">{inv.invited_email}</span> · {inv.role_code} ·{" "}
                  <span className="font-mono">{inv.status}</span>
                </div>
                {inv.status === "PENDING" && (
                  <button
                    onClick={() => cancelInviteMutation.mutate(inv.id)}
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

      {/* Custom Role Configuration (Bounded by Super Admin Permissions) */}
      {canManageRoles && (
        <div className="wc-card p-5 space-y-4">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-tealcare-600" />
            {t("organization:members.rolesTitle")}
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              className="wc-input py-2 text-xs font-mono"
              placeholder="role_code (e.g. lab_assistant)"
              value={newRoleCode}
              onChange={(e) => setNewRoleCode(e.target.value)}
            />
            <input
              type="text"
              className="wc-input py-2 text-xs"
              placeholder={t("organization:members.roleNamePlaceholder")}
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {permissions.map((p) => {
              const active = newRolePerms.includes(p.permission_key);
              return (
                <button
                  key={p.permission_key}
                  type="button"
                  onClick={() =>
                    setNewRolePerms((prev) =>
                      active ? prev.filter((x) => x !== p.permission_key) : [...prev, p.permission_key]
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                    active
                      ? "bg-water-600 text-white border-water-600"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!newRoleCode.trim() || !newRoleName.trim() || createRoleMutation.isPending}
              onClick={() => createRoleMutation.mutate()}
              className="wc-btn-secondary text-xs"
            >
              {t("organization:members.saveRoleBtn")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
