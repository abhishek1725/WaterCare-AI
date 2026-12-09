import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FlaskConical,
  PlusCircle,
  Upload,
  Wrench,
} from "lucide-react";
import { apiDownloadBlob, apiRequest, getStoredToken } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House, TreatmentRecord, WaterTest } from "../types";

const TREATMENT_METHODS = [
  "Sediment Filtration",
  "Boiling",
  "Activated Carbon Filtration",
  "RO Membrane Filtration",
  "UV Disinfection",
  "Chlorination",
  "pH Neutralization Media",
  "Multi-Stage Filtration",
  "Other",
];

const TARGET_PARAMETERS = ["Turbidity", "pH", "TDS", "Multiple Parameters", "General"];

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const cls =
    status === "COMPLETED"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : status === "IN_PROGRESS"
        ? "bg-water-50 text-water-700 border-water-200"
        : status === "CANCELLED"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-amber-50 text-amber-700 border-amber-200";
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      {status}
    </span>
  );
};

export const TreatmentsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [houseFilter, setHouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  const [selectedHouseId, setSelectedHouseId] = useState("");
  const [selectedTestId, setSelectedTestId] = useState("");
  const [method, setMethod] = useState(TREATMENT_METHODS[0]);
  const [targetParam, setTargetParam] = useState("Turbidity");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("20");
  const [treatmentDate, setTreatmentDate] = useState(new Date().toISOString().slice(0, 16));
  const [status, setStatus] = useState<"PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED">("COMPLETED");
  const [performedBy, setPerformedBy] = useState("");
  const [materialsUsed, setMaterialsUsed] = useState("");
  const [notes, setNotes] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: houses = [] } = useQuery({
    queryKey: ["houses"],
    queryFn: () => apiRequest<House[]>("/api/houses"),
  });

  useEffect(() => {
    if (!selectedHouseId && houses.length > 0) {
      setSelectedHouseId(houses[0].id);
    }
  }, [houses, selectedHouseId]);

  const { data: houseTests = [] } = useQuery({
    queryKey: ["house-tests", selectedHouseId],
    queryFn: () => apiRequest<WaterTest[]>(`/api/houses/${selectedHouseId}/water-tests`),
    enabled: Boolean(selectedHouseId),
  });

  useEffect(() => {
    if (houseTests.length > 0) {
      setSelectedTestId(houseTests[0].id);
      setQuantity(String(houseTests[0].treatment_quantity_liters || 20));
    } else {
      setSelectedTestId("");
    }
  }, [houseTests]);

  const params = new URLSearchParams();
  if (houseFilter) params.set("house_id", houseFilter);
  if (statusFilter) params.set("status", statusFilter);

  const { data: treatments = [], isLoading } = useQuery({
    queryKey: ["treatments", houseFilter, statusFilter],
    queryFn: () => apiRequest<TreatmentRecord[]>(`/api/treatments?${params.toString()}`),
  });

  const canManage = user && (user.role === "owner" || user.role === "admin");

  const createMutation = useMutation({
    mutationFn: async () => {
      const created = await apiRequest<TreatmentRecord>("/api/treatments", {
        method: "POST",
        body: JSON.stringify({
          house_id: selectedHouseId,
          original_test_id: selectedTestId,
          treatment_method: method,
          target_parameter: targetParam,
          treatment_description: description,
          treatment_quantity_liters: Number(quantity) || 20,
          treatment_date: new Date(treatmentDate).toISOString(),
          status,
          performed_by: performedBy,
          materials_used: materialsUsed,
          notes,
        }),
      });
      if (docFile) {
        const fd = new FormData();
        fd.append("file", docFile);
        const token = getStoredToken();
        const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "";
        const uploadRes = await fetch(`${apiBase}/api/treatments/${created.id}/document`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        if (!uploadRes.ok) {
          throw new Error("Treatment saved, but supporting document upload failed.");
        }
      }
      return created;
    },
    onSuccess: (created) => {
      setShowAddForm(false);
      setDescription("");
      setMaterialsUsed("");
      setNotes("");
      setDocFile(null);
      setFeedback({ type: "ok", text: `Treatment record ${created.treatment_code} saved.` });
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => setFeedback({ type: "err", text: err?.message || "Failed to save treatment." }),
  });

  const statusUpdateMutation = useMutation({
    mutationFn: ({ id, newStatus }: { id: string; newStatus: string }) =>
      apiRequest<TreatmentRecord>(`/api/treatments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["treatments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const handleDownloadDoc = async (id: string, filename: string) => {
    const blob = await apiDownloadBlob(`/api/treatments/${id}/document`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Water Treatment Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track actual water treatments performed, supporting documents, status changes, and
            post-treatment retests
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            {showAddForm ? "Close Form" : "Add Treatment Record"}
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm flex items-center gap-2 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showAddForm && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">Record Actual Treatment Performed</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Property *</label>
              <select
                required
                value={selectedHouseId}
                onChange={(e) => setSelectedHouseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.house_name} ({h.property_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Related Water Test *
              </label>
              <select
                required
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {houseTests.length === 0 ? (
                  <option value="">No water tests recorded for this house</option>
                ) : (
                  houseTests.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.test_code} ({t.overall_screening_result})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Treatment Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {TREATMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Parameter *
              </label>
              <select
                value={targetParam}
                onChange={(e) => setTargetParam(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {TARGET_PARAMETERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Treatment Quantity (L) *
              </label>
              <input
                type="number"
                step="any"
                min="0.1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Treatment Date & Time *
              </label>
              <input
                type="datetime-local"
                required
                value={treatmentDate}
                onChange={(e) => setTreatmentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Status *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="PLANNED">Planned</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Performed By
              </label>
              <input
                type="text"
                value={performedBy}
                onChange={(e) => setPerformedBy(e.target.value)}
                placeholder="Technician or Owner name"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Materials / Equipment Used
              </label>
              <input
                type="text"
                value={materialsUsed}
                onChange={(e) => setMaterialsUsed(e.target.value)}
                placeholder="e.g., 5-micron cartridge, RO membrane"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Treatment Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Steps performed during treatment..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional observations or follow-up plan..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Optional Supporting Document or Image (PDF/PNG/JPG, max 5 MB)
            </label>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium cursor-pointer hover:bg-slate-100">
              <Upload className="w-3.5 h-3.5" />
              <span>{docFile ? docFile.name : "Choose file..."}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={createMutation.isPending || !selectedTestId}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white water-gradient disabled:opacity-60"
            >
              {createMutation.isPending ? "Saving..." : "Save Treatment Record"}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap gap-3">
        <select
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white min-w-[200px]"
        >
          <option value="">All Houses</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.house_name} ({h.property_id})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="PLANNED">Planned</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {/* Treatment History List */}
      {isLoading ? (
        <div className="p-8 text-center text-slate-500">Loading treatment records...</div>
      ) : treatments.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center">
          <Wrench className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500 mt-3">No treatment records found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {treatments.map((tr) => (
            <div
              key={tr.id}
              className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {tr.treatment_code} — {tr.treatment_method}
                    </span>
                    <StatusPill status={tr.status} />
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      Target: {tr.target_parameter}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {tr.house_name} ({tr.property_id}) • Original Test:{" "}
                    <Link to={`/tests/${tr.original_test_id}`} className="text-water-600 hover:underline">
                      {tr.original_test_code}
                    </Link>{" "}
                    • {tr.treatment_quantity_liters} L • {new Date(tr.treatment_date).toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManage && (
                    <select
                      value={tr.status}
                      onChange={(e) =>
                        statusUpdateMutation.mutate({ id: tr.id, newStatus: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      aria-label="Update treatment status"
                    >
                      <option value="PLANNED">Planned</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="CANCELLED">Cancelled</option>
                    </select>
                  )}
                  {tr.supporting_document_filename && (
                    <button
                      onClick={() =>
                        handleDownloadDoc(tr.id, tr.supporting_document_filename || "document")
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {tr.supporting_document_filename}
                    </button>
                  )}
                  {tr.latest_comparison_id && (
                    <Link
                      to={`/comparisons/${tr.latest_comparison_id}`}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-tealcare-50 text-tealcare-800 border border-tealcare-200"
                    >
                      View Comparison ({tr.comparison_count})
                    </Link>
                  )}
                  {canManage && tr.status === "COMPLETED" && (
                    <Link
                      to={`/treatments/${tr.id}/post-test`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white water-gradient"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      Perform Post-Treatment Water Test
                    </Link>
                  )}
                </div>
              </div>

              {(tr.treatment_description || tr.performed_by || tr.materials_used || tr.notes) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs text-slate-600 grid sm:grid-cols-2 gap-2">
                  {tr.performed_by && (
                    <div>
                      <strong>Performed By:</strong> {tr.performed_by}
                    </div>
                  )}
                  {tr.materials_used && (
                    <div>
                      <strong>Materials / Equipment:</strong> {tr.materials_used}
                    </div>
                  )}
                  {tr.treatment_description && (
                    <div className="sm:col-span-2">
                      <strong>Description:</strong> {tr.treatment_description}
                    </div>
                  )}
                  {tr.notes && (
                    <div className="sm:col-span-2">
                      <strong>Notes:</strong> {tr.notes}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
