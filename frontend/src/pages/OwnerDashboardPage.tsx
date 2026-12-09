import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  FileText,
  FlaskConical,
  PlusCircle,
  ShieldAlert,
} from "lucide-react";
import { apiRequest } from "../services/api";
import type { DashboardSummary, House, TrendPoint } from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";

export const OwnerDashboardPage: React.FC = () => {
  const [houseFilter, setHouseFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const params = new URLSearchParams();
  if (houseFilter) params.set("house_id", houseFilter);
  if (dateFrom) params.set("date_from", new Date(dateFrom).toISOString());
  if (dateTo) params.set("date_to", new Date(`${dateTo}T23:59:59`).toISOString());

  const { data: summary, isLoading } = useQuery({
    queryKey: ["dashboard", "owner", houseFilter, dateFrom, dateTo],
    queryFn: () => apiRequest<DashboardSummary>(`/api/dashboard/summary?${params.toString()}`),
  });

  const { data: trends } = useQuery({
    queryKey: ["dashboard", "trends", "daily", houseFilter, dateFrom, dateTo],
    queryFn: () =>
      apiRequest<{ points: TrendPoint[] }>(
        `/api/dashboard/trends?granularity=daily&${params.toString()}`
      ),
  });

  if (isLoading || !summary) {
    return <div className="p-8 text-center text-slate-500">Loading owner dashboard...</div>;
  }

  const latest = summary.latest_reading;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">House Owner Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor residential water screening results, trends, reports, and notifications
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MLStatusBadge
            mlStatus={summary.ml_status.ml_status}
            displayMessage={summary.ml_status.display_message}
          />
          <Link
            to="/testing"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95"
          >
            <FlaskConical className="w-4 h-4" />
            New Water Test
          </Link>
        </div>
      </div>

      {summary.has_sample_data && (
        <div className="rounded-xl bg-purple-50 border border-purple-200 px-4 py-2.5 text-xs text-purple-800">
          <strong>Note:</strong> Your workspace contains clearly marked{" "}
          <span className="font-semibold">[SAMPLE DATA] / SIMULATED</span> records for
          demonstration alongside real manual tests.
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
            <option value="">All My Houses</option>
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

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Total Houses</span>
            <Building2 className="w-4 h-4 text-water-600" />
          </div>
          <div className="text-2xl font-bold mt-2">{summary.total_houses}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Total Water Tests</span>
            <FlaskConical className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="text-2xl font-bold mt-2">{summary.total_tests}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Acceptable Limits</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2">
            {summary.assessment_counts.acceptable}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Requires Attention</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-2">
            {summary.assessment_counts.requires_attention}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Outside Limits</span>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-2">
            {summary.assessment_counts.outside_limits}
          </div>
        </div>
      </div>

      {/* Treatment & Post-Treatment Retesting Overview */}
      {summary.treatment_summary && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Treatment & Before-and-After Retesting Status
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                Treatments Completed: {summary.treatment_summary.completed_treatments}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                Improved: {summary.treatment_summary.improvement_counts.improved}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-semibold">
                Pending Retests: {summary.treatment_summary.pending_retests_count}
              </span>
            </div>
          </div>

          {summary.treatment_summary.pending_retests.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
              <div className="text-xs font-bold text-amber-900">
                Pending Post-Treatment Retesting
              </div>
              <div className="flex flex-wrap gap-2">
                {summary.treatment_summary.pending_retests.map((pr) => (
                  <Link
                    key={pr.treatment_id}
                    to={`/treatments/${pr.treatment_id}/post-test`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100"
                  >
                    {pr.house_name}: {pr.treatment_method} → Perform Post-Treatment Water Test
                  </Link>
                ))}
              </div>
            </div>
          )}

          {summary.treatment_summary.recent_comparisons.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {summary.treatment_summary.recent_comparisons.map((cmp) => (
                <Link
                  key={cmp.id}
                  to={`/comparisons/${cmp.id}`}
                  className="rounded-xl border border-slate-200 p-3 hover:border-water-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-water-700">{cmp.comparison_code}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                      {cmp.overall_outcome}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {cmp.house_name} • {cmp.post_treatment_screening_result}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Latest Reading & Trend Chart */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Latest Water Reading</h2>
              {latest && <DataSourceBadge sourceType={latest.data_source_type} isSample={latest.is_sample_data} />}
            </div>

            {latest ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{latest.house_name}</div>
                    <div className="text-xs text-slate-500">
                      {latest.water_source_label} • {new Date(latest.tested_at).toLocaleString()}
                    </div>
                  </div>
                  <ScreeningBadge status={latest.overall_screening_result} />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-xs text-slate-500">pH</div>
                    <div className="text-xl font-bold text-slate-900 mt-0.5">{latest.ph}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-xs text-slate-500">Turbidity</div>
                    <div className="text-xl font-bold text-slate-900 mt-0.5">
                      {latest.turbidity_ntu} <span className="text-xs font-normal">NTU</span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-xs text-slate-500">TDS</div>
                    <div className="text-xl font-bold text-slate-900 mt-0.5">
                      {latest.tds_ppm} <span className="text-xs font-normal">ppm</span>
                    </div>
                  </div>
                </div>

                <Link
                  to={`/tests/${latest.id}`}
                  className="inline-flex items-center text-xs font-semibold text-water-600 hover:text-water-700"
                >
                  View Full Screening Analysis & Recommendations →
                </Link>
              </div>
            ) : (
              <div className="mt-8 text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                <p className="text-sm text-slate-600">No water tests recorded yet.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <Link
                    to="/houses/new"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Add House
                  </Link>
                  <Link
                    to="/testing"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white water-gradient"
                  >
                    Run First Test
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Water Quality Trend (Daily Averages)</h2>
            <Link to="/history" className="text-xs font-semibold text-water-600 hover:underline">
              Explore Detailed Trends
            </Link>
          </div>
          {trends && trends.points.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.points}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" fontSize={11} />
                  <YAxis yAxisId="left" fontSize={11} />
                  <YAxis yAxisId="right" orientation="right" fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="left" type="monotone" dataKey="avg_ph" name="Avg pH" stroke="#0284c7" strokeWidth={2} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="avg_turbidity_ntu"
                    name="Turbidity (NTU)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avg_tds_ppm"
                    name="TDS (ppm)"
                    stroke="#0d9488"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Complete manual or simulated tests to plot pH, turbidity, and TDS trends.
            </div>
          )}
        </div>
      </div>

      {/* Recent Reports & Notifications */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-water-600" />
              <h2 className="text-base font-bold text-slate-900">Recent Screening Reports</h2>
            </div>
            <Link to="/reports" className="text-xs font-semibold text-water-600 hover:underline">
              All Reports
            </Link>
          </div>
          {summary.recent_reports.length === 0 ? (
            <p className="text-sm text-slate-500">No PDF screening reports generated yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.recent_reports.map((rep) => (
                <Link
                  key={rep.id}
                  to={`/reports/${rep.id}/preview`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:border-water-300"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{rep.report_number}</div>
                    <div className="text-xs text-slate-500">
                      {rep.house_name} • {new Date(rep.generated_at).toLocaleDateString()}
                    </div>
                  </div>
                  <ScreeningBadge status={rep.overall_screening_result} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-water-600" />
              <h2 className="text-base font-bold text-slate-900">Recent Notifications</h2>
            </div>
            <Link to="/notifications" className="text-xs font-semibold text-water-600 hover:underline">
              View All ({summary.unread_notifications} unread)
            </Link>
          </div>
          {summary.recent_notifications.length === 0 ? (
            <p className="text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.recent_notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl border p-3 ${
                    n.is_read ? "border-slate-200 bg-white" : "border-water-200 bg-water-50/40"
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <LimitationBanner />
    </div>
  );
};
