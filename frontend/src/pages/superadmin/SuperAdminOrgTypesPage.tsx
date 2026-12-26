import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Edit3, Eye, EyeOff, Plus, Power, Trash2 } from "lucide-react";
import { apiRequest } from "../../services/api";
import type { OrganizationTypeField, OrganizationTypeItem } from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";
import { ORG_ICON_OPTIONS, resolveOrgIcon } from "../../utils/orgIcons";

const AVAILABLE_MODULES = [
  "water_testing",
  "treatment_management",
  "analytics",
  "iot_monitoring",
  "reports",
  "storage_distribution",
  "enrollments",
];

export const SuperAdminOrgTypesPage: React.FC = () => {
  const { t } = useTranslation(["platform", "common"]);
  const queryClient = useQueryClient();

  const { data: orgTypes = [], isLoading } = useQuery({
    queryKey: ["super-admin", "organization-types"],
    queryFn: () => apiRequest<OrganizationTypeItem[]>("/api/super-admin/organization-types"),
  });

  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    icon_name: "Building2",
    is_public: true,
    allow_self_join: true,
    requires_approval: true,
    allows_sub_organizations: false,
    hierarchyText: "Site, Building / Facility",
    default_modules_json: [...AVAILABLE_MODULES],
    fields: [] as OrganizationTypeField[],
  });
  const [error, setError] = useState("");

  const resetForm = () => {
    setForm({
      code: "",
      name: "",
      description: "",
      icon_name: "Building2",
      is_public: true,
      allow_self_join: true,
      requires_approval: true,
      allows_sub_organizations: false,
      hierarchyText: "Site, Building / Facility",
      default_modules_json: [...AVAILABLE_MODULES],
      fields: [],
    });
    setEditingId(null);
    setShowCreate(false);
    setError("");
  };

  const invalidateAllOrgTypeQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ["super-admin", "organization-types"] });
    void queryClient.invalidateQueries({ queryKey: ["public-organization-types"] });
    void queryClient.invalidateQueries({ queryKey: ["org-registration-types"] });
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payloadBody = {
        name: form.name.trim(),
        description: form.description.trim(),
        icon_name: form.icon_name,
        is_public: form.is_public,
        allow_self_join: form.allow_self_join,
        requires_approval: form.requires_approval,
        allows_sub_organizations: form.allows_sub_organizations,
        location_hierarchy_json: form.hierarchyText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        default_modules_json: form.default_modules_json,
        fields: form.fields,
      };
      if (editingId) {
        return apiRequest<OrganizationTypeItem>(`/api/super-admin/organization-types/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payloadBody),
        });
      }
      return apiRequest<OrganizationTypeItem>("/api/super-admin/organization-types", {
        method: "POST",
        body: JSON.stringify({
          ...payloadBody,
          code: form.code.trim().toLowerCase(),
        }),
      });
    },
    onSuccess: () => {
      invalidateAllOrgTypeQueries();
      resetForm();
    },
    onError: (err: any) => setError(err?.message || "Failed to save organization type."),
  });

  const patchTypeMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, any> }) =>
      apiRequest(`/api/super-admin/organization-types/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: invalidateAllOrgTypeQueries,
  });

  const startEdit = (ot: OrganizationTypeItem) => {
    setEditingId(ot.id);
    setShowCreate(true);
    setError("");
    setForm({
      code: ot.code,
      name: ot.name,
      description: ot.description,
      icon_name: ot.icon_name || "Building2",
      is_public: ot.is_public !== false,
      allow_self_join: ot.allow_self_join !== false,
      requires_approval: ot.requires_approval,
      allows_sub_organizations: ot.allows_sub_organizations,
      hierarchyText: (ot.location_hierarchy_json || []).join(", "),
      default_modules_json: [...(ot.default_modules_json || AVAILABLE_MODULES)],
      fields: (ot.fields || []).map((f, idx) => ({ ...f, display_order: f.display_order ?? idx })),
    });
  };

  const addField = () => {
    setForm((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        {
          field_key: `custom_field_${prev.fields.length + 1}`,
          label: "Custom Registration Field",
          field_type: "text",
          is_required: false,
          options_json: [],
          placeholder: "",
          display_order: prev.fields.length,
        },
      ],
    }));
  };

  if (isLoading) return <PageSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("platform:orgTypes.title")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("platform:orgTypes.subtitle")}</p>
        </div>
        <button
          onClick={() => {
            if (showCreate) {
              resetForm();
            } else {
              setEditingId(null);
              setShowCreate(true);
            }
          }}
          className="wc-btn-primary text-sm"
        >
          <Plus className="w-4 h-4" />
          {t("platform:orgTypes.createBtn")}
        </button>
      </div>

      {showCreate && (
        <div className="wc-card p-6 space-y-4 border-indigo-200 dark:border-indigo-800/60">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingId ? t("platform:orgTypes.editFormTitle") : t("platform:orgTypes.newFormTitle")}
          </h2>
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-sm text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              {error}
            </div>
          )}
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="wc-label">{t("platform:orgTypes.codeLabel")}</label>
              <input
                type="text"
                disabled={Boolean(editingId)}
                className="wc-input font-mono text-sm disabled:opacity-60"
                placeholder="e.g. hotel"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("platform:orgTypes.nameLabel")}</label>
              <input
                type="text"
                className="wc-input"
                placeholder="e.g. Hotel / Hospitality"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="wc-label">{t("platform:orgTypes.iconLabel")}</label>
              <select
                className="wc-select"
                value={form.icon_name}
                onChange={(e) => setForm({ ...form, icon_name: e.target.value })}
              >
                {ORG_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.value})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="wc-label">{t("platform:orgTypes.descriptionLabel")}</label>
            <input
              type="text"
              className="wc-input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="wc-label">{t("platform:orgTypes.hierarchyLabel")}</label>
              <input
                type="text"
                className="wc-input"
                value={form.hierarchyText}
                onChange={(e) => setForm({ ...form, hierarchyText: e.target.value })}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_public}
                  onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
                />
                {t("platform:orgTypes.isPublicLabel")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allow_self_join}
                  onChange={(e) => setForm({ ...form, allow_self_join: e.target.checked })}
                />
                {t("platform:orgTypes.allowSelfJoinLabel")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.requires_approval}
                  onChange={(e) => setForm({ ...form, requires_approval: e.target.checked })}
                />
                {t("platform:orgTypes.requiresApproval")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allows_sub_organizations}
                  onChange={(e) => setForm({ ...form, allows_sub_organizations: e.target.checked })}
                />
                {t("platform:orgTypes.allowsSubOrgs")}
              </label>
            </div>
          </div>

          <div>
            <label className="wc-label">{t("platform:orgTypes.modulesLabel")}</label>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_MODULES.map((m) => {
                const selected = form.default_modules_json.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        default_modules_json: selected
                          ? prev.default_modules_json.filter((x) => x !== m)
                          : [...prev.default_modules_json, m],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      selected
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 inline mr-1" />}
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {t("platform:orgTypes.customFieldsLabel")}
              </span>
              <button type="button" onClick={addField} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                + {t("platform:orgTypes.addField")}
              </button>
            </div>
            {form.fields.map((fld, idx) => (
              <div key={idx} className="grid sm:grid-cols-4 gap-2 items-center bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
                <input
                  type="text"
                  className="wc-input py-1.5 text-xs font-mono"
                  value={fld.field_key}
                  onChange={(e) => {
                    const next = [...form.fields];
                    next[idx] = { ...fld, field_key: e.target.value };
                    setForm({ ...form, fields: next });
                  }}
                  placeholder="field_key"
                />
                <input
                  type="text"
                  className="wc-input py-1.5 text-xs"
                  value={fld.label}
                  onChange={(e) => {
                    const next = [...form.fields];
                    next[idx] = { ...fld, label: e.target.value };
                    setForm({ ...form, fields: next });
                  }}
                  placeholder="Label"
                />
                <select
                  className="wc-select py-1.5 text-xs"
                  value={fld.field_type}
                  onChange={(e) => {
                    const next = [...form.fields];
                    next[idx] = { ...fld, field_type: e.target.value as OrganizationTypeField["field_type"] };
                    setForm({ ...form, fields: next });
                  }}
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="boolean">Boolean</option>
                  <option value="textarea">Textarea</option>
                </select>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={fld.is_required}
                      onChange={(e) => {
                        const next = [...form.fields];
                        next[idx] = { ...fld, is_required: e.target.checked };
                        setForm({ ...form, fields: next });
                      }}
                    />
                    Req
                  </label>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, fields: form.fields.filter((_, i) => i !== idx) })}
                    className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={resetForm} className="wc-btn-secondary text-sm">
              {t("common:actions.cancel")}
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending || !form.code.trim() || !form.name.trim()}
              onClick={() => saveMutation.mutate()}
              className="wc-btn-primary text-sm"
            >
              {t("platform:orgTypes.saveType")}
            </button>
          </div>
        </div>
      )}

      {/* Existing Organization Types Grid */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {orgTypes.map((ot) => {
          const TypeIcon = resolveOrgIcon(ot.icon_name, ot.code, ot.name);
          return (
            <div key={ot.id} className="wc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <TypeIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">{ot.name}</h3>
                      <div className="text-[11px] font-mono text-slate-400">{ot.code}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        ot.is_active
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {ot.is_active ? t("platform:status.active") : t("platform:status.inactive")}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        ot.is_public !== false
                          ? "bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300"
                          : "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {ot.is_public !== false ? t("platform:orgTypes.publicBadge") : t("platform:orgTypes.privateBadge")}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{ot.description}</p>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">{t("platform:orgTypes.hierarchyShort")}:</span>{" "}
                  {ot.location_hierarchy_json.join(" → ")}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">{t("platform:orgTypes.orgCount")}:</span> {ot.organization_count} ·{" "}
                  {ot.requires_approval ? t("platform:orgTypes.approvalRequired") : t("platform:orgTypes.autoApproved")} ·{" "}
                  {ot.allow_self_join !== false ? t("platform:orgTypes.selfJoinAllowed") : t("platform:orgTypes.inviteOnly")}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={() => startEdit(ot)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Edit3 className="w-3 h-3" />
                  {t("platform:orgTypes.editBtn")}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() =>
                      patchTypeMutation.mutate({ id: ot.id, payload: { is_public: ot.is_public === false } })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {ot.is_public !== false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {ot.is_public !== false ? t("platform:actions.makePrivate") : t("platform:actions.makePublic")}
                  </button>
                  <button
                    onClick={() => patchTypeMutation.mutate({ id: ot.id, payload: { is_active: !ot.is_active } })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Power className="w-3 h-3" />
                    {ot.is_active ? t("platform:actions.deactivate") : t("platform:actions.activate")}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
