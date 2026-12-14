export const SAVED_REFERENCE_TABS = [
  { id: 'all', label: 'All References' },
  { id: 'drafts', label: 'Saved Drafts' },
  { id: 'prescriptions', label: 'Prescriptions' },
  { id: 'bills', label: 'Generated Bills' },
]

export const SAVED_REFERENCE_STATUS_FILTERS = [
  { value: 'all', label: 'All References' },
  { value: 'draft', label: 'Draft' },
  { value: 'prescription_saved', label: 'Prescription Saved' },
  { value: 'bill_generated', label: 'Bill Generated' },
  { value: 'payment_pending', label: 'Payment Pending' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'paid', label: 'Paid' },
]

function firstDefined(...values) {
  for (const val of values) {
    if (val !== undefined && val !== null && val !== '') return val
  }
  return undefined
}

function toCleanId(value) {
  if (value === undefined || value === null) return ''
  const str = String(value).trim()
  if (!str || str === 'null' || str === 'undefined' || str === '0') return ''
  return str
}

function toFiniteNumber(value) {
  if (value === undefined || value === null || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function toTimestamp(rawDate) {
  if (!rawDate) return 0
  const parsed = new Date(rawDate).getTime()
  return Number.isFinite(parsed) ? parsed : 0
}

function extractMedicineCount(record) {
  if (!record || typeof record !== 'object') return null
  const explicitCount = firstDefined(
    record.medicineCount,
    record.MedicineCount,
    record.medicinesCount,
    record.MedicinesCount,
    record.itemCount,
    record.ItemCount,
    record.itemsCount,
    record.ItemsCount,
    record.totalMedicines,
    record.TotalMedicines
  )
  const numericCount = toFiniteNumber(explicitCount)
  if (numericCount !== null && numericCount >= 0) return Math.trunc(numericCount)

  for (const key of ['medicines', 'Medicines', 'items', 'Items', 'prescriptionItems', 'PrescriptionItems', 'billItems', 'lines']) {
    if (Array.isArray(record[key])) return record[key].length
  }
  return null
}

function computeAmountFromMedicines(record) {
  if (!record || typeof record !== 'object') return null
  for (const key of ['medicines', 'Medicines', 'items', 'Items', 'prescriptionItems', 'PrescriptionItems', 'billItems', 'lines']) {
    const arr = record[key]
    if (!Array.isArray(arr) || arr.length === 0) continue
    let hasPricedItem = false
    let cents = 0
    for (const item of arr) {
      const qty = toFiniteNumber(firstDefined(item.quantity, item.Quantity, item.prescribedQuantity, item.qty))
      const price = toFiniteNumber(firstDefined(item.unitPrice, item.UnitPrice, item.price, item.sellingPrice, item.rate))
      const lineTotal = toFiniteNumber(firstDefined(item.totalAmount, item.lineTotal, item.amount, item.subtotal))
      if (lineTotal !== null) {
        hasPricedItem = true
        cents += Math.round(lineTotal * 100)
      } else if (qty !== null && price !== null) {
        hasPricedItem = true
        cents += Math.round(qty * price * 100)
      }
    }
    if (hasPricedItem) return cents / 100
  }
  return null
}

export function extractArrayEnvelope(res, extraKeys = []) {
  if (Array.isArray(res)) return res
  if (!res || typeof res !== 'object') return []

  const candidates = [
    res.data?.items,
    res.data?.Items,
    res.items,
    res.Items,
    ...extraKeys.map((k) => res.data?.[k]),
    ...extraKeys.map((k) => res[k]),
    res.data?.results,
    res.results,
    res.data,
    res.Data,
  ]
  for (const list of candidates) {
    if (Array.isArray(list)) return list
  }
  return []
}

export function extractPaginationMeta(res, itemCount = 0) {
  if (!res || typeof res !== 'object') {
    return { total: itemCount, page: 1, pageSize: itemCount || 50, hasMore: false }
  }
  const envelope = res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : res
  const total = toFiniteNumber(firstDefined(envelope.total, envelope.Total, envelope.totalCount, envelope.TotalCount, res.total))
  const page = toFiniteNumber(firstDefined(envelope.page, envelope.Page, envelope.currentPage)) || 1
  const pageSize = toFiniteNumber(firstDefined(envelope.pageSize, envelope.PageSize, envelope.limit)) || 50
  const explicitHasMore = firstDefined(envelope.hasMore, envelope.HasMore, res.hasMore)
  const hasMore =
    typeof explicitHasMore === 'boolean'
      ? explicitHasMore
      : total !== null
        ? page * pageSize < total
        : false

  return {
    total: total !== null ? total : itemCount,
    page,
    pageSize,
    hasMore,
  }
}

export function matchesAuthorizedContext(raw, tenant = {}) {
  if (!raw || typeof raw !== 'object') return false
  const recordPharmacyId = toCleanId(firstDefined(raw.pharmacyId, raw.PharmacyId, raw.pharmacy?.id))
  const recordBranchId = toCleanId(firstDefined(raw.branchId, raw.BranchId, raw.branch?.id, raw.pharmacyBranchId))

  const tenantPharmacyId = toCleanId(tenant.pharmacyId)
  const tenantBranchId = toCleanId(tenant.branchId)

  if (tenantPharmacyId && recordPharmacyId && recordPharmacyId !== tenantPharmacyId) {
    return false
  }
  if (tenantBranchId && recordBranchId && recordBranchId !== tenantBranchId) {
    return false
  }
  return true
}

export function normalizePaymentStatusInfo(rawStatus, { hasBill = false, balanceDue = null, paidAmount = null, totalAmount = null } = {}) {
  const raw = String(rawStatus || '').trim()
  const lower = raw.toLowerCase()

  if (lower.includes('partial')) {
    return { key: 'partially_paid', label: 'Partially Paid' }
  }
  if (lower === 'paid' || lower === 'completed' || lower === 'settled' || lower === 'success') {
    return { key: 'paid', label: 'Paid' }
  }
  if (lower.includes('refund')) {
    return { key: 'refunded', label: raw || 'Refunded' }
  }
  if (lower.includes('cancel')) {
    return { key: 'cancelled', label: raw || 'Cancelled' }
  }
  if (
    lower === 'unpaid' ||
    lower.includes('pending') ||
    lower.includes('due') ||
    lower.includes('await')
  ) {
    return { key: 'payment_pending', label: 'Payment Pending' }
  }

  if (hasBill) {
    if (balanceDue !== null && totalAmount !== null && totalAmount > 0 && balanceDue <= 0) {
      return { key: 'paid', label: 'Paid' }
    }
    if (paidAmount !== null && paidAmount > 0 && (balanceDue === null || balanceDue > 0)) {
      return { key: 'partially_paid', label: 'Partially Paid' }
    }
    if (balanceDue !== null && balanceDue > 0) {
      return { key: 'payment_pending', label: 'Payment Pending' }
    }
    return { key: 'payment_pending', label: raw || 'Payment Pending' }
  }

  return { key: 'none', label: '—' }
}

export function normalizeReferenceStatusInfo(sourceType, rawStatus, { hasBill = false, hasPrescription = false } = {}) {
  const raw = String(rawStatus || '').trim()
  const lower = raw.toLowerCase()

  if (lower.includes('cancel')) {
    return { key: 'cancelled', label: raw || 'Cancelled' }
  }
  if (sourceType === 'draft' && !hasPrescription && !hasBill && lower !== 'submitted') {
    return { key: 'draft', label: 'Draft' }
  }
  if (hasBill || sourceType === 'bill') {
    return { key: 'bill_generated', label: 'Bill Generated' }
  }
  if (hasPrescription || sourceType === 'prescription' || lower === 'submitted' || lower.includes('dispens') || lower === 'pending') {
    return { key: 'prescription_saved', label: 'Prescription Saved' }
  }
  return { key: 'draft', label: raw || 'Draft' }
}

export function normalizeDraftReference(raw) {
  if (!raw || typeof raw !== 'object') return null
  const merged = raw.draft && typeof raw.draft === 'object' ? { ...raw.draft, ...raw } : raw
  const patientObj = merged.patient && typeof merged.patient === 'object' ? merged.patient : {}

  const draftId = toCleanId(firstDefined(merged.draftId, merged.DraftId, merged.id, merged.Id))
  if (!draftId) return null

  const prescriptionId = toCleanId(firstDefined(merged.prescriptionId, merged.PrescriptionId, merged.submittedPrescriptionId))
  const billId = toCleanId(firstDefined(merged.billId, merged.BillId, merged.invoiceId))
  const rawStatus = String(firstDefined(merged.status, merged.Status, merged.draftStatus, 'Draft') || 'Draft').trim()
  const statusLower = rawStatus.toLowerCase()

  if (statusLower === 'deleted' || statusLower === 'discarded') return null

  const patientName = String(firstDefined(
    merged.patientName,
    merged.PatientName,
    patientObj.patientName,
    patientObj.name,
    patientObj.fullName,
    ''
  ) || '').trim() || `Draft #${draftId}`

  const mobileNumber = String(firstDefined(
    merged.phoneNumber,
    merged.PhoneNumber,
    merged.patientPhone,
    merged.PatientPhone,
    merged.mobileNumber,
    merged.mobile,
    patientObj.patientPhone,
    patientObj.phoneNumber,
    patientObj.phone,
    ''
  ) || '').trim()

  const savedAtRaw = firstDefined(
    merged.updatedAt,
    merged.UpdatedAt,
    merged.lastSavedAt,
    merged.savedAt,
    merged.createdAt,
    merged.CreatedAt,
    merged.prescriptionDate,
    patientObj.prescriptionDate
  )

  const medicineCount = extractMedicineCount(merged)
  const totalAmount = firstDefined(
    toFiniteNumber(firstDefined(merged.totalAmount, merged.TotalAmount, merged.grandTotal, merged.GrandTotal, merged.amount)),
    computeAmountFromMedicines(merged)
  ) ?? null

  const isSubmitted = statusLower === 'submitted' || statusLower === 'completed' || statusLower === 'dispensed' || Boolean(prescriptionId)
  const refStatus = normalizeReferenceStatusInfo('draft', rawStatus, { hasBill: Boolean(billId), hasPrescription: isSubmitted })
  const payStatus = normalizePaymentStatusInfo(firstDefined(merged.paymentStatus, merged.PaymentStatus), { hasBill: Boolean(billId), totalAmount })

  return {
    key: `draft:${draftId}`,
    sourceType: 'draft',
    referenceId: String(firstDefined(merged.referenceId, merged.ReferenceId, merged.referenceNumber) || `DRF-${draftId}`),
    draftId,
    prescriptionId,
    billId,
    patientId: toCleanId(firstDefined(merged.patientId, merged.PatientId, merged.publicPatientId, patientObj.patientId, patientObj.id)),
    patientName,
    mobileNumber,
    doctorName: String(firstDefined(merged.doctorName, merged.DoctorName, patientObj.doctorName, '') || '').trim(),
    savedAtRaw: savedAtRaw || '',
    savedTimestamp: toTimestamp(savedAtRaw),
    medicineCount,
    totalAmount,
    paymentStatusKey: payStatus.key,
    paymentStatusLabel: payStatus.label,
    referenceStatusKey: refStatus.key,
    referenceStatusLabel: refStatus.label,
    backendStatus: rawStatus,
    isEditableDraft: !isSubmitted && !billId,
    photoUrl: String(firstDefined(merged.photoUrl, merged.prescriptionPhotoUrl, merged.attachmentUrl, '') || '').trim(),
    pharmacyId: toCleanId(firstDefined(merged.pharmacyId, merged.PharmacyId)),
    branchId: toCleanId(firstDefined(merged.branchId, merged.BranchId)),
    raw: merged,
  }
}

export function normalizePrescriptionReference(raw) {
  if (!raw || typeof raw !== 'object') return null
  const merged = raw.prescription && typeof raw.prescription === 'object' ? { ...raw.prescription, ...raw } : raw
  const patientObj = merged.patient && typeof merged.patient === 'object' ? merged.patient : {}

  const prescriptionId = toCleanId(firstDefined(merged.prescriptionId, merged.PrescriptionId, merged.id, merged.Id))
  if (!prescriptionId) return null

  const draftId = toCleanId(firstDefined(merged.draftId, merged.DraftId, merged.sourceDraftId))
  const billId = toCleanId(firstDefined(merged.billId, merged.BillId, merged.invoiceId))
  const rawStatus = String(firstDefined(merged.status, merged.Status, merged.dispensingStatus, 'Saved') || 'Saved').trim()

  const patientName = String(firstDefined(
    merged.patientName,
    merged.PatientName,
    patientObj.patientName,
    patientObj.name,
    patientObj.fullName,
    ''
  ) || '').trim() || `Prescription #${prescriptionId}`

  const mobileNumber = String(firstDefined(
    merged.patientPhone,
    merged.PatientPhone,
    merged.phoneNumber,
    merged.PhoneNumber,
    merged.mobileNumber,
    merged.mobile,
    patientObj.patientPhone,
    patientObj.phoneNumber,
    patientObj.phone,
    ''
  ) || '').trim()

  const savedAtRaw = firstDefined(
    merged.updatedAt,
    merged.UpdatedAt,
    merged.dispensedAt,
    merged.createdAt,
    merged.CreatedAt,
    merged.prescriptionDate
  )

  const medicineCount = extractMedicineCount(merged)
  const totalAmount = firstDefined(
    toFiniteNumber(firstDefined(merged.totalAmount, merged.TotalAmount, merged.grandTotal, merged.GrandTotal, merged.billAmount, merged.amount)),
    computeAmountFromMedicines(merged)
  ) ?? null

  const refStatus = normalizeReferenceStatusInfo('prescription', rawStatus, { hasBill: Boolean(billId), hasPrescription: true })
  const payStatus = normalizePaymentStatusInfo(firstDefined(merged.paymentStatus, merged.PaymentStatus), {
    hasBill: Boolean(billId),
    balanceDue: toFiniteNumber(firstDefined(merged.balanceDue, merged.BalanceDue)),
    paidAmount: toFiniteNumber(firstDefined(merged.paidAmount, merged.PaidAmount)),
    totalAmount,
  })

  return {
    key: `rx:${prescriptionId}`,
    sourceType: 'prescription',
    referenceId: String(firstDefined(merged.referenceId, merged.ReferenceId, merged.prescriptionNumber, merged.code) || `RX-${prescriptionId}`),
    draftId,
    prescriptionId,
    billId,
    patientId: toCleanId(firstDefined(merged.patientId, merged.PatientId, merged.publicPatientId, patientObj.patientId, patientObj.id)),
    patientName,
    mobileNumber,
    doctorName: String(firstDefined(merged.doctorName, merged.DoctorName, patientObj.doctorName, '') || '').trim(),
    savedAtRaw: savedAtRaw || '',
    savedTimestamp: toTimestamp(savedAtRaw),
    medicineCount,
    totalAmount,
    paymentStatusKey: payStatus.key,
    paymentStatusLabel: payStatus.label,
    referenceStatusKey: refStatus.key,
    referenceStatusLabel: refStatus.label,
    backendStatus: rawStatus,
    isEditableDraft: false,
    photoUrl: String(firstDefined(merged.photoUrl, merged.prescriptionPhotoUrl, merged.attachmentUrl, '') || '').trim(),
    pharmacyId: toCleanId(firstDefined(merged.pharmacyId, merged.PharmacyId)),
    branchId: toCleanId(firstDefined(merged.branchId, merged.BranchId)),
    raw: merged,
  }
}

export function normalizeBillReference(raw) {
  if (!raw || typeof raw !== 'object') return null
  const merged = raw.bill && typeof raw.bill === 'object' ? { ...raw.bill, ...raw } : raw
  const patientObj = merged.patient && typeof merged.patient === 'object' ? merged.patient : {}

  const billId = toCleanId(firstDefined(merged.billId, merged.BillId, merged.id, merged.Id))
  if (!billId) return null

  const prescriptionId = toCleanId(firstDefined(merged.prescriptionId, merged.PrescriptionId))
  const draftId = toCleanId(firstDefined(merged.draftId, merged.DraftId))

  const patientName = String(firstDefined(
    merged.patientName,
    merged.PatientName,
    patientObj.patientName,
    patientObj.name,
    ''
  ) || '').trim() || `Bill #${billId}`

  const mobileNumber = String(firstDefined(
    merged.patientPhone,
    merged.PatientPhone,
    merged.phoneNumber,
    merged.PhoneNumber,
    merged.mobileNumber,
    merged.mobile,
    patientObj.patientPhone,
    patientObj.phoneNumber,
    ''
  ) || '').trim()

  const savedAtRaw = firstDefined(
    merged.updatedAt,
    merged.UpdatedAt,
    merged.billDate,
    merged.createdAt,
    merged.CreatedAt
  )

  const totalAmount = toFiniteNumber(firstDefined(
    merged.grandTotal,
    merged.GrandTotal,
    merged.totalAmount,
    merged.TotalAmount,
    merged.payableAmount,
    merged.amount,
    merged.total
  ))
  const paidAmount = toFiniteNumber(firstDefined(merged.paidAmount, merged.PaidAmount, merged.amountPaid))
  const balanceDue = toFiniteNumber(firstDefined(merged.balanceDue, merged.BalanceDue, merged.remainingBalance))
  const rawPayStatus = firstDefined(merged.paymentStatus, merged.PaymentStatus, merged.status, merged.Status, '')
  const rawRefStatus = firstDefined(merged.billStatus, merged.BillStatus, merged.status, merged.Status, 'Bill Generated')

  const payStatus = normalizePaymentStatusInfo(rawPayStatus, { hasBill: true, balanceDue, paidAmount, totalAmount })
  const refStatus = normalizeReferenceStatusInfo('bill', rawRefStatus, { hasBill: true, hasPrescription: Boolean(prescriptionId) })

  return {
    key: `bill:${billId}`,
    sourceType: 'bill',
    referenceId: String(firstDefined(merged.billNumber, merged.BillNumber, merged.invoiceNumber, merged.referenceId) || `BILL-${billId}`),
    draftId,
    prescriptionId,
    billId,
    patientId: toCleanId(firstDefined(merged.patientId, merged.PatientId, patientObj.id)),
    patientName,
    mobileNumber,
    doctorName: String(firstDefined(merged.doctorName, merged.DoctorName, '') || '').trim(),
    savedAtRaw: savedAtRaw || '',
    savedTimestamp: toTimestamp(savedAtRaw),
    medicineCount: extractMedicineCount(merged),
    totalAmount,
    paidAmount,
    balanceDue,
    paymentStatusKey: payStatus.key,
    paymentStatusLabel: payStatus.label,
    referenceStatusKey: refStatus.key,
    referenceStatusLabel: refStatus.label,
    backendStatus: String(rawRefStatus || '').trim(),
    isEditableDraft: false,
    photoUrl: String(firstDefined(merged.photoUrl, merged.receiptPhotoUrl, '') || '').trim(),
    pharmacyId: toCleanId(firstDefined(merged.pharmacyId, merged.PharmacyId)),
    branchId: toCleanId(firstDefined(merged.branchId, merged.BranchId)),
    raw: merged,
  }
}

export function buildSavedReferencesCollection({ drafts = [], prescriptions = [], bills = [], tenant = {} } = {}) {
  const normDrafts = []
  const draftSeen = new Set()
  for (const raw of drafts) {
    if (!matchesAuthorizedContext(raw, tenant)) continue
    const item = normalizeDraftReference(raw)
    if (item && !draftSeen.has(item.draftId)) {
      draftSeen.add(item.draftId)
      normDrafts.push(item)
    }
  }

  const normPrescriptions = []
  const rxSeen = new Set()
  const rxById = new Map()
  for (const raw of prescriptions) {
    if (!matchesAuthorizedContext(raw, tenant)) continue
    const item = normalizePrescriptionReference(raw)
    if (item && !rxSeen.has(item.prescriptionId)) {
      rxSeen.add(item.prescriptionId)
      rxById.set(item.prescriptionId, item)
      normPrescriptions.push(item)
    }
  }

  const normBills = []
  const billSeen = new Set()
  const billedRxIds = new Set()
  const billedDraftIds = new Set()
  for (const raw of bills) {
    if (!matchesAuthorizedContext(raw, tenant)) continue
    const item = normalizeBillReference(raw)
    if (!item || billSeen.has(item.billId)) continue
    billSeen.add(item.billId)
    const linkedRx = item.prescriptionId ? rxById.get(item.prescriptionId) : null
    const enrichedBill = linkedRx
      ? {
          ...item,
          medicineCount: item.medicineCount ?? linkedRx.medicineCount,
          mobileNumber: item.mobileNumber || linkedRx.mobileNumber,
          doctorName: item.doctorName || linkedRx.doctorName,
          photoUrl: item.photoUrl || linkedRx.photoUrl,
        }
      : item
    if (enrichedBill.prescriptionId) billedRxIds.add(enrichedBill.prescriptionId)
    if (enrichedBill.draftId) billedDraftIds.add(enrichedBill.draftId)
    normBills.push(enrichedBill)
  }

  const allList = [...normBills]
  const includedDraftIds = new Set(billedDraftIds)
  for (const rx of normPrescriptions) {
    if (rx.draftId) includedDraftIds.add(rx.draftId)
    if (billedRxIds.has(rx.prescriptionId)) continue
    allList.push(rx)
  }
  for (const drf of normDrafts) {
    if (includedDraftIds.has(drf.draftId)) continue
    if (drf.billId && billSeen.has(drf.billId)) continue
    if (drf.prescriptionId && rxSeen.has(drf.prescriptionId)) continue
    allList.push(drf)
  }

  const sortLatestFirst = (a, b) => {
    if (b.savedTimestamp !== a.savedTimestamp) return b.savedTimestamp - a.savedTimestamp
    const numA = Number(a.billId || a.prescriptionId || a.draftId || 0)
    const numB = Number(b.billId || b.prescriptionId || b.draftId || 0)
    return numB - numA
  }

  normDrafts.sort(sortLatestFirst)
  normPrescriptions.sort(sortLatestFirst)
  normBills.sort(sortLatestFirst)
  allList.sort(sortLatestFirst)

  return {
    all: allList,
    drafts: normDrafts,
    prescriptions: normPrescriptions,
    bills: normBills,
  }
}

export function filterSavedReferences(records = [], { query = '', statusFilter = 'all', startDate = '', endDate = '' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  const cleanIdQ = q.replace(/^#/, '')
  const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null
  const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : null

  return records.filter((item) => {
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'draft' && item.referenceStatusKey !== 'draft') return false
      if (statusFilter === 'prescription_saved' && item.referenceStatusKey !== 'prescription_saved') return false
      if (statusFilter === 'bill_generated' && item.referenceStatusKey !== 'bill_generated') return false
      if (statusFilter === 'payment_pending' && item.paymentStatusKey !== 'payment_pending') return false
      if (statusFilter === 'partially_paid' && item.paymentStatusKey !== 'partially_paid') return false
      if (statusFilter === 'paid' && item.paymentStatusKey !== 'paid') return false
    }

    if (startMs !== null || endMs !== null) {
      if (!item.savedTimestamp) return false
      if (startMs !== null && item.savedTimestamp < startMs) return false
      if (endMs !== null && item.savedTimestamp > endMs) return false
    }

    if (q) {
      const haystacks = [
        item.referenceId,
        item.draftId,
        item.prescriptionId,
        item.billId,
        item.patientName,
        item.mobileNumber,
      ]
      const matches = haystacks.some((val) => {
        const lower = String(val || '').toLowerCase()
        return lower && (lower.includes(q) || (cleanIdQ && lower.includes(cleanIdQ)))
      })
      if (!matches) return false
    }

    return true
  })
}

export function isRecordReadOnly(record) {
  if (!record) return true
  if (record.sourceType === 'draft' && record.isEditableDraft) return false
  return true
}

export function resolveSafeAttachmentUrl(rawUrl, assetBaseUrl = '') {
  const raw = String(rawUrl || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return raw.startsWith('/api/') && assetBaseUrl ? `${assetBaseUrl}${raw}` : raw
  }
  return ''
}
