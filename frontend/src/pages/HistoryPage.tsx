import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { ChevronLeft, ChevronRight, History, Search } from "lucide-react";
import { apiRequest } from "../services/api";
import type { House, TrendPoint, WaterTest } from "../types";
import { DataSourceBadge, ScreeningBadge } from "../components/StatusBadge";
import { useChartTheme } from "../utils/chartTheme";
import { formatLocaleDateTime, translateScreeningStatus, translateSystemText, translateWaterSource } from "../i18n/helpers";

export const HistoryPage: React.FC = () => {
  const { t, i18n } = useTranslation(["analytics", "common"]);
  const chartTheme = useChartTheme();
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;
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

  const phKey = t("common:parameters.pH");
  const turbKey = t("analytics:history.charts.turbidity");
  const filteredTests = tests.filter((tItem) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      tItem.test_code.toLowerCase().includes(q) ||
      (tItem.house_name || "").toLowerCase().includes(q) ||
      (tItem.water_source_label || "").toLowerCase().includes(q)
    );
  });
  const totalPages = Math.max(1, Math.ceil(filteredTests.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedTests = filteredTests.slice((safePage - 1) * pageSize, safePage * pageSize);

  const comparisonData = filteredTests
    .slice(0, 10)
    .reverse()
    .map((testItem) => ({
      name: testItem.test_code.slice(-6),
      [phKey]: testItem.ph,
      [turbKey]: testItem.turbidity_ntu,
      TDS_Scaled: Number((testItem.tds_ppm / 100).toFixed(2)),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("analytics:history.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("analytics:history.subtitle")}
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
          {(["daily", "weekly", "monthly"] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGranularity(g)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                granularity === g
                  ? "bg-water-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t(`analytics:history.granularities.${g}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="wc-card p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            className="wc-input pl-9 py-2 text-xs"
            placeholder={t("analytics:history.filters.searchPlaceholder")}
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select value={houseId} onChange={(e) => setHouseId(e.target.value)} className="wc-select py-2">
          <option value="">{t("analytics:history.filters.allHouses")}</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="wc-select py-2">
          <option value="">{t("analytics:history.filters.allMethods")}</option>
          <option value="MANUAL">{t("analytics:history.filters.manual")}</option>
          <option value="IOT">{t("analytics:history.filters.iot")}</option>
        </select>
        <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} className="wc-select py-2">
          <option value="">{t("analytics:history.filters.allDataSources")}</option>
          <option value="MANUAL">{t("analytics:history.filters.manual")}</option>
          <option value="REAL_IOT">{t("analytics:history.filters.realIot")}</option>
          <option value="SIMULATED">{t("analytics:history.filters.simulated")}</option>
        </select>
        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value)}
          className="wc-select py-2"
        >
          <option value="">{t("analytics:history.filters.allResults")}</option>
          <option value="Within acceptable limits">
            {translateScreeningStatus("Within acceptable limits", t)}
          </option>
          <option value="Requires attention">
            {translateScreeningStatus("Requires attention", t)}
          </option>
          <option value="Outside reference limits">
            {translateScreeningStatus("Outside reference limits", t)}
          </option>
        </select>
      </div>

      {/* Trend & Comparison Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("analytics:history.charts.trendTitle", {
              granularity: t(`analytics:history.granularities.${granularity}`),
            })}
          </h2>
          {trends && trends.points.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.points}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis dataKey="period" tick={chartTheme.axisTick} fontSize={11} />
                  <YAxis yAxisId="left" tick={chartTheme.axisTick} fontSize={11} />
                  <YAxis yAxisId="right" orientation="right" tick={chartTheme.axisTick} fontSize={11} />
                  <Tooltip contentStyle={chartTheme.tooltipStyle} />
                  <Legend wrapperStyle={chartTheme.legendStyle} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="avg_ph"
                    name={t("analytics:history.charts.avgPh")}
                    stroke="#0284c7"
                    strokeWidth={2}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="avg_turbidity_ntu"
                    name={t("analytics:history.charts.turbidity")}
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avg_tds_ppm"
                    name={t("analytics:history.charts.tds")}
                    stroke="#14b8a6"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 wc-card-muted">
              {t("analytics:history.charts.emptyTrend")}
            </div>
          )}
        </div>

        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("analytics:history.charts.comparisonTitle")}
          </h2>
          {comparisonData.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis dataKey="name" tick={chartTheme.axisTick} fontSize={11} />
                  <YAxis tick={chartTheme.axisTick} fontSize={11} />
                  <Tooltip contentStyle={chartTheme.tooltipStyle} />
                  <Legend wrapperStyle={chartTheme.legendStyle} />
                  <Bar dataKey={phKey} fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey={turbKey} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="TDS_Scaled"
                    name={t("analytics:history.charts.tdsScaled")}
                    fill="#14b8a6"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 wc-card-muted">
              {t("analytics:history.charts.emptyComparison")}
            </div>
          )}
        </div>
      </div>

      {/* Immutable History Table */}
      <div className="wc-table-wrap">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <History className="w-4 h-4 text-water-600 dark:text-water-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t("analytics:history.table.title", { count: tests.length })}
          </h2>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400">
            {t("analytics:history.table.loading")}
          </div>
        ) : tests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t("analytics:history.table.empty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="wc-table">
              <thead className="wc-table-head">
                <tr>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colCode")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colHouse")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colSource")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colReadings")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colOrigin")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colAi")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colResult")}</th>
                  <th className="px-4 py-3 text-left">{t("analytics:history.table.colDate")}</th>
                </tr>
              </thead>
              <tbody className="wc-table-body">
                {pagedTests.map((testItem) => (
                  <tr key={testItem.id} className="wc-table-row">
                    <td className="px-4 py-3 font-semibold text-water-700 dark:text-water-400">
                      <Link to={`/tests/${testItem.id}`} className="hover:underline">
                        {testItem.test_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900 dark:text-slate-100">
                      {testItem.house_name || testItem.property_id}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {translateWaterSource(testItem.water_source_label, t)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {testItem.ph} | {testItem.turbidity_ntu} NTU | {testItem.tds_ppm} ppm
                    </td>
                    <td className="px-4 py-3">
                      <DataSourceBadge
                        sourceType={testItem.data_source_type}
                        isSample={testItem.is_sample_data}
                      />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {testItem.ml_status === "AVAILABLE" && testItem.ml_prediction?.predicted_label
                        ? translateSystemText(testItem.ml_prediction.predicted_label, i18n.language)
                        : t("common:states.na")}
                    </td>
                    <td className="px-4 py-3">
                      <ScreeningBadge status={testItem.overall_screening_result} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {formatLocaleDateTime(testItem.tested_at, i18n.language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {t("analytics:history.table.pageLabel", { page: safePage, total: totalPages })}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="wc-btn-secondary py-1 px-2.5 text-xs disabled:opacity-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="wc-btn-secondary py-1 px-2.5 text-xs disabled:opacity-50"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
