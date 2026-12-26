import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Database,
  Droplets,
  GitBranch,
  MapPin,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import { apiRequest } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import type {
  House,
  OrganizationSiteItem,
  SamplingPointItem,
  StorageFacilityItem,
  WaterDistributionConnectionItem,
  WaterSource,
} from "../../types";
import { PageSkeleton } from "../../components/LoadingSkeleton";

const EXPANDED_WATER_SOURCES = [
  "Well",
  "Open well",
  "Borewell",
  "Municipal supply",
  "Water tank",
  "River",
  "Pond",
  "Spring",
  "Rainwater harvesting",
  "Tanker",
  "Public water supply",
  "RO-treated water",
  "Packaged water",
  "Other",
];

type TabKey = "sites" | "facilities" | "sources" | "storage" | "connections" | "sampling";

export const OrgResourcesPage: React.FC = () => {
  const { t } = useTranslation(["organization", "common"]);
  const { activeOrgId, activeMembership, hasOrgPermission } = useAuth();
  const queryClient = useQueryClient();

  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabKey) || "sites";
  const [tab, setTab] = useState<TabKey>(initialTab);

  useEffect(() => {
    const paramTab = searchParams.get("tab") as TabKey | null;
    if (paramTab && ["sites", "facilities", "sources", "storage", "connections", "sampling"].includes(paramTab)) {
      setTab(paramTab);
    }
  }, [searchParams]);
  const [error, setError] = useState("");
  const canEditLocations = hasOrgPermission("manage_locations");
  const canEditSources = hasOrgPermission("manage_water_sources");

  const hierarchy = activeMembership?.location_hierarchy || ["Site", "Facility"];
  const siteLabel = hierarchy[0] || "Site";
  const facilityLabel = hierarchy[1] || "Facility";

  const { data: sites = [], isLoading } = useQuery({
    queryKey: ["org", "sites", activeOrgId],
    queryFn: () => apiRequest<OrganizationSiteItem[]>(`/api/orgs/${activeOrgId}/sites`),
    enabled: Boolean(activeOrgId),
  });
  const { data: facilities = [] } = useQuery({
    queryKey: ["org", "facilities", activeOrgId],
    queryFn: () => apiRequest<House[]>(`/api/orgs/${activeOrgId}/facilities`),
    enabled: Boolean(activeOrgId),
  });
  const { data: sources = [] } = useQuery({
    queryKey: ["org", "water-sources", activeOrgId],
    queryFn: () => apiRequest<WaterSource[]>(`/api/orgs/${activeOrgId}/water-sources`),
    enabled: Boolean(activeOrgId),
  });
  const { data: storage = [] } = useQuery({
    queryKey: ["org", "storage", activeOrgId],
    queryFn: () => apiRequest<StorageFacilityItem[]>(`/api/orgs/${activeOrgId}/storage-facilities`),
    enabled: Boolean(activeOrgId),
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["org", "connections", activeOrgId],
    queryFn: () => apiRequest<WaterDistributionConnectionItem[]>(`/api/orgs/${activeOrgId}/connections`),
    enabled: Boolean(activeOrgId),
  });
  const { data: samplingPoints = [] } = useQuery({
    queryKey: ["org", "sampling-points", activeOrgId],
    queryFn: () => apiRequest<SamplingPointItem[]>(`/api/orgs/${activeOrgId}/sampling-points`),
    enabled: Boolean(activeOrgId),
  });

  // Form states
  const [siteForm, setSiteForm] = useState({ name: "", site_type: siteLabel, address: "", district: "", state: "", postal_code: "", description: "" });
  const [facForm, setFacForm] = useState({
    site_id: "",
    house_name: "",
    owner_name: "",
    facility_type: facilityLabel,
    address: "",
    district: "",
    state: "",
    postal_code: "",
    water_source: "Well",
  });
  const [storageForm, setStorageForm] = useState({
    site_id: "",
    house_id: "",
    name: "",
    facility_type: "Overhead Tank",
    capacity_liters: "5000",
    material: "Food-grade HDPE",
  });
  const [connForm, setConnForm] = useState({
    connection_name: "",
    connection_type: "SOURCE_TO_STORAGE",
    source_id: "",
    storage_facility_id: "",
    target_house_id: "",
  });
  const [spForm, setSpForm] = useState({
    site_id: "",
    house_id: "",
    water_source_id: "",
    storage_facility_id: "",
    name: "",
    point_type: "Tap",
    location_notes: "",
  });

  const refreshAll = () => void queryClient.invalidateQueries({ queryKey: ["org"] });

  const createSite = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/sites`, {
        method: "POST",
        body: JSON.stringify(siteForm),
      }),
    onSuccess: () => {
      setSiteForm({ name: "", site_type: siteLabel, address: "", district: "", state: "", postal_code: "", description: "" });
      setError("");
      refreshAll();
    },
    onError: (err: any) => setError(err?.message || "Failed to create site."),
  });

  const deleteSite = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/orgs/${activeOrgId}/sites/${id}`, { method: "DELETE" }),
    onSuccess: refreshAll,
  });

  const createFacility = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/facilities`, {
        method: "POST",
        body: JSON.stringify({
          ...facForm,
          site_id: facForm.site_id || null,
        }),
      }),
    onSuccess: () => {
      setFacForm({ ...facForm, house_name: "", owner_name: "" });
      setError("");
      refreshAll();
    },
    onError: (err: any) => setError(err?.message || "Failed to create facility."),
  });

  const createStorage = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/storage-facilities`, {
        method: "POST",
        body: JSON.stringify({
          ...storageForm,
          site_id: storageForm.site_id || null,
          house_id: storageForm.house_id || null,
          capacity_liters: storageForm.capacity_liters ? Number(storageForm.capacity_liters) : null,
        }),
      }),
    onSuccess: () => {
      setStorageForm({ ...storageForm, name: "" });
      setError("");
      refreshAll();
    },
    onError: (err: any) => setError(err?.message || "Failed to create storage facility."),
  });

  const deleteStorage = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/orgs/${activeOrgId}/storage-facilities/${id}`, { method: "DELETE" }),
    onSuccess: refreshAll,
  });

  const createConnection = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/connections`, {
        method: "POST",
        body: JSON.stringify({
          connection_name: connForm.connection_name,
          connection_type: connForm.connection_type,
          source_id: connForm.source_id || null,
          storage_facility_id: connForm.storage_facility_id || null,
          target_house_id: connForm.target_house_id || null,
        }),
      }),
    onSuccess: () => {
      setConnForm({ ...connForm, connection_name: "" });
      setError("");
      refreshAll();
    },
    onError: (err: any) => setError(err?.message || "Failed to create connection."),
  });

  const deleteConnection = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/orgs/${activeOrgId}/connections/${id}`, { method: "DELETE" }),
    onSuccess: refreshAll,
  });

  const createSamplingPoint = useMutation({
    mutationFn: () =>
      apiRequest(`/api/orgs/${activeOrgId}/sampling-points`, {
        method: "POST",
        body: JSON.stringify({
          ...spForm,
          site_id: spForm.site_id || null,
          house_id: spForm.house_id || null,
          water_source_id: spForm.water_source_id || null,
          storage_facility_id: spForm.storage_facility_id || null,
        }),
      }),
    onSuccess: () => {
      setSpForm({ ...spForm, name: "", location_notes: "" });
      setError("");
      refreshAll();
    },
    onError: (err: any) => setError(err?.message || "Failed to create sampling point."),
  });

  const deleteSamplingPoint = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/orgs/${activeOrgId}/sampling-points/${id}`, { method: "DELETE" }),
    onSuccess: refreshAll,
  });

  if (!activeOrgId) return null;
  if (isLoading) return <PageSkeleton cards={4} />;

  const tabs: Array<{ key: TabKey; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "sites", label: siteLabel, count: sites.length, icon: MapPin },
    { key: "facilities", label: facilityLabel, count: facilities.length, icon: Building2 },
    { key: "sources", label: t("organization:resources.tabs.sources"), count: sources.length, icon: Droplets },
    { key: "storage", label: t("organization:resources.tabs.storage"), count: storage.length, icon: Database },
    { key: "connections", label: t("organization:resources.tabs.connections"), count: connections.length, icon: GitBranch },
    { key: "sampling", label: t("organization:resources.tabs.sampling"), count: samplingPoints.length, icon: Target },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t("organization:resources.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("organization:resources.subtitle")}</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.key;
          return (
            <button
              key={tb.key}
              onClick={() => setTab(tb.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? "bg-water-600 text-white border-water-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tb.label}
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${active ? "bg-white/20" : "bg-slate-100 dark:bg-slate-800"}`}>
                {tb.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sites Tab */}
      {tab === "sites" && (
        <div className="space-y-4">
          {canEditLocations && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createSite.mutate();
              }}
              className="wc-card p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold">Add {siteLabel}</h2>
              <div className="grid sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  className="wc-input py-2 text-xs"
                  placeholder={`${siteLabel} Name`}
                  value={siteForm.name}
                  onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })}
                />
                <input
                  type="text"
                  className="wc-input py-2 text-xs"
                  placeholder="Type (Campus / Ward / Zone)"
                  value={siteForm.site_type}
                  onChange={(e) => setSiteForm({ ...siteForm, site_type: e.target.value })}
                />
                <input
                  type="text"
                  className="wc-input py-2 text-xs"
                  placeholder="District"
                  value={siteForm.district}
                  onChange={(e) => setSiteForm({ ...siteForm, district: e.target.value })}
                />
                <button type="submit" className="wc-btn-primary text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add {siteLabel}
                </button>
              </div>
            </form>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sites.map((s) => (
              <div key={s.id} className="wc-card p-4 flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">{s.site_code}</div>
                  <div className="font-semibold text-sm">{s.name}</div>
                  <div className="text-xs text-slate-500">
                    {s.site_type} · {s.district || s.state || "-"}
                  </div>
                </div>
                {canEditLocations && (
                  <button onClick={() => deleteSite.mutate(s.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Facilities / Buildings / Houses Tab */}
      {tab === "facilities" && (
        <div className="space-y-4">
          {canEditLocations && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createFacility.mutate();
              }}
              className="wc-card p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold">Add {facilityLabel}</h2>
              <div className="grid sm:grid-cols-4 gap-3">
                <select className="wc-select py-2 text-xs" value={facForm.site_id} onChange={(e) => setFacForm({ ...facForm, site_id: e.target.value })}>
                  <option value="">Select {siteLabel}</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  className="wc-input py-2 text-xs"
                  placeholder={`${facilityLabel} Name (e.g. Science Block / Hostel)`}
                  value={facForm.house_name}
                  onChange={(e) => setFacForm({ ...facForm, house_name: e.target.value })}
                />
                <input
                  type="text"
                  required
                  className="wc-input py-2 text-xs"
                  placeholder="In-Charge / Owner Name"
                  value={facForm.owner_name}
                  onChange={(e) => setFacForm({ ...facForm, owner_name: e.target.value })}
                />
                <select className="wc-select py-2 text-xs" value={facForm.water_source} onChange={(e) => setFacForm({ ...facForm, water_source: e.target.value })}>
                  {EXPANDED_WATER_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  className="wc-input py-2 text-xs sm:col-span-2"
                  placeholder="Address"
                  value={facForm.address}
                  onChange={(e) => setFacForm({ ...facForm, address: e.target.value })}
                />
                <input
                  type="text"
                  required
                  className="wc-input py-2 text-xs"
                  placeholder="District"
                  value={facForm.district}
                  onChange={(e) => setFacForm({ ...facForm, district: e.target.value })}
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    className="wc-input py-2 text-xs"
                    placeholder="State"
                    value={facForm.state}
                    onChange={(e) => setFacForm({ ...facForm, state: e.target.value })}
                  />
                  <input
                    type="text"
                    required
                    className="wc-input py-2 text-xs w-24"
                    placeholder="PIN"
                    value={facForm.postal_code}
                    onChange={(e) => setFacForm({ ...facForm, postal_code: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="wc-btn-primary text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Create {facilityLabel}
                </button>
              </div>
            </form>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {facilities.map((f) => (
              <Link key={f.id} to={`/houses/${f.id}`} className="wc-card p-4 hover:border-water-400 transition-colors block">
                <div className="text-[11px] font-mono text-slate-400">
                  {f.property_id} · {f.facility_type || facilityLabel}
                </div>
                <div className="font-semibold text-sm mt-0.5">{f.house_name}</div>
                <div className="text-xs text-slate-500 mt-1">
                  {f.water_source} · {f.district}, {f.state}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Water Sources Tab */}
      {tab === "sources" && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sources.map((s) => (
            <div key={s.id} className="wc-card p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{s.source_name}</span>
                {s.is_primary && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-water-100 dark:bg-water-950 text-water-700 dark:text-water-300">
                    PRIMARY
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {s.source_type} {s.custom_source_type ? `(${s.custom_source_type})` : ""}
              </div>
              <p className="text-xs text-slate-400 mt-1">{s.description}</p>
            </div>
          ))}
        </div>
      )}

      {/* Storage Facilities Tab */}
      {tab === "storage" && (
        <div className="space-y-4">
          {canEditSources && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStorage.mutate();
              }}
              className="wc-card p-5 grid sm:grid-cols-5 gap-3"
            >
              <input
                type="text"
                required
                className="wc-input py-2 text-xs"
                placeholder="Tank / Sump Name"
                value={storageForm.name}
                onChange={(e) => setStorageForm({ ...storageForm, name: e.target.value })}
              />
              <select
                className="wc-select py-2 text-xs"
                value={storageForm.facility_type}
                onChange={(e) => setStorageForm({ ...storageForm, facility_type: e.target.value })}
              >
                <option value="Overhead Tank">Overhead Tank</option>
                <option value="Underground Sump">Underground Sump</option>
                <option value="Reservoir">Reservoir</option>
                <option value="Distribution Tank">Distribution Tank</option>
                <option value="Treatment Holding Tank">Treatment Holding Tank</option>
              </select>
              <input
                type="number"
                className="wc-input py-2 text-xs"
                placeholder="Capacity (L)"
                value={storageForm.capacity_liters}
                onChange={(e) => setStorageForm({ ...storageForm, capacity_liters: e.target.value })}
              />
              <select className="wc-select py-2 text-xs" value={storageForm.house_id} onChange={(e) => setStorageForm({ ...storageForm, house_id: e.target.value })}>
                <option value="">All / Shared Org Tank</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.house_name}
                  </option>
                ))}
              </select>
              <button type="submit" className="wc-btn-primary text-xs">
                <Plus className="w-3.5 h-3.5" />
                Add Storage
              </button>
            </form>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {storage.map((st) => (
              <div key={st.id} className="wc-card p-4 flex items-start justify-between">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">{st.facility_code}</div>
                  <div className="font-semibold text-sm">{st.name}</div>
                  <div className="text-xs text-slate-500">
                    {st.facility_type} · {st.capacity_liters ? `${st.capacity_liters} L` : "-"}
                  </div>
                </div>
                {canEditSources && (
                  <button onClick={() => deleteStorage.mutate(st.id)} className="p-1.5 text-rose-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Distribution Connections Tab */}
      {tab === "connections" && (
        <div className="space-y-4">
          {canEditSources && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createConnection.mutate();
              }}
              className="wc-card p-5 grid sm:grid-cols-5 gap-3"
            >
              <input
                type="text"
                required
                className="wc-input py-2 text-xs"
                placeholder="Line / Pipe Name"
                value={connForm.connection_name}
                onChange={(e) => setConnForm({ ...connForm, connection_name: e.target.value })}
              />
              <select className="wc-select py-2 text-xs" value={connForm.connection_type} onChange={(e) => setConnForm({ ...connForm, connection_type: e.target.value })}>
                <option value="SOURCE_TO_STORAGE">Source → Storage</option>
                <option value="STORAGE_TO_FACILITY">Storage → Facility</option>
                <option value="SOURCE_TO_FACILITY">Source → Facility</option>
              </select>
              <select className="wc-select py-2 text-xs" value={connForm.source_id} onChange={(e) => setConnForm({ ...connForm, source_id: e.target.value })}>
                <option value="">Source (optional)</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.source_name}
                  </option>
                ))}
              </select>
              <select className="wc-select py-2 text-xs" value={connForm.storage_facility_id} onChange={(e) => setConnForm({ ...connForm, storage_facility_id: e.target.value })}>
                <option value="">Storage Tank (optional)</option>
                {storage.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="wc-btn-primary text-xs">
                <Plus className="w-3.5 h-3.5" />
                Connect
              </button>
            </form>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            {connections.map((c) => (
              <div key={c.id} className="wc-card p-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">{c.connection_code} · {c.connection_type}</div>
                  <div className="font-semibold text-sm">{c.connection_name}</div>
                </div>
                {canEditSources && (
                  <button onClick={() => deleteConnection.mutate(c.id)} className="p-1.5 text-rose-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sampling Points Tab */}
      {tab === "sampling" && (
        <div className="space-y-4">
          {canEditSources && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createSamplingPoint.mutate();
              }}
              className="wc-card p-5 grid sm:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                className="wc-input py-2 text-xs"
                placeholder="Sampling Point Name (e.g. Canteen Tap 1)"
                value={spForm.name}
                onChange={(e) => setSpForm({ ...spForm, name: e.target.value })}
              />
              <input
                type="text"
                className="wc-input py-2 text-xs"
                placeholder="Type (Tap / Cooler / Outlet)"
                value={spForm.point_type}
                onChange={(e) => setSpForm({ ...spForm, point_type: e.target.value })}
              />
              <select className="wc-select py-2 text-xs" value={spForm.house_id} onChange={(e) => setSpForm({ ...spForm, house_id: e.target.value })}>
                <option value="">Linked {facilityLabel} (optional)</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.house_name}
                  </option>
                ))}
              </select>
              <button type="submit" className="wc-btn-primary text-xs">
                <Plus className="w-3.5 h-3.5" />
                Add Sampling Point
              </button>
            </form>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {samplingPoints.map((sp) => (
              <div key={sp.id} className="wc-card p-4 flex items-start justify-between">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">{sp.point_code}</div>
                  <div className="font-semibold text-sm">{sp.name}</div>
                  <div className="text-xs text-slate-500">{sp.point_type}</div>
                </div>
                {canEditSources && (
                  <button onClick={() => deleteSamplingPoint.mutate(sp.id)} className="p-1.5 text-rose-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
