import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { History } from "lucide-react";
import { apiRequest } from "../services/api";
import type { House, TrendPoint, WaterTest } from "../types";
import { DataSourceBadge, ScreeningBadge } from "../components/StatusBadge";

export const HistoryPage: React.FC = () => {
  const [houseId, setHouseId] = useState("");
  const [method, setMethod] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly">("daily");

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const params = new URLSearchParams();
  if (houseId) params.set("house_id", houseId);
  if (method) params.set("testing_method", method);
  if (sourceType) params.set("data_source_type", sourceType);
  if (resultFilter) params.set("screening_result", resultFilter);

  const { data: tests = [], isLoading } = useQuery({
    queryKey: ["water-tests", houseId, method, sourceType, resultFilter],
    queryFn: () => apiRequest<WaterTest[]>(`/api/water-tests?${params.toString()}`),
  });

  const trendParams = new URLSearchParams({ granularity });
  if (houseId) trendParams.set("house_id", houseId);

  const { data: trends } = useQuery({
    queryKey: ["trends", granularity, houseId],
    queryFn: () => apiRequest<{ points: TrendPoint[] }>(`/api/dashboard/trends?${trendParams.toString()}`),
  });

  const comparisonData = tests
    .slice(0, 10)
    .reverse()
    .map((t) => ({
      name: t.test_code.slice(-6),
      pH: t.ph,
      Turbidity: t.turbidity_ntu,
      TDS_Scaled: Number((t.tds_ppm / 100).toFixed(2)),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Historical Water Readings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Immutable chronological log of every completed manual and IoT test with trend charts
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          {(["daily", "weekly", "monthly"] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGranularity(g)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                granularity === g ? "bg-water-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <select
          value={houseId}
          onChange={(e) => setHouseId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Houses</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Methods</option>
          <option value="MANUAL">Manual</option>
          <option value="IOT">IoT</option>
        </select>
        <select
          value={sourceType}
          onChange={(e) => setSourceType(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Data Sources</option>
          <option value="MANUAL">Manual</option>
          <option value="REAL_IOT">Real IoT</option>
          <option value="SIMULATED">Simulated</option>
        </select>
        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Screening Results</option>
          <option value="Within acceptable limits">Within acceptable limits</option>
          <option value="Requires attention">Requires attention</option>
          <option value="Outside reference limits">Outside reference limits</option>
        </select>
      </div>

      {/* Trend & Comparison Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3 capitalize">
            {granularity} Water-Quality Trend
          </h2>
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
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-xl">
              No trend data for selected filters.
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Recent Parameter Comparison (TDS shown in ×100 ppm)
          </h2>
          {comparisonData.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="pH" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Turbidity" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="TDS_Scaled" name="TDS (×100 ppm)" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-xl">
              No comparison records yet.
            </div>
          )}
        </div>
      </div>

      {/* Immutable History Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <History className="w-4 h-4 text-water-600" />
          <h2 className="text-base font-bold text-slate-900">
            Test Records ({tests.length})
          </h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500">Loading history...</div>
        ) : tests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No matching water-quality tests found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Test Code</th>
                  <th className="px-4 py-3 text-left">House</th>
                  <th className="px-4 py-3 text-left">Source</th>
                  <th className="px-4 py-3 text-left">pH / Turb / TDS</th>
                  <th className="px-4 py-3 text-left">Data Origin</th>
                  <th className="px-4 py-3 text-left">Screening Result</th>
                  <th className="px-4 py-3 text-left">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tests.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-semibold text-water-700">
                      <Link to={`/tests/${t.id}`} className="hover:underline">
                        {t.test_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">{t.house_name || t.property_id}</td>
                    <td className="px-4 py-3 text-slate-600">{t.water_source_label}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {t.ph} | {t.turbidity_ntu} NTU | {t.tds_ppm} ppm
                    </td>
                    <td className="px-4 py-3">
                      <DataSourceBadge sourceType={t.data_source_type} isSample={t.is_sample_data} />
                    </td>
                    <td className="px-4 py-3">
                      <ScreeningBadge status={t.overall_screening_result} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(t.tested_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
