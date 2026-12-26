import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { useAuth } from "../contexts/AuthContext";

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation("auth");
  const { requestPasswordReset, completePasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "reset">("request");
  const [message, setMessage] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const res = await requestPasswordReset(email);
      setMessage(res.message);
      if (res.dev_reset_token) {
        setDevToken(res.dev_reset_token);
        setResetToken(res.dev_reset_token);
        setStep("reset");
      }
    } catch (err: any) {
      setError(err?.message || t("forgot.requestError"));
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const res = await completePasswordReset(resetToken, newPassword);
      setMessage(res.message);
    } catch (err: any) {
      setError(err?.message || t("forgot.resetError"));
    } finally {
      setLoading(false);
    }
  };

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
            {t("forgot.title")}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t("forgot.subtitle")}</p>
        </div>

        <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="wc-card py-8 px-6 sm:px-8 shadow-elevated space-y-5">
            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {message && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 p-3.5 flex items-start gap-2.5 text-sm text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>{message}</p>
                  {devToken && (
                    <p className="mt-1 text-xs font-mono bg-white/80 dark:bg-slate-900/80 px-2 py-1 rounded border border-emerald-200 dark:border-emerald-800">
                      {t("forgot.devTokenLabel")} {devToken}
                    </p>
                  )}
                </div>
              </div>
            )}

            {step === "request" ? (
              <form onSubmit={handleRequest} className="space-y-4">
                <div>
                  <label className="wc-label">{t("forgot.registeredEmail")}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="wc-input"
                  />
                </div>
                <button type="submit" disabled={loading} className="wc-btn-primary w-full py-2.5">
                  <KeyRound className="w-4 h-4" />
                  {loading ? t("forgot.requesting") : t("forgot.requestSubmit")}
                </button>
                <button
                  type="button"
                  onClick={() => setStep("reset")}
                  className="w-full text-xs font-semibold text-water-600 dark:text-water-400 hover:text-water-700 dark:hover:text-water-300"
                >
                  {t("forgot.hasToken")}
                </button>
              </form>
            ) : (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="wc-label">{t("forgot.resetTokenLabel")}</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="wc-input font-mono"
                  />
                </div>
                <div>
                  <label className="wc-label">{t("forgot.newPasswordLabel")}</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="wc-input"
                  />
                </div>
                <button type="submit" disabled={loading} className="wc-btn-primary w-full py-2.5">
                  {loading ? t("forgot.updating") : t("forgot.resetSubmit")}
                </button>
                <button
                  type="button"
                  onClick={() => setStep("request")}
                  className="w-full text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {t("forgot.backToRequest")}
                </button>
              </form>
            )}

            <p className="text-center text-sm text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Link
                to="/login"
                className="font-semibold text-water-600 dark:text-water-400 hover:text-water-700 dark:hover:text-water-300"
              >
                {t("forgot.returnSignIn")}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
