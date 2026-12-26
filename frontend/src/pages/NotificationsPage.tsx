import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, CheckCheck, ExternalLink, RefreshCw } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { NotificationItem } from "../types";
import { formatLocaleDateTime, translateSystemText } from "../i18n/helpers";

const CATEGORY_IDS = ["", "WATER_QUALITY", "IOT_DEVICE", "TREATMENT", "ANOMALY"] as const;

export const NotificationsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["notifications", "common"]);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");

  const params = new URLSearchParams();
  params.set("unread_only", String(unreadOnly));
  if (categoryFilter) params.set("category", categoryFilter);
  if (severityFilter) params.set("severity", severityFilter);

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", unreadOnly, categoryFilter, severityFilter],
    queryFn: () => apiRequest<NotificationItem[]>(`/api/notifications?${params.toString()}`),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest("/api/notifications/read-all", { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const evaluateMutation = useMutation({
    mutationFn: () => apiRequest("/api/notifications/evaluate", { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("notifications:title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("notifications:subtitle", { count: unreadCount })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user && user.role !== "tenant" && (
            <button
              onClick={() => evaluateMutation.mutate()}
              disabled={evaluateMutation.isPending}
              className="wc-btn-secondary px-3 py-2 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${evaluateMutation.isPending ? "animate-spin" : ""}`} />
              {t("notifications:refreshAlerts")}
            </button>
          )}
          <button
            onClick={() => setUnreadOnly(!unreadOnly)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              unreadOnly
                ? "bg-water-50 dark:bg-water-950/60 border-water-300 dark:border-water-800 text-water-700 dark:text-water-300"
                : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            {unreadOnly ? t("notifications:showingUnread") : t("notifications:unreadOnly")}
          </button>
          <button onClick={() => markAllMutation.mutate()} className="wc-btn-primary px-3 py-2 text-xs">
            <CheckCheck className="w-3.5 h-3.5" />
            {t("notifications:markAllRead")}
          </button>
        </div>
      </div>

      {/* Category & Severity Filter Bar */}
      <div className="wc-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_IDS.map((catId) => (
            <button
              key={catId || "all"}
              onClick={() => setCategoryFilter(catId)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                categoryFilter === catId
                  ? "bg-water-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t(`notifications:categories.${catId || "all"}`)}
            </button>
          ))}
        </div>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="wc-select py-1.5 w-auto text-xs"
        >
          <option value="">{t("notifications:allSeverities")}</option>
          <option value="critical">{t("notifications:severities.critical")}</option>
          <option value="warning">{t("notifications:severities.warning")}</option>
          <option value="info">{t("notifications:severities.info")}</option>
          <option value="success">{t("notifications:severities.success")}</option>
        </select>
      </div>

      {isLoading ? (
        <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
          {t("notifications:loading")}
        </div>
      ) : notifications.length === 0 ? (
        <div className="wc-card border-dashed p-12 text-center">
          <Bell className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">
            {t("notifications:empty")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                n.is_read
                  ? "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  : "bg-water-50/40 dark:bg-water-950/35 border-water-200 dark:border-water-800/70"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      n.severity === "critical"
                        ? "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300"
                        : n.severity === "warning"
                          ? "bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300"
                          : n.severity === "success"
                            ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                            : "bg-water-100 dark:bg-water-950/70 text-water-700 dark:text-water-300"
                    }`}
                  >
                    {t(`notifications:severities.${n.severity}`, { defaultValue: n.severity })}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {t(`notifications:categories.${n.category || "WATER_QUALITY"}`, {
                      defaultValue: (n.category || "WATER_QUALITY").replace(/_/g, " "),
                    })}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {translateSystemText(n.title, i18n.language)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {translateSystemText(n.message, i18n.language)}
                </p>
                <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  {formatLocaleDateTime(n.created_at, i18n.language)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
                {n.link_path && (
                  <Link
                    to={n.link_path}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70 hover:bg-water-100 dark:hover:bg-water-900/50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {t("notifications:inspect")}
                  </Link>
                )}
                {!n.is_read && (
                  <button
                    onClick={() => markOneMutation.mutate(n.id)}
                    className="wc-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {t("notifications:markRead")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
