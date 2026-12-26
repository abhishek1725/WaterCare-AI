import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  BarChart3,
  Building2,
  FileSearch,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { BrandLogo } from "../components/BrandLogo";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher } from "../components/LanguageSwitcher";

export const SuperAdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation(["platform", "common"]);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;

  const navGroups = [
    {
      label: t("platform:nav.groups.core"),
      items: [
        { to: "/super-admin", label: t("platform:nav.overview"), icon: LayoutDashboard, end: true },
        { to: "/super-admin/organizations", label: t("platform:nav.organizations"), icon: Building2 },
        { to: "/super-admin/organization-types", label: t("platform:nav.orgTypes"), icon: Layers },
        { to: "/super-admin/users", label: t("platform:nav.users"), icon: Users },
      ],
    },
    {
      label: t("platform:nav.groups.monitoring"),
      items: [
        { to: "/super-admin/analytics", label: t("platform:nav.analytics"), icon: BarChart3 },
        { to: "/super-admin/system-health", label: t("platform:nav.systemHealth"), icon: Activity },
      ],
    },
    {
      label: t("platform:nav.groups.governance"),
      items: [
        { to: "/super-admin/config", label: t("platform:nav.config"), icon: Sliders },
        { to: "/super-admin/audit-logs", label: t("platform:nav.auditLogs"), icon: FileSearch },
        { to: "/settings", label: t("common:nav.settings"), icon: Settings },
      ],
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const renderLinks = () => (
    <nav className="space-y-5 px-3 py-4 flex-1 overflow-y-auto" aria-label="Super Admin Navigation">
      {navGroups.map((grp) => (
        <div key={grp.label} className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-indigo-400 dark:text-indigo-400/80">
            {grp.label}
          </div>
          {grp.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                    isActive
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Desktop Dark Engineering Console Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <Link to="/super-admin" className="focus:outline-none">
            <BrandLogo lightText />
          </Link>
        </div>
        <div className="px-4 pt-3 pb-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/90 border border-indigo-700/70 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
            <ShieldAlert className="w-3.5 h-3.5" />
            {t("platform:badge")}
          </div>
        </div>
        {renderLinks()}
        <div className="p-4 border-t border-slate-800 space-y-2.5">
          <div className="rounded-xl bg-slate-800/80 p-3 border border-slate-700/70">
            <div className="text-xs font-semibold text-white truncate">{user.full_name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            <div className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              {t("platform:superAdminRoleLabel")}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-slate-300 hover:bg-rose-950/70 hover:text-rose-200 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {t("common:nav.signOut")}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/70" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col h-full shadow-2xl border-r border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <BrandLogo lightText />
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderLinks()}
            <div className="p-4 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <LanguageSwitcher />
                <ThemeToggle compact />
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-rose-200 bg-rose-950/60"
              >
                <LogOut className="w-4 h-4" />
                {t("common:nav.signOut")}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-indigo-700 dark:text-indigo-300 truncate">
              <span className="inline-block w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400 shrink-0" />
              <span className="truncate">{t("platform:headerBanner")}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <LanguageSwitcher compact />
              <ThemeToggle compact />
            </div>
            {(user.memberships || []).length > 0 && (
              <Link
                to="/org"
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
              >
                {t("platform:switchToOrgWorkspace")}
              </Link>
            )}
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
