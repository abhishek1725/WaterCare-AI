import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./contexts/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { DashboardLayout } from "./layouts/DashboardLayout";

import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { OwnerDashboardPage } from "./pages/OwnerDashboardPage";
import { TenantDashboardPage } from "./pages/TenantDashboardPage";
import { HouseRegisterPage } from "./pages/HouseRegisterPage";
import { HouseListPage } from "./pages/HouseListPage";
import { HouseDetailsPage } from "./pages/HouseDetailsPage";
import { WaterTestingPage } from "./pages/WaterTestingPage";
import { AnalysisResultPage } from "./pages/AnalysisResultPage";
import { HistoryPage } from "./pages/HistoryPage";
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
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/verify/:reportId" element={<PublicVerifyPage />} />

            {/* Role Dashboards */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout>
                    <AdminDashboardPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={["owner", "admin"]}>
                  <DashboardLayout>
                    <OwnerDashboardPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/tenant"
              element={
                <ProtectedRoute allowedRoles={["tenant", "admin"]}>
                  <DashboardLayout>
                    <TenantDashboardPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />

            {/* Houses */}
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
                <ProtectedRoute allowedRoles={["owner", "admin"]}>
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
                <ProtectedRoute allowedRoles={["owner", "admin"]}>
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
                <ProtectedRoute allowedRoles={["owner", "admin"]}>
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
  );
};

export default App;
