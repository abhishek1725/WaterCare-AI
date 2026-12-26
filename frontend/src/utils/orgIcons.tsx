import React from "react";
import {
  Briefcase,
  Building,
  Building2,
  Droplets,
  Factory,
  GraduationCap,
  HeartHandshake,
  Home,
  Hospital,
  Hotel,
  Landmark,
  Layers,
  Map,
  Shield,
  Waves,
} from "lucide-react";
import type { TFunction } from "i18next";

export const ORG_ICON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "Building2", label: "Organization Building" },
  { value: "Home", label: "Household / Home" },
  { value: "GraduationCap", label: "School / Education" },
  { value: "Landmark", label: "College / Institution" },
  { value: "Map", label: "Panchayat / Region" },
  { value: "Building", label: "Municipality / Tower" },
  { value: "Hospital", label: "Hospital / Healthcare" },
  { value: "Factory", label: "Industry / Plant" },
  { value: "Briefcase", label: "Office / Commercial" },
  { value: "Hotel", label: "Hotel / Hospitality" },
  { value: "Shield", label: "Government Department" },
  { value: "HeartHandshake", label: "NGO / Community" },
  { value: "Droplets", label: "Water Treatment Facility" },
  { value: "Waves", label: "Public Water Supply" },
  { value: "Layers", label: "General / Other" },
];

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Home,
  GraduationCap,
  Landmark,
  Map,
  Building2,
  Building,
  Hospital,
  Briefcase,
  Factory,
  Hotel,
  Shield,
  HeartHandshake,
  Droplets,
  Waves,
  Layers,
};

export function resolveOrgIcon(
  iconName?: string | null,
  code?: string | null,
  name?: string | null
): React.ComponentType<{ className?: string }> {
  if (iconName && ICON_MAP[iconName] && iconName !== "Building2") {
    return ICON_MAP[iconName];
  }
  const haystack = `${code || ""} ${name || ""}`.toLowerCase();
  if (haystack.includes("house") || haystack.includes("home") || haystack.includes("villa")) return Home;
  if (haystack.includes("school")) return GraduationCap;
  if (haystack.includes("college") || haystack.includes("univ")) return Landmark;
  if (haystack.includes("panchayat") || haystack.includes("ward")) return Map;
  if (haystack.includes("municip") || haystack.includes("corp") || haystack.includes("apartment")) return Building;
  if (haystack.includes("hosp") || haystack.includes("clinic") || haystack.includes("health")) return Hospital;
  if (haystack.includes("indus") || haystack.includes("factory") || haystack.includes("plant")) return Factory;
  if (haystack.includes("hotel") || haystack.includes("resort") || haystack.includes("hostel")) return Hotel;
  if (haystack.includes("office") || haystack.includes("comm")) return Briefcase;
  if (haystack.includes("gov") || haystack.includes("dept")) return Shield;
  if (haystack.includes("ngo") || haystack.includes("communit")) return HeartHandshake;
  if (haystack.includes("treat") || haystack.includes("water")) return Droplets;
  if (haystack.includes("public")) return Waves;
  if (iconName && ICON_MAP[iconName]) return ICON_MAP[iconName];
  return Building2;
}

export function getLocalizedOrgTypeName(code: string, defaultName: string, t: TFunction): string {
  const key = `organization:orgTypeNames.${code}`;
  const translated = t(key);
  return translated === key ? defaultName : translated;
}
