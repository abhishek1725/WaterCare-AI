import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Building2,
  Cpu,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  ShieldCheck,
  User,
  Wrench,
  X,
} from "lucide-react";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";
import { apiRequest } from "../services/api";
import type { NotificationItem } from "../types";
import { BrandLogo } from "../components/BrandLogo";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => apiRequest<NotificationItem[]>("/api/notifications?unread_only=true"),
    enabled: Boolean(user),
    refetchInterval: 30000,
  });

  if (!user) return null;

  const navItems: NavItem[] = [
    {
      label:
        user.role === "admin"
          ? "Admin Dashboard"
          : user.role === "tenant"
            ? "Tenant Dashboard"
            : "Owner Dashboard",
      to: getDefaultDashboardPath(user.role),
      icon: LayoutDashboard,
    },
    { label: "Houses & Properties", to: "/houses", icon: Building2 },
  ];

  if (user.role === "owner" || user.role === "admin") {
    navItems.push(
      { label: "Register House", to: "/houses/new", icon: PlusCircle },
      { label: "Water Quality Testing", to: "/testing", icon: FlaskConical }
    );
  }

  navItems.push(
    { label: "Treatments", to: "/treatments", icon: Wrench },
    { label: "Historical Readings", to: "/history", icon: History },
    { label: "IoT Monitoring", to: "/iot/monitoring", icon: Activity },
    { label: "IoT Devices", to: "/iot/devices", icon: Cpu },
    { label: "Screening Reports", to: "/reports", icon: FileText },
    { label: "Notifications", to: "/notifications", icon: Bell },
    { label: "Profile", to: "/profile", icon: User },
    { label: "Settings", to: "/settings", icon: Settings }
  );

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const renderLinks = () => (
    <nav className="space-y-1 px-3 py-4 flex-1 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/houses" || item.to === "/dashboard" || item.to === "/admin" || item.to === "/tenant"}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? "bg-water-50 text-water-700 border border-water-200/70"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </span>
            {item.to === "/notifications" && notifications.length > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white">
                {notifications.length}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center border-b border-slate-100">
          <Link to="/">
            <BrandLogo />
          </Link>
        </div>
        {renderLinks()}
        <div className="p-4 border-t border-slate-100">
          <div className="rounded-xl bg-slate-50 p-3 mb-3 border border-slate-200/70">
            <div className="text-xs font-semibold text-slate-900 truncate">{user.full_name}</div>
            <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
            <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-water-100 text-water-800">
              <ShieldCheck className="w-3 h-3" />
              {user.role}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white flex flex-col h-full shadow-xl z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
              <BrandLogo />
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderLinks()}
            <div className="p-4 border-t border-slate-100">
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-700 bg-rose-50"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white/90 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs sm:text-sm text-slate-500 font-medium hidden sm:inline">
              BIS IS 10500:2012 Screening Engine • Modular ML Ready
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/notifications"
              className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {notifications.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
              )}
            </Link>
            <Link
              to="/profile"
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 transition-colors text-xs sm:text-sm font-medium text-slate-700"
            >
              <User className="w-4 h-4 text-water-600" />
              <span className="hidden sm:inline">{user.full_name}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
