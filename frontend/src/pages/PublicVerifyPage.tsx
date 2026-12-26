import React from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { apiRequest } from "../services/api";
import type { PublicVerificationResult } from "../types";
import { BrandLogo } from "../components/BrandLogo";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";
import {
  formatLocaleDateTime,
  translateDirection,
  translateParameterName,
  translateSystemText,
  translateTreatmentMethod,
  translateTreatmentStatus,
  translateWaterSource,
} from "../i18n/helpers";

export const PublicVerifyPage: React.FC = () => {
  const { t, i18n } = useTranslation(["reports", "common", "treatment"]);
  const { reportId } = useParams<{ reportId: string }>();

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-verify", reportId],
    queryFn: () => apiRequest<PublicVerificationResult>(`/api/verify/${reportId}`, {}, false),
    enabled: Boolean(reportId),
    retry: false,
  });

  return (
    <div className="min-h-screen water-hero-bg py-10 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link to="/">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher compact />
            <ThemeToggle compact />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider hidden sm:inline">
              {t("reports:verify.badge")}
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="wc-card p-10 text-center text-slate-500 dark:text-slate-400">
            {t("reports:verify.loading")}
          </div>
        ) : error || !data ? (
          <div className="wc-card border-rose-200 dark:border-rose-900/70 p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {t("reports:verify.failedTitle")}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {(error as Error)?.message || t("reports:verify.failedFallback")}
            </p>
          </div>
        ) : (
          <div className="wc-card shadow-elevated overflow-hidden">
            <div
              className={`px-6 py-4 flex flex-wrap gap-3 items-center justify-between ${
                data.verified
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-900/60"
                  : "bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900/60"
              }`}
            >
              <div className="flex items-center gap-2.5">
                {data.verified ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t("reports:verify.statusPrefix")}{" "}
                    {data.verification_status === "VERIFIED"
                      ? t("reports:verify.verifiedLabel")
                      : data.verification_status === "REVOKED"
                        ? t("reports:verify.revokedLabel")
                        : data.verification_status}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {t("reports:verify.reportIdPrefix")} {data.report_number}
                  </div>
                </div>
              </div>
              <ScreeningBadge status={data.overall_screening_result} />
            </div>

            <div className="p-6 space-y-5">
              <div className="grid sm:grid-cols-2 gap-4 text-sm bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/70 p-4 text-slate-700 dark:text-slate-300">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t("reports:verify.propertyId")}
                  </span>{" "}
                  <strong className="text-slate-900 dark:text-slate-100">{data.property_id}</strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t("reports:verify.waterSource")}
                  </span>{" "}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {translateWaterSource(data.water_source, t)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t("reports:verify.testDate")}
                  </span>{" "}
                  <span>{formatLocaleDateTime(data.tested_at, i18n.language)}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t("reports:verify.reportGenerated")}
                  </span>{" "}
                  <span>{formatLocaleDateTime(data.generated_at, i18n.language)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 items-center justify-between">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t("reports:verify.testedParameters")}
                </span>
                <MLStatusBadge
                  mlStatus={data.ml_status}
                  displayMessage={data.ml_display_message}
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="wc-table">
                  <thead className="wc-table-head">
                    <tr>
                      <th className="px-4 py-2.5 text-left">{t("reports:verify.colParam")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:verify.colMeasured")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:verify.colAcceptable")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:verify.colStatus")}</th>
                    </tr>
                  </thead>
                  <tbody className="wc-table-body">
                    {data.parameters.map((p) => (
                      <tr key={p.parameter} className="wc-table-row">
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {translateParameterName(p.parameter, t)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {p.measured_value} {p.unit}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {translateSystemText(p.acceptable_limit, i18n.language)}
                        </td>
                        <td className="px-4 py-2.5">
                          <ScreeningBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.treatment_summary && (
                <div className="wc-card-muted p-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t("reports:verify.treatmentTitle")}
                  </div>
                  {!data.treatment_summary.has_treatment_record ? (
                    <p>{t("reports:verify.noTreatmentRecord")}</p>
                  ) : (
                    <div className="space-y-1">
                      <div>
                        <strong>{t("reports:verify.trtStatus")}</strong>{" "}
                        {translateTreatmentStatus(data.treatment_summary.treatment_status, t)} |{" "}
                        <strong>{t("reports:verify.trtMethod")}</strong>{" "}
                        {translateTreatmentMethod(data.treatment_summary.treatment_method || "", t)} |{" "}
                        <strong>{t("reports:verify.trtTarget")}</strong>{" "}
                        {translateParameterName(data.treatment_summary.target_parameter || "General", t)}
                      </div>
                      <div>
                        <strong>{t("reports:verify.trtQty")}</strong>{" "}
                        {data.treatment_summary.treatment_quantity_liters} {t("common:units.L")}
                      </div>
                    </div>
                  )}
                  <div className="pt-1 border-t border-slate-200/80 dark:border-slate-700/70">
                    <strong>{t("reports:verify.postVerificationPrefix")}</strong>{" "}
                    {translateSystemText(data.treatment_summary.post_treatment_status_message, i18n.language)}
                  </div>
                  {data.treatment_summary.before_after_parameters &&
                    data.treatment_summary.before_after_parameters.length > 0 && (
                      <div className="grid sm:grid-cols-3 gap-2 pt-1">
                        {data.treatment_summary.before_after_parameters.map((pc) => (
                          <div
                            key={pc.parameter}
                            className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2"
                          >
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {translateParameterName(pc.parameter, t)}
                            </div>
                            <div className="text-slate-700 dark:text-slate-300">
                              {pc.original_value} → {pc.post_treatment_value} (
                              {translateDirection(pc.change_direction, t)})
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}

              <LimitationBanner text={data.limitation_notice} />

              <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
                {t("reports:verify.privacyNotice")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
