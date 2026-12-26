import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Droplets,
  FlaskConical,
  MapPin,
  ShieldAlert,
  Users,
} from "lucide-react";
import { apiRequest } from "../../services/api";
import type { OrganizationItem, PlatformOverviewResponse } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { formatLocaleDateTime } from "../../i18n/helpers";

export const SuperAdminOverviewPage: React.FC = () => {
  const { t, i18n } = useTranslation(["platform", "common"]);

  const { data: overview, isLoading } = useQuery({
    queryKey: ["super-admin", "overview"],
    queryFn: () => apiRequest<PlatformOverviewResponse>("/api/super-admin/overview"),
  });

  const { data: pendingOrgs = [] } = useQuery({
    queryKey: ["super-admin", "orgs", "PENDING_APPROVAL"],
    queryFn: () => apiRequest<OrganizationItem[]>("/api/super-admin/organizations?status=PENDING_APPROVAL"),
  });

  if (isLoading || !overview) {
    return <PageSkeleton cards={6} />;
  }

  const kpiCards = [
    {
      label: t("platform:overview.kpi.totalOrgs"),
      value: overview.total_organizations,
      sub: `${overview.active_organizations} ${t("platform:status.active")}`,
      icon: Building2,
      color: "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400",
    },
    {
      label: t("platform:overview.kpi.pendingApprovals"),
      value: overview.pending_approvals,
      sub: `${overview.suspended_organizations} ${t("platform:status.suspended")}`,
      icon: Clock,
      color: "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400",
    },
    {
      label: t("platform:overview.kpi.totalUsers"),
      value: overview.total_users,
      sub: `${overview.active_users} ${t("platform:status.active")} · ${overview.pending_invitations} ${t("platform:overview.invites")}`,
      icon: Users,
      color: "bg-water-50 dark:bg-water-950/60 text-water-600 dark:text-water-400",
    },
    {
      label: t("platform:overview.kpi.sitesAndFacilities"),
      value: overview.total_sites + overview.total_facilities,
      sub: `${overview.total_sites} ${t("platform:overview.sites")} · ${overview.total_facilities} ${t("platform:overview.facilities")}`,
      icon: MapPin,
      color: "bg-tealcare-50 dark:bg-tealcare-900/40 text-tealcare-600 dark:text-tealcare-400",
    },
    {
      label: t("platform:overview.kpi.sourcesAndPoints"),
      value: overview.total_water_sources + overview.total_sampling_points,
      sub: `${overview.total_water_sources} ${t("platform:overview.sources")} · ${overview.total_sampling_points} ${t("platform:overview.points")}`,
      icon: Droplets,
      color: "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400",
    },
    {
      label: t("platform:overview.kpi.testsAndIot"),
      value: overview.total_water_tests,
      sub: `${overview.active_iot_devices} / ${overview.total_iot_devices} ${t("platform:overview.activeIot")}`,
      icon: FlaskConical,
      color: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("platform:overview.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:overview.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/super-admin/organizations" className="wc-btn-primary text-xs py-2 px-3.5">
            {t("platform:overview.manageOrganizations")}
          </Link>
          <Link to="/super-admin/system-health" className="wc-btn-secondary text-xs py-2 px-3.5">
            <Activity className="w-3.5 h-3.5" />
            {t("platform:nav.systemHealth")}
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="wc-card p-5 flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
                <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{k.value}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{k.sub}</div>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${k.color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Pending Organization Approvals */}
        <div className="wc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              {t("platform:overview.pendingQueueTitle")}
            </h2>
            <Link to="/super-admin/organizations" className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              {t("common:actions.viewAll")}
            </Link>
          </div>
          {pendingOrgs.length === 0 ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-6 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              {t("platform:overview.noPendingOrgs")}
            </div>
          ) : (
            <div className="space-y-3">
              {pendingOrgs.slice(0, 6).map((org) => (
                <div
                  key={org.id}
                  className="p-3.5 rounded-xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/20 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{org.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {org.organization_type_name} · {org.org_code} · {org.district || org.state || "-"}
                    </div>
                  </div>
                  <Link
                    to="/super-admin/organizations"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shrink-0"
                  >
                    {t("platform:actions.review")}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* System Notifications */}
        <div className="wc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-500" />
              {t("platform:overview.systemNotificationsTitle")}
            </h2>
          </div>
          {overview.system_notifications.length === 0 ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {t("platform:overview.noSystemNotifs")}
            </div>
          ) : (
            <div className="space-y-2.5">
              {overview.system_notifications.map((n) => (
                <div key={n.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</span>
                    <span className="text-[11px] text-slate-400">{formatLocaleDateTime(n.created_at, i18n.language)}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Platform Activities */}
      <div className="wc-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-500" />
            {t("platform:overview.recentAuditTitle")}
          </h2>
          <Link to="/super-admin/audit-logs" className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
            {t("common:actions.viewAll")}
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead>
              <tr>
                <th>{t("platform:audit.action")}</th>
                <th>{t("platform:audit.entity")}</th>
                <th>{t("platform:audit.actorRole")}</th>
                <th>{t("platform:audit.timestamp")}</th>
              </tr>
            </thead>
            <tbody>
              {overview.recent_activities.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">{a.action}</td>
                  <td className="text-xs">{a.entity_type}</td>
                  <td className="text-xs uppercase">{a.actor_role || "-"}</td>
                  <td className="text-xs text-slate-500">{formatLocaleDateTime(a.created_at, i18n.language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
