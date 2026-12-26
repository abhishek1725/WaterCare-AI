import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { ThemeToggle } from "../components/ThemeToggle";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";

const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";

export const AuthCallbackPage: React.FC = () => {
  const { t } = useTranslation(["auth", "common"]);
  const { completeGoogleCallback } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const startedRef = useRef(false);
  const [error, setError] = useState("");
  const [resolvedOrgType, setResolvedOrgType] = useState<string>(() => {
    const param = searchParams.get("orgType")?.trim();
    if (param) return param;
    try {
      return sessionStorage.getItem(PENDING_ORG_TYPE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const hashParams = new URLSearchParams(
      window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash
    );

    const code = searchParams.get("code");
    const oauthState = searchParams.get("oauth_state");
    const urlOrgType = searchParams.get("orgType");
    const errorCode = searchParams.get("error") || hashParams.get("error") || hashParams.get("error_code");
    const errorDescription =
      searchParams.get("error_description") || hashParams.get("error_description");

    void (async () => {
      try {
        const result = await completeGoogleCallback({
          code,
          oauthState,
          urlOrgType,
          errorCode,
          errorDescription,
        });

        const orgCode = result.orgTypeCode || urlOrgType?.trim() || "";
        if (orgCode) {
          setResolvedOrgType(orgCode);
        }

        if (result.user.is_super_admin) {
          navigate("/super-admin", { replace: true });
          return;
        }

        if (result.requiresOnboarding) {
          const target = orgCode
            ? `/onboarding?orgType=${encodeURIComponent(orgCode)}`
            : "/onboarding";
          navigate(target, { replace: true });
          return;
        }

        if (orgCode) {
          if (result.authorizedOrganizationId) {
            navigate("/org", { replace: true });
            return;
          }
          setError(
            "Your account is not associated with this organization. Please select the correct organization or request access."
          );
          return;
        }

        if (result.authorizedOrganizationId) {
          navigate("/org", { replace: true });
          return;
        }

        navigate(getDefaultDashboardPath(result.user.role, result.user), { replace: true });
      } catch (err: any) {
        const codeMsg = err?.message || "";
        if (codeMsg === "OAUTH_CANCELLED") {
          setError(t("auth:oauthCallback.cancelled"));
        } else if (codeMsg === "OAUTH_INVALID_STATE") {
          setError(t("auth:oauthCallback.expiredState"));
        } else if (codeMsg === "OAUTH_MISSING_SESSION") {
          setError(t("auth:oauthCallback.missingSession"));
        } else if (codeMsg === "OAUTH_NOT_CONFIGURED") {
          setError(t("auth:login.googleNotConfigured"));
        } else {
          setError(codeMsg || t("auth:login.errorFallback"));
        }
      }
    })();
  }, [completeGoogleCallback, navigate, searchParams, t]);

  const loginRetryPath = resolvedOrgType
    ? `/login?orgType=${encodeURIComponent(resolvedOrgType)}`
    : "/login";

  return (
    <div className="min-h-screen water-hero-bg flex flex-col py-8 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="max-w-md w-full mx-auto flex items-center justify-end gap-2 mb-4">
        <LanguageSwitcher compact />
        <ThemeToggle compact />
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          <Link to="/" className="inline-block">
            <BrandLogo />
          </Link>
        </div>

        <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="wc-card py-8 px-6 sm:px-8 shadow-elevated text-center">
            {!error ? (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-12 h-12 rounded-2xl bg-water-50 dark:bg-water-950/70 border border-water-200 dark:border-water-800 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-water-600 dark:text-cyan-400 animate-spin" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {t("auth:oauthCallback.verifyingTitle")}
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    {t("auth:oauthCallback.verifyingSubtitle")}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5 text-left">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                  </div>
                  <div>
                    <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {t("auth:oauthCallback.errorTitle")}
                    </h1>
                    <p className="mt-1.5 text-sm text-rose-700 dark:text-rose-300 leading-relaxed">
                      {error}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <Link
                    to={loginRetryPath}
                    className="wc-btn-primary flex-1 py-2.5 justify-center"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {t("auth:oauthCallback.tryAgain")}
                  </Link>
                  <Link
                    to="/"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    {t("auth:oauthCallback.changeOrganization")}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
