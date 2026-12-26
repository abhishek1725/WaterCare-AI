import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Building2, RefreshCw } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";
import { apiRequest } from "../services/api";
import type { PublicOrganizationTypeItem } from "../types";
import { getLocalizedOrgTypeName, resolveOrgIcon } from "../utils/orgIcons";

const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";

function storeSelectedOrgType(code: string): void {
  try {
    sessionStorage.setItem(PENDING_ORG_TYPE_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
}

export const LandingPage: React.FC = () => {
  const { t } = useTranslation(["landing", "organization", "common"]);
  const { user } = useAuth();

  const {
    data: orgTypes = [],
    isLoading: loadingTypes,
    isError: typesError,
    refetch: refetchTypes,
    isFetching: fetchingTypes,
  } = useQuery({
    queryKey: ["public-organization-types"],
    queryFn: () => apiRequest<PublicOrganizationTypeItem[]>("/api/organization-types", {}, false),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const visibleTypes = orgTypes.filter((ot) => ot.is_active && ot.is_public !== false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Compact Application Header */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-800/80 transition-colors duration-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="shrink-0 focus:outline-none">
            <BrandLogo />
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher compact />
            <ThemeToggle compact />
            {user ? (
              <Link
                to={getDefaultDashboardPath(user.role, user)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white water-gradient shadow-xs hover:opacity-95 transition-opacity whitespace-nowrap"
              >
                <span className="hidden sm:inline">{t("landing:nav.openDashboard")}</span>
                <span className="sm:hidden">{t("landing:nav.dashboardShort")}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>{t("landing:nav.signIn")}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Centered Organization Selection Portal */}
      <main className="flex-1 flex flex-col justify-center px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="max-w-5xl w-full mx-auto space-y-8">
          {/* Application Title & Prompt */}
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <div className="text-sm font-bold tracking-wide text-water-700 dark:text-cyan-400">
              {t("landing:portal.systemName")}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t("landing:portal.systemSubtitle")}
            </p>
            <h1 className="pt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t("landing:orgSelect.title")}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              {t("landing:orgSelect.subtitle")}
            </p>
          </div>

          {/* Organization Selection Container */}
          <section
            aria-label={t("landing:orgSelect.title")}
            className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs p-5 sm:p-7 space-y-5"
          >
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => refetchTypes()}
                disabled={fetchingTypes}
                aria-label={t("landing:orgSelect.refreshLabel")}
                title={t("landing:orgSelect.refreshLabel")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingTypes ? "animate-spin text-water-600 dark:text-cyan-400" : ""}`} />
                <span className="hidden sm:inline">{t("landing:orgSelect.refreshLabel")}</span>
              </button>
            </div>

            {/* Loading State */}
            {loadingTypes && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5" aria-busy="true">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/40 animate-pulse p-4 flex flex-col items-center justify-center gap-2.5"
                  >
                    <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-700" />
                    <div className="w-24 h-3.5 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                ))}
              </div>
            )}

            {/* Error State with Retry */}
            {!loadingTypes && typesError && (
              <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-6 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto" />
                <div className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                  {t("landing:orgSelect.errorTitle")}
                </div>
                <p className="text-xs text-rose-600 dark:text-rose-300">{t("landing:orgSelect.errorSubtitle")}</p>
                <button type="button" onClick={() => refetchTypes()} className="wc-btn-primary text-xs py-2 px-4">
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t("landing:orgSelect.retry")}
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loadingTypes && !typesError && visibleTypes.length === 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-8 text-center space-y-3">
                <Building2 className="w-7 h-7 text-water-600 dark:text-cyan-400 mx-auto" />
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t("landing:orgSelect.emptyTitle")}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("landing:orgSelect.emptySubtitle")}</p>
                <button type="button" onClick={() => refetchTypes()} className="wc-btn-secondary text-xs py-2 px-4">
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t("landing:orgSelect.refreshLabel")}
                </button>
              </div>
            )}

            {/* Dynamic Database-Driven Organization Grid (Icon + Display Name ONLY) */}
            {!loadingTypes && !typesError && visibleTypes.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {visibleTypes.map((ot) => {
                  const Icon = resolveOrgIcon(ot.icon_name, ot.code, ot.name);
                  const displayName = getLocalizedOrgTypeName(ot.code, ot.name, t);
                  return (
                    <Link
                      key={ot.id}
                      to={`/login?orgType=${encodeURIComponent(ot.code)}`}
                      onClick={() => storeSelectedOrgType(ot.code)}
                      aria-label={t("landing:orgSelect.cardAriaLabel", { name: displayName })}
                      className="group h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 hover:bg-sky-50/80 dark:hover:bg-slate-800/80 hover:border-water-400 dark:hover:border-cyan-500/60 shadow-xs hover:shadow-sm transition-all duration-150 p-4 flex flex-col items-center justify-center text-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-water-500"
                    >
                      <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-water-600 dark:text-cyan-400 group-hover:bg-water-600 group-hover:text-white group-hover:border-water-600 dark:group-hover:bg-cyan-500 dark:group-hover:text-slate-950 flex items-center justify-center transition-colors shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                        {displayName}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Utility Navigation Row */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  to="/login"
                  className="hover:text-water-600 dark:hover:text-cyan-400 font-medium inline-flex items-center gap-1"
                >
                  {t("landing:orgSelect.directSignIn")}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/register"
                  className="hover:text-water-600 dark:hover:text-cyan-400 font-medium"
                >
                  {t("landing:footer.createAccount")}
                </Link>
              </div>
              <Link
                to="/login"
                className="hover:text-water-700 dark:hover:text-cyan-300 font-medium"
              >
                {t("landing:orgSelect.superAdminSignIn")}
              </Link>
            </div>
          </section>
        </div>
      </main>

      {/* Compact Footer */}
      <footer className="py-4 px-4 sm:px-6 lg:px-8 border-t border-slate-200/70 dark:border-slate-800/70 bg-white/60 dark:bg-slate-950/60">
        <p className="max-w-5xl mx-auto text-center text-[11px] text-slate-500 dark:text-slate-400">
          {t("landing:footer.disclaimer")}
        </p>
      </footer>
    </div>
  );
};
