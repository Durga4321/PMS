import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  FiCheckCircle,
  FiCreditCard,
  FiDollarSign,
  FiDownload,
  FiFileText,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiAlertCircle,
  FiClock,
  FiShield,
  FiX,
  FiPhone,
  FiUser,
  FiPercent,
  FiCheck,
  FiSmartphone,
  FiLock,
  FiExternalLink,
  FiCopy
} from 'react-icons/fi'
import PharmacistLayout from './PharmacistLayout'
import {
  getBillPaymentStatus,
  getBillPaymentHistory,
  getBillBankTransferDetails,
  createPaymentGatewayQr,
  getPaymentGatewayAttemptStatus,
  reconcilePaymentGatewayAttempt,
  processPaymentGatewayCard,
  recordManualCashPayment,
  submitBankTransferPayment,
  downloadBillInvoicePdf,
  generateBill,
  listBills,
  cancelBill,
  refundPayment,
  listDispensingDrafts,
  getPendingPharmacyPrescriptions,
  getPharmacyPrescriptions,
  getPharmacyPrescription
} from '../../config/api'
import { useToast } from '../../components/ToastProvider'
import './Payments.css'

function formatMoney(amount, currency = 'INR') {
  if (amount == null || isNaN(Number(amount))) return '₹0.00'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 2
  }).format(Number(amount))
}

function formatDate(val) {
  if (!val) return '—'
  const d = new Date(val)
  return isNaN(d.getTime()) ? String(val) : d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function createIdempotencyKey(prefix = 'bill') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
}

export default function Bills() {
  const [params, setParams] = useSearchParams()
  const { showToast } = useToast()

  const initialBillId = params.get('billId') || ''
  const initialRxId = params.get('rxId') || ''
  const initialPhone = params.get('phone') || ''

  // Modal State for Generate Bill Dialogue Box
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [pendingPatients, setPendingPatients] = useState([])

  // Phone Lookup & Prescription Details State
  const [searchPhone, setSearchPhone] = useState(initialPhone)
  const [phoneLookupBusy, setPhoneLookupBusy] = useState(false)
  const [phoneLookupError, setPhoneLookupError] = useState('')
  const [foundPrescriptions, setFoundPrescriptions] = useState([])
  const [selectedRx, setSelectedRx] = useState(null)

  // Generate Bill Form State (POST /api/pharmacy/generate-bill)
  const [genRxId, setGenRxId] = useState(initialRxId)
  const [genDiscount, setGenDiscount] = useState('0')
  const [genBusy, setGenBusy] = useState(false)

  // Bill Lookup State
  const [billIdInput, setBillIdInput] = useState(initialBillId)
  const [activeBillId, setActiveBillId] = useState(initialBillId)
  const [matchingBills, setMatchingBills] = useState([])
  const [recentBills, setRecentBills] = useState([])
  const [allBills, setAllBills] = useState([])
  const [loadingBills, setLoadingBills] = useState(false)
  const [recentStatusFilter, setRecentStatusFilter] = useState('')
  const [recentFromFilter, setRecentFromFilter] = useState('')
  const [recentToFilter, setRecentToFilter] = useState('')

  // Live Bill Status State (GET /api/payments/bills/{billId}/status)
  const [billStatus, setBillStatus] = useState(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [statusError, setStatusError] = useState('')

  // Bill Payment History State (GET /api/payments/bills/{billId}/history)
  const [historyItems, setHistoryItems] = useState([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyLoading, setHistoryLoading] = useState(false)

  // Pharmacy Receiving Bank Transfer Details State (GET /api/payments/bills/{billId}/bank-transfer-details)
  const [bankTransferDetails, setBankTransferDetails] = useState(null)
  const [bankDetailsError, setBankDetailsError] = useState('')

  // Payment Mode: 'upi' | 'credit_card' | 'debit_card' | 'cash' | 'bank'
  const [paymentMode, setPaymentMode] = useState('upi')
  const [busy, setBusy] = useState(false)
  const [attemptBusy, setAttemptBusy] = useState(false)

  // Cashfree Card Checkout State (Credit Card & Debit Card -> POST /api/payments/gateway/process-card)
  const [cardAmount, setCardAmount] = useState('')
  const [debitAmount, setDebitAmount] = useState('')
  const [cardAttempt, setCardAttempt] = useState(null)

  // Cash Form State (POST /api/payments/manual)
  const [cashAmount, setCashAmount] = useState('')
  const [cashNotes, setCashNotes] = useState('')

  // UPI Dynamic QR State (POST /api/payments/gateway/create-qr)
  const [upiAmount, setUpiAmount] = useState('')
  const [directUpi, setDirectUpi] = useState(false)
  const [qrData, setQrData] = useState(null)
  const [qrTimerRemaining, setQrTimerRemaining] = useState(0)
  const qrPollRef = useRef(null)
  const qrTimerRef = useRef(null)
  const cardPollRef = useRef(null)

  // Bank Transfer Form State (POST /api/payments/bank-transfers)
  const [bankAmount, setBankAmount] = useState('')
  const [bankUtr, setBankUtr] = useState('')
  const [bankName, setBankName] = useState('')
  const [bankNotice, setBankNotice] = useState(null)

  // Modals for Cancel Bill and Refund Payment
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [targetCancelBillId, setTargetCancelBillId] = useState(null)
  const [cancelReason, setCancelReason] = useState('')

  const [showRefundModal, setShowRefundModal] = useState(false)
  const [targetRefundBill, setTargetRefundBill] = useState(null)
  const [refundAmountVal, setRefundAmountVal] = useState('')
  const [refundReasonVal, setRefundReasonVal] = useState('')

  // Load Bills Directory (GET /api/pharmacy/bills with optional status, from, to filters)
  const loadBillsList = useCallback(async (overrides = {}) => {
    setLoadingBills(true)
    try {
      const status = overrides.status !== undefined ? overrides.status : recentStatusFilter
      const from = overrides.from !== undefined ? overrides.from : recentFromFilter
      const to = overrides.to !== undefined ? overrides.to : recentToFilter
      const query = {}
      if (status) query.status = status
      if (from) query.from = from
      if (to) query.to = to

      const res = await listBills(query)
      const items = res?.data?.items || res?.data || res?.items || (Array.isArray(res) ? res : [])
      const safeItems = Array.isArray(items) ? items : []
      setAllBills(safeItems)
      setRecentBills(safeItems.slice(0, 8))
    } catch {
      setAllBills([])
      setRecentBills([])
    } finally {
      setLoadingBills(false)
    }
  }, [recentStatusFilter, recentFromFilter, recentToFilter])

  useEffect(() => {
    loadBillsList()
  }, [loadBillsList])

  // Load Bill Live Status, Payment History & Bank Transfer Details
  const fetchBillData = useCallback(async (idToFetch) => {
    const rawId = String(idToFetch || '').trim()
    if (!rawId) {
      setBillStatus(null)
      setHistoryItems([])
      setHistoryTotal(0)
      setBankTransferDetails(null)
      setBankDetailsError('')
      return
    }

    setStatusLoading(true)
    setStatusError('')
    setHistoryLoading(true)
    setBankDetailsError('')

    try {
      const [statusRes, historyRes, bankRes] = await Promise.allSettled([
        getBillPaymentStatus(rawId),
        getBillPaymentHistory(rawId),
        getBillBankTransferDetails(rawId)
      ])

      if (statusRes.status === 'fulfilled') {
        const payload = statusRes.value?.data || statusRes.value || {}
        setBillStatus(payload)
        const due = Number(payload.balanceDue ?? payload.grandTotal ?? 0)
        setCashAmount(due > 0 ? String(due) : '')
        setUpiAmount(due > 0 ? String(due) : '')
        setCardAmount(due > 0 ? String(due) : '')
        setDebitAmount(due > 0 ? String(due) : '')
        setBankAmount(due > 0 ? String(due) : '')
      } else {
        setStatusError(statusRes.reason?.message || `Failed to fetch status for Bill #${rawId}`)
        setBillStatus(null)
      }

      if (historyRes.status === 'fulfilled') {
        const histData = historyRes.value?.data || historyRes.value || {}
        const items = histData.items || (Array.isArray(histData) ? histData : [])
        setHistoryItems(items)
        setHistoryTotal(histData.total ?? items.length)
      } else {
        setHistoryItems([])
        setHistoryTotal(0)
      }

      if (bankRes.status === 'fulfilled') {
        const bData = bankRes.value?.data || bankRes.value || null
        setBankTransferDetails(bData && typeof bData === 'object' ? bData : null)
      } else {
        setBankTransferDetails(null)
        setBankDetailsError(bankRes.reason?.message || '')
      }
    } catch (err) {
      setStatusError(err.message || 'Unable to load bill details.')
    } finally {
      setStatusLoading(false)
      setHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeBillId) {
      fetchBillData(activeBillId)
      setParams({ billId: activeBillId }, { replace: true })
    }
  }, [activeBillId, fetchBillData, setParams])

  // Gateway Polling Cleanup
  const stopQrPolling = useCallback(() => {
    if (qrPollRef.current) {
      clearInterval(qrPollRef.current)
      qrPollRef.current = null
    }
    if (qrTimerRef.current) {
      clearInterval(qrTimerRef.current)
      qrTimerRef.current = null
    }
    if (cardPollRef.current) {
      clearInterval(cardPollRef.current)
      cardPollRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => stopQrPolling()
  }, [stopQrPolling])

  // Load Pending / Dispensed Patients for quick selection in Dialogue Box
  const loadPendingPatients = useCallback(async () => {
    try {
      const [draftsRes, pendingRes, allRxRes] = await Promise.allSettled([
        listDispensingDrafts(),
        getPendingPharmacyPrescriptions(),
        getPharmacyPrescriptions()
      ])
      const list = []
      const seen = new Set()

      const checkAndAdd = (item) => {
        const d = item.draft || item
        const ph = String(d.patientPhone || d.phone || d.patient?.patientPhone || d.patient?.phone || d.phoneNumber || d.patient?.phoneNumber || '').replace(/\D/g, '')
        const name = d.patientName || d.patient?.patientName || d.patient?.name || d.name || 'Patient'
        const rxId = d.prescriptionId || item.id || item.draftId || d.id || ''
        if (ph && ph.length >= 7 && !seen.has(ph)) {
          seen.add(ph)
          list.push({ phone: ph, name, prescriptionId: rxId })
        }
      }

      if (draftsRes.status === 'fulfilled') {
        const raw = draftsRes.value?.data || draftsRes.value?.drafts || draftsRes.value || []
        ;(Array.isArray(raw) ? raw : []).forEach(checkAndAdd)
      }
      if (pendingRes.status === 'fulfilled') {
        const raw = pendingRes.value?.data || pendingRes.value || []
        ;(Array.isArray(raw) ? raw : []).forEach(checkAndAdd)
      }
      if (allRxRes.status === 'fulfilled') {
        const raw = allRxRes.value?.data || allRxRes.value || []
        ;(Array.isArray(raw) ? raw : []).forEach(checkAndAdd)
      }

      setPendingPatients(list.slice(0, 10))
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    loadPendingPatients()
  }, [loadPendingPatients])

  // Fetch Prescriptions by Patient Mobile Number
  const handleFetchByPhone = useCallback(async (phoneToSearch) => {
    const rawDigits = String(phoneToSearch ?? searchPhone ?? '').replace(/\D/g, '')
    if (!rawDigits) {
      setPhoneLookupError('Please enter a 10-digit mobile number.')
      return
    }
    if (rawDigits.length < 10) {
      setPhoneLookupError('Mobile number must be at least 10 digits.')
      return
    }

    setPhoneLookupBusy(true)
    setPhoneLookupError('')
    setFoundPrescriptions([])
    setSelectedRx(null)

    try {
      const [draftsRes, pendingRes, allRxRes] = await Promise.allSettled([
        listDispensingDrafts(),
        getPendingPharmacyPrescriptions(),
        getPharmacyPrescriptions()
      ])

      const candidateList = []

      const extractPhone = (obj) => {
        const ph = obj?.patientPhone || obj?.phone || obj?.patient?.patientPhone || obj?.patient?.phone || obj?.phoneNumber || obj?.patient?.phoneNumber || ''
        return String(ph).replace(/\D/g, '')
      }

      const extractName = (obj) => {
        return obj?.patientName || obj?.patient?.patientName || obj?.patient?.name || obj?.name || 'Walk-in Patient'
      }

      const extractDoctor = (obj) => {
        return obj?.doctorName || obj?.patient?.doctorName || obj?.doctor || 'Hospital Physician'
      }

      const extractMedicines = (obj) => {
        const meds = obj?.medicines || obj?.items || obj?.prescriptionItems || obj?.draft?.medicines || []
        return Array.isArray(meds) ? meds : []
      }

      // Check drafts
      if (draftsRes.status === 'fulfilled') {
        const raw = draftsRes.value?.data || draftsRes.value?.drafts || draftsRes.value || []
        const list = Array.isArray(raw) ? raw : []
        list.forEach((item) => {
          const draftData = item.draft || item
          const ph = extractPhone(draftData)
          if (ph && (ph === rawDigits || ph.endsWith(rawDigits) || rawDigits.endsWith(ph))) {
            const rxId = draftData.prescriptionId || item.id || item.draftId || draftData.id
            if (rxId) {
              candidateList.push({
                source: 'draft',
                id: rxId,
                prescriptionId: rxId,
                draftId: item.id || item.draftId || draftData.draftId,
                patientName: extractName(draftData),
                patientPhone: ph,
                patientAge: draftData.patientAge || draftData.age || draftData.patient?.patientAge || '',
                patientGender: draftData.patientGender || draftData.gender || draftData.patient?.patientGender || '',
                doctorName: extractDoctor(draftData),
                prescriptionDate: draftData.prescriptionDate || draftData.patient?.prescriptionDate || draftData.createdAt || new Date().toISOString().split('T')[0],
                medicines: extractMedicines(draftData),
                notes: draftData.notes || draftData.patient?.notes || ''
              })
            }
          }
        })
      }

      // Check pending prescriptions
      if (pendingRes.status === 'fulfilled') {
        const raw = pendingRes.value?.data || pendingRes.value || []
        const list = Array.isArray(raw) ? raw : []
        list.forEach((item) => {
          const ph = extractPhone(item)
          if (ph && (ph === rawDigits || ph.endsWith(rawDigits) || rawDigits.endsWith(ph))) {
            const rxId = item.prescriptionId || item.id || item._id
            if (rxId && !candidateList.some((c) => String(c.prescriptionId) === String(rxId))) {
              candidateList.push({
                source: 'pending',
                id: rxId,
                prescriptionId: rxId,
                patientName: extractName(item),
                patientPhone: ph,
                patientAge: item.patientAge || item.age || '',
                patientGender: item.patientGender || item.gender || '',
                doctorName: extractDoctor(item),
                prescriptionDate: item.prescriptionDate || item.date || item.createdAt || new Date().toISOString().split('T')[0],
                medicines: extractMedicines(item),
                notes: item.notes || ''
              })
            }
          }
        })
      }

      // Check all prescriptions
      if (allRxRes.status === 'fulfilled') {
        const raw = allRxRes.value?.data || allRxRes.value || []
        const list = Array.isArray(raw) ? raw : []
        list.forEach((item) => {
          const ph = extractPhone(item)
          if (ph && (ph === rawDigits || ph.endsWith(rawDigits) || rawDigits.endsWith(ph))) {
            const rxId = item.prescriptionId || item.id || item._id
            if (rxId && !candidateList.some((c) => String(c.prescriptionId) === String(rxId))) {
              candidateList.push({
                source: 'prescription',
                id: rxId,
                prescriptionId: rxId,
                patientName: extractName(item),
                patientPhone: ph,
                patientAge: item.patientAge || item.age || '',
                patientGender: item.patientGender || item.gender || '',
                doctorName: extractDoctor(item),
                prescriptionDate: item.prescriptionDate || item.date || item.createdAt || new Date().toISOString().split('T')[0],
                medicines: extractMedicines(item),
                notes: item.notes || ''
              })
            }
          }
        })
      }

      if (!candidateList.length) {
        // Also check if rawDigits might directly be a Prescription ID
        try {
          const directRes = await getPharmacyPrescription(rawDigits)
          const data = directRes?.data || directRes
          if (data && (data.prescriptionId || data.id)) {
            const rxId = data.prescriptionId || data.id || rawDigits
            candidateList.push({
              source: 'direct',
              id: rxId,
              prescriptionId: rxId,
              patientName: extractName(data),
              patientPhone: extractPhone(data) || rawDigits,
              patientAge: data.patientAge || data.age || '',
              patientGender: data.patientGender || data.gender || '',
              doctorName: extractDoctor(data),
              prescriptionDate: data.prescriptionDate || data.date || data.createdAt || new Date().toISOString().split('T')[0],
              medicines: extractMedicines(data),
              notes: data.notes || ''
            })
          }
        } catch {
          // not an ID, continue to show error
        }
      }

      if (!candidateList.length) {
        setPhoneLookupError(`No dispensed or pending prescriptions found for "${rawDigits}". Please verify the phone number or select a pending patient.`)
        return
      }

      setFoundPrescriptions(candidateList)
      const target = (initialRxId && candidateList.find((c) => String(c.prescriptionId) === String(initialRxId))) || candidateList[0]
      if (target) {
        if (!target.medicines || target.medicines.length === 0) {
          try {
            const full = await getPharmacyPrescription(target.prescriptionId)
            const d = full?.data || full?.prescription || full || {}
            const meds = d.medicines || d.items || d.prescriptionItems || []
            if (Array.isArray(meds) && meds.length > 0) {
              target.medicines = meds
            }
          } catch {
            // retain existing candidate
          }
        }
        setSelectedRx(target)
        setGenRxId(String(target.prescriptionId || ''))
      }
    } catch (err) {
      setPhoneLookupError(err.message || 'Error looking up patient prescriptions.')
    } finally {
      setPhoneLookupBusy(false)
    }
  }, [searchPhone, initialRxId])

  // Fetch Prescriptions by Direct Rx ID
  const handleFetchByRxId = useCallback(async (idToSearch) => {
    const rawId = String(idToSearch ?? genRxId ?? '').trim()
    if (!rawId) {
      setPhoneLookupError('Please enter a Prescription ID.')
      return
    }
    setPhoneLookupBusy(true)
    setPhoneLookupError('')
    try {
      const res = await getPharmacyPrescription(rawId)
      const data = res?.data || res
      if (!data) throw new Error(`Prescription #${rawId} not found.`)
      const rx = {
        source: 'direct',
        id: rawId,
        prescriptionId: rawId,
        patientName: data.patientName || data.patient?.name || data.name || 'Patient',
        patientPhone: data.patientPhone || data.phone || data.patient?.patientPhone || '',
        patientAge: data.patientAge || data.age || '',
        patientGender: data.patientGender || data.gender || '',
        doctorName: data.doctorName || data.doctor || '',
        prescriptionDate: data.prescriptionDate || data.date || new Date().toISOString().split('T')[0],
        medicines: Array.isArray(data.medicines) ? data.medicines : (Array.isArray(data.items) ? data.items : []),
        notes: data.notes || ''
      }
      setSelectedRx(rx)
      setGenRxId(String(rawId))
      if (rx.patientPhone) setSearchPhone(rx.patientPhone)
    } catch (err) {
      setPhoneLookupError(err.message || `Unable to fetch details for Prescription #${rawId}.`)
    } finally {
      setPhoneLookupBusy(false)
    }
  }, [genRxId])

  useEffect(() => {
    if (initialPhone) {
      setShowGenerateModal(true)
      handleFetchByPhone(initialPhone)
    } else if (initialRxId) {
      setShowGenerateModal(true)
      handleFetchByRxId(initialRxId)
    }
  }, [initialPhone, initialRxId, handleFetchByPhone, handleFetchByRxId])

  const rxMedicines = useMemo(() => {
    if (!selectedRx || !Array.isArray(selectedRx.medicines)) return []
    return selectedRx.medicines
  }, [selectedRx])

  const calculatedSubtotal = useMemo(() => {
    if (!rxMedicines.length) return 0
    return rxMedicines.reduce((sum, row) => {
      const q = Number(row.quantity ?? row.qty ?? 1) || 1
      const p = Number(row.unitPrice ?? row.price ?? row.rate ?? 0) || 0
      const total = row.totalAmount ?? row.total ?? (q * p)
      return sum + Number(total || 0)
    }, 0)
  }, [rxMedicines])

  const discountVal = Math.min(100, Math.max(0, Number(genDiscount) || 0))
  const discountAmount = Math.round((calculatedSubtotal * discountVal / 100) * 100) / 100
  const netPayableAmount = Math.max(0, Math.round((calculatedSubtotal - discountAmount) * 100) / 100)

  // 1. Generate Bill from Prescription (POST /api/pharmacy/generate-bill)
  async function handleGenerateBill(e) {
    if (e) e.preventDefault()
    const targetRxId = String(genRxId || selectedRx?.prescriptionId || '').trim()
    if (!targetRxId) {
      showToast('Enter a fully dispensed Prescription ID or fetch details by patient phone number.', 'error')
      return
    }
    const rxNum = Number(targetRxId)
    if (!Number.isInteger(rxNum) || rxNum <= 0) {
      showToast('Prescription ID must be a valid positive number.', 'error')
      return
    }
    setGenBusy(true)
    setStatusError('')
    try {
      const payload = {
        prescriptionId: rxNum,
        discount: Number(genDiscount) || 0
      }
      const response = await generateBill(payload)
      const data = response?.data || response || {}
      const newId = data.billId || response?.billId || data.id || response?.id
      if (!newId) throw new Error(response?.message || 'Bill generation did not return a valid bill ID.')
      showToast(`Bill #${newId} generated successfully! Loading billing details...`, 'success')
      setGenRxId('')
      setGenDiscount('0')
      setSelectedRx(null)
      setFoundPrescriptions([])
      setShowGenerateModal(false)
      stopQrPolling()
      setQrData(null)
      setCardAttempt(null)
      setBankNotice(null)
      setBillIdInput(String(newId))
      setActiveBillId(String(newId))
      loadBillsList()
    } catch (err) {
      showToast(err.message || 'Failed to generate bill. Ensure the prescription is fully dispensed.', 'error')
    } finally {
      setGenBusy(false)
    }
  }

  // Lookup & Load Existing Bill by Bill ID (GET /api/payments/bills/{billId}/status)
  function handleSelectBill(e) {
    if (e) e.preventDefault()
    const raw = String(billIdInput || '').trim().replace(/^#/, '')
    if (!raw) {
      showToast('Please enter a Bill ID (e.g. 6).', 'error')
      return
    }

    if (/^\d+$/.test(raw)) {
      setMatchingBills([])
      stopQrPolling()
      setQrData(null)
      setCardAttempt(null)
      setBankNotice(null)
      setBillIdInput(raw)
      setActiveBillId(raw)
      return
    }

    const qLower = raw.toLowerCase()
    const matches = allBills.filter((b) => {
      const bId = String(b.id ?? b.billId ?? b.billNumber ?? '').toLowerCase()
      const pName = String(b.patientName || b.patient?.name || b.patient?.fullName || '').toLowerCase()
      return bId === qLower || pName.includes(qLower)
    })

    if (matches.length === 1) {
      const targetId = matches[0].id ?? matches[0].billId ?? matches[0].billNumber
      setMatchingBills([])
      stopQrPolling()
      setQrData(null)
      setCardAttempt(null)
      setBankNotice(null)
      setBillIdInput(String(targetId))
      setActiveBillId(String(targetId))
    } else if (matches.length > 1) {
      setMatchingBills(matches)
      showToast(`Found ${matches.length} matching recent bills. Select one below.`, 'info')
    } else {
      showToast('Search uses Bill ID (e.g. 6). Patient name and phone search are not supported by the current backend.', 'info')
    }
  }

  // Shared Gateway Attempt Status & Reconcile Helpers
  const isCapturedStatus = (rawStatus) => {
    const st = String(rawStatus || '').trim().toLowerCase()
    return st === 'captured' || st === 'success' || st === 'paid' || st === 'completed'
  }

  async function checkGatewayAttempt(attemptId, sourceLabel = 'Payment') {
    if (!attemptId) return false
    setAttemptBusy(true)
    try {
      const attemptStatusRes = await getPaymentGatewayAttemptStatus(attemptId)
      const attemptData = attemptStatusRes?.data || attemptStatusRes || {}
      const rawStatus = attemptData.status || attemptData.paymentStatus || ''
      if (isCapturedStatus(rawStatus)) {
        stopQrPolling()
        showToast(`${sourceLabel} captured successfully!`, 'success')
        setQrData(null)
        setCardAttempt(null)
        await fetchBillData(activeBillId)
        loadBillsList()
        return true
      }
      if (sourceLabel.includes('Card')) {
        setCardAttempt((prev) => (prev ? { ...prev, status: rawStatus || prev.status } : prev))
      } else {
        setQrData((prev) => (prev ? { ...prev, status: rawStatus || prev.status } : prev))
      }
      showToast(`Current gateway attempt status: ${rawStatus || 'Pending'}`, 'info')
      return false
    } catch (err) {
      showToast(err.message || 'Unable to check payment attempt status.', 'error')
      return false
    } finally {
      setAttemptBusy(false)
    }
  }

  async function reconcileGatewayAttempt(attemptId, sourceLabel = 'Payment') {
    if (!attemptId) return
    setAttemptBusy(true)
    try {
      const recRes = await reconcilePaymentGatewayAttempt(attemptId)
      const recData = recRes?.data || recRes || {}
      const rawStatus = recData.status || recData.paymentStatus || ''
      if (isCapturedStatus(rawStatus)) {
        stopQrPolling()
        showToast(`${sourceLabel} reconciled and captured!`, 'success')
        setQrData(null)
        setCardAttempt(null)
        await fetchBillData(activeBillId)
        loadBillsList()
        return
      }
      if (sourceLabel.includes('Card')) {
        setCardAttempt((prev) => (prev ? { ...prev, status: rawStatus || prev.status } : prev))
      } else {
        setQrData((prev) => (prev ? { ...prev, status: rawStatus || prev.status } : prev))
      }
      await fetchBillData(activeBillId)
      showToast(`Reconcile complete. Status: ${rawStatus || 'Pending'}`, 'info')
    } catch (err) {
      showToast(err.message || 'Unable to reconcile pending payment with Cashfree.', 'error')
    } finally {
      setAttemptBusy(false)
    }
  }

  // 2. Cash Payment (POST /api/payments/manual)
  async function handleCashPayment(e) {
    e.preventDefault()
    if (!activeBillId) {
      showToast('Please select or generate a bill first.', 'error')
      return
    }
    const amountNum = Number(cashAmount)
    if (!amountNum || amountNum <= 0) {
      showToast('Enter a valid payment amount.', 'error')
      return
    }

    setBusy(true)
    try {
      const payload = {
        billId: Number(activeBillId) || activeBillId,
        amount: amountNum,
        idempotencyKey: createIdempotencyKey('cash'),
        ...(cashNotes.trim() ? { notes: cashNotes.trim() } : {})
      }
      const res = await recordManualCashPayment(payload)
      showToast(res?.message || `Cash payment of ${formatMoney(amountNum)} recorded successfully!`)
      setCashNotes('')
      await fetchBillData(activeBillId)
      loadBillsList()
    } catch (err) {
      showToast(err.message || 'Failed to record cash payment.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 3. Dynamic UPI QR (POST /api/payments/gateway/create-qr)
  async function handleGenerateQr(e) {
    if (e) e.preventDefault()
    if (!activeBillId) {
      showToast('Please select or generate a bill first.', 'error')
      return
    }
    const amountNum = Number(upiAmount)
    if (!amountNum || amountNum <= 0) {
      showToast('Enter a valid amount to generate UPI QR code.', 'error')
      return
    }

    stopQrPolling()
    setBusy(true)
    try {
      const payload = {
        billId: Number(activeBillId) || activeBillId,
        amount: amountNum,
        method: 'upi',
        idempotencyKey: createIdempotencyKey('qr'),
        ...(directUpi ? { directUpi: true } : {})
      }

      const res = await createPaymentGatewayQr(payload)
      const data = res?.data || res || {}
      if (!data.qrImageUrl && !data.paymentUrl && !data.qrId && !data.paymentAttemptId) {
        throw new Error('Gateway did not return QR image URL or checkout link.')
      }

      setQrData(data)
      const redirectLink = data.paymentUrl || data.redirectUrl || data.checkoutUrl || data.gatewayUrl || data.shortUrl || data.url
      if (redirectLink && !data.qrImageUrl) {
        window.open(redirectLink, '_blank', 'noopener,noreferrer')
        showToast('Cashfree hosted UPI payment link generated and opened.', 'success')
      } else {
        showToast('UPI QR generated from backend gateway. Scan or open checkout link to pay.', 'success')
      }

      const expiresAtMs = data.expiresAt ? new Date(data.expiresAt).getTime() : 0
      const initialRemaining = expiresAtMs > Date.now() ? Math.floor((expiresAtMs - Date.now()) / 1000) : 0
      setQrTimerRemaining(initialRemaining)

      if (initialRemaining > 0) {
        qrTimerRef.current = setInterval(() => {
          setQrTimerRemaining((prev) => {
            if (prev <= 1) {
              stopQrPolling()
              return 0
            }
            return prev - 1
          })
        }, 1000)
      }

      const attemptId = data.paymentAttemptId
      if (attemptId) {
        qrPollRef.current = setInterval(async () => {
          try {
            const attemptStatusRes = await getPaymentGatewayAttemptStatus(attemptId)
            const attemptData = attemptStatusRes?.data || attemptStatusRes
            if (isCapturedStatus(attemptData?.status || attemptData?.paymentStatus)) {
              stopQrPolling()
              showToast('UPI payment captured successfully!', 'success')
              setQrData(null)
              await fetchBillData(activeBillId)
              loadBillsList()
              return
            }
          } catch {
            /* ignore polling errors */
          }
        }, 3000)
      }
    } catch (err) {
      showToast(err.message || 'Failed to generate UPI QR code.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 4. Cashfree Card Checkout (Credit Card & Debit Card -> POST /api/payments/gateway/process-card)
  async function handleCardPayment(e, cardType = 'credit_card') {
    if (e) e.preventDefault()
    if (!activeBillId) {
      showToast('Please select or generate a bill first.', 'error')
      return
    }
    const isCredit = cardType === 'credit_card'
    const amt = isCredit ? Number(cardAmount) : Number(debitAmount)
    if (!amt || amt <= 0) {
      showToast('Enter a valid payment amount.', 'error')
      return
    }

    stopQrPolling()
    setBusy(true)
    try {
      const payload = {
        billId: Number(activeBillId) || activeBillId,
        amount: amt,
        method: isCredit ? 'credit_card' : 'debit_card',
        idempotencyKey: createIdempotencyKey(isCredit ? 'credit' : 'debit')
      }

      const res = await processPaymentGatewayCard(payload)
      const data = res?.data || res || {}
      const paymentUrl = data.paymentUrl || data.redirectUrl || data.checkoutUrl || data.url || ''
      const attemptId = data.paymentAttemptId || data.attemptId || data.id || null

      if (!paymentUrl && !attemptId) {
        throw new Error(res?.message || 'Cashfree card checkout did not return a payment URL or attempt ID.')
      }

      setCardAttempt({
        paymentAttemptId: attemptId,
        paymentUrl,
        method: isCredit ? 'Credit Card' : 'Debit Card',
        status: data.status || 'Pending',
        amount: amt
      })

      if (paymentUrl) {
        window.open(paymentUrl, '_blank', 'noopener,noreferrer')
        showToast(`Cashfree ${isCredit ? 'Credit Card' : 'Debit Card'} checkout opened. Complete payment and verify status.`, 'success')
      } else {
        showToast('Card checkout attempt created. Use Check Status once completed.', 'info')
      }

      if (attemptId) {
        cardPollRef.current = setInterval(async () => {
          try {
            const attemptStatusRes = await getPaymentGatewayAttemptStatus(attemptId)
            const attemptData = attemptStatusRes?.data || attemptStatusRes
            if (isCapturedStatus(attemptData?.status || attemptData?.paymentStatus)) {
              stopQrPolling()
              showToast(`${isCredit ? 'Credit Card' : 'Debit Card'} payment captured!`, 'success')
              setCardAttempt(null)
              await fetchBillData(activeBillId)
              loadBillsList()
            }
          } catch {
            /* ignore polling errors */
          }
        }, 3000)
      }
    } catch (err) {
      showToast(err.message || 'Card payment checkout failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 5. Bank Transfer (POST /api/payments/bank-transfers)
  async function handleBankTransferSubmit(e) {
    e.preventDefault()
    if (!activeBillId) {
      showToast('Please select or generate a bill first.', 'error')
      return
    }
    const amountNum = Number(bankAmount)
    if (!amountNum || amountNum <= 0) {
      showToast('Enter a valid bank transfer amount.', 'error')
      return
    }
    if (!bankUtr.trim()) {
      showToast('UTR / Transaction reference number is required.', 'error')
      return
    }
    if (!bankName.trim()) {
      showToast('Sender Bank Name is required.', 'error')
      return
    }

    setBusy(true)
    try {
      const payload = {
        billId: Number(activeBillId) || activeBillId,
        amount: amountNum,
        utr: bankUtr.trim(),
        bankName: bankName.trim()
      }
      const res = await submitBankTransferPayment(payload)
      const data = res?.data || res || {}
      setBankNotice({
        transferId: data?.transferId || data?.id || 'Submitted',
        status: data?.status || 'PendingVerification'
      })
      showToast('Bank transfer submitted with status PendingVerification. Balance updates after admin confirmation.', 'success')
      setBankUtr('')
      setBankName('')
      await fetchBillData(activeBillId)
      loadBillsList()
    } catch (err) {
      showToast(err.message || 'Failed to submit bank transfer.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 6. Download Invoice PDF (GET /api/payments/bills/{billId}/invoice-pdf)
  async function handleDownloadInvoice(bIdToDownload) {
    const id = bIdToDownload || activeBillId
    if (!id) return
    setBusy(true)
    try {
      await downloadBillInvoicePdf(id)
      showToast(`Invoice PDF for Bill #${id} downloaded!`)
    } catch (err) {
      showToast(err.message || 'Failed to download invoice PDF.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // Cancel Bill Action
  async function handleConfirmCancelBill(e) {
    e.preventDefault()
    if (!targetCancelBillId) return
    setBusy(true)
    try {
      const res = await cancelBill(targetCancelBillId, { reason: cancelReason.trim() || 'Cancelled by pharmacist' })
      showToast(res?.message || `Bill #${targetCancelBillId} cancelled successfully.`)
      setShowCancelModal(false)
      setTargetCancelBillId(null)
      setCancelReason('')
      if (activeBillId === targetCancelBillId) fetchBillData(activeBillId)
      loadBillsList()
    } catch (err) {
      showToast(err.message || 'Failed to cancel bill.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // Refund Action
  async function handleConfirmRefund(e) {
    e.preventDefault()
    if (!targetRefundBill) return
    const id = targetRefundBill.id || targetRefundBill.billId
    const amountNum = Number(refundAmountVal)
    if (!amountNum || amountNum <= 0) {
      showToast('Enter a valid refund amount.', 'error')
      return
    }

    setBusy(true)
    try {
      const res = await refundPayment(id, {
        amount: amountNum,
        reason: refundReasonVal.trim() || 'Refund issued by pharmacist'
      })
      showToast(res?.message || `Refund of ${formatMoney(amountNum)} issued for Bill #${id}.`)
      setShowRefundModal(false)
      setTargetRefundBill(null)
      setRefundAmountVal('')
      setRefundReasonVal('')
      if (activeBillId === String(id)) fetchBillData(activeBillId)
      loadBillsList()
    } catch (err) {
      showToast(err.message || 'Failed to issue refund.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const gatewayUrl = qrData?.paymentUrl || qrData?.redirectUrl || qrData?.checkoutUrl || qrData?.gatewayUrl || qrData?.shortUrl || qrData?.url || ''
  const qrAttemptId = qrData?.paymentAttemptId || null
  const grandTotal = Number(billStatus?.grandTotal ?? 0)
  const paidAmount = Number(billStatus?.paidAmount ?? 0)
  const balanceDue = Number(billStatus?.balanceDue ?? Math.max(0, grandTotal - paidAmount))
  const currencyCode = billStatus?.currency || 'INR'
  const billStatusBadge = String(billStatus?.status || (balanceDue <= 0 && grandTotal > 0 ? 'Paid' : 'Unpaid')).toLowerCase()

  return (
    <PharmacistLayout activeLabel="Bills & Payments">
      <div className="pm-payments">
        {/* Header */}
        <header className="pm-heading">
          <div>
            <p className="pm-breadcrumb">Pharmacist / Bills & Payments</p>
            <h1>Bills & Payments</h1>
            <p className="pm-subtitle">
              Collect Cash, Dynamic UPI QR, or Bank Transfer payments for bills, download invoices, and manage billing records.
            </p>
          </div>

          <div className="pm-actions">
            <button
              type="button"
              className="pm-button pm-primary"
              onClick={() => {
                setShowGenerateModal(true)
                loadPendingPatients()
              }}
              style={{ minHeight: '42px', padding: '0 20px', fontWeight: 600 }}
            >
              <FiPlus /> Generate Bill
            </button>
            <button
              type="button"
              className="pm-button"
              onClick={() => {
                if (activeBillId) fetchBillData(activeBillId)
                loadBillsList()
              }}
              disabled={statusLoading || loadingBills}
            >
              <FiRefreshCw className={statusLoading || loadingBills ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </header>

        {/* Search & Lookup Existing Bills Bar */}
        <section className="pm-card" style={{ marginBottom: '20px' }}>
          <form onSubmit={handleSelectBill} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="pm-field" style={{ minWidth: '280px', flex: 1, margin: 0 }}>
              <span>Search / Load Bill by Bill ID</span>
              <div className="pm-input-group">
                <FiSearch />
                <input
                  type="text"
                  className="pm-input"
                  placeholder="Enter Bill ID (e.g. 6)..."
                  value={billIdInput}
                  onChange={(e) => {
                    setBillIdInput(e.target.value)
                    if (!e.target.value.trim()) setMatchingBills([])
                  }}
                />
              </div>
            </label>
            <button
              type="submit"
              className="pm-button pm-primary"
              disabled={statusLoading || !billIdInput.trim()}
              style={{ minHeight: '42px', padding: '0 20px' }}
            >
              <FiSearch /> Search / Load Bill
            </button>
          </form>

          {/* Optional Filters for Recent Bills (GET /api/pharmacy/bills?status=&from=&to=) */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
            <label className="pm-field" style={{ minWidth: '140px', margin: 0 }}>
              <span>Status Filter</span>
              <select
                className="pm-input"
                value={recentStatusFilter}
                onChange={(e) => {
                  const val = e.target.value
                  setRecentStatusFilter(val)
                  loadBillsList({ status: val })
                }}
              >
                <option value="">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Unpaid">Unpaid</option>
                <option value="PartiallyPaid">Partially Paid</option>
                <option value="Paid">Paid</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </label>
            <label className="pm-field" style={{ minWidth: '150px', margin: 0 }}>
              <span>From Date</span>
              <input
                type="date"
                className="pm-input"
                value={recentFromFilter}
                onChange={(e) => {
                  const val = e.target.value
                  setRecentFromFilter(val)
                  loadBillsList({ from: val })
                }}
              />
            </label>
            <label className="pm-field" style={{ minWidth: '150px', margin: 0 }}>
              <span>To Date</span>
              <input
                type="date"
                className="pm-input"
                value={recentToFilter}
                onChange={(e) => {
                  const val = e.target.value
                  setRecentToFilter(val)
                  loadBillsList({ to: val })
                }}
              />
            </label>
            {(recentStatusFilter || recentFromFilter || recentToFilter) && (
              <button
                type="button"
                className="pm-button"
                onClick={() => {
                  setRecentStatusFilter('')
                  setRecentFromFilter('')
                  setRecentToFilter('')
                  loadBillsList({ status: '', from: '', to: '' })
                }}
              >
                Clear Filters
              </button>
            )}
          </div>

          {/* Multiple Matching Bills Results */}
          {matchingBills.length > 0 && (
            <div style={{ marginTop: '14px', background: '#f8fafc', padding: '12px 14px', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                  Found {matchingBills.length} matching bills. Click to view:
                </span>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '12px' }}
                  onClick={() => setMatchingBills([])}
                >
                  Dismiss
                </button>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {matchingBills.map((b) => {
                  const bId = b.id ?? b.billId ?? b.billNumber
                  const bName = b.patientName || b.patient?.name || ''
                  const bAmt = b.totalAmount ?? b.grandTotal ?? b.amount
                  const isCurrent = String(bId) === String(activeBillId)
                  return (
                    <button
                      key={bId}
                      type="button"
                      className="pm-button"
                      style={{
                        background: isCurrent ? '#0284c7' : '#ffffff',
                        color: isCurrent ? '#ffffff' : '#0f172a',
                        borderColor: isCurrent ? '#0284c7' : '#cbd5e1',
                        padding: '6px 12px',
                        fontSize: '12.5px',
                        borderRadius: '8px',
                        cursor: 'pointer'
                      }}
                      onClick={() => {
                        setActiveBillId(String(bId))
                        setBillIdInput(String(bId))
                        setMatchingBills([])
                      }}
                    >
                      <strong>#{bId}</strong> {bName ? `· ${bName}` : ''} {bAmt != null ? `· ${formatMoney(bAmt)}` : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {recentBills.length > 0 && (
            <div className="pm-quick-bills" style={{ marginTop: '12px' }}>
              <span>Recent Bills:</span>
              {recentBills.slice(0, 8).map((b, idx) => {
                const bId = b.id ?? b.billId ?? b.billNumber ?? idx + 1
                const bName = b.patientName || b.patient?.name || ''
                const isCurrent = String(bId) === String(activeBillId)
                return (
                  <button
                    type="button"
                    key={bId}
                    className="pm-quick-pill"
                    onClick={() => {
                      stopQrPolling()
                      setQrData(null)
                      setCardAttempt(null)
                      setBankNotice(null)
                      setBillIdInput(String(bId))
                      setActiveBillId(String(bId))
                    }}
                    style={{
                      background: isCurrent ? '#0284c7' : undefined,
                      color: isCurrent ? '#ffffff' : undefined,
                      borderColor: isCurrent ? '#0284c7' : undefined
                    }}
                  >
                    #{bId} {bName ? `(${bName})` : ''}
                  </button>
                )
              })}
            </div>
          )}
        </section>

            {/* Error Message */}
            {statusError && (
              <div className="pm-alert is-error" role="alert">
                <FiAlertCircle />
                <span>{statusError}</span>
              </div>
            )}

            {/* Live Bill Status Cards */}
            {activeBillId ? (
              <section className="pm-card">
                <div className="pm-card-heading">
                  <div>
                    <h2>
                      <FiFileText /> Bill #{activeBillId} Overview
                    </h2>
                    <p className="pm-subtitle">
                      Live status synced with backend payment gateway and ledger.
                    </p>
                  </div>
                  <div className="pm-actions">
                    <span className={`pm-badge is-${billStatusBadge}`}>
                      {billStatus?.status || (balanceDue <= 0 ? 'Paid' : 'Unpaid')}
                    </span>
                    <button
                      type="button"
                      className="pm-button pm-primary"
                      onClick={() => handleDownloadInvoice(activeBillId)}
                      disabled={busy}
                    >
                      <FiDownload /> Download Invoice PDF
                    </button>
                  </div>
                </div>

                {statusLoading ? (
                  <p className="pm-subtitle">Refreshing live bill status...</p>
                ) : (
                  <div className="pm-status-grid">
                    <div className="pm-stat-box">
                      <span className="pm-stat-label">Grand Total</span>
                      <span className="pm-stat-val">{formatMoney(grandTotal, currencyCode)}</span>
                    </div>
                    <div className="pm-stat-box is-paid">
                      <span className="pm-stat-label">Amount Paid</span>
                      <span className="pm-stat-val">{formatMoney(paidAmount, currencyCode)}</span>
                    </div>
                    <div className="pm-stat-box is-due">
                      <span className="pm-stat-label">Balance Due</span>
                      <span className="pm-stat-val">{formatMoney(balanceDue, currencyCode)}</span>
                    </div>
                  </div>
                )}

                {/* Multi-mode Payment Area (Only when balanceDue > 0) */}
                {balanceDue > 0 ? (
                  <>
                    <div className="pm-payment-layout">
                    {/* Mode Selector */}
                    <div className="pm-mode-selector">
                      {/* Option 1: Cashfree Dynamic UPI QR */}
                      <button
                        type="button"
                        className={`pm-mode-btn ${paymentMode === 'upi' ? 'is-active' : ''}`}
                        onClick={() => setPaymentMode('upi')}
                      >
                        <div className="pm-mode-icon">
                          <FiSmartphone />
                        </div>
                        <div>
                          <div className="pm-mode-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>UPI Scanner (QR)</span>
                            <span className="pm-cashfree-badge" style={{ fontSize: '9.5px', padding: '1px 5px' }}>Cashfree</span>
                          </div>
                          <div className="pm-mode-desc">Dynamic QR Code (GPay, PhonePe, Paytm)</div>
                        </div>
                      </button>

                      {/* Option 2: Credit Card */}
                      <button
                        type="button"
                        className={`pm-mode-btn ${paymentMode === 'credit_card' ? 'is-active' : ''}`}
                        onClick={() => {
                          stopQrPolling()
                          setPaymentMode('credit_card')
                        }}
                      >
                        <div className="pm-mode-icon">
                          <FiCreditCard />
                        </div>
                        <div>
                          <div className="pm-mode-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>Credit Card</span>
                            <span className="pm-cashfree-badge" style={{ fontSize: '9.5px', padding: '1px 5px' }}>Cashfree</span>
                          </div>
                          <div className="pm-mode-desc">Visa, MasterCard, RuPay, Amex</div>
                        </div>
                      </button>

                      {/* Option 3: Debit Card */}
                      <button
                        type="button"
                        className={`pm-mode-btn ${paymentMode === 'debit_card' ? 'is-active' : ''}`}
                        onClick={() => {
                          stopQrPolling()
                          setPaymentMode('debit_card')
                        }}
                      >
                        <div className="pm-mode-icon">
                          <FiCreditCard />
                        </div>
                        <div>
                          <div className="pm-mode-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>Debit Card</span>
                            <span className="pm-cashfree-badge" style={{ fontSize: '9.5px', padding: '1px 5px' }}>Cashfree</span>
                          </div>
                          <div className="pm-mode-desc">All major Indian banks & RuPay</div>
                        </div>
                      </button>

                      {/* Option 4: Cash at Counter */}
                      <button
                        type="button"
                        className={`pm-mode-btn ${paymentMode === 'cash' ? 'is-active' : ''}`}
                        onClick={() => {
                          stopQrPolling()
                          setPaymentMode('cash')
                        }}
                      >
                        <div className="pm-mode-icon">
                          <FiDollarSign />
                        </div>
                        <div>
                          <div className="pm-mode-title">Cash at Counter</div>
                          <div className="pm-mode-desc">Record immediate cash received</div>
                        </div>
                      </button>

                      {/* Option 5: Bank Transfer */}
                      <button
                        type="button"
                        className={`pm-mode-btn ${paymentMode === 'bank' ? 'is-active' : ''}`}
                        onClick={() => {
                          stopQrPolling()
                          setPaymentMode('bank')
                        }}
                      >
                        <div className="pm-mode-icon">
                          <FiShield />
                        </div>
                        <div>
                          <div className="pm-mode-title">Bank Transfer</div>
                          <div className="pm-mode-desc">NEFT, RTGS or IMPS with UTR</div>
                        </div>
                      </button>
                    </div>

                    {/* Mode Form Content */}
                    <div className="pm-mode-content">
                      {/* Mode 1: Cashfree Dynamic UPI QR Code */}
                      {paymentMode === 'upi' && (
                        <div className="pm-form-grid">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <div>
                              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span>Cashfree Dynamic UPI QR Scanner</span>
                                <span className="pm-cashfree-badge">Powered by Cashfree Payments</span>
                              </h3>
                              <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                                Generates an instant, unique QR code scanner linked to Cashfree Gateway and Pharmacy UPI VPA.
                              </p>
                            </div>
                            <span style={{ fontSize: '11px', background: '#f1f5f9', padding: '3px 8px', borderRadius: '4px', color: '#475569', fontWeight: 600 }}>
                              POST /api/payments/gateway/create-qr
                            </span>
                          </div>

                          {!qrData ? (
                            <form onSubmit={handleGenerateQr} className="pm-form-grid">
                              <label className="pm-field">
                                <span>Amount to Collect via UPI (₹) *</span>
                                <input
                                  type="number"
                                  className="pm-input"
                                  min="1"
                                  step="0.01"
                                  max={balanceDue}
                                  value={upiAmount}
                                  onChange={(e) => setUpiAmount(e.target.value)}
                                  required
                                />
                              </label>

                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={directUpi}
                                  onChange={(e) => setDirectUpi(e.target.checked)}
                                />
                                <span>Request Direct UPI QR (<code>directUpi: true</code>, requires Cashfree S2S access; uncheck for hosted-link QR)</span>
                              </label>

                              <div className="pm-upi-apps">
                                <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 600 }}>Supported Apps:</span>
                                <span className="pm-upi-pill">Google Pay</span>
                                <span className="pm-upi-pill">PhonePe</span>
                                <span className="pm-upi-pill">Paytm</span>
                                <span className="pm-upi-pill">BHIM UPI</span>
                                <span className="pm-upi-pill">Cred UPI</span>
                              </div>

                              <button
                                type="submit"
                                className="pm-button pm-primary"
                                disabled={busy}
                                style={{ minHeight: '44px', fontWeight: 700 }}
                              >
                                <FiSmartphone />
                                {busy ? 'Generating Cashfree QR...' : 'Generate Unique UPI QR Scanner'}
                              </button>
                            </form>
                          ) : (
                            <div className="pm-qr-container">
                              {gatewayUrl && (
                                <div style={{ width: '100%', marginBottom: '14px', padding: '14px', background: '#f0fdfa', borderRadius: '12px', border: '1.5px solid #0d9488', textAlign: 'center' }}>
                                  <p style={{ margin: '0 0 10px', fontSize: '13.5px', fontWeight: 700, color: '#0f766e' }}>
                                    Cashfree Checkout link is ready:
                                  </p>
                                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                                    <a
                                      href={gatewayUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="pm-button pm-primary"
                                      style={{ fontWeight: 800, padding: '0 22px', minHeight: '44px', fontSize: '14px' }}
                                    >
                                      <FiExternalLink /> Open Cashfree Checkout
                                    </a>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(gatewayUrl)
                                        showToast('Cashfree payment link copied to clipboard!', 'success')
                                      }}
                                    >
                                      <FiCopy /> Copy Link
                                    </button>
                                  </div>
                                </div>
                              )}

                              {qrData.qrImageUrl ? (
                                <div className="pm-qr-frame">
                                  <img
                                    src={qrData.qrImageUrl}
                                    alt="Cashfree UPI QR Code"
                                    className="pm-qr-image"
                                  />
                                </div>
                              ) : (
                                <div style={{ textAlign: 'center', padding: '18px' }}>
                                  <FiCreditCard style={{ fontSize: '36px', color: '#0d9488', marginBottom: '6px' }} />
                                  <p style={{ margin: '0 0 4px', fontWeight: 700 }}>Hosted UPI Link Generated</p>
                                  <code style={{ fontSize: '12px', color: '#64748b' }}>Attempt #{qrAttemptId || qrData.qrId || 'Pending'}</code>
                                </div>
                              )}

                              {qrTimerRemaining > 0 && (
                                <div className="pm-qr-timer">
                                  <FiClock /> QR Expires in {Math.floor(qrTimerRemaining / 60)}:
                                  {String(qrTimerRemaining % 60).padStart(2, '0')}
                                </div>
                              )}

                              <div className="pm-qr-poll-status">
                                <span className="pm-pulse-dot" />
                                <span>
                                  {qrAttemptId
                                    ? `Polling attempt #${qrAttemptId} (${qrData.status || 'Pending'})...`
                                    : 'Waiting for payment capture...'}
                                </span>
                              </div>

                              <div className="pm-actions" style={{ justifyContent: 'center', marginTop: '8px', flexWrap: 'wrap' }}>
                                {qrAttemptId && (
                                  <>
                                    <button
                                      type="button"
                                      className="pm-button pm-primary"
                                      disabled={attemptBusy}
                                      onClick={() => checkGatewayAttempt(qrAttemptId, 'UPI QR payment')}
                                    >
                                      <FiCheck /> Check Status
                                    </button>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      disabled={attemptBusy}
                                      onClick={() => reconcileGatewayAttempt(qrAttemptId, 'UPI QR payment')}
                                    >
                                      <FiRefreshCw className={attemptBusy ? 'animate-spin' : ''} /> Recheck Pending Payment
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="pm-button"
                                  onClick={() => {
                                    stopQrPolling()
                                    setQrData(null)
                                  }}
                                >
                                  <FiX /> Close QR
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mode 2: Cashfree Credit Card */}
                      {paymentMode === 'credit_card' && (
                        <div className="pm-form-grid">
                          <form onSubmit={(e) => handleCardPayment(e, 'credit_card')} className="pm-form-grid">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                              <div>
                                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span>Credit Card Checkout</span>
                                  <span className="pm-cashfree-badge">Powered by Cashfree Payments</span>
                                </h3>
                                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                                  Opens Cashfree hosted Credit Card checkout (`data.paymentUrl`) for Visa, MasterCard, RuPay, and Amex.
                                </p>
                              </div>
                              <span style={{ fontSize: '11px', background: '#ecfdf5', color: '#047857', padding: '3px 8px', borderRadius: '4px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <FiLock /> Hosted Cashfree Checkout
                              </span>
                            </div>

                            <label className="pm-field">
                              <span>Amount to Charge (₹) *</span>
                              <input
                                type="number"
                                className="pm-input"
                                min="1"
                                step="0.01"
                                max={balanceDue}
                                value={cardAmount}
                                onChange={(e) => setCardAmount(e.target.value)}
                                required
                              />
                            </label>

                            <div className="pm-card-badge-row">
                              <span className="pm-card-pill">Visa</span>
                              <span className="pm-card-pill">Mastercard</span>
                              <span className="pm-card-pill">RuPay</span>
                              <span className="pm-card-pill">Amex</span>
                            </div>

                            <button
                              type="submit"
                              className="pm-button pm-primary"
                              disabled={busy}
                              style={{ minHeight: '44px', fontWeight: 700 }}
                            >
                              <FiCreditCard />
                              {busy ? 'Creating Cashfree Checkout...' : `Proceed to Credit Card Checkout (${formatMoney(cardAmount || 0)})`}
                            </button>
                          </form>

                          {cardAttempt && (
                            <div className="pm-alert is-info" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
                              <div>
                                <strong>{cardAttempt.method} Attempt {cardAttempt.paymentAttemptId ? `#${cardAttempt.paymentAttemptId}` : ''}</strong> — Status: {cardAttempt.status}
                              </div>
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                {cardAttempt.paymentUrl && (
                                  <a
                                    href={cardAttempt.paymentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="pm-button pm-primary"
                                  >
                                    <FiExternalLink /> Open Payment URL
                                  </a>
                                )}
                                {cardAttempt.paymentAttemptId && (
                                  <>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      disabled={attemptBusy}
                                      onClick={() => checkGatewayAttempt(cardAttempt.paymentAttemptId, cardAttempt.method)}
                                    >
                                      <FiCheck /> Check Payment Status
                                    </button>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      disabled={attemptBusy}
                                      onClick={() => reconcileGatewayAttempt(cardAttempt.paymentAttemptId, cardAttempt.method)}
                                    >
                                      <FiRefreshCw className={attemptBusy ? 'animate-spin' : ''} /> Recheck Pending Payment
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mode 3: Cashfree Debit Card */}
                      {paymentMode === 'debit_card' && (
                        <div className="pm-form-grid">
                          <form onSubmit={(e) => handleCardPayment(e, 'debit_card')} className="pm-form-grid">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                              <div>
                                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span>Debit Card Checkout</span>
                                  <span className="pm-cashfree-badge">Powered by Cashfree Payments</span>
                                </h3>
                                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                                  Opens Cashfree hosted Debit Card checkout (`data.paymentUrl`) for major Indian banks and RuPay.
                                </p>
                              </div>
                              <span style={{ fontSize: '11px', background: '#ecfdf5', color: '#047857', padding: '3px 8px', borderRadius: '4px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <FiLock /> Hosted Cashfree Checkout
                              </span>
                            </div>

                            <label className="pm-field">
                              <span>Amount to Collect (₹) *</span>
                              <input
                                type="number"
                                className="pm-input"
                                min="1"
                                step="0.01"
                                max={balanceDue}
                                value={debitAmount}
                                onChange={(e) => setDebitAmount(e.target.value)}
                                required
                              />
                            </label>

                            <button
                              type="submit"
                              className="pm-button pm-primary"
                              disabled={busy}
                              style={{ minHeight: '44px', fontWeight: 700 }}
                            >
                              <FiCreditCard />
                              {busy ? 'Creating Cashfree Checkout...' : `Proceed to Debit Card Checkout (${formatMoney(debitAmount || 0)})`}
                            </button>
                          </form>

                          {cardAttempt && (
                            <div className="pm-alert is-info" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
                              <div>
                                <strong>{cardAttempt.method} Attempt {cardAttempt.paymentAttemptId ? `#${cardAttempt.paymentAttemptId}` : ''}</strong> — Status: {cardAttempt.status}
                              </div>
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                {cardAttempt.paymentUrl && (
                                  <a
                                    href={cardAttempt.paymentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="pm-button pm-primary"
                                  >
                                    <FiExternalLink /> Open Payment URL
                                  </a>
                                )}
                                {cardAttempt.paymentAttemptId && (
                                  <>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      disabled={attemptBusy}
                                      onClick={() => checkGatewayAttempt(cardAttempt.paymentAttemptId, cardAttempt.method)}
                                    >
                                      <FiCheck /> Check Payment Status
                                    </button>
                                    <button
                                      type="button"
                                      className="pm-button"
                                      disabled={attemptBusy}
                                      onClick={() => reconcileGatewayAttempt(cardAttempt.paymentAttemptId, cardAttempt.method)}
                                    >
                                      <FiRefreshCw className={attemptBusy ? 'animate-spin' : ''} /> Recheck Pending Payment
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mode 4: Cash Form */}
                      {paymentMode === 'cash' && (
                        <form onSubmit={handleCashPayment} className="pm-form-grid">
                          <h3>Record Cash Payment</h3>
                          <label className="pm-field">
                            <span>Amount Received (₹) *</span>
                            <input
                              type="number"
                              className="pm-input"
                              min="1"
                              step="0.01"
                              max={balanceDue}
                              value={cashAmount}
                              onChange={(e) => setCashAmount(e.target.value)}
                              required
                            />
                          </label>

                          <label className="pm-field">
                            <span>Counter Notes (Optional)</span>
                            <input
                              type="text"
                              className="pm-input"
                              placeholder="e.g. Received cash, returned change"
                              value={cashNotes}
                              onChange={(e) => setCashNotes(e.target.value)}
                            />
                          </label>

                          <button
                            type="submit"
                            className="pm-button pm-primary"
                            disabled={busy}
                          >
                            <FiCheckCircle />
                            {busy ? 'Recording...' : `Confirm Cash of ${formatMoney(cashAmount || 0)}`}
                          </button>
                        </form>
                      )}

                      {/* Mode 5: Bank Transfer Form */}
                      {paymentMode === 'bank' && (
                        <form onSubmit={handleBankTransferSubmit} className="pm-form-grid">
                          <h3>Bank Transfer / NEFT / RTGS</h3>
                          <label className="pm-field">
                            <span>Transfer Amount (₹) *</span>
                            <input
                              type="number"
                              className="pm-input"
                              min="1"
                              step="0.01"
                              value={bankAmount}
                              onChange={(e) => setBankAmount(e.target.value)}
                              required
                            />
                          </label>

                          <label className="pm-field">
                            <span>UTR / Transaction Reference Number *</span>
                            <input
                              type="text"
                              className="pm-input"
                              placeholder="e.g. UTR1234567890"
                              value={bankUtr}
                              onChange={(e) => setBankUtr(e.target.value)}
                              required
                            />
                          </label>

                          <label className="pm-field">
                            <span>Sender Bank Name *</span>
                            <input
                              type="text"
                              className="pm-input"
                              placeholder="e.g. HDFC Bank, SBI"
                              value={bankName}
                              onChange={(e) => setBankName(e.target.value)}
                              required
                            />
                          </label>

                          <button
                            type="submit"
                            className="pm-button pm-primary"
                            disabled={busy}
                          >
                            <FiShield />
                            {busy ? 'Submitting...' : 'Submit Transfer for Verification'}
                          </button>

                          {bankNotice && (
                            <div className="pm-alert is-info">
                              <div>
                                <strong>Transfer ID #{bankNotice.transferId} — {bankNotice.status}</strong>
                                <p style={{ margin: '4px 0 8px', fontSize: '12px' }}>
                                  Bill balance updates once Pharmacy Admin confirms this bank transfer.
                                </p>
                                <button
                                  type="button"
                                  className="pm-button"
                                  onClick={() => fetchBillData(activeBillId)}
                                >
                                  <FiRefreshCw /> Refresh Bill Totals
                                </button>
                              </div>
                            </div>
                          )}
                        </form>
                      )}
                    </div>
                  </div>

                  {/* Pharmacy Receiving Bank Account Details (GET /api/payments/bills/{billId}/bank-transfer-details) */}
                  <div className="pm-bank-info-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FiShield style={{ color: '#0d9488', fontSize: '18px' }} />
                        <strong style={{ fontSize: '13px', color: '#1e293b' }}>
                          Pharmacy Receiving Bank Account Details
                        </strong>
                      </div>
                      <span className="pm-cashfree-badge is-light" style={{ fontSize: '10.5px' }}>
                        {bankTransferDetails?.enabled === false ? 'Disabled' : bankTransferDetails ? 'Configured on Server' : 'Not Configured'}
                      </span>
                    </div>
                    {bankTransferDetails && bankTransferDetails.enabled !== false && (bankTransferDetails.accountNumber || bankTransferDetails.bankName || bankTransferDetails.ifscCode || bankTransferDetails.ifsc || bankTransferDetails.accountHolderName || bankTransferDetails.upiId) ? (
                      <div className="pm-bank-info-grid">
                        <div className="pm-bank-info-item">
                          <span>Beneficiary Name</span>
                          <span>{bankTransferDetails.accountHolderName || bankTransferDetails.beneficiaryName || bankTransferDetails.bankAccountHolder || '—'}</span>
                        </div>
                        <div className="pm-bank-info-item">
                          <span>Bank Name</span>
                          <span>{bankTransferDetails.bankName || '—'}</span>
                        </div>
                        <div className="pm-bank-info-item">
                          <span>Account Number</span>
                          <span>{bankTransferDetails.accountNumber || bankTransferDetails.maskedAccountNumber || '—'}</span>
                        </div>
                        <div className="pm-bank-info-item">
                          <span>IFSC Code</span>
                          <span>{bankTransferDetails.ifscCode || bankTransferDetails.ifsc || bankTransferDetails.bankIfsc || '—'}</span>
                        </div>
                        {(bankTransferDetails.branchName || bankTransferDetails.upiId || bankTransferDetails.upiVpa) && (
                          <div className="pm-bank-info-item">
                            <span>{bankTransferDetails.upiId || bankTransferDetails.upiVpa ? 'UPI VPA' : 'Branch'}</span>
                            <span style={{ color: '#0d9488' }}>{bankTransferDetails.upiId || bankTransferDetails.upiVpa || bankTransferDetails.branchName}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#64748b' }}>
                        {bankDetailsError || 'Receiving bank account details are not configured or enabled for this pharmacy.'}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="pm-alert is-success" style={{ marginTop: '16px' }}>
                    <FiCheckCircle style={{ fontSize: '20px' }} />
                    <div>
                      <strong>This bill is fully settled!</strong>
                      <p style={{ margin: '2px 0 0', fontSize: '12.5px' }}>
                        No balance due. You can download and print the completed invoice PDF for the patient.
                      </p>
                    </div>
                  </div>
                )}

                {/* Payment History Table (GET /api/payments/bills/{billId}/history) */}
                <div style={{ marginTop: '24px' }}>
                  <div className="pm-card-heading">
                    <h3>Payment History ({historyTotal})</h3>
                    <button
                      type="button"
                      className="pm-button"
                      onClick={() => fetchBillData(activeBillId)}
                      disabled={historyLoading}
                    >
                      <FiRefreshCw className={historyLoading ? 'animate-spin' : ''} /> Refresh History
                    </button>
                  </div>

                  <div className="pm-table-scroll">
                    <table className="pm-table">
                      <thead>
                        <tr>
                          <th>Bill ID</th>
                          <th>Payment Mode</th>
                          <th>Paid Amount</th>
                          <th>Refunded</th>
                          <th>Transaction / UTR ID</th>
                          <th>Status</th>
                          <th>Payment Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyItems.length > 0 ? (
                          historyItems.map((item, idx) => {
                            const rowKey = item.paymentId || item.id || `${activeBillId}-${idx}`
                            const displayBillId = item.billId ?? item.billNumber ?? billStatus?.billNumber ?? billStatus?.billId ?? activeBillId
                            const pStatus = String(item.status || 'Success').toLowerCase()
                            return (
                              <tr key={rowKey}>
                                <td>{displayBillId != null && displayBillId !== '' ? `#${displayBillId}` : '—'}</td>
                                <td>
                                  <strong>{item.paymentMode || item.mode || 'Cash'}</strong>
                                </td>
                                <td>{formatMoney(item.paidAmount ?? item.amount, currencyCode)}</td>
                                <td>{item.refundedAmount ? formatMoney(item.refundedAmount, currencyCode) : '—'}</td>
                                <td>
                                  <code>{item.transactionId || item.utr || '—'}</code>
                                </td>
                                <td>
                                  <span className={`pm-badge is-${pStatus}`}>
                                    {item.status || 'Success'}
                                  </span>
                                </td>
                                <td>{formatDate(item.paymentDate || item.createdAt)}</td>
                              </tr>
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan={7} className="pm-empty-table">
                              {historyLoading ? 'Loading payment records...' : 'No payments recorded for this bill yet.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            ) : (
              <section className="pm-card" style={{ textAlign: 'center', padding: '50px 20px' }}>
                <FiCreditCard style={{ fontSize: '52px', color: '#94a3b8', margin: '0 auto 14px' }} />
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 6px', color: '#1e293b' }}>
                  No Bill Selected
                </h3>
                <p className="pm-subtitle" style={{ maxWidth: '440px', margin: '0 auto 20px', color: '#64748b' }}>
                  Click <strong>Generate Bill</strong> to fetch a patient's prescription, apply discount, and create a bill, or enter an existing Bill ID above.
                </p>
                <button
                  type="button"
                  className="pm-button pm-primary"
                  onClick={() => {
                    setShowGenerateModal(true)
                    loadPendingPatients()
                  }}
                  style={{ minHeight: '44px', padding: '0 24px', fontWeight: 600, fontSize: '14px' }}
                >
                  <FiPlus /> Generate Bill from Prescription
                </button>
              </section>
            )}

        {/* Modal: Generate Bill Dialogue Box */}
        {showGenerateModal && (
          <div className="pm-modal-overlay" onClick={() => setShowGenerateModal(false)}>
            <div
              className="pm-modal"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '780px',
                width: '100%',
                maxHeight: '90vh',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}
            >
              <div className="pm-modal-header" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
                    <FiPlus style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                    Generate Bill from Prescription
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                    Enter a fully dispensed Prescription ID and discount, or look up prescriptions by patient phone number.
                  </p>
                </div>
                <button
                  type="button"
                  className="pm-modal-close"
                  onClick={() => setShowGenerateModal(false)}
                  title="Close"
                >
                  <FiX />
                </button>
              </div>

              {/* Direct Prescription ID + Discount Row (POST /api/pharmacy/generate-bill) */}
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <label className="pm-field" style={{ flex: '1 1 200px', margin: 0 }}>
                  <span>Prescription ID * (Fully Dispensed)</span>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    <input
                      type="number"
                      min="1"
                      className="pm-input"
                      placeholder="e.g. 123"
                      value={genRxId}
                      onChange={(e) => setGenRxId(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pm-button"
                      onClick={() => handleFetchByRxId()}
                      disabled={phoneLookupBusy || !String(genRxId || '').trim()}
                    >
                      Fetch Rx
                    </button>
                  </div>
                </label>
                <label className="pm-field" style={{ width: '140px', margin: 0 }}>
                  <span>Discount</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="pm-input"
                    value={genDiscount}
                    onChange={(e) => setGenDiscount(e.target.value)}
                    placeholder="0"
                  />
                </label>
              </div>

              {/* Patient Phone Input & Fetch */}
              <div>
                <label className="pm-field" style={{ width: '100%' }}>
                  <span>Patient Phone Number *</span>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                    <div className="pm-input-group" style={{ flex: 1 }}>
                      <FiPhone />
                      <input
                        type="tel"
                        className="pm-input"
                        placeholder="Enter 10-digit mobile number..."
                        value={searchPhone}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '').slice(0, 10)
                          setSearchPhone(val)
                          if (val.length === 10) {
                            handleFetchByPhone(val)
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            handleFetchByPhone()
                          }
                        }}
                        maxLength={10}
                        autoFocus
                      />
                    </div>
                    <button
                      type="button"
                      className="pm-button pm-primary"
                      onClick={() => handleFetchByPhone()}
                      disabled={phoneLookupBusy}
                      style={{ minHeight: '42px', padding: '0 20px', whiteSpace: 'nowrap' }}
                    >
                      <FiSearch className={phoneLookupBusy ? 'animate-spin' : ''} />
                      {phoneLookupBusy ? 'Fetching...' : 'Fetch Details'}
                    </button>
                  </div>
                </label>

                {/* Clickable pending patient numbers */}
                {pendingPatients.length > 0 && (
                  <div style={{ marginTop: '10px', background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                      Or click a pending patient number:
                    </span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                      {pendingPatients.map((p) => {
                        const isSelected = searchPhone === p.phone
                        return (
                          <button
                            key={p.phone}
                            type="button"
                            className="pm-button"
                            style={{
                              padding: '5px 12px',
                              fontSize: '12px',
                              borderRadius: '20px',
                              background: isSelected ? '#0284c7' : '#ffffff',
                              color: isSelected ? '#ffffff' : '#0f172a',
                              borderColor: isSelected ? '#0284c7' : '#cbd5e1',
                              cursor: 'pointer'
                            }}
                            onClick={() => {
                              setSearchPhone(p.phone)
                              handleFetchByPhone(p.phone)
                            }}
                          >
                            <FiPhone style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                            <strong>{p.phone}</strong> {p.name ? `· ${p.name}` : ''}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Error Message */}
              {phoneLookupError && (
                <div className="pm-alert is-error">
                  <FiAlertCircle />
                  <span>{phoneLookupError}</span>
                </div>
              )}

              {/* Multiple Prescriptions Selector */}
              {foundPrescriptions.length > 1 && (
                <div style={{ background: '#f1f5f9', padding: '12px', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                  <p style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                    Found {foundPrescriptions.length} prescriptions for this phone number. Select one:
                  </p>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {foundPrescriptions.map((rx) => {
                      const isSelected = selectedRx && String(selectedRx.prescriptionId) === String(rx.prescriptionId)
                      return (
                        <button
                          key={rx.prescriptionId}
                          type="button"
                          className={`pm-button ${isSelected ? 'pm-primary' : ''}`}
                          onClick={async () => {
                            let item = rx
                            if (!item.medicines || item.medicines.length === 0) {
                              try {
                                const full = await getPharmacyPrescription(item.prescriptionId)
                                const d = full?.data || full?.prescription || full || {}
                                const meds = d.medicines || d.items || d.prescriptionItems || []
                                if (Array.isArray(meds) && meds.length > 0) {
                                  item = { ...item, medicines: meds }
                                }
                              } catch {
            /* ignore polling errors */
          }
                            }
                            setSelectedRx(item)
                            setGenRxId(String(item.prescriptionId || ''))
                          }}
                          style={{ fontSize: '12px' }}
                        >
                          <FiFileText /> Rx #{rx.prescriptionId} · Dr. {rx.doctorName}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Fetched Prescription Details & Live Billing Breakdown */}
              {selectedRx ? (
                <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '16px' }}>
                  {/* Patient & Doctor Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                        <FiUser style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                        {selectedRx.patientName || 'Walk-in Patient'}
                      </span>
                      {selectedRx.patientAge && (
                        <span style={{ fontSize: '12px', background: '#e2e8f0', padding: '2px 8px', borderRadius: '6px', color: '#475569' }}>
                          {selectedRx.patientAge} yrs {selectedRx.patientGender ? `· ${selectedRx.patientGender}` : ''}
                        </span>
                      )}
                      {selectedRx.patientPhone && (
                        <span style={{ fontSize: '12px', color: '#64748b' }}>
                          <FiPhone style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          {selectedRx.patientPhone}
                        </span>
                      )}
                      <span style={{ fontSize: '12px', background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '6px', fontWeight: 600 }}>
                        Rx #{selectedRx.prescriptionId}
                      </span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#64748b' }}>
                      <span>Dr. {selectedRx.doctorName}</span> · <span>{formatDate(selectedRx.prescriptionDate)}</span>
                    </div>
                  </div>

                  {/* Medicines List Table */}
                  <div style={{ overflowX: 'auto', marginBottom: '14px', maxHeight: '220px', overflowY: 'auto' }}>
                    <table className="pm-table" style={{ background: '#ffffff', borderRadius: '8px', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>Medicine</th>
                          <th>Strength</th>
                          <th>Quantity</th>
                          <th>Unit Price</th>
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rxMedicines.length > 0 ? (
                          rxMedicines.map((m, idx) => {
                            const name = m.medicineName || m.name || `Medicine #${idx + 1}`
                            const strength = m.strength || '—'
                            const qty = Number(m.quantity ?? m.qty ?? 1)
                            const price = Number(m.unitPrice ?? m.price ?? m.rate ?? 0)
                            const lineTotal = m.totalAmount ?? m.total ?? (qty * price)

                            return (
                              <tr key={m.id || idx}>
                                <td style={{ fontWeight: 600 }}>{name}</td>
                                <td>{strength}</td>
                                <td>{qty}</td>
                                <td>{formatMoney(price)}</td>
                                <td style={{ fontWeight: 600 }}>{formatMoney(lineTotal)}</td>
                              </tr>
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: '12px' }}>
                              Prescription item details will be calculated at final billing.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Discount & Net Payable Breakdown */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', background: '#ffffff', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <label className="pm-field" style={{ width: '160px', margin: 0 }}>
                      <span>Discount (%)</span>
                      <div className="pm-input-group">
                        <FiPercent />
                        <input
                          type="number"
                          className="pm-input"
                          min="0"
                          max="100"
                          step="0.5"
                          value={genDiscount}
                          onChange={(e) => setGenDiscount(e.target.value)}
                          placeholder="0"
                        />
                      </div>
                    </label>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', textAlign: 'right' }}>
                      <span style={{ fontSize: '13px', color: '#64748b' }}>
                        Subtotal: <strong>{formatMoney(calculatedSubtotal)}</strong>
                      </span>
                      {discountVal > 0 && (
                        <span style={{ fontSize: '13px', color: '#16a34a', fontWeight: 600 }}>
                          Discount ({discountVal}%): -{formatMoney(discountAmount)}
                        </span>
                      )}
                      <span style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                        Net Payable: {formatMoney(netPayableAmount)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                !phoneLookupBusy && !phoneLookupError && (
                  <div style={{ textAlign: 'center', padding: '24px 16px', background: '#f8fafc', borderRadius: '10px', border: '1px dashed #cbd5e1' }}>
                    <FiPhone style={{ fontSize: '28px', color: '#94a3b8', marginBottom: '6px' }} />
                    <p style={{ margin: '0 0 4px', fontWeight: 600, color: '#475569', fontSize: '13px' }}>
                      No Prescription Fetched
                    </p>
                    <p style={{ margin: 0, color: '#64748b', fontSize: '12px' }}>
                      Enter a 10-digit mobile number above or click one of the pending patients to fetch prescription details.
                    </p>
                  </div>
                )
              )}

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #e2e8f0', paddingTop: '12px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="pm-button"
                  onClick={() => setShowGenerateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="pm-button pm-primary"
                  onClick={handleGenerateBill}
                  disabled={genBusy || (!String(genRxId || '').trim() && !selectedRx)}
                  style={{ minHeight: '42px', padding: '0 20px', fontWeight: 700 }}
                >
                  <FiCreditCard />
                  {genBusy ? 'Generating Bill...' : 'Generate Bill'}
                </button>
              </div>
            </div>
          </div>
        )}



        {/* Modal: Cancel Bill */}
        {showCancelModal && (
          <div className="pm-modal-overlay" onClick={() => setShowCancelModal(false)}>
            <div className="pm-modal" onClick={(e) => e.stopPropagation()}>
              <div className="pm-modal-header">
                <h2>
                  <FiX /> Cancel Bill #{targetCancelBillId}
                </h2>
                <button
                  type="button"
                  className="pm-modal-close"
                  onClick={() => setShowCancelModal(false)}
                >
                  <FiX />
                </button>
              </div>

              <form onSubmit={handleConfirmCancelBill} className="pm-form-grid">
                <label className="pm-field">
                  <span>Cancellation Reason</span>
                  <input
                    type="text"
                    className="pm-input"
                    placeholder="Enter reason for cancelling this bill..."
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    required
                  />
                </label>

                <div className="pm-actions" style={{ justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button
                    type="button"
                    className="pm-button"
                    onClick={() => setShowCancelModal(false)}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="pm-button pm-primary"
                    disabled={busy}
                    style={{ background: '#dc2626' }}
                  >
                    {busy ? 'Cancelling...' : 'Confirm Cancellation'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Refund Payment */}
        {showRefundModal && targetRefundBill && (
          <div className="pm-modal-overlay" onClick={() => setShowRefundModal(false)}>
            <div className="pm-modal" onClick={(e) => e.stopPropagation()}>
              <div className="pm-modal-header">
                <h2>
                  <FiDollarSign /> Refund Bill #{targetRefundBill.id || targetRefundBill.billId}
                </h2>
                <button
                  type="button"
                  className="pm-modal-close"
                  onClick={() => setShowRefundModal(false)}
                >
                  <FiX />
                </button>
              </div>

              <form onSubmit={handleConfirmRefund} className="pm-form-grid">
                <label className="pm-field">
                  <span>Refund Amount (₹) *</span>
                  <input
                    type="number"
                    className="pm-input"
                    min="1"
                    step="0.01"
                    value={refundAmountVal}
                    onChange={(e) => setRefundAmountVal(e.target.value)}
                    required
                  />
                </label>

                <label className="pm-field">
                  <span>Refund Reason</span>
                  <input
                    type="text"
                    className="pm-input"
                    placeholder="Enter reason for refund..."
                    value={refundReasonVal}
                    onChange={(e) => setRefundReasonVal(e.target.value)}
                    required
                  />
                </label>

                <div className="pm-actions" style={{ justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button
                    type="button"
                    className="pm-button"
                    onClick={() => setShowRefundModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="pm-button pm-primary"
                    disabled={busy}
                  >
                    {busy ? 'Processing...' : 'Issue Refund'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PharmacistLayout>
  )
}
