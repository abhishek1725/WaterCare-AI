import React from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiRequest } from "../../services/api";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { useChartTheme } from "../../utils/chartTheme";

export const SuperAdminAnalyticsPage: React.FC = () => {
  const { t } = useTranslation(["platform", "common"]);
  const chartTheme = useChartTheme();

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "analytics"],
    queryFn: () => apiRequest<any>("/api/super-admin/analytics"),
  });

  if (isLoading || !data) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:analytics.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:analytics.subtitle")}</p>
      </div>

      <div className="grid sm:grid-cols-4 gap-4">
        <div className="wc-card p-4">
          <div className="text-xs text-slate-500">{t("platform:analytics.iotTotal")}</div>
          <div className="text-2xl font-bold mt-1">{data.iot_summary?.total ?? 0}</div>
        </div>
        <div className="wc-card p-4">
          <div className="text-xs text-slate-500">{t("platform:analytics.iotOnline")}</div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{data.iot_summary?.online ?? 0}</div>
        </div>
        <div className="wc-card p-4">
          <div className="text-xs text-slate-500">{t("platform:analytics.treatmentsTotal")}</div>
          <div className="text-2xl font-bold mt-1">{data.treatment_summary?.total ?? 0}</div>
        </div>
        <div className="wc-card p-4">
          <div className="text-xs text-slate-500">{t("platform:analytics.treatmentsCompleted")}</div>
          <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
            {data.treatment_summary?.completed ?? 0}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-sm font-semibold mb-4">{t("platform:analytics.orgsByType")}</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.active_orgs_by_type || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                <XAxis dataKey="type" tick={chartTheme.axisTick} />
                <YAxis tick={chartTheme.axisTick} allowDecimals={false} />
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
                <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="wc-card p-5">
          <h2 className="text-sm font-semibold mb-4">{t("platform:analytics.testsOverTime")}</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.water_tests_over_time || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                <XAxis dataKey="date" tick={chartTheme.axisTick} />
                <YAxis tick={chartTheme.axisTick} allowDecimals={false} />
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
                <Line type="monotone" dataKey="count" stroke="#0891b2" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-sm font-semibold mb-3">{t("platform:analytics.geoStates")}</h2>
          <div className="space-y-2">
            {(data.geographic_distribution?.by_state || []).map((row: any) => (
              <div key={row.state} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{row.state}</span>
                <span className="font-semibold">{row.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="wc-card p-5">
          <h2 className="text-sm font-semibold mb-3">{t("platform:analytics.geoDistricts")}</h2>
          <div className="space-y-2">
            {(data.geographic_distribution?.by_district || []).map((row: any) => (
              <div key={row.district} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{row.district}</span>
                <span className="font-semibold">{row.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
