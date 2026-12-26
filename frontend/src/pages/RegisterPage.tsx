import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, UserPlus } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";
import { apiRequest } from "../services/api";
import type { PublicOrganizationTypeItem } from "../types";
import { getLocalizedOrgTypeName, resolveOrgIcon } from "../utils/orgIcons";

const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";

export const RegisterPage: React.FC = () => {
  const { t } = useTranslation(["auth", "organization", "common"]);
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawOrgType = searchParams.get("orgType")?.trim() || "";

  const { data: orgTypes = [] } = useQuery({
    queryKey: ["public-organization-types"],
    queryFn: () => apiRequest<PublicOrganizationTypeItem[]>("/api/organization-types", {}, false),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const matchedOrgType = rawOrgType
    ? orgTypes.find((ot) => ot.code.toLowerCase() === rawOrgType.toLowerCase() && ot.is_active && ot.is_public !== false)
    : undefined;

  useEffect(() => {
    try {
      if (matchedOrgType) {
        sessionStorage.setItem(PENDING_ORG_TYPE_STORAGE_KEY, matchedOrgType.code);
      }
    } catch {
      // ignore storage errors
    }
  }, [matchedOrgType]);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "owner" as "owner" | "tenant",
    phone: "",
    district: "",
    state: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogleRegister = async () => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.password.length < 8) {
      setError(t("register.passwordMinError"));
      return;
    }
    setSubmitting(true);
    try {
      const profile = await register({
        ...form,
        phone: form.phone || undefined,
        district: form.district || undefined,
        state: form.state || undefined,
      });
      if (matchedOrgType) {
        navigate(`/onboarding?orgType=${encodeURIComponent(matchedOrgType.code)}`, { replace: true });
      } else {
        navigate(getDefaultDashboardPath(profile.role, profile), { replace: true });
      }
    } catch (err: any) {
      setError(err?.message || t("auth:register.errorFallback"));
    } finally {
      setSubmitting(false);
    }
  };

  const OrgIcon = matchedOrgType ? resolveOrgIcon(matchedOrgType.icon_name, matchedOrgType.code, matchedOrgType.name) : null;
  const orgDisplayName = matchedOrgType
    ? getLocalizedOrgTypeName(matchedOrgType.code, matchedOrgType.name, t)
    : "";
  const loginPath = matchedOrgType ? `/login?orgType=${encodeURIComponent(matchedOrgType.code)}` : "/login";

  return (
    <div className="min-h-screen water-hero-bg flex flex-col py-8 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="max-w-lg w-full mx-auto flex items-center justify-end gap-2 mb-4">
        <LanguageSwitcher compact />
        <ThemeToggle compact />
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center">
          <Link to="/" className="inline-block">
            <BrandLogo />
          </Link>
          <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("register.title")}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t("register.subtitle")}</p>
        </div>

        <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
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
              <Link to="/" className="text-xs font-semibold text-water-600 dark:text-cyan-400 hover:underline shrink-0">
                {t("auth:login.changeOrganization")}
              </Link>
            </div>
          )}
          <div className="wc-card py-8 px-6 sm:px-8 shadow-elevated">
            {error && (
              <div className="mb-5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="wc-label">{t("register.fullName")}</label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    placeholder={t("register.namePlaceholder")}
                    className="wc-input"
                  />
                </div>
                <div>
                  <label className="wc-label">{t("register.accountRole")}</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as "owner" | "tenant" })}
                    className="wc-select"
                  >
                    <option value="owner">{t("register.roleOwner")}</option>
                    <option value="tenant">{t("register.roleTenant")}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="wc-label">{t("register.emailLabel")}</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className="wc-input"
                />
              </div>

              <div>
                <label className="wc-label">{t("register.passwordLabel")}</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={t("register.passwordPlaceholder")}
                  className="wc-input"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t("register.phoneOpt")}
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 ..."
                    className="wc-input py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t("register.districtOpt")}
                  </label>
                  <input
                    type="text"
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder={t("register.districtPlaceholder")}
                    className="wc-input py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t("register.stateOpt")}
                  </label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder={t("register.statePlaceholder")}
                    className="wc-input py-2"
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting || googleLoading} className="wc-btn-primary w-full py-2.5">
                <UserPlus className="w-4 h-4" />
                {submitting ? t("register.submitting") : t("register.submit")}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <GoogleSignInButton
              onClick={handleGoogleRegister}
              loading={googleLoading}
              disabled={submitting}
            />

            <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
              {t("register.alreadyRegistered")}{" "}
              <Link
                to={loginPath}
                className="font-semibold text-water-600 dark:text-water-400 hover:text-water-700 dark:hover:text-water-300"
              >
                {t("auth:register.signInHere")}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
