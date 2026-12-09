import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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

export const HouseDetailsPage: React.FC = () => {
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
      setFeedback({ type: "ok", text: "House details updated." });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
      void queryClient.invalidateQueries({ queryKey: ["houses"] });
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || "Update failed." }),
  });

  const deleteHouseMutation = useMutation({
    mutationFn: () => apiRequest(`/api/houses/${houseId}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["houses"] });
      navigate("/houses");
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || "Delete failed." }),
  });

  const addSourceMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/houses/${houseId}/sources`, {
        method: "POST",
        body: JSON.stringify(sourceForm),
      }),
    onSuccess: () => {
      setSourceForm({ source_name: "", source_type: "Well", description: "", is_primary: false });
      setFeedback({ type: "ok", text: "Water source added." });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || "Failed to add source." }),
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
      setFeedback({ type: "ok", text: "Tenant assigned to property." });
      void queryClient.invalidateQueries({ queryKey: ["house", houseId] });
    },
    onError: (err: any) =>
      setFeedback({ type: "err", text: err?.message || "Failed to assign tenant." }),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/api/houses/${houseId}/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["house", houseId] }),
  });

  if (isLoading || !house) {
    return <div className="p-8 text-center text-slate-500">Loading property details...</div>;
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
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Houses
        </Link>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <>
              <Link
                to={`/testing?houseId=${house.id}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Run Water Test
              </Link>
              <button
                onClick={startEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm flex items-center gap-2 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {confirmDelete && (
        <div className="rounded-2xl bg-rose-50 border border-rose-300 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-rose-900">
              Confirm permanent deletion of {house.house_name} ({house.property_id})?
            </h3>
            <p className="text-xs text-rose-700 mt-0.5">
              This removes the property and all linked water tests, readings, and reports.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={() => deleteHouseMutation.mutate()}
              disabled={deleteHouseMutation.isPending}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
            >
              {deleteHouseMutation.isPending ? "Deleting..." : "Yes, Delete House"}
            </button>
          </div>
        </div>
      )}

      {/* Property Overview or Edit Form */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateHouseMutation.mutate(editForm);
            }}
            className="space-y-4"
          >
            <h2 className="text-lg font-bold text-slate-900">Edit House Details</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <input
                required
                value={editForm.house_name}
                onChange={(e) => setEditForm({ ...editForm, house_name: e.target.value })}
                placeholder="House Name"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                required
                value={editForm.owner_name}
                onChange={(e) => setEditForm({ ...editForm, owner_name: e.target.value })}
                placeholder="Owner Name"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                required
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                placeholder="Address"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm sm:col-span-2"
              />
              <input
                required
                value={editForm.district}
                onChange={(e) => setEditForm({ ...editForm, district: e.target.value })}
                placeholder="District"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                required
                value={editForm.state}
                onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                placeholder="State"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                required
                value={editForm.postal_code}
                onChange={(e) => setEditForm({ ...editForm, postal_code: e.target.value })}
                placeholder="Postal Code"
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={editForm.water_source}
                onChange={(e) => setEditForm({ ...editForm, water_source: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {["Well", "Borewell", "Municipal supply", "Water tank", "Other"].map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
              >
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-water-50 text-water-700 border border-water-200">
                  {house.property_id}
                </span>
                {house.latest_screening_result && (
                  <ScreeningBadge status={house.latest_screening_result} />
                )}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 pt-1">{house.house_name}</h1>
              <p className="text-sm text-slate-600">
                Owner: <strong>{house.owner_name}</strong> • Primary Source:{" "}
                <strong>{house.water_source}</strong>
              </p>
              <p className="text-sm text-slate-500">
                {house.address}, {house.district}, {house.state} - {house.postal_code}
              </p>
              {house.description && <p className="text-sm text-slate-600 pt-1">{house.description}</p>}
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 grid grid-cols-2 gap-3 text-center self-start">
              <div>
                <div className="text-xs text-slate-500">Total Tests</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{house.total_tests}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Reports</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{house.total_reports}</div>
              </div>
              <div className="col-span-2 text-xs text-slate-500 pt-2 border-t border-slate-200">
                Registered: {house.registration_date}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Water Sources & Tenant Assignment */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">Water Sources</h2>
          </div>
          <div className="space-y-2">
            {house.water_sources.map((src) => (
              <div
                key={src.id}
                className="rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900">{src.source_name}</span>
                  <span className="text-xs text-slate-500 ml-2">({src.source_type})</span>
                </div>
                {src.is_primary && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-water-50 text-water-700 rounded-md">
                    PRIMARY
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
              className="pt-3 border-t border-slate-100 grid sm:grid-cols-3 gap-2"
            >
              <input
                required
                value={sourceForm.source_name}
                onChange={(e) => setSourceForm({ ...sourceForm, source_name: e.target.value })}
                placeholder="New source name"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <select
                value={sourceForm.source_type}
                onChange={(e) => setSourceForm({ ...sourceForm, source_type: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {["Well", "Borewell", "Municipal supply", "Water tank", "Other"].map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-water-600 text-white hover:bg-water-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Source
              </button>
            </form>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">Assigned Tenants & Members</h2>
          </div>
          {house.members.length === 0 ? (
            <p className="text-sm text-slate-500">No tenants assigned to this property yet.</p>
          ) : (
            <div className="space-y-2">
              {house.members.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{m.user_name}</div>
                    <div className="text-xs text-slate-500">{m.user_email}</div>
                  </div>
                  {canManage && (
                    <button
                      onClick={() => removeMemberMutation.mutate(m.id)}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-800"
                    >
                      Revoke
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
              className="pt-3 border-t border-slate-100 flex gap-2"
            >
              <input
                type="email"
                required
                value={tenantEmail}
                onChange={(e) => setTenantEmail(e.target.value)}
                placeholder="Registered tenant email address..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-tealcare-600 text-white hover:bg-tealcare-700"
              >
                Assign Tenant
              </button>
            </form>
          )}
        </div>
      </div>

      {/* History & Reports */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">Water Quality History</h2>
          {tests.length === 0 ? (
            <p className="text-sm text-slate-500">No tests recorded for this house yet.</p>
          ) : (
            <div className="space-y-2.5">
              {tests.slice(0, 8).map((t) => (
                <Link
                  key={t.id}
                  to={`/tests/${t.id}`}
                  className="block rounded-xl border border-slate-200 p-3 hover:border-water-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{t.test_code}</span>
                    <ScreeningBadge status={t.overall_screening_result} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
                    <span>
                      pH {t.ph} • {t.turbidity_ntu} NTU • {t.tds_ppm} ppm
                    </span>
                    <DataSourceBadge sourceType={t.data_source_type} isSample={t.is_sample_data} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="w-4 h-4 text-water-600" />
            <h2 className="text-base font-bold text-slate-900">Generated Screening Reports</h2>
          </div>
          {reports.length === 0 ? (
            <p className="text-sm text-slate-500">No reports generated for this house yet.</p>
          ) : (
            <div className="space-y-2.5">
              {reports.map((r) => (
                <Link
                  key={r.id}
                  to={`/reports/${r.id}/preview`}
                  className="block rounded-xl border border-slate-200 p-3 hover:border-water-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-water-700">{r.report_number}</span>
                    <ScreeningBadge status={r.overall_screening_result} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Generated: {new Date(r.generated_at).toLocaleString()}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Treatment & Retesting History */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Treatment History ({treatments.length})
          </h2>
          {treatments.length === 0 ? (
            <p className="text-sm text-slate-500">No treatment records logged for this house yet.</p>
          ) : (
            <div className="space-y-2.5">
              {treatments.map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {tr.treatment_code} — {tr.treatment_method}
                    </div>
                    <div className="text-xs text-slate-500">
                      {tr.treatment_quantity_liters} L • {tr.status} •{" "}
                      {new Date(tr.treatment_date).toLocaleDateString()}
                    </div>
                  </div>
                  {canManage && tr.status === "COMPLETED" && (
                    <Link
                      to={`/treatments/${tr.id}/post-test`}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white water-gradient"
                    >
                      Perform Post-Treatment Test
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Before-and-After Comparisons ({comparisons.length})
          </h2>
          {comparisons.length === 0 ? (
            <p className="text-sm text-slate-500">No post-treatment comparisons yet.</p>
          ) : (
            <div className="space-y-2.5">
              {comparisons.map((c) => (
                <Link
                  key={c.id}
                  to={`/comparisons/${c.id}`}
                  className="block rounded-xl border border-slate-200 p-3 hover:border-water-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-water-700">{c.comparison_code}</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                      {c.overall_outcome}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Post-treatment BIS: {c.post_treatment_screening_result}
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
