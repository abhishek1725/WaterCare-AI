import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, PlusCircle, Search } from "lucide-react";
import { apiRequest } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import type { House } from "../types";

export const HouseListPage: React.FC = () => {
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
          <h1 className="text-2xl font-bold text-slate-900">Registered Houses & Properties</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search, filter, and inspect water sources, screening history, and tenant assignments
          </p>
        </div>
        {(user?.role === "owner" || user?.role === "admin") && (
          <Link
            to="/houses/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95"
          >
            <PlusCircle className="w-4 h-4" />
            Register House
          </Link>
        )}
      </div>

      {/* Search & Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 grid sm:grid-cols-3 gap-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by house name, Property ID, owner..."
            className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <select
          value={waterSource}
          onChange={(e) => setWaterSource(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="">All Water Sources</option>
          <option value="Well">Well</option>
          <option value="Borewell">Borewell</option>
          <option value="Municipal supply">Municipal supply</option>
          <option value="Water tank">Water tank</option>
          <option value="Other">Other</option>
        </select>
        <input
          type="text"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          placeholder="Filter by district..."
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-slate-500">Loading properties...</div>
      ) : houses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-slate-900">No houses found</h3>
          <p className="text-sm text-slate-500 mt-1">
            {user?.role === "tenant"
              ? "No houses have been assigned to you yet."
              : "Register a house to start water-quality testing and reporting."}
          </p>
          {(user?.role === "owner" || user?.role === "admin") && (
            <Link
              to="/houses/new"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient"
            >
              <PlusCircle className="w-4 h-4" />
              Register First House
            </Link>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {houses.map((h) => (
            <Link
              key={h.id}
              to={`/houses/${h.id}`}
              className="rounded-2xl bg-white border border-slate-200 p-5 hover:border-water-400 hover:shadow-sm transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-water-50 text-water-700 border border-water-200">
                    {h.property_id}
                  </span>
                  {h.is_sample_data && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                      SAMPLE
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-3">{h.house_name}</h2>
                <p className="text-xs text-slate-500 mt-0.5">Owner: {h.owner_name}</p>
                <div className="flex items-start gap-1.5 text-xs text-slate-600 mt-3">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {h.address}, {h.district}, {h.state} - {h.postal_code}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-tealcare-700">Source: {h.water_source}</span>
                <span className="text-water-600 font-semibold">View Details →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
