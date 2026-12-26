import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { SuperAdminLayout } from "./layouts/SuperAdminLayout";

import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { AuthCallbackPage } from "./pages/AuthCallbackPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { OwnerDashboardPage } from "./pages/OwnerDashboardPage";
import { TenantDashboardPage } from "./pages/TenantDashboardPage";
import { HouseRegisterPage } from "./pages/HouseRegisterPage";
import { HouseListPage } from "./pages/HouseListPage";
import { HouseDetailsPage } from "./pages/HouseDetailsPage";
import { WaterTestingPage } from "./pages/WaterTestingPage";
import { AnalysisResultPage } from "./pages/AnalysisResultPage";
import { HistoryPage } from "./pages/HistoryPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { IoTMonitoringPage } from "./pages/IoTMonitoringPage";
import { IoTDevicesPage } from "./pages/IoTDevicesPage";
import { ReportsPage } from "./pages/ReportsPage";
import { PdfPreviewPage } from "./pages/PdfPreviewPage";
import { PublicVerifyPage } from "./pages/PublicVerifyPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";
import { PostTreatmentTestPage } from "./pages/PostTreatmentTestPage";
import { ComparisonAnalysisPage } from "./pages/ComparisonAnalysisPage";
import { TreatmentsPage } from "./pages/TreatmentsPage";

import { SuperAdminOverviewPage } from "./pages/superadmin/SuperAdminOverviewPage";
import { SuperAdminOrgTypesPage } from "./pages/superadmin/SuperAdminOrgTypesPage";
import { SuperAdminOrganizationsPage } from "./pages/superadmin/SuperAdminOrganizationsPage";
import { SuperAdminUsersPage } from "./pages/superadmin/SuperAdminUsersPage";
import { SuperAdminAnalyticsPage } from "./pages/superadmin/SuperAdminAnalyticsPage";
import { SuperAdminHealthPage } from "./pages/superadmin/SuperAdminHealthPage";
import { SuperAdminConfigPage } from "./pages/superadmin/SuperAdminConfigPage";
import { SuperAdminAuditPage } from "./pages/superadmin/SuperAdminAuditPage";

import { OnboardingPage } from "./pages/org/OnboardingPage";
import { OrgDashboardPage } from "./pages/org/OrgDashboardPage";
import { OrgMembersPage } from "./pages/org/OrgMembersPage";
import { OrgResourcesPage } from "./pages/org/OrgResourcesPage";
import { OrgEnrollmentsPage } from "./pages/org/OrgEnrollmentsPage";
import { OrgProfilePage } from "./pages/org/OrgProfilePage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/verify/:reportId" element={<PublicVerifyPage />} />

              {/* Level 1: Platform Super Admin Console (Strictly Separated) */}
              <Route
                path="/super-admin"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminOverviewPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/organization-types"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminOrgTypesPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/organizations"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminOrganizationsPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/users"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminUsersPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/analytics"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminAnalyticsPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/system-health"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminHealthPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/config"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminConfigPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/audit-logs"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <SuperAdminLayout>
                      <SuperAdminAuditPage />
                    </SuperAdminLayout>
                  </ProtectedRoute>
                }
              />

              {/* Legacy /admin redirects cleanly only for Super Admins */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireSuperAdmin>
                    <Navigate to="/super-admin" replace />
                  </ProtectedRoute>
                }
              />

              {/* Onboarding & Invitations */}
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OnboardingPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/invite/accept"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OnboardingPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Level 2: Organization Admin & Role-Based Workspace */}
              <Route
                path="/org"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OrgDashboardPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/org/members"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OrgMembersPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/org/resources"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OrgResourcesPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/org/enrollments"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OrgEnrollmentsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/org/profile"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OrgProfilePage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Backward-compatible User Dashboards */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <OwnerDashboardPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tenant"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <TenantDashboardPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Houses / Facilities */}
              <Route
                path="/houses"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <HouseListPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/houses/new"
                element={
                  <ProtectedRoute requireOrgPermission="manage_locations">
                    <DashboardLayout>
                      <HouseRegisterPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/houses/:houseId"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <HouseDetailsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Water Testing & Analysis */}
              <Route
                path="/testing"
                element={
                  <ProtectedRoute requireOrgPermission="add_manual_readings">
                    <DashboardLayout>
                      <WaterTestingPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tests/:testId"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <AnalysisResultPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/treatments"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <TreatmentsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/treatments/:treatmentId/post-test"
                element={
                  <ProtectedRoute requireOrgPermission="add_manual_readings">
                    <DashboardLayout>
                      <PostTreatmentTestPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/comparisons/:comparisonId"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <ComparisonAnalysisPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/history"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <HistoryPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <AnalyticsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* IoT */}
              <Route
                path="/iot/monitoring"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <IoTMonitoringPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/iot/devices"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <IoTDevicesPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Reports */}
              <Route
                path="/reports"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <ReportsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports/:reportId/preview"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <PdfPreviewPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Notifications, Profile, Settings */}
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <NotificationsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <ProfilePage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <DashboardLayout>
                      <SettingsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
};

export default App;
