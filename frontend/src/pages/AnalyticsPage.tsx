import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Info,
  PlusCircle,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { AnalyticsTrendsResponse, House } from "../types";
import { ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";
import { PageSkeleton } from "../components/LoadingSkeleton";
import { useChartTheme } from "../utils/chartTheme";
import {
  formatLocaleDate,
  translateDirection,
  translateOutcome,
  translateParameterName,
  translateScreeningStatus,
  translateSystemText,
  translateTreatmentMethod,
  translateWaterSource,
} from "../i18n/helpers";

type PresetOption = "7d" | "30d" | "3m" | "6m" | "all" | "custom";

export const AnalyticsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["analytics", "common", "treatment"]);
  const { activeOrgId } = useAuth();
  const [searchParams] = useSearchParams();
  const chartTheme = useChartTheme();

  const [preset, setPreset] = useState<PresetOption>("30d");
  const [houseId, setHouseId] = useState(searchParams.get("houseId") || "");
  const [waterSourceId, setWaterSourceId] = useState("");
  const [testingMethod, setTestingMethod] = useState<"" | "MANUAL" | "IOT">("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: houses = [] } = useQuery({
    queryKey: ["houses", activeOrgId],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  const queryParams = new URLSearchParams();
  if (houseId) queryParams.set("house_id", houseId);
  if (waterSourceId) queryParams.set("water_source_id", waterSourceId);
  if (testingMethod) queryParams.set("testing_method", testingMethod);
  if (preset && preset !== "all") queryParams.set("preset", preset);
  if (preset === "custom") {
    if (dateFrom) queryParams.set("date_from", new Date(dateFrom).toISOString());
    if (dateTo) queryParams.set("date_to", new Date(`${dateTo}T23:59:59`).toISOString());
  }

  const { data: analytics, isLoading } = useQuery({
    queryKey: ["analytics-trends", activeOrgId, houseId, waterSourceId, testingMethod, preset, dateFrom, dateTo],
    queryFn: () => apiRequest<AnalyticsTrendsResponse>(`/api/analytics/trends?${queryParams.toString()}`),
  });

  const filteredSources = useMemo(() => {
    const all = analytics?.available_sources || [];
    if (!houseId) return all;
    return all.filter((s) => s.house_id === houseId);
  }, [analytics, houseId]);

  const cards = analytics?.summary_cards;

  const chartConfigs = [
    {
      key: "ph",
      title: t("analytics:trends.charts.phTitle"),
      info: t("analytics:trends.charts.phInfo"),
      unit: "pH",
      stroke: "#0284c7",
      refLines: [
        { y: 6.5, label: "BIS Min (6.5)", color: "#10b981" },
        { y: 8.5, label: "BIS Max (8.5)", color: "#ef4444" },
      ],
    },
    {
      key: "turbidity_ntu",
      title: t("analytics:trends.charts.turbTitle"),
      info: t("analytics:trends.charts.turbInfo"),
      unit: "NTU",
      stroke: "#f59e0b",
      refLines: [
        { y: 1.0, label: "Acc (1 NTU)", color: "#10b981" },
        { y: 5.0, label: "Perm (5 NTU)", color: "#ef4444" },
      ],
    },
    {
      key: "tds_ppm",
      title: t("analytics:trends.charts.tdsTitle"),
      info: t("analytics:trends.charts.tdsInfo"),
      unit: "ppm",
      stroke: "#0d9488",
      refLines: [
        { y: 500, label: "Acc (500 ppm)", color: "#10b981" },
        { y: 2000, label: "Perm (2000 ppm)", color: "#ef4444" },
      ],
    },
  ];

  const overallStatusLabel = cards?.latest_screening_result
    ? translateScreeningStatus(cards.latest_screening_result, t)
    : t("common:states.na");

  return (
    <div className="space-y-8">
      {/* Header + Date Range Presets */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="wc-page-title">{t("analytics:trends.headingSimple")}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1">
            {t("analytics:trends.subtitleSimple")}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 gap-1 self-start lg:self-auto">
          {(["7d", "30d", "3m", "6m", "all", "custom"] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setPreset(id);
                if (id === "custom") setShowAdvancedFilters(true);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                preset === id
                  ? "bg-water-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t(`analytics:trends.presets.${id}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Filter Toolbar */}
      <div className="wc-card p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="wc-label">{t("analytics:trends.filters.locationLabel")}</label>
            <select
              value={houseId}
              onChange={(e) => {
                setHouseId(e.target.value);
                setWaterSourceId("");
              }}
              className="wc-select py-2"
            >
              <option value="">{t("analytics:trends.filters.allProperties")}</option>
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.house_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="wc-label">{t("analytics:trends.filters.waterSource")}</label>
            <select
              value={waterSourceId}
              onChange={(e) => setWaterSourceId(e.target.value)}
              className="wc-select py-2"
            >
              <option value="">{t("analytics:trends.filters.allSources")}</option>
              {filteredSources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.source_name} ({translateWaterSource(src.source_type, t)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="wc-label">{t("analytics:trends.filters.testingMethod")}</label>
            <select
              value={testingMethod}
              onChange={(e) => setTestingMethod(e.target.value as any)}
              className="wc-select py-2"
            >
              <option value="">{t("analytics:trends.filters.allMethods")}</option>
              <option value="MANUAL">{t("analytics:trends.filters.manualReadings")}</option>
              <option value="IOT">{t("analytics:trends.filters.iotReadings")}</option>
            </select>
          </div>
          <div className="flex justify-start lg:justify-end">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className="wc-btn-secondary py-2 px-3.5 text-xs w-full sm:w-auto"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t("analytics:trends.filters.advancedToggle")}</span>
              {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {(showAdvancedFilters || preset === "custom") && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="wc-label">{t("analytics:trends.filters.fromDate")}</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPreset("custom");
                }}
                className="wc-input py-2"
              />
            </div>
            <div>
              <label className="wc-label">{t("analytics:trends.filters.toDate")}</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPreset("custom");
                }}
                className="wc-input py-2"
              />
            </div>
          </div>
        )}
      </div>

      {isLoading || !analytics || !cards ? (
        <PageSkeleton cards={3} />
      ) : (
        <>
          {/* Three Large Summary Cards Per Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="wc-card p-6 flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t("analytics:trends.kpi.totalTests")}
                </div>
                <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
                  {cards.total_tests}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  {t("analytics:trends.kpi.prevTest")}{" "}
                  {cards.previous_tested_at
                    ? formatLocaleDate(cards.previous_tested_at, i18n.language)
                    : t("common:states.na")}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <FlaskConical className="w-5 h-5" />
              </div>
            </div>

            <div className="wc-card p-6 flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t("analytics:trends.kpi.abnormalReadings")}
                </div>
                <div
                  className={`text-3xl font-extrabold mt-2 ${
                    cards.abnormal_readings_count > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {cards.abnormal_readings_count}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  {t("analytics:trends.kpi.unresolvedWarnings")} {cards.unresolved_warnings_count}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>

            <div className="wc-card p-6 flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t("analytics:trends.kpi.overallStatus")}
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-2">
                  {overallStatusLabel}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  {cards.latest_ph != null
                    ? `pH ${cards.latest_ph} • ${cards.latest_turbidity_ntu ?? "—"} NTU • ${cards.latest_tds_ppm ?? "—"} ppm`
                    : t("analytics:trends.kpi.noReadingsYet")}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Interactive Charts (or Single Clean Empty Guidance State) */}
          {analytics.series.length === 0 ? (
            <div className="wc-card-spacious text-center border-dashed space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-water-50 dark:bg-water-950/60 text-water-600 dark:text-water-400 flex items-center justify-center mx-auto">
                <FlaskConical className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {t("analytics:trends.charts.emptyPeriod")}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {t("analytics:trends.charts.emptyPeriodHelp")}
                </p>
              </div>
              <Link to="/testing" className="wc-btn-primary inline-flex px-5 py-2.5">
                <PlusCircle className="w-4 h-4" />
                {t("analytics:trends.charts.conductTestCta")}
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {chartConfigs.map((cfg) => (
                <div key={cfg.key} className="wc-card p-6 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{cfg.title}</h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {t("analytics:trends.charts.bisTag")} ({cfg.unit})
                      </span>
                    </div>
                    <span
                      title={cfg.info}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 cursor-help"
                    >
                      <Info className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t("analytics:trends.charts.whatItMeasures")}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{cfg.info}</p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={analytics.series}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                        <XAxis dataKey="date_label" tick={chartTheme.axisTick} fontSize={11} />
                        <YAxis tick={chartTheme.axisTick} fontSize={11} />
                        <Tooltip contentStyle={chartTheme.tooltipStyle} />
                        <Legend wrapperStyle={chartTheme.legendStyle} />
                        {cfg.refLines.map((rl) => (
                          <ReferenceLine
                            key={rl.label}
                            y={rl.y}
                            stroke={rl.color}
                            strokeDasharray="4 4"
                            label={{ value: rl.label, fontSize: 10, fill: rl.color }}
                          />
                        ))}
                        <Line
                          type="monotone"
                          dataKey={cfg.key}
                          name={`${cfg.title} (${cfg.unit})`}
                          stroke={cfg.stroke}
                          strokeWidth={2.5}
                          connectNulls={false}
                          dot={{ r: 3.5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Parameter-Level Information */}
          <div className="wc-card p-6 space-y-4">
            <h2 className="wc-section-title">{t("analytics:trends.stats.title")}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {analytics.parameter_analysis.map((pa) => (
                <div key={pa.parameter} className="wc-card-muted p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {translateParameterName(pa.parameter, t)}
                    </span>
                    {pa.latest_status && <ScreeningBadge status={pa.latest_status} />}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.latest")}
                      </span>
                      <strong className="text-sm text-slate-900 dark:text-slate-100">{pa.latest ?? "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.min")}
                      </span>
                      <strong className="text-sm">{pa.min ?? "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.max")}
                      </span>
                      <strong className="text-sm">{pa.max ?? "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.average")}
                      </span>
                      <strong className="text-sm">{pa.avg ?? "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.previous")}
                      </span>
                      <strong className="text-sm">{pa.previous ?? "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t("analytics:trends.stats.diff")}
                      </span>
                      <strong className="text-sm">
                        {pa.difference != null ? (pa.difference > 0 ? `+${pa.difference}` : pa.difference) : "—"}
                      </strong>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
                    {t("analytics:trends.stats.bisAcceptable")}{" "}
                    <strong>{translateSystemText(pa.acceptable_limit, i18n.language)}</strong> •{" "}
                    {t("analytics:trends.stats.permissible")}{" "}
                    <strong>{translateSystemText(pa.permissible_limit, i18n.language)}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Treatment Effectiveness Analytics */}
          <div className="wc-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="wc-section-title">{t("analytics:trends.effectiveness.title")}</h2>
              <Link
                to="/treatments"
                className="text-sm font-semibold text-water-600 dark:text-water-400 hover:underline"
              >
                {t("analytics:trends.effectiveness.manageBtn")}
              </Link>
            </div>
            {analytics.treatment_effectiveness.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("analytics:trends.effectiveness.empty")}
              </p>
            ) : (
              <div className="space-y-4">
                {analytics.treatment_effectiveness.map((te) => (
                  <div key={te.comparison_id} className="wc-card-muted p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Link
                          to={`/comparisons/${te.comparison_id}`}
                          className="text-sm font-bold text-water-700 dark:text-water-400 hover:underline"
                        >
                          {te.comparison_code} — {translateTreatmentMethod(te.treatment_method, t)}
                        </Link>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {te.house_name} • {t("analytics:trends.effectiveness.postBisPrefix")}{" "}
                          {translateScreeningStatus(te.post_treatment_screening_result, t)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          {translateOutcome(te.overall_outcome, t)}
                        </span>
                        {te.retest_recommended ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            {t("analytics:trends.effectiveness.retestAdvised")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            {t("analytics:trends.effectiveness.meetsAcceptable")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {te.parameters.map((p) => (
                        <div
                          key={p.parameter}
                          className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5 text-xs"
                        >
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {translateParameterName(p.parameter, t)}
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                            {p.initial_value} → <strong>{p.post_treatment_value}</strong> {p.unit}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {t("analytics:trends.stats.diff")}:{" "}
                            {p.difference > 0 ? `+${p.difference}` : p.difference}
                            {p.percentage_change != null ? ` (${p.percentage_change}%)` : ""} •{" "}
                            {p.moved_closer_to_acceptable
                              ? t("analytics:trends.effectiveness.closerToAcceptable")
                              : translateDirection(p.change_direction, t)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Historical Change Detection Summary */}
          <div className="wc-card p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <h2 className="wc-section-title">
                {t("analytics:trends.anomalies.title", { count: analytics.anomalies.length })}
              </h2>
            </div>
            {analytics.anomalies.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("analytics:trends.anomalies.empty")}
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.anomalies.slice(0, 8).map((a) => (
                  <Link key={a.id} to={`/tests/${a.test_id}`} className="wc-card-hover block p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {translateParameterName(a.parameter, t)} — {a.anomaly_type} (
                        {translateWaterSource(a.water_source_label, t)})
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {a.classification_kind.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {translateSystemText(a.detection_reason, i18n.language)}
                    </p>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {t("analytics:trends.anomalies.prevPrefix")} {a.previous_value} (
                      {formatLocaleDate(a.previous_tested_at, i18n.language)}) →{" "}
                      {t("analytics:trends.anomalies.currPrefix")} {a.current_value} (
                      {formatLocaleDate(a.current_tested_at, i18n.language)}) •{" "}
                      {t("analytics:trends.anomalies.diffPrefix")}{" "}
                      {a.absolute_difference > 0 ? `+${a.absolute_difference}` : a.absolute_difference}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <LimitationBanner text={analytics.limitation_notice} />
        </>
      )}
    </div>
  );
};
