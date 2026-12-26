import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, PlusCircle, Search } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House } from "../types";
import { PageSkeleton } from "../components/LoadingSkeleton";
import { translateWaterSource } from "../i18n/helpers";

export const HouseListPage: React.FC = () => {
  const { t } = useTranslation(["houses", "common"]);
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [waterSource, setWaterSource] = useState("");
  const [district, setDistrict] = useState("");

  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (waterSource) params.set("water_source", waterSource);
  if (district.trim()) params.set("district", district.trim());

  const { data: houses = [], isLoading } = useQuery({
    queryKey: ["houses", search, waterSource, district],
    queryFn: () => apiRequest<House[]>(`/api/houses?${params.toString()}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t("houses:list.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("houses:list.subtitle")}
          </p>
        </div>
        {(user?.role === "owner" || user?.role === "admin") && (
          <Link to="/houses/new" className="wc-btn-primary">
            <PlusCircle className="w-4 h-4" />
            {t("houses:list.registerBtn")}
          </Link>
        )}
      </div>

      {/* Search & Filters */}
      <div className="wc-card p-4 grid sm:grid-cols-3 gap-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("houses:list.searchPlaceholder")}
            className="wc-input pl-10 py-2"
          />
        </div>
        <select
          value={waterSource}
          onChange={(e) => setWaterSource(e.target.value)}
          className="wc-select py-2"
        >
          <option value="">{t("houses:list.allSources")}</option>
          {(["Well", "Borewell", "Municipal supply", "Water tank", "Other"] as const).map((src) => (
            <option key={src} value={src}>
              {translateWaterSource(src, t)}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          placeholder={t("houses:list.districtPlaceholder")}
          className="wc-input py-2"
        />
      </div>

      {isLoading ? (
        <PageSkeleton cards={3} />
      ) : houses.length === 0 ? (
        <div className="wc-card border-dashed p-12 text-center">
          <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            {t("houses:list.emptyTitle")}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {user?.role === "tenant" ? t("houses:list.emptyTenant") : t("houses:list.emptyOwner")}
          </p>
          {(user?.role === "owner" || user?.role === "admin") && (
            <Link to="/houses/new" className="wc-btn-primary mt-4 inline-flex">
              <PlusCircle className="w-4 h-4" />
              {t("houses:list.registerFirst")}
            </Link>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {houses.map((h) => (
            <Link
              key={h.id}
              to={`/houses/${h.id}`}
              className="wc-card-hover p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200 dark:border-water-800/70">
                    {h.property_id}
                  </span>
                  {h.is_sample_data && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                      {t("houses:list.sampleBadge")}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-3">
                  {h.house_name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t("houses:list.ownerPrefix")} {h.owner_name}
                </p>
                <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300 mt-3">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    {h.address}, {h.district}, {h.state} - {h.postal_code}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-tealcare-700 dark:text-tealcare-400">
                  {t("houses:list.sourcePrefix")} {translateWaterSource(h.water_source, t)}
                </span>
                <span className="text-water-600 dark:text-water-400 font-semibold">
                  {t("common:actions.viewDetails")} →
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
