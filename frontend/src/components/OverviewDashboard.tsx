import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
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
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Cpu,
  Droplets,
  FileText,
  FlaskConical,
  MapPin,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type {
  AnalyticsTrendsResponse,
  DashboardSummary,
  OrganizationOverviewResponse,
} from "../types";
import { DataSourceBadge, MLStatusBadge, ScreeningBadge } from "./StatusBadge";
import { LimitationBanner } from "./LimitationBanner";
import { PageSkeleton } from "./LoadingSkeleton";
import { useChartTheme } from "../utils/chartTheme";
import {
  formatLocaleDate,
  formatLocaleDateTime,
  translateOutcome,
  translateRole,
  translateScreeningStatus,
  translateSystemText,
  translateTreatmentMethod,
  translateWaterSource,
} from "../i18n/helpers";

type OverviewParam = "ph" | "turbidity_ntu" | "tds_ppm";
type OverviewRange = "7d" | "30d" | "3m" | "6m";

const IOT_SKIP_KEY_PREFIX = "watercare_skip_iot_onboarding_";

export const OverviewDashboard: React.FC = () => {
  const { t, i18n } = useTranslation(["dashboard", "organization", "analytics", "common", "treatment"]);
  const { user, activeOrgId, activeMembership, hasOrgPermission } = useAuth();
  const chartTheme = useChartTheme();

  const [selectedParam, setSelectedParam] = useState<OverviewParam>("ph");
  const [selectedRange, setSelectedRange] = useState<OverviewRange>("30d");
  const [showSystemInfo, setShowSystemInfo] = useState(false);

  const skipStorageKey = `${IOT_SKIP_KEY_PREFIX}${activeOrgId || user?.id || "default"}`;
  const [iotSkipped, setIotSkipped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(skipStorageKey) === "true";
    } catch {
      return false;
    }
  });

  const handleSkipIot = () => {
    setIotSkipped(true);
    try {
      localStorage.setItem(skipStorageKey, "true");
    } catch {
      // ignore storage errors
    }
  };

  const { data: orgOverview } = useQuery({
    queryKey: ["org", "overview", activeOrgId],
    queryFn: () => apiRequest<OrganizationOverviewResponse>(`/api/orgs/${activeOrgId}/overview`),
    enabled: Boolean(activeOrgId) && activeMembership?.organization_status === "ACTIVE",
  });

  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: ["dashboard", "overview-summary", activeOrgId],
    queryFn: () => apiRequest<DashboardSummary>("/api/dashboard/summary"),
    enabled:
      Boolean(user) &&
      (!activeMembership || activeMembership.organization_status === "ACTIVE"),
  });

  const { data: analyticsTrends } = useQuery({
    queryKey: ["analytics-trends", "overview", activeOrgId, selectedRange],
    queryFn: () =>
      apiRequest<AnalyticsTrendsResponse>(`/api/analytics/trends?preset=${selectedRange}`),
    enabled:
      Boolean(user) &&
      (!activeMembership || activeMembership.organization_status === "ACTIVE"),
  });

  const orgTypeName = activeMembership?.organization_type_name || t("dashboard:overview.householdLabel");
  const orgDisplayName = activeMembership?.organization_name || t("dashboard:overview.personalWorkspace");
  const roleDisplay = activeMembership
    ? activeMembership.role_code.replace(/_/g, " ")
    : translateRole(user?.role || "owner", t);

  const dynamicOverviewTitle = useMemo(() => {
    const code = activeMembership?.organization_type_code || "household";
    if (code === "household") {
      return t("dashboard:overview.headings.household");
    }
    return t("dashboard:overview.headings.orgDynamic", { type: orgTypeName });
  }, [activeMembership?.organization_type_code, orgTypeName, t]);

  if (!user) return null;

  if (!activeMembership && user.memberships && user.memberships.length > 0) {
    // fallback covered below if needed
  }

  if (activeMembership && activeMembership.organization_status !== "ACTIVE") {
    return (
      <div className="wc-card-spacious max-w-xl mx-auto text-center space-y-4 border-amber-200 dark:border-amber-800">
        <Clock className="w-12 h-12 text-amber-500 mx-auto" />
        <h1 className="wc-page-title">{activeMembership.organization_name}</h1>
        <div className="inline-block px-3.5 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
          {activeMembership.organization_status}
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {activeMembership.organization_status === "PENDING_APPROVAL"
            ? t("organization:dashboard.pendingApprovalMsg")
            : t("organization:dashboard.suspendedMsg")}
        </p>
        <Link to="/onboarding" className="wc-btn-secondary inline-flex">
          {t("organization:dashboard.goOnboarding")}
        </Link>
      </div>
    );
  }

  if (loadingSummary || !summary) {
    return <PageSkeleton cards={6} />;
  }

  const totalSites = orgOverview?.kpis.sites ?? 0;
  const totalFacilities = summary.total_houses ?? 0;
  const totalSources =
    orgOverview?.kpis.water_sources ?? summary.total_water_sources ?? 0;
  const totalTests = summary.total_tests ?? 0;
  const totalIotDevices =
    orgOverview?.kpis.iot_devices_total ?? summary.total_iot_devices ?? 0;
  const connectedIotDevices =
    orgOverview?.kpis.iot_devices_online ?? summary.connected_iot_devices ?? 0;

  const canManageLocations =
    hasOrgPermission("manage_locations") || user.role === "owner" || user.role === "admin";
  const canAddSources =
    hasOrgPermission("manage_water_sources") ||
    hasOrgPermission("manage_locations") ||
    user.role === "owner" ||
    user.role === "admin";
  const canTestWater =
    hasOrgPermission("add_manual_readings") || user.role === "owner" || user.role === "admin";
  const canManageIot =
    hasOrgPermission("manage_iot_devices") || user.role === "owner" || user.role === "admin";

  // Guided Setup Checklist calculations (5 clear steps)
  const step1Done = totalFacilities > 0 || totalSites > 1;
  const step2Done = totalSources > 0;
  const step3Done = totalTests > 0;
  const step4Done = Boolean(summary.latest_reading);
  const step5Done = totalIotDevices > 0 || iotSkipped;

  const setupSteps = [
    {
      num: 1,
      title: t("dashboard:onboardingChecklist.steps.locations.title"),
      desc: t("dashboard:onboardingChecklist.steps.locations.desc"),
      actionLabel: t("dashboard:onboardingChecklist.steps.locations.action"),
      to: activeMembership ? "/org/resources" : "/houses/new",
      done: step1Done,
      icon: Building2,
      optional: false,
    },
    {
      num: 2,
      title: t("dashboard:onboardingChecklist.steps.sources.title"),
      desc: t("dashboard:onboardingChecklist.steps.sources.desc"),
      actionLabel: t("dashboard:onboardingChecklist.steps.sources.action"),
      to: activeMembership ? "/org/resources?tab=sources" : "/houses",
      done: step2Done,
      icon: Droplets,
      optional: false,
    },
    {
      num: 3,
      title: t("dashboard:onboardingChecklist.steps.firstTest.title"),
      desc: t("dashboard:onboardingChecklist.steps.firstTest.desc"),
      actionLabel: t("dashboard:onboardingChecklist.steps.firstTest.action"),
      to: "/testing",
      done: step3Done,
      icon: FlaskConical,
      optional: false,
    },
    {
      num: 4,
      title: t("dashboard:onboardingChecklist.steps.aiAnalysis.title"),
      desc: t("dashboard:onboardingChecklist.steps.aiAnalysis.desc"),
      actionLabel: t("dashboard:onboardingChecklist.steps.aiAnalysis.action"),
      to: summary.latest_reading ? `/tests/${summary.latest_reading.id}` : "/history",
      done: step4Done,
      icon: Sparkles,
      optional: false,
    },
    {
      num: 5,
      title: t("dashboard:onboardingChecklist.steps.iotOptional.title"),
      desc: t("dashboard:onboardingChecklist.steps.iotOptional.desc"),
      actionLabel: t("dashboard:onboardingChecklist.steps.iotOptional.action"),
      to: "/iot/devices",
      done: step5Done,
      icon: Cpu,
      optional: true,
    },
  ];

  const completedStepsCount = setupSteps.filter((s) => s.done).length;
  const setupCompleted = completedStepsCount === setupSteps.length;
  const isFirstTimeUser = totalTests === 0;

  const latest = summary.latest_reading;
  const trtSummary = summary.treatment_summary;
  const attentionTotal =
    (summary.assessment_counts?.requires_attention || 0) +
    (summary.assessment_counts?.outside_limits || 0);
  const pendingVerificationCount =
    trtSummary?.pending_treatment_verifications ??
    orgOverview?.kpis.pending_treatment_verifications ??
    trtSummary?.pending_retests_count ??
    0;

  const quickActions = [
    ...(canAddSources
      ? [
          {
            title: t("dashboard:overview.quickActions.addSource.title"),
            desc: t("dashboard:overview.quickActions.addSource.desc"),
            to: activeMembership ? "/org/resources?tab=sources" : "/houses",
            icon: Droplets,
            accent: "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400",
          },
        ]
      : canManageLocations
        ? [
            {
              title: t("dashboard:onboardingChecklist.steps.locations.title"),
              desc: t("dashboard:onboardingChecklist.steps.locations.desc"),
              to: "/houses/new",
              icon: Building2,
              accent: "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400",
            },
          ]
        : []),
    ...(canTestWater
      ? [
          {
            title: t("dashboard:overview.quickActions.conductTest.title"),
            desc: t("dashboard:overview.quickActions.conductTest.desc"),
            to: "/testing",
            icon: FlaskConical,
            accent: "bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400",
          },
        ]
      : []),
    {
      title: t("dashboard:overview.quickActions.recommendations.title"),
      desc: t("dashboard:overview.quickActions.recommendations.desc"),
      to: "/treatments?view=recommendations",
      icon: Sparkles,
      accent: "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400",
    },
    ...(canManageIot
      ? [
          {
            title: t("dashboard:overview.quickActions.iotDevices.title"),
            desc: t("dashboard:overview.quickActions.iotDevices.desc"),
            to: "/iot/devices",
            icon: Cpu,
            accent: "bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400",
          },
        ]
      : []),
    {
      title: t("dashboard:overview.quickActions.reports.title"),
      desc: t("dashboard:overview.quickActions.reports.desc"),
      to: "/reports",
      icon: FileText,
      accent: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400",
    },
  ];

  const paramConfig: Record<
    OverviewParam,
    { label: string; unit: string; color: string; refs: Array<{ y: number; color: string }> }
  > = {
    ph: {
      label: t("common:parameters.pH"),
      unit: "pH",
      color: "#0284c7",
      refs: [
        { y: 6.5, color: "#10b981" },
        { y: 8.5, color: "#ef4444" },
      ],
    },
    turbidity_ntu: {
      label: t("common:parameters.Turbidity"),
      unit: "NTU",
      color: "#f59e0b",
      refs: [
        { y: 1.0, color: "#10b981" },
        { y: 5.0, color: "#ef4444" },
      ],
    },
    tds_ppm: {
      label: t("common:parameters.TDS"),
      unit: "ppm",
      color: "#0d9488",
      refs: [
        { y: 500, color: "#10b981" },
        { y: 2000, color: "#ef4444" },
      ],
    },
  };

  const activeChartCfg = paramConfig[selectedParam];
  const trendSeries = analyticsTrends?.series || [];

  const todayFormatted = formatLocaleDate(new Date().toISOString(), i18n.language);

  return (
    <div className="space-y-8">
      {/* SECTION A – Welcome Header */}
      <div className="wc-card-spacious space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200/70 dark:border-water-800/70">
                <Building2 className="w-3.5 h-3.5" />
                {orgDisplayName}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 capitalize">
                <ShieldCheck className="w-3.5 h-3.5 text-tealcare-600 dark:text-tealcare-400" />
                {roleDisplay}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-medium">{todayFormatted}</span>
            </div>

            <div className="pt-1">
              <p className="text-xs font-bold uppercase tracking-wider text-water-600 dark:text-water-400">
                {dynamicOverviewTitle}
              </p>
              <h1 className="wc-page-title mt-0.5">{t("dashboard:overview.welcomeTitle")}</h1>
              <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                {t("dashboard:overview.welcomeSubtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/notifications"
              className="wc-btn-secondary px-4 py-2.5 text-sm"
            >
              <Bell className="w-4 h-4 text-water-600 dark:text-water-400" />
              <span>{t("common:nav.notifications")}</span>
              {summary.unread_notifications > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-500 text-white">
                  {summary.unread_notifications}
                </span>
              )}
            </Link>
            {canTestWater && (
              <Link to="/testing" className="wc-btn-primary px-5 py-2.5 text-sm">
                <FlaskConical className="w-4 h-4" />
                {t("dashboard:overview.newWaterTest")}
              </Link>
            )}
          </div>
        </div>

        {/* Expandable System & AI Model Information (tucked cleanly away from main welcome area) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowSystemInfo((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            {showSystemInfo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {t("dashboard:overview.systemInfoToggle")}
          </button>
          {showSystemInfo && (
            <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
              <MLStatusBadge
                mlStatus={summary.ml_status.ml_status}
                displayMessage={summary.ml_status.display_message}
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("dashboard:overview.systemInfoNote")}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* FIRST-TIME USER GUIDED ONBOARDING CHECKLIST */}
      {!setupCompleted ? (
        <section className="wc-card-spacious border-water-200/90 dark:border-water-800/70 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="wc-section-title">{t("dashboard:onboardingChecklist.title")}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {t("dashboard:onboardingChecklist.progress", {
                  completed: completedStepsCount,
                  total: setupSteps.length,
                })}
              </p>
            </div>
            <div className="w-full sm:w-56">
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full water-gradient transition-all duration-300"
                  style={{ width: `${(completedStepsCount / setupSteps.length) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {setupSteps.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-colors ${
                    step.done
                      ? "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            step.done
                              ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                              : "bg-water-50 dark:bg-water-950/70 text-water-600 dark:text-water-400"
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          {t("dashboard:onboardingChecklist.stepLabel", { num: step.num })}
                        </span>
                      </div>
                      {step.done && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                        {step.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Link
                      to={step.to}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors ${
                        step.done
                          ? "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                          : "water-gradient text-white shadow-xs"
                      }`}
                    >
                      <span>{step.done ? t("dashboard:onboardingChecklist.completedBadge") : step.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    {step.optional && !step.done && (
                      <button
                        type="button"
                        onClick={handleSkipIot}
                        className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline"
                      >
                        {t("dashboard:onboardingChecklist.skipOptional")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="wc-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {t("dashboard:onboardingChecklist.progress", {
                completed: completedStepsCount,
                total: setupSteps.length,
              })}
            </span>
          </div>
          {iotSkipped && totalIotDevices === 0 && (
            <Link to="/iot/devices" className="text-xs font-semibold text-water-600 dark:text-water-400 hover:underline">
              {t("dashboard:onboardingChecklist.connectLater")}
            </Link>
          )}
        </div>
      )}

      {/* SECTION B – QUICK ACTIONS */}
      <section className="space-y-4">
        <h2 className="wc-section-title">{t("dashboard:overview.quickActionsTitle")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <Link
                key={qa.title}
                to={qa.to}
                className="wc-card-hover p-6 flex items-start gap-4 group"
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${qa.accent}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[16px] font-bold text-slate-900 dark:text-slate-100 group-hover:text-water-600 dark:group-hover:text-water-400 transition-colors">
                      {qa.title}
                    </h3>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                  <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{qa.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* For first-time users with zero readings, keep below focused without overwhelming blank charts */}
      {!isFirstTimeUser && (
        <>
          {/* SECTION C – WATER QUALITY OVERVIEW (Max 3 cards per row on desktop) */}
          <section className="space-y-4">
            <h2 className="wc-section-title">{t("dashboard:overview.metricsTitle")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Row 1 */}
              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.totalSources.title")}
                  </div>
                  <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
                    {totalSources}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.totalSources.desc", { facilities: totalFacilities })}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Droplets className="w-5 h-5" />
                </div>
              </div>

              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.totalTests.title")}
                  </div>
                  <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
                    {totalTests}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.totalTests.desc")}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                  <FlaskConical className="w-5 h-5" />
                </div>
              </div>

              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.attentionSources.title")}
                  </div>
                  <div
                    className={`text-3xl font-extrabold mt-2 ${
                      attentionTotal > 0
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {attentionTotal}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.attentionSources.desc")}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </div>

              {/* Row 2 */}
              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.acceptableReadings.title")}
                  </div>
                  <div className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-2">
                    {summary.assessment_counts.acceptable}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.acceptableReadings.desc")}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>

              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.pendingVerification.title")}
                  </div>
                  <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
                    {pendingVerificationCount}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.pendingVerification.desc")}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
              </div>

              <div className="wc-card p-6 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t("dashboard:overview.kpi.connectedIot.title")}
                  </div>
                  <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
                    {connectedIotDevices}{" "}
                    <span className="text-sm font-medium text-slate-400">/ {totalIotDevices}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {t("dashboard:overview.kpi.connectedIot.desc")}
                  </div>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" />
                </div>
              </div>
            </div>
          </section>

          {/* SECTION D – LATEST WATER QUALITY + SECTION E – TREATMENT PROGRESS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Section D: Latest Water Quality */}
            <section className="lg:col-span-7 wc-card-spacious flex flex-col justify-between gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="wc-section-title">{t("dashboard:overview.latestSection.title")}</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    {t("dashboard:overview.latestSection.subtitle")}
                  </p>
                </div>
                <Link
                  to="/history"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-water-600 dark:text-water-400 hover:underline"
                >
                  {t("dashboard:overview.latestSection.viewAllReadings")}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              {latest ? (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {translateWaterSource(latest.water_source_label, t)}
                        </span>
                        <DataSourceBadge sourceType={latest.data_source_type} isSample={latest.is_sample_data} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {latest.house_name || latest.property_id}
                        </span>
                        <span>•</span>
                        <span>{formatLocaleDateTime(latest.tested_at, i18n.language)}</span>
                      </div>
                    </div>
                    <ScreeningBadge status={latest.overall_screening_result} />
                  </div>

                  {/* Three parameter boxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="wc-card-muted p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t("common:parameters.pH")}
                      </div>
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                        {latest.ph}
                      </div>
                    </div>
                    <div className="wc-card-muted p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t("common:parameters.Turbidity")}
                      </div>
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                        {latest.turbidity_ntu} <span className="text-xs font-normal text-slate-500">NTU</span>
                      </div>
                    </div>
                    <div className="wc-card-muted p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">TDS</div>
                      <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                        {latest.tds_ppm} <span className="text-xs font-normal text-slate-500">ppm</span>
                      </div>
                    </div>
                  </div>

                  {/* Clear Separation: BIS Compliance vs AI Prediction */}
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {t("dashboard:overview.latestSection.bisComplianceLabel")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                        {translateScreeningStatus(latest.overall_screening_result, t)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {t("dashboard:overview.latestSection.aiResultLabel")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                        {latest.ml_status === "AVAILABLE" && latest.ml_prediction?.predicted_label
                          ? translateSystemText(latest.ml_prediction.predicted_label, i18n.language)
                          : t("common:mlStatus.pending")}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Link
                      to={`/tests/${latest.id}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-water-600 dark:text-water-400 hover:underline"
                    >
                      {t("dashboard:owner.latestReading.viewFull")}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center wc-card-muted border-dashed space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {t("dashboard:owner.latestReading.empty")}
                  </p>
                  <Link to="/testing" className="wc-btn-primary inline-flex text-xs px-4 py-2">
                    {t("dashboard:owner.latestReading.runFirst")}
                  </Link>
                </div>
              )}
            </section>

            {/* Section E: Treatment Progress */}
            <section className="lg:col-span-5 wc-card-spacious flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="wc-section-title">{t("dashboard:overview.treatmentProgress.title")}</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    {t("dashboard:overview.treatmentProgress.subtitle")}
                  </p>
                </div>
                <Wrench className="w-5 h-5 text-tealcare-600 dark:text-tealcare-400 shrink-0" />
              </div>

              <div className="space-y-3">
                {[
                  {
                    label: t("dashboard:overview.treatmentProgress.recsPending"),
                    val: trtSummary?.recommendations_pending ?? 0,
                  },
                  {
                    label: t("dashboard:overview.treatmentProgress.inProgress"),
                    val: trtSummary?.in_progress_treatments ?? 0,
                  },
                  {
                    label: t("dashboard:overview.treatmentProgress.completed"),
                    val: trtSummary?.completed_treatments ?? 0,
                  },
                  {
                    label: t("dashboard:overview.treatmentProgress.retestsPending"),
                    val: trtSummary?.pending_retests_count ?? 0,
                  },
                  {
                    label: t("dashboard:overview.treatmentProgress.verifiedImprovements"),
                    val: trtSummary?.improvement_counts?.improved ?? 0,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm"
                  >
                    <span className="text-slate-600 dark:text-slate-300 font-medium">{row.label}</span>
                    <span className="font-bold text-slate-900 dark:text-slate-100">{row.val}</span>
                  </div>
                ))}
              </div>

              {trtSummary && trtSummary.pending_retests.length > 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    {t("dashboard:owner.treatmentSection.pendingHeading")}
                  </div>
                  <Link
                    to={`/treatments/${trtSummary.pending_retests[0].treatment_id}/post-test`}
                    className="wc-btn-primary w-full text-xs py-2"
                  >
                    {trtSummary.pending_retests[0].house_name}:{" "}
                    {translateTreatmentMethod(trtSummary.pending_retests[0].treatment_method, t)} →{" "}
                    {t("dashboard:owner.treatmentSection.performPostTest")}
                  </Link>
                </div>
              ) : (
                <Link to="/treatments" className="wc-btn-secondary w-full text-sm">
                  {t("dashboard:overview.treatmentProgress.openTreatments")}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
            </section>
          </div>

          {/* SECTION F – SIMPLIFIED WATER QUALITY TRENDS */}
          <section className="wc-card-spacious space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="wc-section-title">{t("dashboard:overview.trendsSection.title")}</h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  {t("dashboard:overview.trendsSection.subtitle")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {/* Parameter Switch */}
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  {(["ph", "turbidity_ntu", "tds_ppm"] as OverviewParam[]).map((pKey) => (
                    <button
                      key={pKey}
                      type="button"
                      onClick={() => setSelectedParam(pKey)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        selectedParam === pKey
                          ? "bg-white dark:bg-slate-900 text-water-700 dark:text-water-300 shadow-xs"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {paramConfig[pKey].label}
                    </button>
                  ))}
                </div>
                {/* Date Range Switch */}
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  {(["7d", "30d", "3m", "6m"] as OverviewRange[]).map((rng) => (
                    <button
                      key={rng}
                      type="button"
                      onClick={() => setSelectedRange(rng)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        selectedRange === rng
                          ? "bg-water-600 text-white"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {t(`analytics:trends.presets.${rng}`)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {trendSeries.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                    <XAxis dataKey="date_label" tick={chartTheme.axisTick} fontSize={11} />
                    <YAxis tick={chartTheme.axisTick} fontSize={11} />
                    <Tooltip contentStyle={chartTheme.tooltipStyle} />
                    {activeChartCfg.refs.map((r) => (
                      <ReferenceLine key={r.y} y={r.y} stroke={r.color} strokeDasharray="4 4" />
                    ))}
                    <Line
                      type="monotone"
                      dataKey={selectedParam}
                      name={`${activeChartCfg.label} (${activeChartCfg.unit})`}
                      stroke={activeChartCfg.color}
                      strokeWidth={2.5}
                      connectNulls={false}
                      dot={{ r: 3.5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-10 px-4 text-center wc-card-muted border-dashed space-y-3">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t("analytics:trends.charts.emptyPeriod")}
                </p>
                {canTestWater && (
                  <Link to="/testing" className="wc-btn-primary inline-flex text-xs px-4 py-2">
                    <PlusCircle className="w-3.5 h-3.5" />
                    {t("analytics:trends.charts.conductTestCta")}
                  </Link>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {trtSummary?.recent_comparisons && trtSummary.recent_comparisons.length > 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("dashboard:overview.trendsSection.latestComparison")}:{" "}
                  <Link
                    to={`/comparisons/${trtSummary.recent_comparisons[0].id}`}
                    className="font-semibold text-water-600 dark:text-water-400 hover:underline"
                  >
                    {trtSummary.recent_comparisons[0].comparison_code} (
                    {translateOutcome(trtSummary.recent_comparisons[0].overall_outcome, t)})
                  </Link>
                </div>
              ) : (
                <span />
              )}
              <Link
                to="/analytics"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-water-600 dark:text-water-400 hover:underline"
              >
                {t("dashboard:overview.trendsSection.exploreDetailed")}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </section>
        </>
      )}

      <LimitationBanner />
    </div>
  );
};
