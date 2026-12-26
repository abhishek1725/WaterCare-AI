import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Lock, Mail } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";
import { apiRequest } from "../services/api";
import type { PublicOrganizationTypeItem } from "../types";
import { getLocalizedOrgTypeName, resolveOrgIcon } from "../utils/orgIcons";

const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";

export const LoginPage: React.FC = () => {
  const { t } = useTranslation(["auth", "organization", "common"]);
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawOrgType = searchParams.get("orgType")?.trim() || "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const { data: orgTypes = [], isSuccess: typesLoaded } = useQuery({
    queryKey: ["public-organization-types"],
    queryFn: () => apiRequest<PublicOrganizationTypeItem[]>("/api/organization-types", {}, false),
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
  });

  const matchedOrgType = rawOrgType
    ? orgTypes.find((ot) => ot.code.toLowerCase() === rawOrgType.toLowerCase() && ot.is_active && ot.is_public !== false)
    : undefined;

  const isInvalidOrgType = Boolean(rawOrgType) && typesLoaded && !matchedOrgType;

  useEffect(() => {
    try {
      if (matchedOrgType) {
        sessionStorage.setItem(PENDING_ORG_TYPE_STORAGE_KEY, matchedOrgType.code);
      } else if (!rawOrgType) {
        sessionStorage.removeItem(PENDING_ORG_TYPE_STORAGE_KEY);
      }
    } catch {
      // ignore storage restrictions
    }
  }, [matchedOrgType, rawOrgType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const { user: profile, authorizedOrganizationId, requiresOnboarding } = await login(
        email,
        password,
        rawOrgType || undefined
      );
      if (profile.is_super_admin) {
        navigate("/super-admin", { replace: true });
        return;
      }

      if (requiresOnboarding) {
        const target = matchedOrgType
          ? `/onboarding?orgType=${encodeURIComponent(matchedOrgType.code)}`
          : "/onboarding";
        navigate(target, { replace: true });
        return;
      }

      if (rawOrgType) {
        if (authorizedOrganizationId) {
          navigate("/org", { replace: true });
          return;
        }
        setError("Your account is not associated with this organization. Please select the correct organization or request access.");
        return;
      }

      navigate(getDefaultDashboardPath(profile.role, profile), { replace: true });
    } catch (err: any) {
      setError(err?.message || t("auth:login.errorFallback"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (googleLoading || submitting) return;
    setError("");
    setGoogleLoading(true);
    try {
      await loginWithGoogle(matchedOrgType?.code || rawOrgType || undefined);
    } catch (err: any) {
      if (err?.message === "OAUTH_NOT_CONFIGURED") {
        setError(t("auth:login.googleNotConfigured"));
      } else {
        setError(err?.message || t("auth:login.googleInitError"));
      }
      setGoogleLoading(false);
    }
  };

  const OrgIcon = matchedOrgType ? resolveOrgIcon(matchedOrgType.icon_name, matchedOrgType.code, matchedOrgType.name) : null;
  const orgDisplayName = matchedOrgType
    ? getLocalizedOrgTypeName(matchedOrgType.code, matchedOrgType.name, t)
    : "";
  const registerPath = matchedOrgType ? `/register?orgType=${encodeURIComponent(matchedOrgType.code)}` : "/register";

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
          <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("auth:login.title")}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t("auth:login.subtitle")}</p>
        </div>

        <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          {/* Selected Organization Context Badge */}
          {matchedOrgType && OrgIcon && (
            <div className="mb-4 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-water-200 dark:border-water-800 px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                  {t("auth:login.selectedOrganization")}:
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-water-50 dark:bg-water-950/70 text-water-800 dark:text-cyan-300 border border-water-200/80 dark:border-water-800 text-xs font-semibold truncate">
                  <OrgIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{orgDisplayName}</span>
                </span>
              </div>
              <Link
                to="/"
                className="text-xs font-semibold text-water-600 dark:text-cyan-400 hover:underline shrink-0"
              >
                {t("auth:login.changeOrganization")}
              </Link>
            </div>
          )}

          {isInvalidOrgType && (
            <div className="mb-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
              <span>{t("auth:login.invalidOrganizationNotice")}</span>
              <Link to="/" className="font-semibold underline shrink-0">
                {t("auth:login.changeOrganization")}
              </Link>
            </div>
          )}

          <div className="wc-card py-8 px-6 sm:px-8 shadow-elevated">
            {error && (
              <div className="mb-5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 text-sm text-rose-700 dark:text-rose-300 space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {rawOrgType && (
                  <div className="pl-6">
                    <Link
                      to="/"
                      className="inline-flex items-center text-xs font-semibold text-water-700 dark:text-cyan-300 hover:underline"
                    >
                      {t("auth:login.changeOrganizationFull")}
                    </Link>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="wc-label">{t("auth:login.emailLabel")}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="wc-input pl-10"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t("auth:login.passwordLabel")}
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-water-600 dark:text-water-400 hover:text-water-700 dark:hover:text-water-300"
                  >
                    {t("auth:login.forgotPassword")}
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="wc-input pl-10"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="wc-btn-primary w-full py-2.5"
              >
                {submitting ? t("auth:login.submitting") : t("auth:login.submit")}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <GoogleSignInButton
              onClick={handleGoogleLogin}
              loading={googleLoading}
              disabled={submitting}
            />

            <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
              {t("auth:login.newPrefix")}{" "}
              <Link
                to={registerPath}
                className="font-semibold text-water-600 dark:text-water-400 hover:text-water-700 dark:hover:text-water-300"
              >
                {t("auth:login.createAccount")}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
