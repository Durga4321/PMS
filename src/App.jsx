import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const Login = lazy(() => import('./pages/Login'))
const PmsLanding = lazy(() => import('./pages/PmsLanding'))
const PlanInquiry = lazy(() => import('./pages/PlanInquiry'))
const DemoRequest = lazy(() => import('./pages/DemoRequest'))
const AcceptInvitation = lazy(() => import('./pages/AcceptInvitation'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const VerifyOTP = lazy(() => import('./pages/VerifyOTP'))
const SuperAdminDashboard = lazy(() => import('./pages/Super Admin/SuperAdminDashboard'))
const UsersPermissions = lazy(() => import('./pages/Super Admin/UsersPermissions'))
const Medicines = lazy(() => import('./pages/Super Admin/Medicines'))
const SystemSettings = lazy(() => import('./pages/Super Admin/SystemSettings'))
const Reports = lazy(() => import('./pages/Super Admin/Reports'))
const ActivityLogs = lazy(() => import('./pages/Super Admin/Audit Logs'))
const Notifications = lazy(() => import('./pages/Super Admin/Notifications'))
const SubscriptionPlans = lazy(() => import('./pages/Super Admin/SubscriptionPlans'))
const Admins = lazy(() => import('./pages/Super Admin/Admins'))
const SuperAdminProfile = lazy(() => import('./pages/Super Admin/SuperAdminProfile'))
const AdminDashboard = lazy(() => import('./pages/Admin/AdminDashboard'))
const AdminUsers = lazy(() => import('./pages/Admin/Users'))
const AdminRolesPermissions = lazy(() => import('./pages/Admin/RolesPermissions'))
const AdminMedicines = lazy(() => import('./pages/Admin/Medicines'))
const AdminPharmacies = lazy(() => import('./pages/Admin/Pharmacies'))
const AdminBranches = lazy(() => import('./pages/Admin/Branches'))
const AdminStock = lazy(() => import('./pages/Admin/Stock'))
const AdminPrescriptions = lazy(() => import('./pages/Admin/Prescriptions'))
const AdminDispensing = lazy(() => import('./pages/Admin/Dispensing'))
const AdminExpiryAlerts = lazy(() => import('./pages/Admin/ExpiryAlerts'))
const AdminReports = lazy(() => import('./pages/Admin/Reports'))
const AdminSettings = lazy(() => import('./pages/Admin/Settings'))
const AdminSuppliers = lazy(() => import('./pages/Admin/Suppliers'))
const AdminPurchaseOrders = lazy(() => import('./pages/Admin/PurchaseOrders'))
const AdminStockTransfers = lazy(() => import('./pages/Admin/StockTransfers'))
const AdminNotifications = lazy(() => import('./pages/Admin/Notifications'))
const PharmacistDashboard = lazy(() => import('./pages/Pharmacist/Dashboard'))
const PharmacistPrescriptions = lazy(() => import('./pages/Pharmacist/Prescriptions'))
const PharmacistPending = lazy(() => import('./pages/Pharmacist/Pending'))
const PharmacistDispensing = lazy(() => import('./pages/Pharmacist/Dispensing'))
const DispensingHistory = lazy(() => import('./pages/Pharmacist/Dispensing').then((module) => ({ default: module.DispensingHistory })))
const PharmacistMedicines = lazy(() => import('./pages/Pharmacist/Medicines'))
const PharmacistBills = lazy(() => import('./pages/Pharmacist/Bills'))
const PharmacistPayments = lazy(() => import('./pages/Pharmacist/Payments'))
const PharmacistReturns = lazy(() => import('./pages/Pharmacist/Returns'))
const PharmacistNotifications = lazy(() => import('./pages/Pharmacist/Notifications'))
import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import ToastProvider from './components/ToastProvider'
import FormValidationGuard from './components/FormValidationGuard'
import ErrorBoundary from './components/ErrorBoundary'
import { hasPermission, readAdminPermissions } from './config/permissions'
import './App.css'
import './components/RoleScreenStyles.css'

const CHUNK_RELOAD_STORAGE_KEY = 'pms_chunk_reload_at'
const CHUNK_RELOAD_COOLDOWN_MS = 10000

function isDynamicImportError(error) {
  const message = String(error?.message || error || '')
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    error?.name === 'ChunkLoadError'
  )
}

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      return await importer()
    } catch (error) {
      if (!isDynamicImportError(error)) throw error

      // Brief retry handles transient Vite dev server restarts (e.g. after vite.config.js edits).
      await new Promise((resolve) => window.setTimeout(resolve, 250))
      try {
        return await importer()
      } catch (retryError) {
        if (!isDynamicImportError(retryError)) throw retryError

        try {
          const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || 0)
          const now = Date.now()
          if (!lastReload || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
            sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now))
            window.location.reload()
            return new Promise(() => {})
          }
        } catch {
          // Ignore storage access errors and fall through to ErrorBoundary.
        }
        throw retryError
      }
    }
  })
}

const PmsLanding = lazyWithRetry(() => import('./pages/PmsLanding'))
const PlanInquiry = lazyWithRetry(() => import('./pages/PlanInquiry'))
const AcceptInvitation = lazyWithRetry(() => import('./pages/AcceptInvitation'))
const ForgotPassword = lazyWithRetry(() => import('./pages/ForgotPassword'))
const ResetPassword = lazyWithRetry(() => import('./pages/ResetPassword'))
const VerifyOTP = lazyWithRetry(() => import('./pages/VerifyOTP'))

const SuperAdminDashboard = lazyWithRetry(() => import('./pages/Super Admin/SuperAdminDashboard'))
const UsersPermissions = lazyWithRetry(() => import('./pages/Super Admin/UsersPermissions'))
const Medicines = lazyWithRetry(() => import('./pages/Super Admin/Medicines'))
const SystemSettings = lazyWithRetry(() => import('./pages/Super Admin/SystemSettings'))
const Reports = lazyWithRetry(() => import('./pages/Super Admin/Reports'))
const ActivityLogs = lazyWithRetry(() => import('./pages/Super Admin/Audit Logs'))
const Notifications = lazyWithRetry(() => import('./pages/Super Admin/Notifications'))
const SubscriptionPlans = lazyWithRetry(() => import('./pages/Super Admin/SubscriptionPlans'))
const Admins = lazyWithRetry(() => import('./pages/Super Admin/Admins'))
const SuperAdminProfile = lazyWithRetry(() => import('./pages/Super Admin/SuperAdminProfile'))

const AdminDashboard = lazyWithRetry(() => import('./pages/Admin/AdminDashboard'))
const AdminUsers = lazyWithRetry(() => import('./pages/Admin/Users'))
const AdminRolesPermissions = lazyWithRetry(() => import('./pages/Admin/RolesPermissions'))
const AdminMedicines = lazyWithRetry(() => import('./pages/Admin/Medicines'))
const AdminPharmacies = lazyWithRetry(() => import('./pages/Admin/Pharmacies'))
const AdminBranches = lazyWithRetry(() => import('./pages/Admin/Branches'))
const AdminStock = lazyWithRetry(() => import('./pages/Admin/Stock'))
const AdminPrescriptions = lazyWithRetry(() => import('./pages/Admin/Prescriptions'))
const AdminDispensing = lazyWithRetry(() => import('./pages/Admin/Dispensing'))
const AdminExpiryAlerts = lazyWithRetry(() => import('./pages/Admin/ExpiryAlerts'))
const AdminReports = lazyWithRetry(() => import('./pages/Admin/Reports'))
const AdminSettings = lazyWithRetry(() => import('./pages/Admin/Settings'))
const AdminSuppliers = lazyWithRetry(() => import('./pages/Admin/Suppliers'))
const AdminPurchaseOrders = lazyWithRetry(() => import('./pages/Admin/PurchaseOrders'))
const AdminStockTransfers = lazyWithRetry(() => import('./pages/Admin/StockTransfers'))
const AdminNotifications = lazyWithRetry(() => import('./pages/Admin/Notifications'))

const PharmacistDashboard = lazyWithRetry(() => import('./pages/Pharmacist/Dashboard'))
const PharmacistDispensing = lazyWithRetry(() => import('./pages/Pharmacist/Dispensing'))
const DispensingHistory = lazyWithRetry(() => import('./pages/Pharmacist/Dispensing').then((m) => ({ default: m.DispensingHistory })))
const PharmacistMedicines = lazyWithRetry(() => import('./pages/Pharmacist/Medicines'))
const PharmacistBills = lazyWithRetry(() => import('./pages/Pharmacist/Bills'))
const PharmacistReturns = lazyWithRetry(() => import('./pages/Pharmacist/Returns'))
const PharmacistReports = lazyWithRetry(() => import('./pages/Pharmacist/Reports'))
const PharmacistNotifications = lazyWithRetry(() => import('./pages/Pharmacist/Notifications'))

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        color: '#64748b',
        fontSize: '14px',
        fontWeight: 500,
      }}
    >
      Loading...
    </div>
  )
}

function AdminPermissionRoute({ module, children }) {
  const permissions = readAdminPermissions()
  return hasPermission(permissions, module, 'view') ? children : <Navigate to="/admin/dashboard" replace />
}

function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <FormValidationGuard />
        <BrowserRouter>
          <Suspense fallback={<div role="status" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#475569', background: '#f8fafc', fontWeight: 600 }}>Loading page...</div>}>
          <Routes>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
            <Route path="/" element={<PmsLanding />} />
            <Route path="/plan-inquiry" element={<PlanInquiry />} />
            <Route path="/request-demo" element={<DemoRequest />} />
            <Route path="/accept-invitation" element={<AcceptInvitation />} />
            <Route path="/invitation/accept" element={<Navigate to="/accept-invitation" replace />} />
            <Route path="/subscribe" element={<Navigate to="/plan-inquiry" replace />} />
            <Route path="/contact" element={<Navigate to="/plan-inquiry" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/super-admin" element={<Navigate to="/super-admin/dashboard" replace />} />
            <Route path="/superadmin" element={<Navigate to="/super-admin/dashboard" replace />} />
            <Route path="/superadmin/dashboard" element={<SuperAdminDashboard />} />
            <Route path="/super-admin/dashboard" element={<SuperAdminDashboard />} />
            <Route path="/super-admin/admins" element={<Admins />} />
            <Route path="/super-admin/clinics/add" element={<Navigate to="/super-admin/dashboard" replace />} />
            <Route path="/super-admin/clinics" element={<Navigate to="/super-admin/dashboard" replace />} />
            <Route path="/super-admin/branches" element={<Navigate to="/super-admin/dashboard" replace />} />
            <Route path="/super-admin/users-permissions" element={<UsersPermissions />} />
            <Route path="/super-admin/roles" element={<UsersPermissions />} />
            <Route path="/superadmin/roles" element={<UsersPermissions />} />
            <Route path="/super-admin/subscription-plans" element={<SubscriptionPlans />} />
            <Route path="/super-admin/plans" element={<Navigate to="/super-admin/subscription-plans" replace />} />
            <Route path="/superadmin/plans" element={<Navigate to="/super-admin/subscription-plans" replace />} />
            <Route path="/super-admin/medicines" element={<Medicines />} />
            <Route path="/super-admin/system-settings" element={<SystemSettings />} />
            <Route path="/superadmin/settings" element={<SystemSettings />} />
            <Route path="/super-admin/reports" element={<Reports />} />
            <Route path="/super-admin/audit-logs" element={<ActivityLogs />} />
            <Route path="/super-admin/activity-logs" element={<Navigate to="/super-admin/audit-logs" replace />} />
            <Route path="/super-admin/notifications" element={<Notifications />} />
            <Route path="/profile" element={<SuperAdminProfile initialTab="profile" />} />
            <Route path="/change-password" element={<SuperAdminProfile initialTab="password" />} />
            <Route path="/super-admin/profile" element={<SuperAdminProfile initialTab="profile" />} />
            <Route path="/super-admin/change-password" element={<SuperAdminProfile initialTab="password" />} />
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="/admin/notifications" element={<AdminPermissionRoute module="Notifications"><AdminNotifications /></AdminPermissionRoute>} />
            <Route path="/admin/users" element={<AdminPermissionRoute module="Users"><AdminUsers /></AdminPermissionRoute>} />
            <Route path="/admin/users/add" element={<AdminPermissionRoute module="Users"><AdminUsers initialAdd={true} /></AdminPermissionRoute>} />
            <Route path="/admin/roles-permissions" element={<AdminPermissionRoute module="Roles & Permissions"><AdminRolesPermissions /></AdminPermissionRoute>} />
            <Route path="/admin/roles" element={<AdminPermissionRoute module="Roles & Permissions"><AdminRolesPermissions /></AdminPermissionRoute>} />
            <Route path="/admin/medicines" element={<AdminPermissionRoute module="Medicines"><AdminMedicines /></AdminPermissionRoute>} />
            <Route path="/admin/pharmacies" element={<AdminPermissionRoute module="Pharmacies"><AdminPharmacies /></AdminPermissionRoute>} />
            <Route path="/admin/branches" element={<AdminPermissionRoute module="Branches"><AdminBranches /></AdminPermissionRoute>} />
            <Route path="/admin/stock" element={<AdminPermissionRoute module="Stock"><AdminStock /></AdminPermissionRoute>} />
            <Route path="/inventory" element={<AdminStock initialView="inventory" />} />
            <Route path="/low-stock" element={<AdminStock initialView="low" />} />
            <Route path="/near-expiry" element={<AdminStock initialView="near" />} />
            <Route path="/out-of-stock" element={<AdminStock initialView="out" />} />
            <Route path="/stock-summary" element={<AdminStock initialView="summary" />} />
            <Route path="/transactions" element={<AdminStock initialView="transactions" />} />
            <Route path="/valuation" element={<AdminStock initialView="valuation" />} />
            <Route path="/expired" element={<AdminStock initialView="expired" />} />
            <Route path="/admin/suppliers" element={<AdminPermissionRoute module="Suppliers"><AdminSuppliers /></AdminPermissionRoute>} />
            <Route path="/admin/purchase-orders" element={<AdminPermissionRoute module="Purchase Orders"><AdminPurchaseOrders /></AdminPermissionRoute>} />
            <Route path="/admin/stock-transfers" element={<AdminPermissionRoute module="Stock Transfers"><AdminStockTransfers /></AdminPermissionRoute>} />
            <Route path="/admin/prescriptions" element={<AdminPermissionRoute module="Prescriptions"><AdminPrescriptions /></AdminPermissionRoute>} />
            <Route path="/admin/dispensing" element={<AdminPermissionRoute module="Dispensing"><AdminDispensing /></AdminPermissionRoute>} />
            <Route path="/admin/expiry-alerts" element={<AdminPermissionRoute module="Expiry Alerts"><AdminExpiryAlerts /></AdminPermissionRoute>} />
            <Route path="/admin/reports" element={<AdminPermissionRoute module="Reports"><AdminReports /></AdminPermissionRoute>} />
            <Route path="/admin/settings" element={<AdminPermissionRoute module="Settings"><AdminSettings /></AdminPermissionRoute>} />
            <Route path="/admin/profile" element={<SuperAdminProfile initialTab="profile" roleType="pharmacy-admin" />} />
            <Route path="/admin/change-password" element={<SuperAdminProfile initialTab="password" roleType="pharmacy-admin" />} />
            <Route path="/pharmacist/dashboard" element={<PharmacistDashboard />} />
            <Route path="/pharmacist/notifications" element={<PharmacistNotifications />} />
            <Route path="/pharmacist/prescriptions" element={<Navigate to="/pharmacist/dispensing" replace />} />
            <Route path="/pharmacist/pending" element={<Navigate to="/pharmacist/dispensing" replace />} />
            <Route path="/pharmacist/dispensing" element={<PharmacistDispensing />} />
            <Route path="/pharmacist/dispensing/history" element={<DispensingHistory />} />
            <Route path="/pharmacist/medicines" element={<PharmacistMedicines />} />
            <Route path="/pharmacist/bills" element={<PharmacistBills />} />
            <Route path="/pharmacist/payments" element={<Navigate to="/pharmacist/bills" replace />} />
            <Route path="/pharmacist/returns" element={<PharmacistReturns />} />
            <Route path="/pharmacist/reports" element={<PharmacistReports />} />
            <Route path="/pharmacist/profile" element={<SuperAdminProfile initialTab="profile" roleType="pharmacist" />} />
            <Route path="/pharmacist/change-password" element={<SuperAdminProfile initialTab="password" roleType="pharmacist" />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/verify-otp" element={<VerifyOTP />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </ErrorBoundary>
  )
}

export default App
