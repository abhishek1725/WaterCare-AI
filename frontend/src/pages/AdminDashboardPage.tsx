import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Building2,
  CheckCircle2,
  Cpu,
  FileText,
  FlaskConical,
  Shield,
  Sparkles,
  Users,
} from "lucide-react";
import { apiRequest } from "../services/api";
import type { DashboardSummary, House, UserProfile } from "../types";
import { MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { PageSkeleton } from "../components/LoadingSkeleton";
import { useChartTheme } from "../utils/chartTheme";
import {
  formatLocaleDateTime,
  translateRole,
  translateScreeningStatus,
} from "../i18n/helpers";

const PIE_COLORS = ["#059669", "#d97706", "#dc2626"];

export const AdminDashboardPage: React.FC = () => {
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const queryClient = useQueryClient();
  const [houseFilter, setHouseFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [seedMessage, setSeedMessage] = useState("");

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const summaryParams = new URLSearchParams();
  if (houseFilter) summaryParams.set("house_id", houseFilter);
  if (dateFrom) summaryParams.set("date_from", new Date(dateFrom).toISOString());
  if (dateTo) summaryParams.set("date_to", new Date(`${dateTo}T23:59:59`).toISOString());

  const { data: summary, isLoading } = useQuery({
    queryKey: ["dashboard", "admin", houseFilter, dateFrom, dateTo],
    queryFn: () => apiRequest<DashboardSummary>(`/api/dashboard/summary?${summaryParams.toString()}`),
  });

  const { data: users = [] } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => apiRequest<UserProfile[]>("/api/admin/users"),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: { role?: string; is_active?: boolean } }) =>
      apiRequest<UserProfile>(`/api/admin/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const seedMutation = useMutation({
    mutationFn: () => apiRequest<{ message: string }>("/api/admin/seed-demo", { method: "POST" }),
    onSuccess: (res) => {
      setSeedMessage(res.message);
      void queryClient.invalidateQueries();
    },
  });

  const chartTheme = useChartTheme();

  if (isLoading || !summary) {
    return <PageSkeleton cards={5} />;
  }

  const adminStats = summary.admin_stats;
  const userDistData = (adminStats?.user_distribution || []).map((item) => ({
    ...item,
    roleLabel: translateRole(item.role, t),
  }));
  const assessmentDistData = (adminStats?.assessment_distribution || []).map((item) => ({
    ...item,
    categoryLabel: translateScreeningStatus(item.category, t),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("dashboard:admin.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("dashboard:admin.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MLStatusBadge
            mlStatus={summary.ml_status.ml_status}
            displayMessage={summary.ml_status.display_message}
          />
          <button
            onClick={() => seedMutation.mutate()}
            disabled={seedMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 hover:bg-water-100 dark:hover:bg-water-900/50 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {seedMutation.isPending ? t("dashboard:admin.seeding") : t("dashboard:admin.loadDemo")}
          </button>
        </div>
      </div>

      {seedMessage && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 p-3.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {/* Filters */}
      <div className="wc-card p-4 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t("dashboard:filters.house")}
          </label>
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="wc-select py-2"
          >
            <option value="">{t("dashboard:filters.allRegisteredHouses")}</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_name} ({h.property_id})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t("dashboard:filters.fromDate")}
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="wc-input py-2 w-auto"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t("dashboard:filters.toDate")}
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="wc-input py-2 w-auto"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: t("dashboard:admin.kpi.totalUsers"),
            value: adminStats?.total_users ?? 0,
            icon: Users,
            color: "text-water-600 dark:text-water-400 bg-water-50 dark:bg-water-950/60",
          },
          {
            label: t("dashboard:admin.kpi.totalHouses"),
            value: summary.total_houses,
            icon: Building2,
            color: "text-tealcare-600 dark:text-tealcare-400 bg-tealcare-50 dark:bg-tealcare-900/40",
          },
          {
            label: t("dashboard:admin.kpi.waterTests"),
            value: summary.total_tests,
            icon: FlaskConical,
            color: "text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/60",
          },
          {
            label: t("dashboard:admin.kpi.pdfReports"),
            value: summary.total_reports,
            icon: FileText,
            color: "text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60",
          },
          {
            label: t("dashboard:admin.kpi.iotDevices"),
            value: summary.total_iot_devices,
            icon: Cpu,
            color: "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/60",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="wc-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
            {t("dashboard:admin.charts.userDist")}
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={userDistData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                <XAxis dataKey="roleLabel" tick={chartTheme.axisTick} fontSize={12} />
                <YAxis allowDecimals={false} tick={chartTheme.axisTick} fontSize={12} />
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
                <Bar dataKey="count" fill="#0284c7" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
            {t("dashboard:admin.charts.assessmentDist")}
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={assessmentDistData}
                  dataKey="count"
                  nameKey="categoryLabel"
                  cx="50%"
                  cy="50%"
                  outerRadius={88}
                  label
                >
                  {assessmentDistData.map((_, index) => (
                    <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* User Access Management */}
      <div className="wc-table-wrap">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:admin.users.title")}
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t("dashboard:admin.users.accountsCount", { count: users.length })}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="wc-table">
            <thead className="wc-table-head">
              <tr>
                <th className="px-5 py-3 text-left">{t("dashboard:admin.users.colUser")}</th>
                <th className="px-5 py-3 text-left">{t("dashboard:admin.users.colEmail")}</th>
                <th className="px-5 py-3 text-left">{t("dashboard:admin.users.colRole")}</th>
                <th className="px-5 py-3 text-left">{t("dashboard:admin.users.colStatus")}</th>
                <th className="px-5 py-3 text-right">{t("dashboard:admin.users.colActions")}</th>
              </tr>
            </thead>
            <tbody className="wc-table-body">
              {users.map((u) => (
                <tr key={u.id} className="wc-table-row">
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {u.full_name}
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">{u.email}</td>
                  <td className="px-5 py-3">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        updateUserMutation.mutate({ userId: u.id, payload: { role: e.target.value } })
                      }
                      className="wc-select py-1 w-auto text-xs"
                    >
                      <option value="owner">{t("common:roles.owner")}</option>
                      <option value="tenant">{t("common:roles.tenant")}</option>
                      <option value="admin">{t("common:roles.admin")}</option>
                    </select>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        u.is_active
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {u.is_active ? t("dashboard:admin.users.active") : t("dashboard:admin.users.suspended")}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() =>
                        updateUserMutation.mutate({
                          userId: u.id,
                          payload: { is_active: !u.is_active },
                        })
                      }
                      className="text-xs font-semibold text-water-600 dark:text-water-400 hover:text-water-800 dark:hover:text-water-300"
                    >
                      {u.is_active ? t("dashboard:admin.users.suspend") : t("dashboard:admin.users.activate")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs & Recent Tests */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:admin.audit.title")}
            </h2>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {(adminStats?.recent_activity || []).length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("dashboard:admin.audit.empty")}
              </p>
            ) : (
              adminStats?.recent_activity.map((log) => (
                <div
                  key={log.id}
                  className="wc-card-muted p-3 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {log.action}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {log.entity_type} • {t("dashboard:admin.audit.rolePrefix")}{" "}
                      {translateRole(log.actor_role || "system", t)}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                    {formatLocaleDateTime(log.created_at, i18n.language)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="wc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("dashboard:admin.recentTests.title")}
            </h2>
            <Link
              to="/history"
              className="text-xs font-semibold text-water-600 dark:text-water-400 hover:underline"
            >
              {t("common:actions.viewAll")}
            </Link>
          </div>
          <div className="space-y-3">
            {summary.recent_tests.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("dashboard:admin.recentTests.empty")}
              </p>
            ) : (
              summary.recent_tests.map((tItem) => (
                <Link key={tItem.id} to={`/tests/${tItem.id}`} className="wc-card-hover block p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {tItem.house_name || tItem.property_id}
                    </span>
                    <ScreeningBadge status={tItem.overall_screening_result} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    pH {tItem.ph} • {tItem.turbidity_ntu} NTU • {tItem.tds_ppm} ppm • {tItem.data_source_type}
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
