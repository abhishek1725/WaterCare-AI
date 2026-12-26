import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Droplets,
  Edit3,
  FileText,
  FlaskConical,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { HouseDetail, ReportRecord, TreatmentComparison, TreatmentRecord, WaterTest } from "../types";
import { DataSourceBadge, ScreeningBadge } from "../components/StatusBadge";
import {
  formatLocaleDate,
  formatLocaleDateTime,
  translateOutcome,
  translateScreeningStatus,
  translateTreatmentMethod,
  translateTreatmentStatus,
  translateWaterSource,
} from "../i18n/helpers";

export const HouseDetailsPage: React.FC = () => {
  const { t, i18n } = useTranslation(["houses", "common", "treatment"]);
  const { houseId } = useParams<{ houseId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [sourceForm, setSourceForm] = useState({
    source_name: "",
    source_type: "Well",
    description: "",
    is_primary: false,
  });
  const [tenantEmail, setTenantEmail] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: house, isLoading } = useQuery({
    queryKey: ["house", houseId],
    queryFn: () => apiRequest<HouseDetail>(`/api/houses/${houseId}`),
    enabled: Boolean(houseId),
  });

  const { data: tests = [] } = useQuery({
    queryKey: ["house-tests", houseId],
    queryFn: () => apiRequest<WaterTest[]>(`/api/houses/${houseId}/water-tests`),
    enabled: Boolean(houseId),
  });

  const { data: reports = [] } = useQuery({
    queryKey: ["house-reports", houseId],
    queryFn: () => apiRequest<ReportRecord[]>(`/api/reports?house_id=${houseId}`),
    enabled: Boolean(houseId),
  });

  const { data: treatments = [] } = useQuery({
    queryKey: ["house-treatments", houseId],
    queryFn: () => apiRequest<TreatmentRecord[]>(`/api/treatments?house_id=${houseId}`),
    enabled: Boolean(houseId),
  });

  const { data: comparisons = [] } = useQuery({
    queryKey: ["house-comparisons", houseId],
    queryFn: () => apiRequest<TreatmentComparison[]>(`/api/comparisons?house_id=${houseId}`),
    enabled: Boolean(houseId),
  });

  const canManage = user && house && (user.role === "admin" || house.owner_id === user.id);

  const updateHouseMutation = useMutation({
    mutationFn: (payload: Record<string, string>) =>
      apiRequest(`/api/houses/${houseId}`, { method: "PUT", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setEditing(false);
      setFeedback({ type: "ok", text: t("houses:details.feedback.updated") });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
      void queryClient.invalidateQueries({ queryKey: ["houses"] });
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || t("houses:details.feedback.updateFailed") }),
  });

  const deleteHouseMutation = useMutation({
    mutationFn: () => apiRequest(`/api/houses/${houseId}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["houses"] });
      navigate("/houses");
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || t("houses:details.feedback.deleteFailed") }),
  });

  const addSourceMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/houses/${houseId}/sources`, {
        method: "POST",
        body: JSON.stringify(sourceForm),
      }),
    onSuccess: () => {
      setSourceForm({ source_name: "", source_type: "Well", description: "", is_primary: false });
      setFeedback({ type: "ok", text: t("houses:details.feedback.sourceAdded") });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || t("houses:details.feedback.sourceFailed") }),
  });

  const assignTenantMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/houses/${houseId}/members`, {
        method: "POST",
        body: JSON.stringify({
          user_email: tenantEmail,
          can_view_history: true,
          can_download_reports: true,
        }),
      }),
    onSuccess: () => {
      setTenantEmail("");
      setFeedback({ type: "ok", text: t("houses:details.feedback.tenantAssigned") });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
    },
    onError: (err: any) =>
      setFeedback({ type: "err", text: err?.message || t("houses:details.feedback.tenantFailed") }),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/api/houses/${houseId}/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["house", houseId] }),
  });

  if (isLoading || !house) {
    return <div className="p-8 text-center text-slate-500 dark:text-slate-400">{t("houses:details.loading")}</div>;
  }

  const startEdit = () => {
    setEditForm({
      house_name: house.house_name,
      owner_name: house.owner_name,
      address: house.address,
      district: house.district,
      state: house.state,
      postal_code: house.postal_code,
      water_source: house.water_source,
      description: house.description || "",
    });
    setEditing(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/houses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("houses:details.backToHouses")}
        </Link>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <>
              <Link to={`/testing?houseId=${house.id}`} className="wc-btn-primary px-3.5 py-2 text-xs">
                <FlaskConical className="w-3.5 h-3.5" />
                {t("houses:details.runTest")}
              </Link>
              <button onClick={startEdit} className="wc-btn-secondary px-3.5 py-2 text-xs">
                <Edit3 className="w-3.5 h-3.5" />
                {t("common:actions.edit")}
              </button>
              <button
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t("common:actions.delete")}
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm flex items-center gap-2 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300"
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {confirmDelete && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
              {t("houses:details.confirmDeleteTitle", {
                name: house.house_name,
                propertyId: house.property_id,
              })}
            </h3>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              {t("houses:details.confirmDeleteDesc")}
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setConfirmDelete(false)} className="wc-btn-secondary px-3.5 py-2 text-xs">
              {t("common:actions.cancel")}
            </button>
            <button
              onClick={() => deleteHouseMutation.mutate()}
              disabled={deleteHouseMutation.isPending}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
            >
              {deleteHouseMutation.isPending ? t("common:actions.deleting") : t("houses:details.confirmDeleteBtn")}
            </button>
          </div>
        </div>
      )}

      {/* Property Overview or Edit Form */}
      <div className="wc-card p-6">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateHouseMutation.mutate(editForm);
            }}
            className="space-y-4"
          >
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t("houses:details.editTitle")}
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <input
                required
                value={editForm.house_name}
                onChange={(e) => setEditForm({ ...editForm, house_name: e.target.value })}
                placeholder={t("houses:register.houseName")}
                className="wc-input py-2"
              />
              <input
                required
                value={editForm.owner_name}
                onChange={(e) => setEditForm({ ...editForm, owner_name: e.target.value })}
                placeholder={t("houses:register.ownerName")}
                className="wc-input py-2"
              />
              <input
                required
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                placeholder={t("houses:register.address")}
                className="wc-input py-2 sm:col-span-2"
              />
              <input
                required
                value={editForm.district}
                onChange={(e) => setEditForm({ ...editForm, district: e.target.value })}
                placeholder={t("houses:register.district")}
                className="wc-input py-2"
              />
              <input
                required
                value={editForm.state}
                onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                placeholder={t("houses:register.state")}
                className="wc-input py-2"
              />
              <input
                required
                value={editForm.postal_code}
                onChange={(e) => setEditForm({ ...editForm, postal_code: e.target.value })}
                placeholder={t("houses:register.postalCode")}
                className="wc-input py-2"
              />
              <select
                value={editForm.water_source}
                onChange={(e) => setEditForm({ ...editForm, water_source: e.target.value })}
                className="wc-select py-2"
              >
                {["Well", "Borewell", "Municipal supply", "Water tank", "Other"].map((opt) => (
                  <option key={opt} value={opt}>
                    {translateWaterSource(opt, t)}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              className="wc-input py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="wc-btn-secondary px-4 py-2 text-xs"
              >
                {t("common:actions.cancel")}
              </button>
              <button type="submit" className="wc-btn-primary px-4 py-2 text-xs">
                {t("common:actions.saveChanges")}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70">
                  {house.property_id}
                </span>
                {house.latest_screening_result && (
                  <ScreeningBadge status={house.latest_screening_result} />
                )}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 pt-1">
                {house.house_name}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t("houses:details.ownerPrefix")}{" "}
                <strong className="text-slate-900 dark:text-slate-100">{house.owner_name}</strong>{" "}
                • {t("houses:details.primarySourcePrefix")}{" "}
                <strong className="text-slate-900 dark:text-slate-100">
                  {translateWaterSource(house.water_source, t)}
                </strong>
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {house.address}, {house.district}, {house.state} - {house.postal_code}
              </p>
              {house.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300 pt-1">{house.description}</p>
              )}
            </div>
            <div className="wc-card-muted p-4 grid grid-cols-2 gap-3 text-center self-start">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("houses:details.totalTests")}
                </div>
                <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {house.total_tests}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t("houses:details.reports")}
                </div>
                <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {house.total_reports}
                </div>
              </div>
              <div className="col-span-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
                {t("houses:details.registeredPrefix")} {formatLocaleDate(house.registration_date, i18n.language)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Water Sources & Tenant Assignment */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("houses:details.waterSources")}
            </h2>
          </div>
          <div className="space-y-2">
            {house.water_sources.map((src) => (
              <div
                key={src.id}
                className="wc-card-muted px-3.5 py-2.5 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {src.source_name}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                    ({translateWaterSource(src.source_type, t)})
                  </span>
                </div>
                {src.is_primary && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200/70 dark:border-water-800/70 rounded-md">
                    {t("houses:details.primaryBadge")}
                  </span>
                )}
              </div>
            ))}
          </div>

          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSourceMutation.mutate();
              }}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-3 gap-2"
            >
              <input
                required
                value={sourceForm.source_name}
                onChange={(e) => setSourceForm({ ...sourceForm, source_name: e.target.value })}
                placeholder={t("houses:details.newSourcePlaceholder")}
                className="wc-input py-2 text-xs"
              />
              <select
                value={sourceForm.source_type}
                onChange={(e) => setSourceForm({ ...sourceForm, source_type: e.target.value })}
                className="wc-select py-2 text-xs"
              >
                {["Well", "Borewell", "Municipal supply", "Water tank", "Other"].map((opt) => (
                  <option key={opt} value={opt}>
                    {translateWaterSource(opt, t)}
                  </option>
                ))}
              </select>
              <button type="submit" className="wc-btn-primary py-2 text-xs">
                <Plus className="w-3.5 h-3.5" />
                {t("houses:details.addSource")}
              </button>
            </form>
          )}
        </div>

        <div className="wc-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("houses:details.assignedTenants")}
            </h2>
          </div>
          {house.members.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("houses:details.noTenants")}
            </p>
          ) : (
            <div className="space-y-2">
              {house.members.map((m) => (
                <div
                  key={m.id}
                  className="wc-card-muted px-3.5 py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {m.user_name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{m.user_email}</div>
                  </div>
                  {canManage && (
                    <button
                      onClick={() => removeMemberMutation.mutate(m.id)}
                      className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300"
                    >
                      {t("houses:details.revoke")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                assignTenantMutation.mutate();
              }}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-2"
            >
              <input
                type="email"
                required
                value={tenantEmail}
                onChange={(e) => setTenantEmail(e.target.value)}
                placeholder={t("houses:details.tenantEmailPlaceholder")}
                className="wc-input py-2 text-xs flex-1"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-tealcare-600 hover:bg-tealcare-700 text-white transition-colors shrink-0"
              >
                {t("houses:details.assignTenant")}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* History & Reports */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("houses:details.historyTitle")}
          </h2>
          {tests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("houses:details.noTests")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {tests.slice(0, 8).map((tItem) => (
                <Link key={tItem.id} to={`/tests/${tItem.id}`} className="wc-card-hover block p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {tItem.test_code}
                    </span>
                    <ScreeningBadge status={tItem.overall_screening_result} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    <span>
                      pH {tItem.ph} • {tItem.turbidity_ntu} NTU • {tItem.tds_ppm} ppm
                    </span>
                    <DataSourceBadge sourceType={tItem.data_source_type} isSample={tItem.is_sample_data} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="wc-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="w-4 h-4 text-water-600 dark:text-water-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t("houses:details.reportsTitle")}
            </h2>
          </div>
          {reports.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("houses:details.noReports")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {reports.map((r) => (
                <Link key={r.id} to={`/reports/${r.id}/preview`} className="wc-card-hover block p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-water-700 dark:text-water-400">
                      {r.report_number}
                    </span>
                    <ScreeningBadge status={r.overall_screening_result} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t("houses:details.generatedPrefix")} {formatLocaleDateTime(r.generated_at, i18n.language)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Treatment & Retesting History */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("houses:details.treatmentHistory", { count: treatments.length })}
          </h2>
          {treatments.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("houses:details.noTreatments")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {treatments.map((tr) => (
                <div
                  key={tr.id}
                  className="wc-card-muted p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tr.treatment_code} — {translateTreatmentMethod(tr.treatment_method, t)}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tr.treatment_quantity_liters} {t("common:units.L")} •{" "}
                      {translateTreatmentStatus(tr.status, t)} •{" "}
                      {formatLocaleDate(tr.treatment_date, i18n.language)}
                    </div>
                  </div>
                  {canManage &&
                    (tr.status === "COMPLETED" ||
                      tr.status === "COMPLETED_VERIFIED" ||
                      tr.status === "COMPLETED_WARNING") && (
                      <Link
                        to={`/treatments/${tr.id}/post-test`}
                        className="wc-btn-primary px-3 py-1.5 text-xs"
                      >
                        {t("houses:details.performPostTest")}
                      </Link>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="wc-card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t("houses:details.comparisonsTitle", { count: comparisons.length })}
          </h2>
          {comparisons.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("houses:details.noComparisons")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {comparisons.map((c) => (
                <Link key={c.id} to={`/comparisons/${c.id}`} className="wc-card-hover block p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-water-700 dark:text-water-400">
                      {c.comparison_code}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                      {translateOutcome(c.overall_outcome, t)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t("houses:details.postBisPrefix")}{" "}
                    {translateScreeningStatus(c.post_treatment_screening_result, t)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
