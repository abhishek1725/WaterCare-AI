import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, User } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { UserProfile } from "../types";
import { translateRole } from "../i18n/helpers";

export const ProfilePage: React.FC = () => {
  const { t } = useTranslation(["dashboard", "common"]);
  const { user, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    organization: user?.organization || "",
    district: user?.district || "",
    state: user?.state || "",
  });
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest<UserProfile>("/api/auth/me", {
        method: "PUT",
        body: JSON.stringify(form),
      }),
    onSuccess: async () => {
      await refreshProfile();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
  });

  if (!user) return null;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t("dashboard:profile.title")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t("dashboard:profile.subtitle")}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="wc-card p-6 space-y-4 shadow-elevated"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="w-12 h-12 rounded-2xl water-gradient text-white flex items-center justify-center shadow-sm">
            <User className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100">{user.email}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 uppercase font-semibold">
              {t("dashboard:profile.rolePrefix")} {translateRole(user.role, t)}
            </div>
          </div>
        </div>

        {saved && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 p-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {t("dashboard:profile.savedMsg")}
          </div>
        )}

        <div>
          <label className="wc-label">{t("dashboard:profile.fullName")}</label>
          <input
            required
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            className="wc-input"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="wc-label">{t("dashboard:profile.phone")}</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="wc-input"
            />
          </div>
          <div>
            <label className="wc-label">{t("dashboard:profile.organization")}</label>
            <input
              value={form.organization}
              onChange={(e) => setForm({ ...form, organization: e.target.value })}
              className="wc-input"
            />
          </div>
          <div>
            <label className="wc-label">{t("dashboard:profile.district")}</label>
            <input
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="wc-input"
            />
          </div>
          <div>
            <label className="wc-label">{t("dashboard:profile.state")}</label>
            <input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="wc-input"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button type="submit" disabled={mutation.isPending} className="wc-btn-primary px-5">
            {mutation.isPending ? t("common:actions.saving") : t("dashboard:profile.saveBtn")}
          </button>
        </div>
      </form>
    </div>
  );
};
