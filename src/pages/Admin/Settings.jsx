import { useEffect, useState } from 'react'
import { useToast } from '../../components/ToastProvider'
import { LANGUAGES, setLanguage, useLanguage } from '../../i18n/language'
import AdminLayout from './AdminLayout'
import {
  API_ASSET_BASE_URL,
  getPharmacySettings,
  updatePharmacySettings,
  getPharmacyPaymentSettings,
  updatePharmacyPaymentSettings,
  getPharmacyBankDetails,
  updatePharmacyBankDetails,
  listBranchPaymentSettings,
  getBranchPaymentSettings,
  updateBranchPaymentSettings,
  getBranchBankDetails,
  updateBranchBankDetails,
  getBranchPaymentSettingsStatus,
  verifyBranchPaymentSettings,
  getPaymentGatewayAttemptStatus,
  reconcilePaymentGatewayAttempt,
  listPendingGatewayAttempts,
  listPaymentTransactions,
  scopedKey
} from '../../config/api'
import './Settings.css'

const SETTINGS_TABS = [
  'Pharmacy Information',
  'Business Settings',
  'Inventory Settings',
  'Sales & Purchase',
  'Payment Gateway & Bank',
  'Notifications',
  'Language'
]

const digitsOnly = (value, limit = 10) => String(value || '').replace(/\D/g, '').slice(0, limit)

function readStoredValue(key) {
  if (typeof window === 'undefined') return null
  const value = sessionStorage.getItem(key) || localStorage.getItem(key)
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim() !== '')
}

function normalizeBackendSettings(response = {}) {
  const source = response?.settings || response?.Settings || response?.data?.settings || response?.data?.Settings || response?.data || response
  const activeFlag = source?.isActive ?? source?.IsActive
  const rawStatus = firstValue(source?.pharmacyStatus, source?.PharmacyStatus, source?.status, source?.Status)
  const resolvedStatus = typeof activeFlag === 'boolean'
    ? (activeFlag ? 'Active' : 'Inactive')
    : (rawStatus ? (String(rawStatus).toLowerCase() === 'active' ? 'Active' : 'Inactive') : undefined)

  return {
    raw: source,
    mapped: {
      pharmacyName: firstValue(source?.pharmacyName, source?.PharmacyName, source?.name, source?.Name),
      branchName: firstValue(source?.branchLocation, source?.BranchLocation, source?.branchName, source?.BranchName, source?.location, source?.Location),
      address: firstValue(source?.address, source?.Address),
      phone: firstValue(source?.phoneNumber, source?.PhoneNumber, source?.phone, source?.Phone, source?.mobileNumber, source?.MobileNumber),
      email: firstValue(source?.emailAddress, source?.EmailAddress, source?.email, source?.Email),
      licenseNumber: firstValue(source?.licenseNumber, source?.LicenseNumber),
      gstNumber: firstValue(source?.gstNumber, source?.GstNumber, source?.GSTNumber),
      status: resolvedStatus,
      currency: firstValue(source?.currency, source?.Currency),
      taxRate: firstValue(source?.taxRate, source?.TaxRate, source?.taxGSTRate, source?.TaxGSTRate),
      invoicePrefix: firstValue(source?.invoicePrefix, source?.InvoicePrefix),
      paymentTerms: firstValue(source?.paymentTerms, source?.PaymentTerms),
      businessHours: firstValue(source?.businessHours, source?.BusinessHours),
      lowStockThreshold: firstValue(source?.lowStockThreshold, source?.LowStockThreshold),
      expiryAlertDays: firstValue(source?.expiryAlertDays, source?.ExpiryAlertDays, source?.expiryAlertHorizonDays, source?.ExpiryAlertHorizonDays),
      stockManagement: source?.stockManagement ?? source?.StockManagement ?? source?.stockManagementEnabled ?? source?.StockManagementEnabled,
      batchTracking: source?.batchTracking ?? source?.BatchTracking ?? source?.batchExpiryTrackingEnabled ?? source?.BatchExpiryTrackingEnabled,
      maxDiscount: firstValue(source?.maxDiscount, source?.MaxDiscount, source?.maximumAllowedDiscount, source?.MaximumAllowedDiscount),
      invoiceSettings: firstValue(source?.invoiceSettings, source?.InvoiceSettings, source?.salesInvoiceDetails, source?.SalesInvoiceDetails),
      autoReorder: source?.autoReorder ?? source?.AutoReorder ?? source?.automaticReorderingEnabled ?? source?.AutomaticReorderingEnabled,
      returnWindowDays: firstValue(source?.returnWindowDays, source?.ReturnWindowDays),
      notifyLowStock: source?.notifyLowStock ?? source?.NotifyLowStock ?? source?.lowStockNotificationsEnabled ?? source?.LowStockNotificationsEnabled,
      notifyExpiry: source?.notifyExpiry ?? source?.NotifyExpiry ?? source?.expiryWarningAlertsEnabled ?? source?.ExpiryWarningAlertsEnabled,
      notifyOrders: source?.notifyOrders ?? source?.NotifyOrders ?? source?.orderTransferWarningsEnabled ?? source?.OrderTransferWarningsEnabled,
    },
  }
}

function getInitialSettings() {
  const assignment = readStoredValue('pharmacyAdminAssignment') || {}
  const user = readStoredValue('pharmacyAdminUser') || {}
  const scopedSettingsKey = typeof scopedKey === 'function' ? scopedKey('pharmacySettings') : null
  const savedScoped = scopedSettingsKey ? readStoredValue(scopedSettingsKey) : null
  const savedGlobal = readStoredValue('pharmacySettings') || null
  const saved = (savedScoped && typeof savedScoped === 'object') ? savedScoped : ((savedGlobal && typeof savedGlobal === 'object') ? savedGlobal : {})

  const defaultPharmacyName = assignment?.pharmacyName || assignment?.pharmacy?.name || user?.pharmacyName || 'Pharmacy Console'
  const defaultBranchName = assignment?.branchLocation || assignment?.branchName || assignment?.branch?.name || `${defaultPharmacyName} - Main Branch`
  const defaultPhone = user?.phone || user?.mobileNumber || assignment?.phone || assignment?.phoneNumber || ''
  const defaultEmail = user?.email || assignment?.email || assignment?.emailAddress || ''
  const defaultAddress = assignment?.address || assignment?.location || ''
  const defaultStatus = assignment?.status || assignment?.accountStatus || (assignment?.isActive === false ? 'Inactive' : 'Active')

  return {
    pharmacyName: saved.pharmacyName || defaultPharmacyName,
    branchName: saved.branchName || saved.branchLocation || defaultBranchName,
    address: saved.address || defaultAddress,
    phone: saved.phone || saved.phoneNumber || defaultPhone,
    email: saved.email || saved.emailAddress || defaultEmail,
    licenseNumber: saved.licenseNumber || '',
    gstNumber: saved.gstNumber || '',
    status: saved.status || saved.pharmacyStatus || defaultStatus,
    currency: saved.currency || 'INR',
    taxRate: String(saved.taxRate ?? saved.taxGSTRate ?? '18'),
    invoicePrefix: saved.invoicePrefix || 'PHAR-',
    paymentTerms: saved.paymentTerms || 'Due on Receipt',
    businessHours: saved.businessHours || '9:00 AM - 10:00 PM',
    lowStockThreshold: String(saved.lowStockThreshold ?? '10'),
    expiryAlertDays: String(saved.expiryAlertDays ?? saved.expiryAlertHorizonDays ?? '90'),
    stockManagement: saved.stockManagement ?? saved.stockManagementEnabled ?? true,
    batchTracking: saved.batchTracking ?? saved.batchExpiryTrackingEnabled ?? true,
    maxDiscount: String(saved.maxDiscount ?? saved.maximumAllowedDiscount ?? '10'),
    invoiceSettings: saved.invoiceSettings ?? saved.salesInvoiceDetails ?? 'Show Tax Details',
    autoReorder: saved.autoReorder ?? saved.automaticReorderingEnabled ?? false,
    returnWindowDays: String(saved.returnWindowDays ?? '7'),
    notifyLowStock: saved.notifyLowStock ?? saved.lowStockNotificationsEnabled ?? true,
    notifyExpiry: saved.notifyExpiry ?? saved.expiryWarningAlertsEnabled ?? true,
    notifyOrders: saved.notifyOrders ?? saved.orderTransferWarningsEnabled ?? true,

    // Cashfree Payment Gateway Credentials
    merchantName: saved.merchantName || defaultPharmacyName,
    cashfreeAppId: saved.cashfreeAppId || saved.appId || '',
    cashfreeSecretKey: '',
    cashfreeMode: saved.environment === 'Live' || saved.cashfreeMode === 'PROD' || saved.cashfreeMode === 'Live' ? 'Live' : 'Test',
    cashfreeWebhookSecret: '',

    // Bank Account Details
    bankAccountHolder: saved.accountHolder || saved.bankAccountHolder || '',
    bankName: saved.bankName || '',
    bankAccountNumber: '',
    bankIfsc: saved.ifsc || saved.bankIfsc || '',
    bankBranch: saved.branchCity || saved.bankBranch || '',
    merchantUpiVpa: saved.upiVpa || saved.merchantUpiVpa || '',

    // Accepted Payment Methods
    enableCashfreeUpi: saved.upi ?? saved.enableCashfreeUpi ?? true,
    enableCashfreeCreditCard: saved.creditCard ?? saved.enableCashfreeCreditCard ?? true,
    enableCashfreeDebitCard: saved.debitCard ?? saved.enableCashfreeDebitCard ?? true,
    enableCashCounter: saved.cash ?? saved.enableCashCounter ?? true,
    enableBankTransfer: saved.bankTransfer ?? saved.enableBankTransfer ?? true,
    allowPartialPayments: saved.allowPartialPayments ?? true,
    ...saved,
  }
}

function combineWebhookUrl(webhookPath = '') {
  const path = String(webhookPath || '').trim()
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  const base = String(API_ASSET_BASE_URL || '').replace(/\/+$/, '')
  if (!base) return path
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export default function Settings() {
  const { showToast } = useToast()
  const language = useLanguage()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState(0)
  const [showSecretKey, setShowSecretKey] = useState(false)
  const [verifyingGateway, setVerifyingGateway] = useState(false)
  const [paymentBranches, setPaymentBranches] = useState([])
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [branchStatusInfo, setBranchStatusInfo] = useState(null)
  const [maskedAccountNumber, setMaskedAccountNumber] = useState('')
  const [hasSavedCashfreeSecret, setHasSavedCashfreeSecret] = useState(false)
  const [hasSavedWebhookSecret, setHasSavedWebhookSecret] = useState(false)
  const [paymentSaveStatus, setPaymentSaveStatus] = useState(null)
  const [pendingAttemptId, setPendingAttemptId] = useState('')
  const [resolvingAttempt, setResolvingAttempt] = useState(false)
  const [pendingGatewayAttempts, setPendingGatewayAttempts] = useState([])
  const [loadingPendingAttempts, setLoadingPendingAttempts] = useState(false)
  const [pendingAttemptsLoadError, setPendingAttemptsLoadError] = useState('')

  const [settings, setSettings] = useState(getInitialSettings)

  function unwrapPaymentGatewayResponse(res) {
    const root = res?.data?.paymentSettings || res?.data?.settings || res?.data || res?.paymentSettings || res?.settings || res
    return root && typeof root === 'object' ? root : {}
  }

  function unwrapBankDetailsResponse(res) {
    const root = res?.data?.bankDetails || res?.bankDetails || res?.data || res
    return root && typeof root === 'object' ? root : {}
  }

  function maskAccountDigits(raw) {
    const clean = String(raw || '').replace(/\s+/g, '')
    if (!clean) return ''
    if (clean.includes('*') || clean.includes('X') || clean.includes('x')) return clean
    if (clean.length <= 4) return clean
    return `${'•'.repeat(clean.length - 4)}${clean.slice(-4)}`
  }

  function buildPaymentGatewayPayload() {
    const merchantName = String(settings.merchantName || settings.pharmacyName || '').trim()
    if (!merchantName) throw new Error('Merchant Name is required.')
    const environment = settings.cashfreeMode === 'Live' || settings.cashfreeMode === 'PROD' ? 'Live' : 'Test'
    const creditCard = Boolean(settings.enableCashfreeCreditCard)
    const debitCard = Boolean(settings.enableCashfreeDebitCard)
    const payload = {
      merchantName,
      environment,
      cashfreeAppId: String(settings.cashfreeAppId || '').trim() || null,
      upi: Boolean(settings.enableCashfreeUpi),
      creditCard,
      debitCard,
      card: creditCard || debitCard,
      cash: Boolean(settings.enableCashCounter),
      bankTransfer: Boolean(settings.enableBankTransfer),
      allowPartialPayments: Boolean(settings.allowPartialPayments),
    }
    const secretVal = String(settings.cashfreeSecretKey || '').trim()
    if (secretVal) {
      payload.cashfreeSecretKey = secretVal
    }
    const webhookSecretVal = String(settings.cashfreeWebhookSecret || '').trim()
    if (webhookSecretVal) {
      payload.cashfreeWebhookSecret = webhookSecretVal
    }
    return payload
  }

  function buildBankDetailsPayload(options = {}) {
    const { requireIfPresent = false } = options
    const accountHolder = String(settings.bankAccountHolder || '').trim()
    const bankName = String(settings.bankName || '').trim()
    const accountNumber = String(settings.bankAccountNumber || '').replace(/\s+/g, '').trim()
    const ifsc = String(settings.bankIfsc || '').replace(/\s+/g, '').trim().toUpperCase()
    const branchCity = String(settings.bankBranch || '').trim()
    const upiVpa = String(settings.merchantUpiVpa || '').trim()
    const hasAnyBankField = Boolean(accountHolder || bankName || accountNumber || ifsc || branchCity || upiVpa)

    if (requireIfPresent && hasAnyBankField) {
      if (!accountHolder) throw new Error('Account Holder Name is required to save bank details.')
      if (!bankName) throw new Error('Bank Name is required to save bank details.')
      if (!ifsc) throw new Error('IFSC Code is required to save bank details.')
      if (!accountNumber && !maskedAccountNumber) {
        throw new Error('Bank Account Number is required when configuring bank details for the first time.')
      }
    }

    return {
      hasAnyBankField,
      rawAccountNumber: accountNumber,
      payload: {
        accountHolder: accountHolder || null,
        bankName: bankName || null,
        ifsc: ifsc || null,
        branchCity: branchCity || null,
        upiVpa: upiVpa || null,
        ...(accountNumber ? { accountNumber } : {}),
      },
    }
  }

  async function refreshBranchPaymentStatus(branchId) {
    if (!branchId) {
      setBranchStatusInfo(null)
      return null
    }
    try {
      const res = await getBranchPaymentSettingsStatus(branchId)
      const data = res?.data || res || null
      setBranchStatusInfo(data)
      return data
    } catch {
      setBranchStatusInfo(null)
      return null
    }
  }

  async function loadPaymentAndBankFromServer(options = {}) {
    const {
      branchOverride = '',
      fallbackPaymentPayload = null,
      fallbackBankPayload = null,
      fallbackMaskedAccount = '',
    } = options
    const assignment = readStoredValue('pharmacyAdminAssignment') || {}
    const user = readStoredValue('pharmacyAdminUser') || {}

    const [pgRes, bankRes, branchesRes] = await Promise.allSettled([
      getPharmacyPaymentSettings(),
      getPharmacyBankDetails(),
      listBranchPaymentSettings(),
    ])

    let resolvedBranchId = branchOverride || selectedBranchId || String(assignment.branchId || assignment.mainBranchId || user.branchId || '').trim()
    if (branchesRes.status === 'fulfilled') {
      const list = branchesRes.value?.data?.items || branchesRes.value?.items || branchesRes.value?.data || (Array.isArray(branchesRes.value) ? branchesRes.value : [])
      const safeBranches = Array.isArray(list) ? list : []
      setPaymentBranches(safeBranches)
      if (safeBranches.length > 0 && !safeBranches.some((br) => String(br.branchId ?? br.id) === String(resolvedBranchId))) {
        resolvedBranchId = String(safeBranches[0].branchId ?? safeBranches[0].id ?? '')
      }
    }

    let pg = pgRes.status === 'fulfilled' ? unwrapPaymentGatewayResponse(pgRes.value) : {}
    let b = bankRes.status === 'fulfilled' ? unwrapBankDetailsResponse(bankRes.value) : {}

    const pgHasData = Boolean(
      firstValue(pg.merchantName, pg.MerchantName, pg.cashfreeAppId, pg.CashfreeAppId, pg.appId, pg.environment, pg.Environment)
    )
    const bankHasData = Boolean(
      firstValue(
        b.accountHolder, b.accountHolderName, b.beneficiaryName, b.bankAccountHolder,
        b.bankName, b.bank,
        b.ifsc, b.ifscCode, b.bankIfsc,
        b.maskedAccountNumber, b.accountNumberMasked, b.accountNumber,
        b.upiVpa, b.upiId
      )
    )

    // Fallback to selected branch endpoints when pharmacy endpoints return empty/unavailable
    if (resolvedBranchId && (!pgHasData || !bankHasData)) {
      const [brPgRes, brBankRes] = await Promise.allSettled([
        !pgHasData ? getBranchPaymentSettings(resolvedBranchId) : Promise.resolve(null),
        !bankHasData ? getBranchBankDetails(resolvedBranchId) : Promise.resolve(null),
      ])
      if (!pgHasData && brPgRes.status === 'fulfilled' && brPgRes.value) {
        pg = unwrapPaymentGatewayResponse(brPgRes.value)
      }
      if (!bankHasData && brBankRes.status === 'fulfilled' && brBankRes.value) {
        b = unwrapBankDetailsResponse(brBankRes.value)
      }
    }

    if (pgRes.status === 'fulfilled' || Object.keys(pg).length > 0 || fallbackPaymentPayload) {
      const envRaw = firstValue(pg.environment, pg.Environment, pg.cashfreeMode, pg.mode, fallbackPaymentPayload?.environment)
      const envVal = String(envRaw || '').toLowerCase() === 'live' || String(envRaw || '').toLowerCase() === 'prod' ? 'Live' : 'Test'
      const creditCard = pg.creditCard ?? pg.card ?? fallbackPaymentPayload?.creditCard ?? false
      const debitCard = pg.debitCard ?? pg.card ?? fallbackPaymentPayload?.debitCard ?? false
      const secretFlag = Boolean(
        pg.hasSecretKey ||
        pg.hasCashfreeSecretKey ||
        pg.cashfreeSecretConfigured ||
        pg.isSecretConfigured ||
        pg.hasCashfreeSecret ||
        pg.hasSecret ||
        pg.secretConfigured ||
        pg.secretKeyConfigured ||
        pg.credentialsConfigured ||
        pg.isConfigured ||
        pg.cashfreeConfigured ||
        pg.maskedSecretKey ||
        pg.cashfreeSecretKeyMasked ||
        pg.secretKeyMasked ||
        pg.cashfreeSecretKey ||
        fallbackPaymentPayload?.cashfreeSecretKey
      )
      const webhookSecretFlag = Boolean(
        pg.hasWebhookSecret ||
        pg.hasCashfreeWebhookSecret ||
        pg.webhookSecretConfigured ||
        pg.cashfreeWebhookSecretConfigured ||
        pg.maskedWebhookSecret ||
        pg.cashfreeWebhookSecretMasked ||
        pg.cashfreeWebhookSecret ||
        fallbackPaymentPayload?.cashfreeWebhookSecret
      )
      if (secretFlag) setHasSavedCashfreeSecret(true)
      if (webhookSecretFlag) setHasSavedWebhookSecret(true)

      setSettings((prev) => ({
        ...prev,
        merchantName: firstValue(pg.merchantName, pg.MerchantName, pg.businessName, fallbackPaymentPayload?.merchantName, prev.merchantName) || '',
        cashfreeMode: envVal,
        cashfreeAppId: firstValue(pg.cashfreeAppId, pg.CashfreeAppId, pg.appId, pg.clientId, fallbackPaymentPayload?.cashfreeAppId) ?? '',
        cashfreeSecretKey: '',
        cashfreeWebhookSecret: '',
        enableCashfreeUpi: pg.upi ?? pg.enableUpi ?? fallbackPaymentPayload?.upi ?? prev.enableCashfreeUpi,
        enableCashfreeCreditCard: Boolean(creditCard),
        enableCashfreeDebitCard: Boolean(debitCard),
        enableCashCounter: pg.cash ?? fallbackPaymentPayload?.cash ?? prev.enableCashCounter,
        enableBankTransfer: pg.bankTransfer ?? fallbackPaymentPayload?.bankTransfer ?? prev.enableBankTransfer,
        allowPartialPayments: pg.allowPartialPayments ?? fallbackPaymentPayload?.allowPartialPayments ?? prev.allowPartialPayments,
      }))
    }

    const resolvedBankHasValues = Boolean(
      firstValue(
        b.accountHolder, b.accountHolderName, b.beneficiaryName, b.bankAccountHolder,
        b.bankName, b.bank,
        b.ifsc, b.ifscCode, b.bankIfsc,
        b.maskedAccountNumber, b.accountNumberMasked, b.accountNumber,
        b.branchCity, b.branchName, b.branch,
        b.upiVpa, b.upiId
      ) || fallbackBankPayload
    )

    if (resolvedBankHasValues) {
      const masked = firstValue(
        b.maskedAccountNumber,
        b.accountNumberMasked,
        b.maskedAccount,
        b.accountNoMasked,
        b.accountNumber,
        fallbackMaskedAccount
      ) || ''
      if (masked) setMaskedAccountNumber(masked)
      setSettings((prev) => ({
        ...prev,
        bankAccountHolder: firstValue(b.accountHolder, b.accountHolderName, b.beneficiaryName, b.bankAccountHolder, fallbackBankPayload?.accountHolder) ?? prev.bankAccountHolder ?? '',
        bankName: firstValue(b.bankName, b.bank, fallbackBankPayload?.bankName) ?? prev.bankName ?? '',
        bankAccountNumber: '',
        bankIfsc: firstValue(b.ifsc, b.ifscCode, b.bankIfsc, fallbackBankPayload?.ifsc) ?? prev.bankIfsc ?? '',
        bankBranch: firstValue(b.branchCity, b.branchName, b.branch, b.city, fallbackBankPayload?.branchCity) ?? '',
        merchantUpiVpa: firstValue(b.upiVpa, b.upiId, b.vpa, fallbackBankPayload?.upiVpa) ?? '',
      }))
    }

    if (resolvedBranchId) {
      setSelectedBranchId(resolvedBranchId)
      const statusData = await refreshBranchPaymentStatus(resolvedBranchId)
      if (statusData?.cashfreeConfigured || statusData?.hasSecretKey || statusData?.isVerified) {
        setHasSavedCashfreeSecret(true)
      }
    }
  }

  async function savePaymentAndBankSettingsToServer(paymentPayload, bankInfo, targetBranchId) {
    const pharmacyPgRes = await updatePharmacyPaymentSettings(paymentPayload)
    if (paymentPayload.cashfreeSecretKey) {
      setHasSavedCashfreeSecret(true)
    }
    if (paymentPayload.cashfreeWebhookSecret) {
      setHasSavedWebhookSecret(true)
    }

    let bankSavedRes = null
    if (bankInfo.hasAnyBankField) {
      bankSavedRes = await updatePharmacyBankDetails(bankInfo.payload)
    }

    // Best-effort sync to the active branch record if branch-level overrides exist on backend
    if (targetBranchId) {
      try {
        await updateBranchPaymentSettings(targetBranchId, paymentPayload)
      } catch {
        /* ignore if backend resolves pharmacy settings globally */
      }
      if (bankInfo.hasAnyBankField) {
        try {
          await updateBranchBankDetails(targetBranchId, bankInfo.payload)
        } catch {
          /* ignore if backend resolves bank details globally */
        }
      }
    }

    const pgData = unwrapPaymentGatewayResponse(pharmacyPgRes)
    const bankData = unwrapBankDetailsResponse(bankSavedRes)
    const maskedFromPut = firstValue(
      bankData.maskedAccountNumber,
      bankData.accountNumberMasked,
      bankData.accountNumber,
      maskAccountDigits(bankInfo.rawAccountNumber)
    ) || ''

    await loadPaymentAndBankFromServer({
      branchOverride: targetBranchId,
      fallbackPaymentPayload: { ...paymentPayload, ...pgData },
      fallbackBankPayload: bankInfo.hasAnyBankField ? { ...bankInfo.payload, ...bankData } : null,
      fallbackMaskedAccount: maskedFromPut,
    })

    return { pgData, bankData, maskedFromPut }
  }

  function getGatewayAttemptStatus(response) {
    const data = response?.data?.attempt || response?.data?.paymentAttempt || response?.data || response?.attempt || response?.paymentAttempt || response || {}
    return String(data.status || data.paymentStatus || data.attemptStatus || '').trim()
  }

  function getPendingAttemptRows(response) {
    const root = response?.data || response || {}
    const rows = Array.isArray(root) ? root : root.items || root.attempts || root.results || root.data || []
    return Array.isArray(rows) ? rows : []
  }

  async function loadPendingGatewayAttempts() {
    setLoadingPendingAttempts(true)
    setPendingAttemptsLoadError('')
    try {
      const branchId = selectedBranchId || paymentBranches[0]?.branchId || paymentBranches[0]?.id
      let attempts = []
      try {
        const response = await listPendingGatewayAttempts({ ...(branchId ? { branchId } : {}), page: 1, pageSize: 50 })
        attempts = getPendingAttemptRows(response)
      } catch (listError) {
        // Older backend versions may only expose gateway attempts through the transactions ledger.
        try {
          const response = await listPaymentTransactions({ ...(branchId ? { branchId } : {}), page: 1, pageSize: 100 })
          attempts = getPendingAttemptRows(response).filter((row) => {
            const status = String(row.status || row.paymentStatus || row.attemptStatus || '').toLowerCase()
            return ['pending', 'created', 'initiated', 'processing', 'in_progress', 'requires_action', 'awaiting_payment'].includes(status) &&
              Boolean(row.id || row.attemptId || row.paymentAttemptId)
          })
        } catch {
          throw listError
        }
      }
      setPendingGatewayAttempts(attempts)
      if (attempts.length === 0) {
        setPendingAttemptsLoadError('No pending attempts were returned. If the backend still blocks saving, it must expose the pending attempt list endpoint described below.')
      }
    } catch (error) {
      setPendingGatewayAttempts([])
      setPendingAttemptsLoadError(error.message || 'The backend could not list pending gateway attempts.')
    } finally {
      setLoadingPendingAttempts(false)
    }
  }

  async function resolvePendingGatewayAttempt(selectedAttemptId = pendingAttemptId) {
    const attemptId = String(selectedAttemptId || '').trim()
    if (!attemptId) {
      showToast('Enter or select the pending payment attempt first.', 'error')
      return
    }

    setResolvingAttempt(true)
    try {
      const statusResponse = await getPaymentGatewayAttemptStatus(attemptId)
      let status = getGatewayAttemptStatus(statusResponse)
      const pendingStatuses = new Set(['pending', 'created', 'initiated', 'processing', 'in_progress', 'requires_action', 'awaiting_payment'])

      if (!status || pendingStatuses.has(status.toLowerCase())) {
        await reconcilePaymentGatewayAttempt(attemptId)
        const refreshed = await getPaymentGatewayAttemptStatus(attemptId)
        status = getGatewayAttemptStatus(refreshed)
      }

      if (!status || pendingStatuses.has(status.toLowerCase())) {
        const message = `Gateway attempt ${attemptId} is still ${status || 'pending'}. Resolve it before rotating credentials.`
        setPaymentSaveStatus({ type: 'error', message })
        showToast(message, 'error')
        return
      }

      const message = `Gateway attempt ${attemptId} is now ${status}. Save the payment settings again.`
      setPaymentSaveStatus({ type: 'success', message })
      setPendingAttemptId('')
      setPendingGatewayAttempts((rows) => rows.filter((row) => String(row.id ?? row.attemptId ?? row.paymentAttemptId) !== attemptId))
      showToast(message, 'success')
    } catch (error) {
      const message = error.message || 'Unable to reconcile this gateway attempt.'
      setPaymentSaveStatus({ type: 'error', message })
      showToast(message, 'error')
    } finally {
      setResolvingAttempt(false)
    }
  }

  async function handleVerifyGateway() {
    setVerifyingGateway(true)
    setPaymentSaveStatus(null)
    try {
      const paymentPayload = buildPaymentGatewayPayload()
      if (!paymentPayload.cashfreeAppId) {
        throw new Error('Please enter Cashfree App ID first.')
      }
      const bankInfo = buildBankDetailsPayload({ requireIfPresent: true })
      const targetBranchId = selectedBranchId || paymentBranches[0]?.branchId || paymentBranches[0]?.id
      if (!targetBranchId) {
        throw new Error('No branch found for verifying Cashfree credentials.')
      }

      // Save the form first, then verify saved credentials
      await savePaymentAndBankSettingsToServer(paymentPayload, bankInfo, targetBranchId)
      const verifyRes = await verifyBranchPaymentSettings(targetBranchId)
      const verifyData = verifyRes?.data || verifyRes || {}
      await refreshBranchPaymentStatus(targetBranchId)
      const msg = verifyData.message || verifyRes?.message || 'Merchant credentials & bank settings saved and verified successfully!'
      setPaymentSaveStatus({ type: 'success', message: msg })
      showToast(msg, 'success')
    } catch (err) {
      const msg = err.message || 'Credentials verification failed.'
      setPaymentSaveStatus({ type: 'error', message: msg })
      if (/resolve pending gateway attempts/i.test(msg)) void loadPendingGatewayAttempts()
      showToast(msg, 'error')
    } finally {
      setVerifyingGateway(false)
    }
  }

  async function loadSettings() {
    try {
      const scopedSettingsKey = typeof scopedKey === 'function' ? scopedKey('pharmacySettings') : null
      const savedScoped = scopedSettingsKey ? readStoredValue(scopedSettingsKey) : null
      const savedGlobal = readStoredValue('pharmacySettings') || null
      const savedLocal = (savedScoped && typeof savedScoped === 'object') ? savedScoped : ((savedGlobal && typeof savedGlobal === 'object') ? savedGlobal : {})

      let backendSettings = null
      try {
        const response = await getPharmacySettings()
        backendSettings = response
      } catch (apiError) {
        console.log('Backend settings API failed/unavailable, using local settings:', apiError.message)
      }

      if (backendSettings) {
        const { mapped } = normalizeBackendSettings(backendSettings)
        const nonNullMapped = Object.fromEntries(
          Object.entries(mapped).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
        )
        const nonNullSavedLocal = Object.fromEntries(
          Object.entries(savedLocal).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
        )
        setSettings((prev) => ({
          ...prev,
          ...nonNullSavedLocal,
          ...nonNullMapped,
        }))
      } else {
        const user = readStoredValue('pharmacyAdminUser') || {}
        const assignment = readStoredValue('pharmacyAdminAssignment') || {}
        const isAssigned = Boolean(assignment?.isPharmacyAssigned || user?.isPharmacyAssigned || assignment?.pharmacyId || user?.pharmacyId)
        if (!isAssigned && !savedLocal.pharmacyName && !savedLocal.address) {
          setSettings((prev) => ({
            ...prev,
            pharmacyName: '',
            branchName: '',
            address: '',
            phone: user?.phone || '',
            email: user?.email || '',
            licenseNumber: '',
            gstNumber: '',
            status: 'Active',
          }))
          return
        }
        setSettings((prev) => ({
          ...prev,
          pharmacyName: savedLocal.pharmacyName || assignment?.pharmacyName || assignment?.pharmacy?.name || prev.pharmacyName,
          branchName: savedLocal.branchName || savedLocal.branchLocation || assignment?.branchLocation || assignment?.branchName || prev.branchName,
          address: savedLocal.address || assignment?.address || prev.address,
          phone: savedLocal.phone || savedLocal.phoneNumber || user?.phone || assignment?.phone || prev.phone,
          email: savedLocal.email || savedLocal.emailAddress || user?.email || assignment?.email || prev.email,
          licenseNumber: savedLocal.licenseNumber || prev.licenseNumber,
          gstNumber: savedLocal.gstNumber || prev.gstNumber,
          status: savedLocal.status || savedLocal.pharmacyStatus || assignment?.status || prev.status,
          ...savedLocal,
        }))
      }
    } finally {
      try {
        await loadPaymentAndBankFromServer()
      } catch {
        /* ignore payment/bank initial load error */
      }
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  async function handleSave(event) {
    event.preventDefault()
    setSaving(true)

    const cleanStatus = settings.status === 'Inactive' ? 'Inactive' : 'Active'
    const isActiveBool = cleanStatus === 'Active'

    const payload = {
      ...settings,
      pharmacyName: String(settings.pharmacyName || '').trim(),
      name: String(settings.pharmacyName || '').trim(),
      branchLocation: String(settings.branchName || '').trim(),
      branchName: String(settings.branchName || '').trim(),
      phoneNumber: String(settings.phone || '').trim(),
      phone: String(settings.phone || '').trim(),
      pharmacyContactNumber: String(settings.phone || '').trim(),
      emailAddress: String(settings.email || '').trim(),
      email: String(settings.email || '').trim(),
      pharmacyEmail: String(settings.email || '').trim(),
      address: String(settings.address || '').trim(),
      pharmacyAddress: String(settings.address || '').trim(),
      licenseNumber: String(settings.licenseNumber || '').trim(),
      gstNumber: String(settings.gstNumber || '').trim(),
      status: cleanStatus,
      pharmacyStatus: cleanStatus,
      accountStatus: cleanStatus,
      isActive: isActiveBool,
      IsActive: isActiveBool,
      isCmsIntegrated: false,
      IsCmsIntegrated: false,
      currency: settings.currency || 'INR',
      taxRate: String(settings.taxRate ?? '18'),
      taxGSTRate: Number(settings.taxRate ?? 18),
      expiryAlertDays: String(settings.expiryAlertDays ?? '90'),
      expiryAlertHorizonDays: Number(settings.expiryAlertDays ?? 90),
      stockManagement: Boolean(settings.stockManagement),
      stockManagementEnabled: Boolean(settings.stockManagement),
      batchTracking: Boolean(settings.batchTracking),
      batchExpiryTrackingEnabled: Boolean(settings.batchTracking),
      maxDiscount: String(settings.maxDiscount ?? '10'),
      maximumAllowedDiscount: Number(settings.maxDiscount ?? 10),
      invoiceSettings: settings.invoiceSettings || 'Show Tax Details',
      salesInvoiceDetails: settings.invoiceSettings || 'Show Tax Details',
      autoReorder: Boolean(settings.autoReorder),
      automaticReorderingEnabled: Boolean(settings.autoReorder),
      notifyLowStock: Boolean(settings.notifyLowStock),
      lowStockNotificationsEnabled: Boolean(settings.notifyLowStock),
      notifyExpiry: Boolean(settings.notifyExpiry),
      expiryWarningAlertsEnabled: Boolean(settings.notifyExpiry),
      notifyOrders: Boolean(settings.notifyOrders),
      orderTransferWarningsEnabled: Boolean(settings.notifyOrders),

      // Payment Gateway & Bank Settings APIs (PUT /api/payment-settings/pharmacy & PUT /api/payment-settings/pharmacy/bank-details)
      merchantName: String(settings.merchantName || settings.pharmacyName || '').trim(),
      cashfreeAppId: String(settings.cashfreeAppId || '').trim(),
      cashfreeSecretKey: '',
      cashfreeWebhookSecret: '',
      cashfreeMode: settings.cashfreeMode === 'Live' || settings.cashfreeMode === 'PROD' ? 'Live' : 'Test',
      bankAccountHolder: String(settings.bankAccountHolder || '').trim(),
      bankName: String(settings.bankName || '').trim(),
      bankAccountNumber: '',
      bankIfsc: String(settings.bankIfsc || '').trim(),
      bankBranch: String(settings.bankBranch || '').trim(),
      merchantUpiVpa: String(settings.merchantUpiVpa || '').trim(),
      enableCashfreeUpi: Boolean(settings.enableCashfreeUpi),
      enableCashfreeCreditCard: Boolean(settings.enableCashfreeCreditCard),
      enableCashfreeDebitCard: Boolean(settings.enableCashfreeDebitCard),
      enableCashCounter: Boolean(settings.enableCashCounter),
      enableBankTransfer: Boolean(settings.enableBankTransfer),
      allowPartialPayments: Boolean(settings.allowPartialPayments),
    }

    let saveSucceeded = false
    let latestTab4Snapshot = null
    if (activeTab === 4) {
      setPaymentSaveStatus(null)
    }
    try {
      if (activeTab === 4) {
        const paymentPayload = buildPaymentGatewayPayload()
        const bankInfo = buildBankDetailsPayload({ requireIfPresent: true })
        const targetBranchId = selectedBranchId || paymentBranches[0]?.branchId || paymentBranches[0]?.id || ''
        const { maskedFromPut } = await savePaymentAndBankSettingsToServer(paymentPayload, bankInfo, targetBranchId)

        latestTab4Snapshot = {
          ...payload,
          merchantName: paymentPayload.merchantName,
          cashfreeMode: paymentPayload.environment,
          cashfreeAppId: paymentPayload.cashfreeAppId || '',
          enableCashfreeUpi: paymentPayload.upi,
          enableCashfreeCreditCard: paymentPayload.creditCard,
          enableCashfreeDebitCard: paymentPayload.debitCard,
          enableCashCounter: paymentPayload.cash,
          enableBankTransfer: paymentPayload.bankTransfer,
          allowPartialPayments: paymentPayload.allowPartialPayments,
          ...(bankInfo.hasAnyBankField ? {
            bankAccountHolder: bankInfo.payload.accountHolder || '',
            bankName: bankInfo.payload.bankName || '',
            bankIfsc: bankInfo.payload.ifsc || '',
            bankBranch: bankInfo.payload.branchCity || '',
            merchantUpiVpa: bankInfo.payload.upiVpa || '',
            ...(maskedFromPut ? { maskedAccountNumber: maskedFromPut } : {}),
          } : {}),
        }

        const successMsg = bankInfo.hasAnyBankField
          ? 'Merchant gateway & bank details saved to server!'
          : 'Merchant gateway settings saved to server!'
        setPaymentSaveStatus({ type: 'success', message: successMsg })
        showToast(successMsg)
      } else {
        await updatePharmacySettings(payload)
        showToast('Settings saved successfully!')
      }
      saveSucceeded = true
    } catch (error) {
      const errMsg = error.message || 'Failed to save settings.'
      if (activeTab === 4) {
        setPaymentSaveStatus({ type: 'error', message: errMsg })
        if (/resolve pending gateway attempts/i.test(errMsg)) void loadPendingGatewayAttempts()
      }
      showToast(errMsg, 'error')
      return
    } finally {
      if (!saveSucceeded) {
        setSaving(false)
      }
    }
    try {
      const storageSnapshot = latestTab4Snapshot || payload
      // 1. Dual-write to global and tenant-scoped pharmacySettings
      try {
        localStorage.setItem('pharmacySettings', JSON.stringify(storageSnapshot))
        sessionStorage.setItem('pharmacySettings', JSON.stringify(storageSnapshot))
        if (typeof scopedKey === 'function') {
          localStorage.setItem(scopedKey('pharmacySettings'), JSON.stringify(storageSnapshot))
          sessionStorage.setItem(scopedKey('pharmacySettings'), JSON.stringify(storageSnapshot))
        }
      } catch {
        /* ignore storage error */
      }

      // 2. Update pharmacyAdminAssignment
      const existingAssignment = readStoredValue('pharmacyAdminAssignment') || {}
      const updatedAssignment = {
        ...existingAssignment,
        pharmacyName: payload.pharmacyName,
        pharmacy: { ...(existingAssignment.pharmacy || {}), name: payload.pharmacyName },
        branchName: payload.branchName,
        branchLocation: payload.branchName,
        branch: { ...(existingAssignment.branch || {}), name: payload.branchName },
        phone: payload.phone,
        phoneNumber: payload.phone,
        pharmacyContactNumber: payload.phone,
        email: payload.email,
        emailAddress: payload.email,
        pharmacyEmail: payload.email,
        address: payload.address,
        pharmacyAddress: payload.address,
        currency: payload.currency,
        status: cleanStatus,
        accountStatus: cleanStatus,
        isActive: isActiveBool,
        IsActive: isActiveBool,
      }
      try {
        localStorage.setItem('pharmacyAdminAssignment', JSON.stringify(updatedAssignment))
        sessionStorage.setItem('pharmacyAdminAssignment', JSON.stringify(updatedAssignment))
      } catch {
        /* ignore storage error */
      }

      // 3. Update pharmacyAdminUser
      const existingUser = readStoredValue('pharmacyAdminUser') || {}
      const updatedUser = {
        ...existingUser,
        pharmacyName: payload.pharmacyName,
        branchName: payload.branchName,
        branchLocation: payload.branchName,
        phone: payload.phone,
        phoneNumber: payload.phone,
        email: payload.email,
        emailAddress: payload.email,
        address: payload.address,
        status: cleanStatus,
        accountStatus: cleanStatus,
        isActive: isActiveBool,
        IsActive: isActiveBool,
      }
      try {
        localStorage.setItem('pharmacyAdminUser', JSON.stringify(updatedUser))
        sessionStorage.setItem('pharmacyAdminUser', JSON.stringify(updatedUser))
      } catch {
        /* ignore storage error */
      }

      // 4. Update pms_admin_pharmacies_list across global and tenant scopes
      const syncPharmacyList = (storageKey) => {
        try {
          const raw = localStorage.getItem(storageKey)
          let list = raw ? JSON.parse(raw) : []
          if (!Array.isArray(list)) list = []
          const currentPharmId = String(existingAssignment.pharmacyId || existingUser.pharmacyId || '').trim()
          let matched = false

          list = list.map((item) => {
            const itemObj = item?.pharmacy || item || {}
            const itemId = String(itemObj.id || itemObj.pharmacyId || itemObj._id || '').trim()
            const itemName = String(itemObj.name || itemObj.pharmacyName || '').trim().toLowerCase()
            const isMatch = (currentPharmId && itemId === currentPharmId) ||
                            (itemName && itemName === payload.pharmacyName.toLowerCase()) ||
                            (!currentPharmId && list.length === 1)

            if (isMatch) {
              matched = true
              return {
                ...itemObj,
                name: payload.pharmacyName,
                pharmacyName: payload.pharmacyName,
                phone: payload.phone,
                pharmacyContactNumber: payload.phone,
                email: payload.email,
                emailAddress: payload.email,
                pharmacyEmail: payload.email,
                address: payload.address,
                pharmacyAddress: payload.address,
                status: cleanStatus,
                accountStatus: cleanStatus,
                isActive: isActiveBool,
                IsActive: isActiveBool,
              }
            }
            return item
          })

          if (!matched) {
            list.unshift({
              id: currentPharmId || '1',
              pharmacyId: currentPharmId || '1',
              name: payload.pharmacyName,
              pharmacyName: payload.pharmacyName,
              phone: payload.phone,
              pharmacyContactNumber: payload.phone,
              email: payload.email,
              pharmacyEmail: payload.email,
              address: payload.address,
              pharmacyAddress: payload.address,
              status: cleanStatus,
              accountStatus: cleanStatus,
              isActive: isActiveBool,
              IsActive: isActiveBool,
            })
          }

          localStorage.setItem(storageKey, JSON.stringify(list))
          sessionStorage.setItem(storageKey, JSON.stringify(list))
        } catch (e) {
          console.log('Error updating pharmacy list cache:', e)
        }
      }

      syncPharmacyList('pms_admin_pharmacies_list')
      if (typeof scopedKey === 'function') {
        syncPharmacyList(scopedKey('pms_admin_pharmacies_list'))
      }

      // 5. Update global currency
      try {
        localStorage.setItem('pms_currency', payload.currency || 'INR')
        sessionStorage.setItem('pms_currency', payload.currency || 'INR')
      } catch {
        /* ignore storage error */
      }

      // 6. Broadcast live events so all components, sidebars, and tables update instantly
      try {
        window.dispatchEvent(new CustomEvent('pms:pharmacy-settings-updated', { detail: payload }))
        window.dispatchEvent(new CustomEvent('pms:settings-updated', { detail: payload }))
        window.dispatchEvent(new CustomEvent('pms:appname-changed', { detail: payload.pharmacyName }))
        window.dispatchEvent(new CustomEvent('pms:pharmacies-updated', { detail: payload }))
        window.dispatchEvent(new CustomEvent('pms:branches-updated', { detail: payload }))
        window.dispatchEvent(new CustomEvent('pms:currency-changed', { detail: payload.currency }))
        window.dispatchEvent(new StorageEvent('storage', { key: 'pharmacySettings' }))
        window.dispatchEvent(new StorageEvent('storage', { key: 'pharmacyAdminAssignment' }))
        window.dispatchEvent(new StorageEvent('storage', { key: 'pms_admin_pharmacies_list' }))
      } catch {
        /* ignore event dispatch errors */
      }
    } finally {
      setSaving(false)
    }
  }

  const handleChange = (key, value) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value }
      if (key === 'pharmacyName' || key === 'branchName' || key === 'currency') {
        try {
          window.dispatchEvent(new CustomEvent('pms:pharmacy-settings-updated', { detail: next }))
          window.dispatchEvent(new CustomEvent('pms:settings-updated', { detail: next }))
        } catch {
        /* ignore storage error */
      }
      }
      return next
    })
  }

  return (
    <AdminLayout activeLabel="Settings" title="Pharmacy Settings" subtitle="Admin / Settings">
      <div className="stock-scroll-area">
        <form onSubmit={handleSave} className="settings-layout-container">
          
          {loading ? (
            <p className="settings-status-msg">Loading pharmacy settings...</p>
          ) : (
            <>
              <div className="settings-tabs" role="tablist" aria-label="Pharmacy settings sections">
                {SETTINGS_TABS.map((label, index) => (
                  <button key={label} type="button" role="tab" id={`settings-tab-${index}`}
                    aria-selected={activeTab === index} aria-controls={`settings-panel-${index}`}
                    tabIndex={activeTab === index ? 0 : -1}
                    onClick={() => setActiveTab(index)}
                    onKeyDown={(event) => {
                      let next
                      if (event.key === 'ArrowRight') next = (index + 1) % SETTINGS_TABS.length
                      if (event.key === 'ArrowLeft') next = (index + SETTINGS_TABS.length - 1) % SETTINGS_TABS.length
                      if (event.key === 'Home') next = 0
                      if (event.key === 'End') next = SETTINGS_TABS.length - 1
                      if (next !== undefined) {
                        event.preventDefault()
                        setActiveTab(next)
                        document.getElementById(`settings-tab-${next}`)?.focus()
                      }
                    }}>{label}</button>
                ))}
              </div>
              {activeTab === 6 && <section className="settings-section-card" role="tabpanel" id="settings-panel-6" aria-labelledby="settings-tab-6" tabIndex={0}>
                <h2>Language</h2>
                <div className="settings-form-grid">
                  <div className="settings-form-group">
                    <label htmlFor="admin-display-language">Display Language</label>
                    <select id="admin-display-language" value={language} onChange={(event) => setLanguage(event.target.value)}>
                      {LANGUAGES.map((option) => <option key={option.value} value={option.value} lang={option.value} translate="no">{option.label}</option>)}
                    </select>
                  </div>
                </div>
                <p role="status">Language changes apply immediately and are saved in this browser.</p>
              </section>}

              {/* Card 1: Pharmacy Information */}
              {activeTab === 0 && <section className="settings-section-card" role="tabpanel" id="settings-panel-0" aria-labelledby="settings-tab-0" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                  Pharmacy Information
                </h2>
                <div className="settings-form-grid">
                  <div className="settings-form-group">
                    <label>Pharmacy Name <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.pharmacyName} 
                      onChange={(e) => handleChange('pharmacyName', e.target.value)} 
                      required 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Branch / Location <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.branchName} 
                      onChange={(e) => handleChange('branchName', e.target.value)} 
                      required 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Phone Number <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.phone} inputMode="numeric" maxLength={10} pattern="[0-9]{10}" 
                      onChange={(e) => handleChange('phone', digitsOnly(e.target.value))} 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Email Address <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="email" 
                      value={settings.email} 
                      onChange={(e) => handleChange('email', e.target.value)} 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>License Number <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.licenseNumber} 
                      onChange={(e) => handleChange('licenseNumber', e.target.value)} 
                      placeholder="e.g. DL-20B-123456"
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>GST Number <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.gstNumber} 
                      onChange={(e) => handleChange('gstNumber', e.target.value)} 
                      placeholder="e.g. 07AAAAA1111A1Z1"
                    />
                  </div>
                  <div className="settings-form-group" style={{ gridColumn: 'span 2' }}>
                    <label>Address <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.address} 
                      onChange={(e) => handleChange('address', e.target.value)} 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Pharmacy Status <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <select 
                      value={settings.status} 
                      onChange={(e) => handleChange('status', e.target.value)}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="settings-save-bar">
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Settings'}
                  </button>
                </div>
              </section>}

              {/* Card 2: Business Settings */}
              {activeTab === 1 && <section className="settings-section-card" role="tabpanel" id="settings-panel-1" aria-labelledby="settings-tab-1" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                  Business Settings
                </h2>
                <div className="settings-form-grid">
                  <div className="settings-form-group">
                    <label>Currency <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <select 
                      value={settings.currency} 
                      onChange={(e) => handleChange('currency', e.target.value)}
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                  <div className="settings-form-group">
                    <label>Tax / GST Rate (%) <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="number" 
                      value={settings.taxRate} 
                      onChange={(e) => handleChange('taxRate', e.target.value)} 
                      min="0"
                      max="100"
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Invoice Prefix <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.invoicePrefix} 
                      onChange={(e) => handleChange('invoicePrefix', e.target.value)} 
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Payment Terms <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <select 
                      value={settings.paymentTerms} 
                      onChange={(e) => handleChange('paymentTerms', e.target.value)}
                    >
                      <option value="Due on Receipt">Due on Receipt</option>
                      <option value="Net 15">Net 15</option>
                      <option value="Net 30">Net 30</option>
                      <option value="Net 60">Net 60</option>
                    </select>
                  </div>
                  <div className="settings-form-group">
                    <label>Business Hours <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="text" 
                      value={settings.businessHours} 
                      onChange={(e) => handleChange('businessHours', e.target.value)} 
                    />
                  </div>
                </div>
                <div className="settings-save-bar">
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Settings'}
                  </button>
                </div>
              </section>}

              {/* Card 3: Inventory Settings */}
              {activeTab === 2 && <section className="settings-section-card" role="tabpanel" id="settings-panel-2" aria-labelledby="settings-tab-2" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/></svg>
                  Inventory Settings
                </h2>
                <div className="settings-form-grid" style={{ marginBottom: '20px' }}>
                  <div className="settings-form-group">
                    <label>Low Stock Threshold (units) <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="number" 
                      value={settings.lowStockThreshold} 
                      onChange={(e) => handleChange('lowStockThreshold', e.target.value)} 
                      min="1"
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Expiry Alert Horizon (Days) <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="number" 
                      value={settings.expiryAlertDays} 
                      onChange={(e) => handleChange('expiryAlertDays', e.target.value)} 
                      min="1"
                    />
                  </div>
                </div>
                <div className="settings-toggle-group">
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-stock-mgnt">Stock Management <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Automatically adjust stock levels on sales and returns</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-stock-mgnt"
                        type="checkbox" 
                        checked={settings.stockManagement} 
                        onChange={(e) => handleChange('stockManagement', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-batch-tracking">Batch & Expiry Tracking <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Require batch number and expiry dates for inventory stock-in</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-batch-tracking"
                        type="checkbox" 
                        checked={settings.batchTracking} 
                        onChange={(e) => handleChange('batchTracking', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                </div>
                <div className="settings-save-bar">
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Settings'}
                  </button>
                </div>
              </section>}

              {/* Card 4: Sales & Purchase Settings */}
              {activeTab === 3 && <section className="settings-section-card" role="tabpanel" id="settings-panel-3" aria-labelledby="settings-tab-3" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                  Sales & Purchase Settings
                </h2>
                <div className="settings-form-grid" style={{ marginBottom: '20px' }}>
                  <div className="settings-form-group">
                    <label>Maximum Allowed Discount (%) <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="number" 
                      value={settings.maxDiscount} 
                      onChange={(e) => handleChange('maxDiscount', e.target.value)} 
                      min="0"
                      max="100"
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>Sales Invoice Details <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <select 
                      value={settings.invoiceSettings} 
                      onChange={(e) => handleChange('invoiceSettings', e.target.value)}
                    >
                      <option value="Show tax details">Show Tax Details</option>
                      <option value="Hide tax details">Hide Tax Details</option>
                      <option value="Minimal layout">Minimalist Layout</option>
                    </select>
                  </div>
                  <div className="settings-form-group">
                    <label>Return Window (Days) <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                    <input 
                      type="number" 
                      value={settings.returnWindowDays} 
                      onChange={(e) => handleChange('returnWindowDays', e.target.value)} 
                      min="0"
                    />
                  </div>
                </div>
                <div className="settings-toggle-group">
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-auto-reorder">Automatic Reordering <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Generate draft purchase orders when stock falls below threshold</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-auto-reorder"
                        type="checkbox" 
                        checked={settings.autoReorder} 
                        onChange={(e) => handleChange('autoReorder', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                </div>
                <div className="settings-save-bar">
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Settings'}
                  </button>
                </div>
              </section>}

              {/* Card 5: Payment Gateway & Bank Settings */}
              {activeTab === 4 && <section className="settings-section-card" role="tabpanel" id="settings-panel-4" aria-labelledby="settings-tab-4" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                  Payment Gateway &amp; Bank Configuration
                </h2>

                {/* Sub-section 1: Cashfree Payment Gateway Credentials */}
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ fontSize: '15px', color: '#0f172a' }}>Cashfree Payment Gateway Integration</strong>
                      <span className="pm-cashfree-badge" style={{ background: '#0f172a', color: '#38bdf8', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                        Cashfree PG v2023-08-01
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={verifyingGateway}
                      onClick={handleVerifyGateway}
                      style={{
                        padding: '6px 14px',
                        background: '#f0fdf4',
                        border: '1px solid #86efac',
                        borderRadius: '8px',
                        color: '#166534',
                        fontWeight: 700,
                        fontSize: '12.5px',
                        cursor: 'pointer'
                      }}
                    >
                      {verifyingGateway ? 'Verifying Gateway...' : '✓ Test / Verify Credentials'}
                    </button>
                  </div>

                  <div className="settings-form-grid">
                    <div className="settings-form-group">
                      <label>Merchant Name <span className="req-star">*</span></label>
                      <input
                        type="text"
                        value={settings.merchantName}
                        onChange={(e) => handleChange('merchantName', e.target.value)}
                        placeholder="e.g. Apollo Pharmacy"
                        required
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>Environment Mode <span className="req-star">*</span></label>
                      <select
                        value={settings.cashfreeMode}
                        onChange={(e) => handleChange('cashfreeMode', e.target.value)}
                      >
                        <option value="Test">Test (Sandbox)</option>
                        <option value="Live">Live (Production)</option>
                      </select>
                    </div>

                    <div className="settings-form-group">
                      <label>Cashfree App ID (Client ID) <span className="req-star">*</span></label>
                      <input
                        type="text"
                        value={settings.cashfreeAppId}
                        onChange={(e) => handleChange('cashfreeAppId', e.target.value)}
                        placeholder="e.g. CF_APP_123456789"
                      />
                    </div>

                    <div className="settings-form-group">
                      <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Cashfree Secret Key {hasSavedCashfreeSecret ? '(Saved)' : '*'}</span>
                        <button
                          type="button"
                          onClick={() => setShowSecretKey((v) => !v)}
                          style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', fontSize: '11px', padding: 0, fontWeight: 600 }}
                        >
                          {showSecretKey ? 'Hide' : 'Show'}
                        </button>
                      </label>
                      <input
                        type={showSecretKey ? 'text' : 'password'}
                        value={settings.cashfreeSecretKey}
                        onChange={(e) => handleChange('cashfreeSecretKey', e.target.value)}
                        placeholder={hasSavedCashfreeSecret ? 'Write-only: leave blank to keep existing key' : 'Enter Cashfree Secret Key'}
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>Cashfree Webhook Secret {hasSavedWebhookSecret ? '(Saved · Optional)' : '(Optional)'}</label>
                      <input
                        type="password"
                        value={settings.cashfreeWebhookSecret}
                        onChange={(e) => handleChange('cashfreeWebhookSecret', e.target.value)}
                        placeholder={hasSavedWebhookSecret ? 'Write-only: leave blank to keep existing secret' : 'Optional webhook signing secret'}
                      />
                    </div>

                    {paymentBranches.length > 0 && (
                      <div className="settings-form-group">
                        <label>Branch (for Verify &amp; Status)</label>
                        <select
                          value={selectedBranchId}
                          onChange={(e) => {
                            const bId = e.target.value
                            setSelectedBranchId(bId)
                            loadPaymentAndBankFromServer({ branchOverride: bId })
                          }}
                        >
                          {paymentBranches.map((br) => {
                            const id = String(br.branchId ?? br.id)
                            return (
                              <option key={id} value={id}>
                                {br.branchName || br.name || `Branch #${id}`} (ID: {id})
                              </option>
                            )
                          })}
                        </select>
                      </div>
                    )}

                    <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
                      <label>Webhook Callback URL (Read-only)</label>
                      <input
                        type="text"
                        readOnly
                        value={combineWebhookUrl(branchStatusInfo?.webhookPath) || 'Select or save branch settings to view backend webhookPath'}
                        style={{ background: '#f8fafc', color: '#475569', cursor: 'default' }}
                      />
                      {branchStatusInfo && (
                        <small style={{ color: '#64748b', marginTop: '4px', display: 'block' }}>
                          Mode: <strong>{branchStatusInfo.environment || settings.cashfreeMode}</strong> ·
                          Webhook configured: <strong>{branchStatusInfo.webhookConfigured ? 'Yes' : 'No'}</strong>
                          {Array.isArray(branchStatusInfo.configuredMethods) && branchStatusInfo.configuredMethods.length > 0
                            ? ` · Configured methods: ${branchStatusInfo.configuredMethods.join(', ')}`
                            : ''}
                        </small>
                      )}
                    </div>
                  </div>
                </div>

                {/* Sub-section 2: Pharmacy Bank Account Details (GET / PUT /api/payment-settings/pharmacy/bank-details) */}
                <div style={{ marginBottom: '24px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
                  <div style={{ marginBottom: '12px' }}>
                    <strong style={{ fontSize: '15px', color: '#0f172a' }}>Pharmacy Settlement Bank Details</strong>
                    <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                      Receiving bank account details shown to Pharmacists on bank transfer bills (<code>GET /api/payments/bills/{'{billId}'}/bank-transfer-details</code>).
                    </p>
                  </div>

                  <div className="settings-form-grid">
                    <div className="settings-form-group">
                      <label>Account Holder Name <span className="req-star">*</span></label>
                      <input
                        type="text"
                        value={settings.bankAccountHolder}
                        onChange={(e) => handleChange('bankAccountHolder', e.target.value)}
                        placeholder="e.g. Apollo Pharmacy Pvt Ltd"
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>Bank Name <span className="req-star">*</span></label>
                      <input
                        type="text"
                        value={settings.bankName}
                        onChange={(e) => handleChange('bankName', e.target.value)}
                        placeholder="e.g. HDFC Bank, SBI, ICICI"
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>
                        Account Number {maskedAccountNumber ? `(Saved: ${maskedAccountNumber})` : '*'}
                      </label>
                      <input
                        type="text"
                        value={settings.bankAccountNumber}
                        onChange={(e) => handleChange('bankAccountNumber', e.target.value)}
                        placeholder={maskedAccountNumber ? `Saved ${maskedAccountNumber} — leave blank to keep existing` : 'Enter Bank Account Number'}
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>IFSC Code <span className="req-star">*</span></label>
                      <input
                        type="text"
                        value={settings.bankIfsc}
                        onChange={(e) => handleChange('bankIfsc', e.target.value.toUpperCase())}
                        placeholder="e.g. HDFC0001234"
                        maxLength={11}
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>Branch City (Optional)</label>
                      <input
                        type="text"
                        value={settings.bankBranch}
                        onChange={(e) => handleChange('bankBranch', e.target.value)}
                        placeholder="e.g. Bengaluru"
                      />
                    </div>

                    <div className="settings-form-group">
                      <label>Pharmacy UPI VPA (Optional)</label>
                      <input
                        type="text"
                        value={settings.merchantUpiVpa}
                        onChange={(e) => handleChange('merchantUpiVpa', e.target.value)}
                        placeholder="e.g. pharmacy@hdfcbank"
                      />
                    </div>
                  </div>
                </div>

                {/* Sub-section 3: Enabled Payment Methods & Settings */}
                <div style={{ paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
                  <div style={{ marginBottom: '12px' }}>
                    <strong style={{ fontSize: '15px', color: '#0f172a' }}>Accepted Payment Modes</strong>
                    <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                      Choose which payment options are displayed to Pharmacists during billing.
                    </p>
                  </div>

                  <div className="settings-toggle-group">
                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-upi">Cashfree Dynamic UPI QR Scanner <span className="req-star">*</span></label>
                        <p>Generate unique dynamic scanner QR code on demand for UPI apps (GPay, PhonePe, Paytm)</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-upi"
                          type="checkbox"
                          checked={settings.enableCashfreeUpi}
                          onChange={(e) => handleChange('enableCashfreeUpi', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>

                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-credit-card">Cashfree Credit Card Gateway <span className="req-star">*</span></label>
                        <p>Allow pharmacists to process Visa, MasterCard, RuPay &amp; Amex credit cards</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-credit-card"
                          type="checkbox"
                          checked={settings.enableCashfreeCreditCard}
                          onChange={(e) => handleChange('enableCashfreeCreditCard', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>

                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-debit-card">Cashfree Debit Card Gateway <span className="req-star">*</span></label>
                        <p>Accept debit cards from SBI, HDFC, ICICI, Axis and scheduled banks</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-debit-card"
                          type="checkbox"
                          checked={settings.enableCashfreeDebitCard}
                          onChange={(e) => handleChange('enableCashfreeDebitCard', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>

                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-cash">Cash at Counter</label>
                        <p>Allow pharmacists to record cash payments directly</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-cash"
                          type="checkbox"
                          checked={settings.enableCashCounter}
                          onChange={(e) => handleChange('enableCashCounter', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>

                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-bank-transfer">Bank Transfer (NEFT / RTGS / IMPS)</label>
                        <p>Allow pharmacists to record bank transfers for admin verification</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-bank-transfer"
                          type="checkbox"
                          checked={settings.enableBankTransfer}
                          onChange={(e) => handleChange('enableBankTransfer', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>

                    <div className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <label htmlFor="toggle-partial">Allow Partial Payments</label>
                        <p>Permit patient bills to be settled in multiple split installments</p>
                      </div>
                      <label className="settings-switch">
                        <input
                          id="toggle-partial"
                          type="checkbox"
                          checked={settings.allowPartialPayments}
                          onChange={(e) => handleChange('allowPartialPayments', e.target.checked)}
                        />
                        <span className="settings-slider"></span>
                      </label>
                    </div>
                  </div>
                </div>

                {paymentSaveStatus && (
                  <div
                    role="status"
                    style={{
                      marginTop: '16px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      border: paymentSaveStatus.type === 'error' ? '1px solid #fca5a5' : '1px solid #86efac',
                      background: paymentSaveStatus.type === 'error' ? '#fef2f2' : '#f0fdf4',
                      color: paymentSaveStatus.type === 'error' ? '#b91c1c' : '#166534',
                    }}
                  >
                    {paymentSaveStatus.message}
                  </div>
                )}

                {paymentSaveStatus?.type === 'error' && /resolve pending gateway attempts/i.test(paymentSaveStatus.message) && (
                  <div style={{ marginTop: '14px', padding: '14px', border: '1px solid #fca5a5', borderRadius: '8px', background: '#fff7f7' }}>
                    <strong style={{ color: '#991b1b', fontSize: '13px' }}>Resolve the pending payment attempt</strong>
                    <p style={{ margin: '6px 0 10px', color: '#7f1d1d', fontSize: '12px' }}>
                      Enter the attempt ID displayed in the bill payment details. We will check its status with Cashfree and reconcile it if pending. Then save these settings again.
                    </p>
                    <div style={{ marginBottom: '10px' }}>
                      <button type="button" onClick={loadPendingGatewayAttempts} disabled={loadingPendingAttempts}>
                        {loadingPendingAttempts ? 'Loading pending attempts...' : 'Refresh Pending Attempts'}
                      </button>
                      {pendingAttemptsLoadError && <p role="status" style={{ margin: '8px 0', color: '#92400e', fontSize: '12px' }}>{pendingAttemptsLoadError}</p>}
                      {pendingGatewayAttempts.map((attempt) => {
                        const id = String(attempt.id ?? attempt.attemptId ?? attempt.paymentAttemptId ?? '')
                        if (!id) return null
                        const billId = attempt.billId ?? attempt.billNumber
                        const status = attempt.status ?? attempt.paymentStatus ?? 'Pending'
                        return (
                          <div key={id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: '1px solid #fee2e2' }}>
                            <span style={{ fontSize: '12px', color: '#7f1d1d' }}>
                              Attempt {id}{billId ? ` - Bill ${billId}` : ''} - {status}
                            </span>
                            <button type="button" onClick={() => resolvePendingGatewayAttempt(id)} disabled={resolvingAttempt}>
                              {resolvingAttempt ? 'Reconciling...' : 'Reconcile'}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        value={pendingAttemptId}
                        onChange={(event) => setPendingAttemptId(event.target.value)}
                        placeholder="Payment attempt ID"
                        aria-label="Pending payment attempt ID"
                        style={{ flex: '1 1 220px', minWidth: 0, padding: '9px 11px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                      />
                      <button type="button" onClick={resolvePendingGatewayAttempt} disabled={resolvingAttempt || !pendingAttemptId.trim()}>
                        {resolvingAttempt ? 'Checking with Cashfree...' : 'Check & Reconcile Attempt'}
                      </button>
                    </div>
                  </div>
                )}
                <div className="settings-save-bar" style={{ marginTop: '20px' }}>
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Payment & Bank Settings'}
                  </button>
                </div>
              </section>}

              {/* Card 6: Notification Settings */}
              {activeTab === 5 && <section className="settings-section-card" role="tabpanel" id="settings-panel-5" aria-labelledby="settings-tab-5" tabIndex={0}>
                <h2>
                  <svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  Notification Settings
                </h2>
                <div className="settings-toggle-group">
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-low-stock-alert">Low Stock Notifications <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Send daily email alerts for items running low</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-low-stock-alert"
                        type="checkbox" 
                        checked={settings.notifyLowStock} 
                        onChange={(e) => handleChange('notifyLowStock', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-expiry-alert">Expiry Warning Alerts <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Notify when batches are approaching their expiry horizon</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-expiry-alert"
                        type="checkbox" 
                        checked={settings.notifyExpiry} 
                        onChange={(e) => handleChange('notifyExpiry', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                  <div className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <label htmlFor="toggle-order-alert">Order & Transfer Warnings <span className="req-star" style={{ color: '#ef4444', marginLeft: '3px' }}>*</span></label>
                      <p>Send in-app notifications on stock transfer completions</p>
                    </div>
                    <label className="settings-switch">
                      <input 
                        id="toggle-order-alert"
                        type="checkbox" 
                        checked={settings.notifyOrders} 
                        onChange={(e) => handleChange('notifyOrders', e.target.checked)} 
                      />
                      <span className="settings-slider"></span>
                    </label>
                  </div>
                </div>
                <div className="settings-save-bar">
                  <button type="submit" disabled={saving}>
                    {saving ? 'Saving Changes...' : 'Save Settings'}
                  </button>
                </div>
              </section>}

            </>
          )}

        </form>
      </div>
    </AdminLayout>
  )
}
