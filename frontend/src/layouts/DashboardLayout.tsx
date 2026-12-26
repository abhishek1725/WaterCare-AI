import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  Droplets,
  FileText,
  FlaskConical,
  Globe2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { apiRequest } from "../services/api";
import type { NotificationItem } from "../types";
import { BrandLogo } from "../components/BrandLogo";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { translateRole } from "../i18n/helpers";

type NavGroupKey =
  | "workspace"
  | "waterManagement"
  | "treatment"
  | "devicesReports"
  | "settings"
  | "platformAdmin";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  group: NavGroupKey;
  matchExact?: boolean;
  badgeCount?: number;
}

const SIDEBAR_COLLAPSED_KEY = "watercare_sidebar_collapsed";

export const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation("common");
  const { user, activeOrgId, activeMembership, setActiveOrgId, hasOrgPermission, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [openGroups, setOpenGroups] = useState<Record<NavGroupKey, boolean>>({
    workspace: true,
    waterManagement: true,
    treatment: true,
    devicesReports: true,
    settings: false,
    platformAdmin: true,
  });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // ignore storage failure
    }
  }, [collapsed]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", "unread-count", activeOrgId],
    queryFn: () => apiRequest<NotificationItem[]>("/api/notifications?unread_only=true"),
    enabled: Boolean(user),
    refetchInterval: 30000,
  });

  if (!user) return null;

  const memberships = (user.memberships || []).filter(
    (m) =>
      m.membership_status === "ACTIVE" &&
      (m.organization_status === "ACTIVE" || m.organization_status === "PENDING_APPROVAL")
  );
  const overviewPath = activeMembership
    ? "/org"
    : user.role === "tenant"
      ? "/tenant"
      : "/dashboard";
  const locationsPath = activeMembership ? "/org/resources" : "/houses";
  const waterSourcesPath = activeMembership ? "/org/resources?tab=sources" : "/houses";
  const canSeeMembers =
    Boolean(activeMembership) &&
    (hasOrgPermission("manage_members") || activeMembership?.role_code === "org_admin");
  const canTestWater =
    hasOrgPermission("add_manual_readings") || user.role === "owner" || user.role === "admin";
  const canManageTreatments =
    hasOrgPermission("manage_treatment_records") ||
    hasOrgPermission("verify_treatment_entries") ||
    user.role === "owner" ||
    user.role === "admin";
  const canManageOrgSettings =
    Boolean(activeMembership) &&
    (hasOrgPermission("manage_org_profile") ||
      hasOrgPermission("manage_enrollments") ||
      activeMembership?.role_code === "org_admin");

  const navItems: NavItem[] = [
    // 1. WORKSPACE
    {
      label: t("nav.sidebar.overview"),
      to: overviewPath,
      icon: LayoutDashboard,
      group: "workspace",
      matchExact: true,
    },
    {
      label: t("nav.sidebar.locationsBuildings"),
      to: locationsPath,
      icon: Building2,
      group: "workspace",
      matchExact: true,
    },
  ];

  if (canSeeMembers) {
    navItems.push({
      label: t("nav.sidebar.usersMembers"),
      to: "/org/members",
      icon: Users,
      group: "workspace",
    });
  }

  // 2. WATER MANAGEMENT
  navItems.push({
    label: t("nav.sidebar.waterSources"),
    to: waterSourcesPath,
    icon: Droplets,
    group: "waterManagement",
    matchExact: true,
  });
  if (canTestWater) {
    navItems.push({
      label: t("nav.sidebar.waterTesting"),
      to: "/testing",
      icon: FlaskConical,
      group: "waterManagement",
    });
  }
  navItems.push(
    {
      label: t("nav.sidebar.waterTrends"),
      to: "/analytics",
      icon: BarChart3,
      group: "waterManagement",
    },
    {
      label: t("nav.sidebar.testHistory"),
      to: "/history",
      icon: History,
      group: "waterManagement",
    }
  );

  // 3. TREATMENT & IMPROVEMENT
  navItems.push({
    label: t("nav.sidebar.aiRecommendations"),
    to: "/treatments?view=recommendations",
    icon: Sparkles,
    group: "treatment",
    matchExact: true,
  });
  if (canManageTreatments || user.role !== "tenant") {
    navItems.push(
      {
        label: t("nav.sidebar.treatmentRecords"),
        to: "/treatments",
        icon: Wrench,
        group: "treatment",
        matchExact: true,
      },
      {
        label: t("nav.sidebar.treatmentVerification"),
        to: "/treatments?view=verification",
        icon: ClipboardCheck,
        group: "treatment",
        matchExact: true,
      }
    );
  }

  // 4. DEVICES & REPORTS
  navItems.push(
    {
      label: t("nav.sidebar.iotMonitoring"),
      to: "/iot/monitoring",
      icon: Activity,
      group: "devicesReports",
    },
    {
      label: t("nav.sidebar.deviceManagement"),
      to: "/iot/devices",
      icon: Cpu,
      group: "devicesReports",
    },
    {
      label: t("nav.sidebar.reportsCertificates"),
      to: "/reports",
      icon: FileText,
      group: "devicesReports",
    },
    {
      label: t("nav.notifications"),
      to: "/notifications",
      icon: Bell,
      group: "devicesReports",
      badgeCount: notifications.length,
    }
  );

  // 5. SETTINGS
  if (canManageOrgSettings) {
    navItems.push(
      {
        label: t("nav.sidebar.orgSettings"),
        to: "/org/profile",
        icon: ShieldCheck,
        group: "settings",
      },
      {
        label: t("nav.orgEnrollments"),
        to: "/org/enrollments",
        icon: Globe2,
        group: "settings",
      }
    );
  }
  navItems.push(
    {
      label: t("nav.sidebar.myAccount"),
      to: "/profile",
      icon: User,
      group: "settings",
    },
    {
      label: t("nav.settings"),
      to: "/settings",
      icon: Settings,
      group: "settings",
    },
    {
      label: t("nav.onboarding"),
      to: "/onboarding",
      icon: Building2,
      group: "settings",
    }
  );

  // 6. PLATFORM ADMINISTRATION
  if (user.is_super_admin) {
    navItems.push({
      label: t("nav.superAdminConsole"),
      to: "/super-admin",
      icon: ShieldAlert,
      group: "platformAdmin",
    });
  }

  const groupMeta: Array<{ key: NavGroupKey; label: string }> = [
    { key: "workspace", label: t("nav.groups.workspace") },
    { key: "waterManagement", label: t("nav.groups.waterManagement") },
    { key: "treatment", label: t("nav.groups.treatment") },
    { key: "devicesReports", label: t("nav.groups.devicesReports") },
    { key: "settings", label: t("nav.groups.settings") },
    ...(user.is_super_admin
      ? [{ key: "platformAdmin" as NavGroupKey, label: t("nav.groups.platformAdmin") }]
      : []),
  ];

  const isLinkActive = (item: NavItem) => {
    const currentFull = `${location.pathname}${location.search}`;
    if (item.to.includes("?")) {
      return currentFull === item.to;
    }
    if (item.matchExact) {
      if (item.to === "/org/resources" && location.pathname === "/org/resources") {
        return !location.search || location.search === "?tab=sites";
      }
      if (item.to === "/treatments" && location.pathname === "/treatments") {
        return !location.search;
      }
      return location.pathname === item.to;
    }
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setMobileDrawerOpen(false);
    await logout();
    navigate("/login");
  };

  const roleLabel = activeMembership
    ? activeMembership.role_code.replace(/_/g, " ")
    : translateRole(user.role, t);

  const renderSidebarNav = (isCollapsed: boolean) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4" aria-label={t("nav.primaryLabel")}>
      {groupMeta.map(({ key, label }) => {
        const items = navItems.filter((i) => i.group === key);
        if (items.length === 0) return null;
        const isGroupOpen = isCollapsed ? true : openGroups[key];

        return (
          <div key={key} className="space-y-1">
            {!isCollapsed && (
              <button
                type="button"
                onClick={() => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }))}
                aria-expanded={isGroupOpen}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
              >
                <span className="truncate">{label}</span>
                {isGroupOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            )}

            {isGroupOpen && (
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = isLinkActive(item);
                  return (
                    <Link
                      key={item.to + item.label}
                      to={item.to}
                      title={isCollapsed ? item.label : undefined}
                      onClick={() => setMobileDrawerOpen(false)}
                      className={`group relative flex items-center ${
                        isCollapsed ? "justify-center px-2" : "justify-between px-3"
                      } py-2.5 rounded-xl text-[13.5px] font-medium transition-all ${
                        active
                          ? "bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200/80 dark:border-water-800/70 shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent"
                      }`}
                    >
                      {active && (
                        <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-water-600 dark:bg-water-400" />
                      )}
                      <span className={`flex items-center ${isCollapsed ? "" : "gap-3"} min-w-0`}>
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                            active
                              ? "text-water-600 dark:text-water-400"
                              : "text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-200"
                          }`}
                        />
                        {!isCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCollapsed && item.badgeCount && item.badgeCount > 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white">
                          {item.badgeCount}
                        </span>
                      ) : null}
                      {isCollapsed && item.badgeCount && item.badgeCount > 0 ? (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50/90 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Desktop Sidebar (260px expanded / 76px collapsed) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 transition-all duration-200 z-30 ${
          collapsed ? "lg:w-[76px]" : "lg:w-[260px]"
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <Link to="/" className="focus:outline-none overflow-hidden">
            {collapsed ? (
              <div className="w-9 h-9 rounded-xl water-gradient text-white flex items-center justify-center shadow-sm">
                <Droplets className="w-5 h-5" />
              </div>
            ) : (
              <BrandLogo />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
            title={collapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {/* Organization Context & Switcher */}
        {!collapsed && memberships.length > 0 && (
          <div className="px-3.5 pt-3.5 pb-1">
            {memberships.length > 1 ? (
              <select
                aria-label="Switch active organization"
                value={activeOrgId || ""}
                onChange={(e) => {
                  void setActiveOrgId(e.target.value).catch((err: any) => {
                    window.alert(err?.message || "Unable to switch organization context.");
                  });
                }}
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-water-50/70 dark:bg-water-950/60 border border-water-200/80 dark:border-water-800/70 text-water-900 dark:text-water-200 focus:outline-none"
              >
                {memberships.map((m) => (
                  <option key={m.organization_id} value={m.organization_id}>
                    {m.organization_name} ({m.organization_type_name})
                  </option>
                ))}
              </select>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {memberships[0].organization_name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                  {roleLabel}
                </div>
              </div>
            )}
          </div>
        )}

        {renderSidebarNav(collapsed)}

        {/* Compact Organization / Role indicator when expanded and standalone */}
        {!collapsed && !memberships.length && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
              {user.full_name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">{roleLabel}</div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 flex flex-col h-full shadow-2xl border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <BrandLogo />
              <button
                onClick={() => setMobileDrawerOpen(false)}
                aria-label={t("nav.closeMenu")}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {memberships.length > 0 && (
              <div className="px-3.5 pt-3">
                <select
                  aria-label="Switch active organization mobile"
                  value={activeOrgId || ""}
                  onChange={(e) => {
                  void setActiveOrgId(e.target.value).catch((err: any) => {
                    window.alert(err?.message || "Unable to switch organization context.");
                  });
                }}
                  className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-water-50 dark:bg-water-950 border border-water-200 dark:border-water-800"
                >
                  {memberships.map((m) => (
                    <option key={m.organization_id} value={m.organization_id}>
                      {m.organization_name} ({m.organization_type_name})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {renderSidebarNav(false)}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-1">
                <LanguageSwitcher />
                <ThemeToggle compact />
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-900/60"
              >
                <LogOut className="w-4 h-4" />
                {t("nav.signOut")}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          collapsed ? "lg:pl-[76px]" : "lg:pl-[260px]"
        }`}
      >
        <header className="h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-3 sticky top-0 z-20 transition-colors duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label={t("nav.openMenu")}
            >
              <Menu className="w-5 h-5" />
            </button>
            {activeMembership ? (
              <div className="flex items-center gap-2.5 min-w-0 truncate">
                <span className="inline-block w-2 h-2 rounded-full bg-tealcare-500 shrink-0" />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {activeMembership.organization_name}
                </span>
                <span className="hidden md:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-water-50 dark:bg-water-950/60 text-water-700 dark:text-water-300 border border-water-200/60 dark:border-water-800/60 shrink-0">
                  {activeMembership.organization_type_name}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium truncate">
                <span className="inline-block w-2 h-2 rounded-full bg-tealcare-500 shrink-0" />
                <span className="truncate">{t("brand.tagline")}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageSwitcher compact />
            <ThemeToggle compact />
            <Link
              to="/notifications"
              className="relative p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={t("nav.notifications")}
              aria-label={t("nav.notifications")}
            >
              <Bell className="w-5 h-5" />
              {notifications.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
              )}
            </Link>

            {/* Profile & Account Dropdown (houses Sign Out) */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700/80 border border-slate-200/60 dark:border-slate-700/60 transition-colors text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                <User className="w-4 h-4 text-water-600 dark:text-water-400 shrink-0" />
                <span className="hidden sm:inline max-w-[140px] truncate">{user.full_name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-elevated py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {user.full_name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
                    <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-water-50 dark:bg-water-950/70 text-water-700 dark:text-water-300">
                      <ShieldCheck className="w-3 h-3" />
                      {roleLabel}
                    </span>
                  </div>
                  <div className="py-1">
                    <Link
                      to="/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <User className="w-4 h-4 text-slate-400" />
                      {t("nav.sidebar.myAccount")}
                    </Link>
                    <Link
                      to="/settings"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      {t("nav.settings")}
                    </Link>
                    {user.is_super_admin && (
                      <Link
                        to="/super-admin"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-sm text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        <ShieldAlert className="w-4 h-4" />
                        {t("nav.superAdminConsole")}
                      </Link>
                    )}
                  </div>
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <LogOut className="w-4 h-4" />
                      {t("nav.signOut")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
