import { useEffect, useState } from 'react'
import { hasPharmacistPermission, readPharmacistPermissions } from '../../config/permissions.js'

export const PHARMACIST_SETTINGS_UPDATED_EVENT = 'pms:pharmacist-settings-updated'

export const LANDING_PAGE_OPTIONS = [
  { path: '/pharmacist/dashboard', label: 'Dashboard Overview', module: 'Dashboard' },
  { path: '/pharmacist/dispensing', label: 'Dispensing & New Prescription', module: 'Dispensing' },
  { path: '/pharmacist/medicines', label: 'Medicines & Inventory', module: 'Medicines' },
  { path: '/pharmacist/bills', label: 'Bills & Payments', module: 'Bills' },
  { path: '/pharmacist/returns', label: 'Returns Management', module: 'Returns' },
  { path: '/pharmacist/reports', label: 'Reports', module: 'Reports' },
  { path: '/pharmacist/notifications', label: 'Notifications Center', module: 'Notifications' },
]

export const ITEMS_PER_PAGE_OPTIONS = [8, 10, 20, 25, 50]

export const NOTIFICATION_PREFERENCE_FIELDS = [
  {
    key: 'newPrescriptions',
    label: 'New Prescription Notifications',
    description: 'Show alerts when new prescriptions arrive for dispensing.',
  },
  {
    key: 'pendingPrescriptions',
    label: 'Pending Prescription Alerts',
    description: 'Highlight awaiting or incomplete dispensing queue items.',
  },
  {
    key: 'medicineStockAlerts',
    label: 'Medicine Stock Alerts',
    description: 'Display branch inventory status updates on your workspace.',
  },
  {
    key: 'lowStock',
    label: 'Low Stock Notifications',
    description: 'Emphasize medicines falling below branch reorder threshold.',
  },
  {
    key: 'expiryAlerts',
    label: 'Expiry Notifications',
    description: 'Surface near-expiry and expired batch warnings.',
  },
  {
    key: 'paymentNotifications',
    label: 'Payment Notifications',
    description: 'Show billing confirmations, pending dues, and UPI updates.',
  },
  {
    key: 'returnNotifications',
    label: 'Return Notifications',
    description: 'Track customer return approvals and restocking updates.',
  },
  {
    key: 'generalSystem',
    label: 'General System Notifications',
    description: 'Receive general branch announcements and operational notices.',
  },
]

export const DEFAULT_PHARMACIST_SETTINGS = {
  notifications: {
    newPrescriptions: true,
    pendingPrescriptions: true,
    medicineStockAlerts: true,
    lowStock: true,
    expiryAlerts: true,
    paymentNotifications: true,
    returnNotifications: true,
    generalSystem: true,
  },
  dashboard: {
    defaultLandingPage: '/pharmacist/dashboard',
    tableDensity: 'comfortable',
    itemsPerPage: 10,
    showGreetingBanner: true,
    showLiveSyncIndicator: true,
    highlightLowStockAlerts: true,
  },
}

function readJsonStorage(key) {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function getStoredAppName() {
  if (typeof window === 'undefined') return 'PMS'
  try {
    const direct = window.localStorage.getItem('pms_app_name') || window.sessionStorage.getItem('pms_app_name')
    if (direct && direct.trim()) return direct.trim()
    const raw = window.localStorage.getItem('pms_system_settings') || window.sessionStorage.getItem('pms_system_settings')
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.appName && String(parsed.appName).trim()) return String(parsed.appName).trim()
    }
  } catch {
    /* ignore malformed stored app name */
  }
  return 'PMS'
}

export function readPharmacistProfileSnapshot() {
  const user = readJsonStorage('pharmacistUser') || {}
  const assignment = readJsonStorage('pharmacistAssignment') || {}

  const name =
    String(
      user.name ||
        user.fullName ||
        user.pharmacistName ||
        assignment.pharmacistName ||
        ''
    ).trim() || 'Pharmacist'

  const email =
    String(
      user.email ||
        user.emailAddress ||
        assignment.email ||
        assignment.emailAddress ||
        ''
    ).trim() || 'Not provided'

  const phone =
    String(
      user.phoneNumber ||
        user.phone ||
        user.mobileNumber ||
        user.mobile ||
        assignment.phoneNumber ||
        assignment.phone ||
        ''
    ).trim() || 'Not provided'

  const pharmacyName =
    String(
      assignment.pharmacyName ||
        assignment.pharmacy?.name ||
        user.pharmacyName ||
        ''
    ).trim() || 'Assigned Pharmacy'

  const branchName =
    String(
      assignment.branchName ||
        assignment.branch?.name ||
        assignment.branchLocation ||
        user.branchName ||
        ''
    ).trim() || 'Assigned Branch'

  return {
    name,
    email,
    phone,
    role: 'Pharmacist',
    pharmacyName,
    branchName,
    appName: getStoredAppName(),
  }
}

export function getPharmacistSettingsStorageKey() {
  const user = readJsonStorage('pharmacistUser') || {}
  const assignment = readJsonStorage('pharmacistAssignment') || {}
  const actor = String(
    user.id || user.userId || user.pharmacistId || user.email || assignment.pharmacistId || 'default'
  )
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._@-]/g, '_')
  const pharmacyId = String(assignment.pharmacyId || user.pharmacyId || 'all').trim() || 'all'
  const branchId = String(assignment.branchId || user.branchId || 'all').trim() || 'all'
  return `pms_pharmacist_settings_${actor}_${pharmacyId}_${branchId}`
}

export function normalizePharmacistSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const rawNotif = source.notifications && typeof source.notifications === 'object' ? source.notifications : {}
  const rawDash = source.dashboard && typeof source.dashboard === 'object' ? source.dashboard : {}

  const validPaths = new Set(LANDING_PAGE_OPTIONS.map((opt) => opt.path))
  const defaultLandingPage = validPaths.has(rawDash.defaultLandingPage)
    ? rawDash.defaultLandingPage
    : DEFAULT_PHARMACIST_SETTINGS.dashboard.defaultLandingPage

  const tableDensity = rawDash.tableDensity === 'compact' ? 'compact' : 'comfortable'
  const parsedPageSize = Number(rawDash.itemsPerPage)
  const itemsPerPage = ITEMS_PER_PAGE_OPTIONS.includes(parsedPageSize)
    ? parsedPageSize
    : DEFAULT_PHARMACIST_SETTINGS.dashboard.itemsPerPage

  const notifications = {}
  for (const field of NOTIFICATION_PREFERENCE_FIELDS) {
    notifications[field.key] =
      typeof rawNotif[field.key] === 'boolean'
        ? rawNotif[field.key]
        : DEFAULT_PHARMACIST_SETTINGS.notifications[field.key]
  }

  return {
    notifications,
    dashboard: {
      defaultLandingPage,
      tableDensity,
      itemsPerPage,
      showGreetingBanner:
        typeof rawDash.showGreetingBanner === 'boolean'
          ? rawDash.showGreetingBanner
          : DEFAULT_PHARMACIST_SETTINGS.dashboard.showGreetingBanner,
      showLiveSyncIndicator:
        typeof rawDash.showLiveSyncIndicator === 'boolean'
          ? rawDash.showLiveSyncIndicator
          : DEFAULT_PHARMACIST_SETTINGS.dashboard.showLiveSyncIndicator,
      highlightLowStockAlerts:
        typeof rawDash.highlightLowStockAlerts === 'boolean'
          ? rawDash.highlightLowStockAlerts
          : DEFAULT_PHARMACIST_SETTINGS.dashboard.highlightLowStockAlerts,
    },
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : '',
  }
}

export function loadPharmacistSettings() {
  if (typeof window === 'undefined') return normalizePharmacistSettings(DEFAULT_PHARMACIST_SETTINGS)
  try {
    const key = getPharmacistSettingsStorageKey()
    const raw = window.localStorage.getItem(key)
    if (!raw) return normalizePharmacistSettings(DEFAULT_PHARMACIST_SETTINGS)
    return normalizePharmacistSettings(JSON.parse(raw))
  } catch {
    return normalizePharmacistSettings(DEFAULT_PHARMACIST_SETTINGS)
  }
}

export function savePharmacistSettings(nextSettings) {
  if (typeof window === 'undefined') return normalizePharmacistSettings(nextSettings)
  const normalized = normalizePharmacistSettings({
    ...nextSettings,
    updatedAt: new Date().toISOString(),
  })
  const key = getPharmacistSettingsStorageKey()
  window.localStorage.setItem(key, JSON.stringify(normalized))
  window.dispatchEvent(new CustomEvent(PHARMACIST_SETTINGS_UPDATED_EVENT, { detail: normalized }))
  return normalized
}

export function resetPharmacistSettings() {
  return savePharmacistSettings(DEFAULT_PHARMACIST_SETTINGS)
}

export function getPermittedLandingOptions(permissions = readPharmacistPermissions()) {
  return LANDING_PAGE_OPTIONS.filter(
    (opt) => opt.module === 'Dashboard' || opt.module === 'Notifications' || hasPharmacistPermission(permissions, opt.module, 'view')
  )
}

export function getPharmacistDefaultLandingPage(permissions = readPharmacistPermissions()) {
  const settings = loadPharmacistSettings()
  const target = settings.dashboard.defaultLandingPage
  const permitted = getPermittedLandingOptions(permissions)
  return permitted.some((opt) => opt.path === target) ? target : '/pharmacist/dashboard'
}

export function usePharmacistSettings() {
  const [settings, setSettings] = useState(loadPharmacistSettings)

  useEffect(() => {
    const sync = () => setSettings(loadPharmacistSettings())
    window.addEventListener(PHARMACIST_SETTINGS_UPDATED_EVENT, sync)
    window.addEventListener('storage', sync)
    window.addEventListener('pms:tenant-updated', sync)
    return () => {
      window.removeEventListener(PHARMACIST_SETTINGS_UPDATED_EVENT, sync)
      window.removeEventListener('storage', sync)
      window.removeEventListener('pms:tenant-updated', sync)
    }
  }, [])

  return settings
}

export function evaluatePasswordStrength(password = '') {
  const value = String(password || '')
  const checks = {
    minLength: value.length >= 8,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    special: /[^A-Za-z0-9]/.test(value),
  }
  const score = Object.values(checks).filter(Boolean).length
  const label = !value
    ? 'Not entered'
    : score <= 2
      ? 'Weak'
      : score === 3
        ? 'Fair'
        : score === 4
          ? 'Good'
          : 'Strong'

  const tone = !value
    ? 'none'
    : score <= 2
      ? 'weak'
      : score === 3
        ? 'fair'
        : score === 4
          ? 'good'
          : 'strong'

  return { checks, score, label, tone }
}
