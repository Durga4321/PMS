import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ForgotPassword from './pages/ForgotPassword'
import Login from './pages/Login'
import PmsLanding from './pages/PmsLanding'
import PlanInquiry from './pages/PlanInquiry'
import AcceptInvitation from './pages/AcceptInvitation'
import ResetPassword from './pages/ResetPassword'
import VerifyOTP from './pages/VerifyOTP'
import SuperAdminDashboard from './pages/Super Admin/SuperAdminDashboard'
import UsersPermissions from './pages/Super Admin/UsersPermissions'
import Medicines from './pages/Super Admin/Medicines'
import SystemSettings from './pages/Super Admin/SystemSettings'
import Reports from './pages/Super Admin/Reports'
import ActivityLogs from './pages/Super Admin/Audit Logs'
import Notifications from './pages/Super Admin/Notifications'
import SubscriptionPlans from './pages/Super Admin/SubscriptionPlans'
import Admins from './pages/Super Admin/Admins'
import SuperAdminProfile from './pages/Super Admin/SuperAdminProfile'
import AdminDashboard from './pages/Admin/AdminDashboard'
import AdminUsers from './pages/Admin/Users'
import AdminRolesPermissions from './pages/Admin/RolesPermissions'
import AdminMedicines from './pages/Admin/Medicines'
import AdminPharmacies from './pages/Admin/Pharmacies'
import AdminBranches from './pages/Admin/Branches'
import AdminStock from './pages/Admin/Stock'
import AdminPrescriptions from './pages/Admin/Prescriptions'
import AdminDispensing from './pages/Admin/Dispensing'
import AdminExpiryAlerts from './pages/Admin/ExpiryAlerts'
import AdminReports from './pages/Admin/Reports'
import AdminSettings from './pages/Admin/Settings'
import AdminSuppliers from './pages/Admin/Suppliers'
import AdminPurchaseOrders from './pages/Admin/PurchaseOrders'
import AdminStockTransfers from './pages/Admin/StockTransfers'
import AdminNotifications from './pages/Admin/Notifications'
import PharmacistDashboard from './pages/Pharmacist/Dashboard'
import PharmacistPrescriptions from './pages/Pharmacist/Prescriptions'
import PharmacistPending from './pages/Pharmacist/Pending'
import PharmacistDispensing, { DispensingHistory } from './pages/Pharmacist/Dispensing'
import PharmacistMedicines from './pages/Pharmacist/Medicines'
import PharmacistBills from './pages/Pharmacist/Bills'
import PharmacistPayments from './pages/Pharmacist/Payments'
import PharmacistReturns from './pages/Pharmacist/Returns'
import PharmacistReports from './pages/Pharmacist/Reports'
import PharmacistNotifications from './pages/Pharmacist/Notifications'
import ToastProvider from './components/ToastProvider'
import FormValidationGuard from './components/FormValidationGuard'
import ErrorBoundary from './components/ErrorBoundary'
import { hasPermission, readAdminPermissions } from './config/permissions'
import './App.css'
import './components/RoleScreenStyles.css'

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
          <Routes>
            <Route path="/" element={<PmsLanding />} />
            <Route path="/plan-inquiry" element={<PlanInquiry />} />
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
        </BrowserRouter>
      </ToastProvider>
    </ErrorBoundary>
  )
}

export default App
