import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getDefaultDashboardPath, useAuth } from "../contexts/AuthContext";
import type { UserRole } from "../types";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  requireSuperAdmin?: boolean;
  requireOrgPermission?: string;
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  requireSuperAdmin = false,
  requireOrgPermission,
  children,
}) => {
  const { user, loading, hasOrgPermission } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 transition-colors">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-4 border-water-200 dark:border-water-900 border-t-water-600 dark:border-t-water-400 rounded-full animate-spin" />
          <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Loading WaterCare AI session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requireSuperAdmin && !user.is_super_admin) {
    return <Navigate to={getDefaultDashboardPath(user.role, user)} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDefaultDashboardPath(user.role, user)} replace />;
  }

  if (requireOrgPermission && !hasOrgPermission(requireOrgPermission)) {
    return <Navigate to={getDefaultDashboardPath(user.role, user)} replace />;
  }

  return <>{children}</>;
};
