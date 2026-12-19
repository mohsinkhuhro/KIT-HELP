import React from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { NetworkProvider } from './context/NetworkContext'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { LoadingSpinner } from './components/common/EmptyState'
import { AppShell } from './components/layout/AppShell'
import { canViewAuditLog, hasStaffAccess, isAdmin } from './utils/formatters'

import { LoginPage } from './pages/auth/LoginPage'
import { RegisterPage } from './pages/auth/RegisterPage'
import { PendingApprovalPage } from './pages/auth/PendingApprovalPage'
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage'

import { DashboardPage } from './pages/DashboardPage'
import { InventoryListPage } from './pages/inventory/InventoryListPage'
import { InventoryFormPage } from './pages/inventory/InventoryFormPage'
import { ItemDetailPage } from './pages/inventory/ItemDetailPage'
import { UnitDetailPage } from './pages/inventory/UnitDetailPage'
import { KitTemplatesPage } from './pages/kits/KitTemplatesPage'
import { KitListPage } from './pages/kits/KitListPage'
import { CreateKitPage } from './pages/kits/CreateKitPage'
import { KitDetailPage } from './pages/kits/KitDetailPage'
import { ProjectsListPage } from './pages/projects/ProjectsListPage'
import { ProjectFormPage } from './pages/projects/ProjectFormPage'
import { ProjectDetailPage } from './pages/projects/ProjectDetailPage'
import { CheckoutPage } from './pages/operations/CheckoutPage'
import { CheckinPage } from './pages/operations/CheckinPage'
import { RequestsListPage } from './pages/requests/RequestsListPage'
import { RequestDetailPage } from './pages/requests/RequestDetailPage'
import { UsersPage } from './pages/admin/UsersPage'
import { RolesPage } from './pages/admin/RolesPage'
import { AuditLogPage } from './pages/admin/AuditLogPage'
import { SettingsPage } from './pages/admin/SettingsPage'
import { ProfilePage } from './pages/ProfilePage'
import { ForbiddenPage, NotFoundPage } from './pages/NotFoundPage'

function RequireAuth({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner label="Verifying session..." />
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  return children
}

function RequirePermission({ check, children }) {
  const { user } = useAuth()
  if (!check(user)) {
    return <ForbiddenPage />
  }
  return children
}

function PublicOnly({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner label="Loading..." />
      </div>
    )
  }
  if (user) {
    return <Navigate to="/" replace />
  }
  return children
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <NetworkProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
                <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
                <Route path="/pending-approval" element={<PendingApprovalPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />

                <Route
                  path="/"
                  element={
                    <RequireAuth>
                      <AppShell />
                    </RequireAuth>
                  }
                >
                  <Route index element={<DashboardPage />} />

                  <Route path="inventory" element={<InventoryListPage />} />
                  <Route
                    path="inventory/new"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <InventoryFormPage mode="create" />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="inventory/:id/edit"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <InventoryFormPage mode="edit" />
                      </RequirePermission>
                    }
                  />
                  <Route path="inventory/:id" element={<ItemDetailPage />} />
                  <Route path="units/:id" element={<UnitDetailPage />} />

                  <Route path="kit-templates" element={<KitTemplatesPage />} />
                  <Route path="kits" element={<KitListPage />} />
                  <Route
                    path="kits/new"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <CreateKitPage />
                      </RequirePermission>
                    }
                  />
                  <Route path="kits/:id" element={<KitDetailPage />} />

                  <Route path="projects" element={<ProjectsListPage />} />
                  <Route
                    path="projects/new"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <ProjectFormPage mode="create" />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="projects/:id/edit"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <ProjectFormPage mode="edit" />
                      </RequirePermission>
                    }
                  />
                  <Route path="projects/:id" element={<ProjectDetailPage />} />

                  <Route
                    path="operations/checkout"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <CheckoutPage />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="operations/checkin"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <CheckinPage />
                      </RequirePermission>
                    }
                  />

                  <Route path="requests" element={<RequestsListPage />} />
                  <Route path="requests/:id" element={<RequestDetailPage />} />

                  <Route
                    path="admin/users"
                    element={
                      <RequirePermission check={hasStaffAccess}>
                        <UsersPage />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="admin/roles"
                    element={
                      <RequirePermission check={isAdmin}>
                        <RolesPage />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="admin/audit"
                    element={
                      <RequirePermission check={canViewAuditLog}>
                        <AuditLogPage />
                      </RequirePermission>
                    }
                  />
                  <Route
                    path="admin/settings"
                    element={
                      <RequirePermission check={isAdmin}>
                        <SettingsPage />
                      </RequirePermission>
                    }
                  />

                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </NetworkProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}
