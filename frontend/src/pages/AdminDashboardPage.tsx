import React, { useState } from "react";
import { Link } from "react-router-dom";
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

const PIE_COLORS = ["#059669", "#d97706", "#dc2626"];

export const AdminDashboardPage: React.FC = () => {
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

  if (isLoading || !summary) {
    return <div className="p-8 text-center text-slate-500">Loading administrator dashboard...</div>;
  }

  const adminStats = summary.admin_stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Administrator Control Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Platform-wide properties, user access governance, water tests, and audit trails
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-water-50 text-water-700 border border-water-200 hover:bg-water-100"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {seedMutation.isPending ? "Seeding..." : "Load Sample Demo Data"}
          </button>
        </div>
      </div>

      {seedMessage && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-500 mb-1">Filter by House</label>
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="">All Registered Houses</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_name} ({h.property_id})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Total Users", value: adminStats?.total_users ?? 0, icon: Users, color: "text-water-600 bg-water-50" },
          { label: "Total Houses", value: summary.total_houses, icon: Building2, color: "text-tealcare-600 bg-tealcare-50" },
          { label: "Water Tests", value: summary.total_tests, icon: FlaskConical, color: "text-cyan-600 bg-cyan-50" },
          { label: "PDF Reports", value: summary.total_reports, icon: FileText, color: "text-indigo-600 bg-indigo-50" },
          { label: "IoT Devices", value: summary.total_iot_devices, icon: Cpu, color: "text-purple-600 bg-purple-50" },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{card.value}</div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-4">User Role Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={adminStats?.user_distribution || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="role" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="count" fill="#0284c7" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-4">Screening Assessment Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={adminStats?.assessment_distribution || []}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  outerRadius={88}
                  label
                >
                  {(adminStats?.assessment_distribution || []).map((_, index) => (
                    <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* User Access Management */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">User Access & Role Management</h2>
          </div>
          <span className="text-xs text-slate-500">{users.length} accounts</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left">User</th>
                <th className="px-5 py-3 text-left">Email</th>
                <th className="px-5 py-3 text-left">Role</th>
                <th className="px-5 py-3 text-left">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-medium text-slate-900">{u.full_name}</td>
                  <td className="px-5 py-3 text-slate-600">{u.email}</td>
                  <td className="px-5 py-3">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        updateUserMutation.mutate({ userId: u.id, payload: { role: e.target.value } })
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="owner">Owner</option>
                      <option value="tenant">Tenant</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        u.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {u.is_active ? "Active" : "Suspended"}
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
                      className="text-xs font-semibold text-water-600 hover:text-water-800"
                    >
                      {u.is_active ? "Suspend" : "Activate"}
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
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">Recent Audit Activity</h2>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {(adminStats?.recent_activity || []).length === 0 ? (
              <p className="text-sm text-slate-500">No audit events recorded yet.</p>
            ) : (
              adminStats?.recent_activity.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800">{log.action}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {log.entity_type} • Role: {log.actor_role || "system"}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Recent Water Tests</h2>
            <Link to="/history" className="text-xs font-semibold text-water-600 hover:underline">
              View All
            </Link>
          </div>
          <div className="space-y-3">
            {summary.recent_tests.length === 0 ? (
              <p className="text-sm text-slate-500">No water tests recorded yet.</p>
            ) : (
              summary.recent_tests.map((t) => (
                <Link
                  key={t.id}
                  to={`/tests/${t.id}`}
                  className="block rounded-xl border border-slate-200 p-3 hover:border-water-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {t.house_name || t.property_id}
                    </span>
                    <ScreeningBadge status={t.overall_screening_result} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    pH {t.ph} • {t.turbidity_ntu} NTU • {t.tds_ppm} ppm • {t.data_source_type}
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
