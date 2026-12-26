import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Building2, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House } from "../types";
import { translateWaterSource } from "../i18n/helpers";

const WATER_SOURCE_OPTIONS = ["Well", "Borewell", "Municipal supply", "Water tank", "Other"] as const;

export const HouseRegisterPage: React.FC = () => {
  const { t } = useTranslation(["houses", "common"]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    house_name: "",
    owner_name: user?.full_name || "",
    address: "",
    district: user?.district || "",
    state: user?.state || "",
    postal_code: "",
    water_source: "Well",
    description: "",
    registration_date: new Date().toISOString().slice(0, 10),
  });
  const [error, setError] = useState("");

  const createMutation = useMutation({
    mutationFn: (payload: typeof form) =>
      apiRequest<House>("/api/houses", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["houses"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate(`/houses/${created.id}`);
    },
    onError: (err: any) => setError(err?.message || t("houses:register.errorFallback")),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    createMutation.mutate(form);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t("common:actions.back")}
      </button>

      <div className="wc-card p-6 sm:p-8 shadow-elevated">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-water-50 dark:bg-water-950/60 text-water-600 dark:text-water-400 border border-water-100 dark:border-water-900/60 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t("houses:register.title")}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("houses:register.subtitle")}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="wc-label">{t("houses:register.houseName")}</label>
              <input
                type="text"
                required
                value={form.house_name}
                onChange={(e) => setForm({ ...form, house_name: e.target.value })}
                placeholder={t("houses:register.housePlaceholder")}
                className="wc-input"
              />
            </div>
            <div>
              <label className="wc-label">{t("houses:register.ownerName")}</label>
              <input
                type="text"
                required
                value={form.owner_name}
                onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                className="wc-input"
              />
            </div>
          </div>

          <div>
            <label className="wc-label">{t("houses:register.address")}</label>
            <input
              type="text"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder={t("houses:register.addressPlaceholder")}
              className="wc-input"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="wc-label">{t("houses:register.district")}</label>
              <input
                type="text"
                required
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className="wc-input"
              />
            </div>
            <div>
              <label className="wc-label">{t("houses:register.state")}</label>
              <input
                type="text"
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="wc-input"
              />
            </div>
            <div>
              <label className="wc-label">{t("houses:register.postalCode")}</label>
              <input
                type="text"
                required
                value={form.postal_code}
                onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
                className="wc-input"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="wc-label">{t("houses:register.primarySource")}</label>
              <select
                value={form.water_source}
                onChange={(e) => setForm({ ...form, water_source: e.target.value })}
                className="wc-select"
              >
                {WATER_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {translateWaterSource(opt, t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="wc-label">{t("houses:register.registrationDate")}</label>
              <input
                type="date"
                required
                value={form.registration_date}
                onChange={(e) => setForm({ ...form, registration_date: e.target.value })}
                className="wc-input"
              />
            </div>
          </div>

          <div>
            <label className="wc-label">{t("houses:register.description")}</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={t("houses:register.descriptionPlaceholder")}
              className="wc-input"
            />
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate("/houses")}
              className="wc-btn-secondary"
            >
              {t("common:actions.cancel")}
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="wc-btn-primary px-5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {createMutation.isPending ? t("common:actions.saving") : t("houses:register.submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
