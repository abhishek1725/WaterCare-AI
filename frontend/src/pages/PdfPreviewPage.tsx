import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { apiDownloadBlob, apiRequest } from "../services/api";
import type { ReportRecord } from "../types";
import { MLStatusBadge, ScreeningBadge } from "../components/StatusBadge";
import { LimitationBanner } from "../components/LimitationBanner";
import {
  translateDirection,
  translateOutcome,
  translateParameterName,
  translateScreeningStatus,
  translateSystemText,
  translateTreatmentMethod,
  translateTreatmentStatus,
  translateWaterSource,
} from "../i18n/helpers";

export const PdfPreviewPage: React.FC = () => {
  const { t, i18n } = useTranslation(["reports", "common", "treatment"]);
  const { reportId } = useParams<{ reportId: string }>();
  const [qrUrl, setQrUrl] = useState<string>("");
  const [pdfLang, setPdfLang] = useState<"en" | "ml">(i18n.language === "ml" ? "ml" : "en");

  useEffect(() => {
    setPdfLang(i18n.language === "ml" ? "ml" : "en");
  }, [i18n.language]);

  const { data: report, isLoading } = useQuery({
    queryKey: ["report", reportId],
    queryFn: () => apiRequest<ReportRecord>(`/api/reports/${reportId}`),
    enabled: Boolean(reportId),
  });

  useEffect(() => {
    let objectUrl = "";
    if (reportId) {
      apiDownloadBlob(`/api/reports/${reportId}/qr`)
        .then((blob) => {
          objectUrl = URL.createObjectURL(blob);
          setQrUrl(objectUrl);
        })
        .catch(() => {});
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [reportId]);

  const handleDownloadPdf = async () => {
    if (!report) return;
    const blob = await apiDownloadBlob(`/api/reports/${report.id}/download?lang=${pdfLang}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pdfLang === "ml" ? report.pdf_filename.replace(/\.pdf$/i, "-ml.pdf") : report.pdf_filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || !report) {
    return (
      <div className="wc-card p-8 text-center text-slate-500 dark:text-slate-400">
        {t("reports:preview.loading")}
      </div>
    );
  }

  const snap = report.snapshot_json || {};
  const translatedReportTitle =
    report.report_type === "COMBINED_COMPARISON"
      ? t("reports:preview.titleComparison")
      : t("reports:preview.titleScreening");

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/reports"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("reports:preview.backToReports")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPdfLang("en")}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                pdfLang === "en"
                  ? "bg-water-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {t("reports:preview.pdfLangEn")}
            </button>
            <button
              type="button"
              onClick={() => setPdfLang("ml")}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                pdfLang === "ml"
                  ? "bg-water-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {t("reports:preview.pdfLangMl")}
            </button>
          </div>
          <Link to={`/verify/${report.verification_token}`} className="wc-btn-secondary px-3.5 py-2 text-xs">
            <ExternalLink className="w-3.5 h-3.5" />
            {t("reports:preview.openPublicVerify")}
          </Link>
          <button onClick={handleDownloadPdf} className="wc-btn-primary px-4 py-2 text-xs">
            <Download className="w-4 h-4" />
            {t("reports:preview.downloadOfficialPdf")} ({pdfLang.toUpperCase()})
          </button>
        </div>
      </div>

      {/* Document Preview Sheet */}
      <div className="wc-card shadow-elevated overflow-hidden">
        <div className="water-gradient px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-cyan-100">{t("common:brand.name")}</div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">{translatedReportTitle}</h1>
          </div>
          <div className="sm:text-right text-xs text-cyan-50">
            <div className="font-bold">{report.report_number}</div>
            <div>
              {t("reports:preview.generatedPrefix")} {snap.generated_at_display}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="wc-card-muted grid sm:grid-cols-2 gap-4 text-sm p-4 text-slate-700 dark:text-slate-300">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.propertyId")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">{snap.property_id}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.houseName")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">{snap.house_name}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.owner")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">{snap.owner_name}</strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.waterSource")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {translateWaterSource(snap.water_source || "", t)}
              </strong>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.address")}
              </span>{" "}
              <span>{snap.address}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.sampleQty")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {snap.sample_quantity_liters} {t("common:units.L")}
              </strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.treatmentQty")}
              </span>{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {snap.treatment_quantity_liters} {t("common:units.L")}
              </strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.testDate")}
              </span>{" "}
              <span>{snap.tested_at_display}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports:preview.method")}
              </span>{" "}
              <span>
                {snap.testing_method} ({snap.data_source_type})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 dark:border-slate-800 py-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {t("reports:preview.overallResult")}
              </span>
              <ScreeningBadge status={report.overall_screening_result} />
            </div>
            <MLStatusBadge mlStatus={report.ml_status} />
          </div>

          {report.ml_status === "AVAILABLE" && snap.ml_predicted_label && (
            <div className="wc-card-muted p-3.5 text-xs text-slate-700 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">
                {t("reports:preview.mlClassification", {
                  status: snap.ml_validation_status || "DEVELOPMENT_UNVALIDATED",
                })}
              </strong>{" "}
              {translateSystemText(snap.ml_predicted_label, i18n.language)}
              {snap.ml_probability_score != null &&
                ` • ${t("reports:preview.mlScoreNote", {
                  score: (snap.ml_probability_score * 100).toFixed(1),
                })}`}
            </div>
          )}

          {/* Parameter Table or Combined Comparison Table */}
          {report.report_type === "COMBINED_COMPARISON" && snap.comparison?.comparative_assessment ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-water-50/70 dark:bg-water-950/40 border border-water-200 dark:border-water-800/70 p-4 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {t("reports:preview.treatmentMethod")}
                  </strong>{" "}
                  {translateTreatmentMethod(snap.comparison.treatment_details?.treatment_method || "", t)} (
                  {snap.comparison.treatment_details?.treatment_quantity_liters} {t("common:units.L")})
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {t("reports:preview.overallOutcome")}
                  </strong>{" "}
                  {translateOutcome(snap.comparison.comparative_assessment.overall_outcome, t)}
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="wc-table">
                  <thead className="wc-table-head">
                    <tr>
                      <th className="px-4 py-2.5 text-left">{t("reports:preview.colParam")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:preview.colBefore")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:preview.colAfter")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:preview.colDiffPct")}</th>
                      <th className="px-4 py-2.5 text-left">{t("reports:preview.colChange")}</th>
                    </tr>
                  </thead>
                  <tbody className="wc-table-body">
                    {snap.comparison.comparative_assessment.parameter_comparisons.map((p: any) => (
                      <tr key={p.parameter} className="wc-table-row">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {translateParameterName(p.parameter, t)}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {p.original_value} {p.unit} ({translateScreeningStatus(p.original_status, t)})
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {p.post_treatment_value} {p.unit} (
                          {translateScreeningStatus(p.post_treatment_status, t)})
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {p.absolute_difference > 0 ? `+${p.absolute_difference}` : p.absolute_difference}{" "}
                          ({p.percentage_change != null ? `${p.percentage_change}%` : t("common:states.na")})
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {translateDirection(p.change_direction, t)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="wc-card-muted p-4 text-xs text-slate-700 dark:text-slate-300">
                <strong className="text-slate-900 dark:text-slate-100">
                  {t("reports:preview.finalConclusion")}
                </strong>{" "}
                {translateSystemText(snap.comparison.final_conclusion, i18n.language)}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="wc-table">
                <thead className="wc-table-head">
                  <tr>
                    <th className="px-4 py-2.5 text-left">{t("reports:preview.colParam")}</th>
                    <th className="px-4 py-2.5 text-left">{t("reports:preview.colMeasured")}</th>
                    <th className="px-4 py-2.5 text-left">{t("reports:preview.colAcceptable")}</th>
                    <th className="px-4 py-2.5 text-left">{t("reports:preview.colPermissible")}</th>
                    <th className="px-4 py-2.5 text-left">{t("reports:preview.colStatus")}</th>
                  </tr>
                </thead>
                <tbody className="wc-table-body">
                  {(snap.parameters || []).map((p: any) => (
                    <tr key={p.parameter} className="wc-table-row">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                        {translateParameterName(p.parameter, t)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {p.measured_value} {p.unit}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {translateSystemText(p.acceptable_limit, i18n.language)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {translateSystemText(p.permissible_limit, i18n.language)}
                      </td>
                      <td className="px-4 py-3">
                        <ScreeningBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Sections A, B, C for Screening Reports */}
          {report.report_type !== "COMBINED_COMPARISON" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t("reports:preview.secA")}
                </h3>
                {snap.recommendation_summary && (
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    {translateSystemText(snap.recommendation_summary, i18n.language)}
                  </p>
                )}
                {(snap.recommendation_items || []).map((item: any, idx: number) => (
                  <div
                    key={idx}
                    className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-2"
                  >
                    <strong className="text-slate-900 dark:text-slate-100">
                      {translateParameterName(item.parameter || item.category, t)}:
                    </strong>{" "}
                    {translateSystemText(item.recommended_approach || item.title, i18n.language)} —{" "}
                    {translateSystemText(item.treatment_objective || item.guidance, i18n.language)}
                    {item.precautions && (
                      <div className="text-amber-800 dark:text-amber-300 mt-0.5">
                        {t("reports:preview.precautionsPrefix")}{" "}
                        {translateSystemText(item.precautions, i18n.language)}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t("reports:preview.secB")}
                </h3>
                {!(snap.actual_treatments && snap.actual_treatments.length > 0) ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t("reports:preview.noTreatmentRecord")}
                  </p>
                ) : (
                  snap.actual_treatments.map((trt: any) => (
                    <div
                      key={trt.treatment_code}
                      className="text-xs text-slate-700 dark:text-slate-300 space-y-1 border-t border-slate-100 dark:border-slate-800 pt-2"
                    >
                      <div>
                        <strong>{trt.treatment_code}</strong> — {t("reports:preview.statusPrefix")}{" "}
                        <strong>{translateTreatmentStatus(trt.status, t)}</strong> |{" "}
                        {t("reports:preview.methodPrefix")}{" "}
                        {translateTreatmentMethod(trt.treatment_method, t)} |{" "}
                        {t("reports:preview.targetPrefix")}{" "}
                        {translateParameterName(trt.target_parameter || "General", t)}
                      </div>
                      <div>
                        {t("reports:preview.qtyPrefix")} {trt.treatment_quantity_liters} {t("common:units.L")} |{" "}
                        {t("reports:preview.datePrefix")} {trt.treatment_date_display} |{" "}
                        {t("reports:preview.performedByPrefix")}{" "}
                        {trt.performed_by || t("common:states.notSpecified")}
                      </div>
                      {trt.notes && (
                        <div>
                          {t("reports:preview.notesPrefix")} {trt.notes}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t("reports:preview.secC")}
                </h3>
                {!snap.post_treatment_assessment ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t("reports:preview.postPending")}
                  </p>
                ) : (
                  <div className="text-xs text-slate-700 dark:text-slate-300 space-y-2">
                    <div>
                      <strong>{t("reports:preview.overallOutcome")}</strong>{" "}
                      {translateOutcome(
                        snap.post_treatment_assessment.comparative_assessment?.overall_outcome || "",
                        t
                      )}{" "}
                      | <strong>{t("reports:preview.updatedBisPrefix")}</strong>{" "}
                      {translateScreeningStatus(
                        snap.post_treatment_assessment.comparative_assessment
                          ?.final_post_treatment_status || "",
                        t
                      )}
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2">
                      {(snap.post_treatment_assessment.comparative_assessment?.parameter_comparisons || []).map(
                        (pc: any) => (
                          <div key={pc.parameter} className="wc-card-muted p-2">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {translateParameterName(pc.parameter, t)}
                            </div>
                            <div>
                              {pc.original_value} → {pc.post_treatment_value} (
                              {translateDirection(pc.change_direction, t)})
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* QR Code Verification */}
          <div className="wc-card-muted p-4 flex flex-col sm:flex-row items-center gap-4">
            {qrUrl && (
              <img
                src={qrUrl}
                alt={t("reports:preview.qrTitle")}
                className="w-28 h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
              />
            )}
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                {t("reports:preview.qrTitle")}
              </div>
              <p>{t("reports:preview.qrDesc")}</p>
              <Link
                to={`/verify/${report.verification_token}`}
                className="text-water-600 dark:text-water-400 font-mono break-all hover:underline"
              >
                {report.qr_payload_url}
              </Link>
            </div>
          </div>

          <LimitationBanner text={snap.limitation_notice} />
        </div>
      </div>
    </div>
  );
};
