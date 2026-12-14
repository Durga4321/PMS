import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertCircle,
  FiBookmark,
  FiCalendar,
  FiCheckCircle,
  FiCreditCard,
  FiDownload,
  FiEye,
  FiFileText,
  FiPlayCircle,
  FiPrinter,
  FiRefreshCw,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import {
  API_ASSET_BASE_URL,
  downloadBillInvoicePdf,
  getBill,
  getBillPaymentHistory,
  getBillPaymentStatus,
  getDispensingDraft,
  getDispensingPrescriptionDetails,
  getPharmacyPrescription,
  getPharmacyPrescriptions,
  isAbortError,
  listBills,
  listDispensingDrafts,
  pharmacyTenantContext,
} from '../../config/api'
import {
  SAVED_REFERENCE_STATUS_FILTERS,
  SAVED_REFERENCE_TABS,
  buildSavedReferencesCollection,
  extractArrayEnvelope,
  extractPaginationMeta,
  filterSavedReferences,
  isRecordReadOnly,
  resolveSafeAttachmentUrl,
} from './savedReferencesModel'
import { usePharmacistSettings } from './pharmacistSettingsStorage'

const SERVER_PAGE_SIZE = 50

function formatSavedDateTime(raw) {
  if (!raw) return '—'
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return String(raw)
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function friendlyErrorMessage(err) {
  const status = err?.status || err?.statusCode
  if (status === 401) return 'Session expired. Please log in again to view saved references.'
  if (status === 403) return 'You do not have permission to view saved references for this branch.'
  if (status === 404) return 'Requested saved reference endpoint or record was not found.'
  if (status === 500 || status === 502 || status === 503) {
    return err?.message || `Server error (${status}) while loading saved references. Please try again.`
  }
  return err?.message || 'Unable to load saved references from the server.'
}

function statusBadgeTone(key) {
  switch (key) {
    case 'paid':
    case 'bill_generated':
      return 'is-success'
    case 'partially_paid':
    case 'prescription_saved':
      return 'is-info'
    case 'payment_pending':
    case 'draft':
      return 'is-warning'
    case 'cancelled':
    case 'refunded':
      return 'is-danger'
    default:
      return 'is-muted'
  }
}

function extractMedicinesFromDetail(detail) {
  if (!detail || typeof detail !== 'object') return []
  const inner = detail.data?.prescription || detail.data?.bill || detail.data || detail.prescription || detail.bill || detail
  for (const key of ['medicines', 'Medicines', 'items', 'Items', 'prescriptionItems', 'PrescriptionItems', 'billItems', 'lines']) {
    if (Array.isArray(inner?.[key])) return inner[key]
  }
  return []
}

function SavedReferencesPanel({
  open,
  onClose,
  onResumeDraft,
  resumingDraftId,
  refreshToken = 0,
  currency,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rawDatasets, setRawDatasets] = useState({ drafts: [], prescriptions: [], bills: [] })
  const [serverHasMore, setServerHasMore] = useState(false)
  const [loadedSearchKey, setLoadedSearchKey] = useState(null)

  const [detailModal, setDetailModal] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [downloadingBillId, setDownloadingBillId] = useState('')

  const [tenant, setTenant] = useState(() => pharmacyTenantContext('pharmacist'))

  const fetchSeqRef = useRef(0)
  const listAbortRef = useRef(null)
  const detailAbortRef = useRef(null)
  const debouncedQueryRef = useRef(debouncedQuery)

  useEffect(() => {
    debouncedQueryRef.current = debouncedQuery
  }, [debouncedQuery])

  // Debounce search input (~300ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  // Clear cached lists when pharmacy/branch context changes or user logs out
  useEffect(() => {
    const resetContext = () => {
      listAbortRef.current?.abort()
      detailAbortRef.current?.abort()
      setRawDatasets({ drafts: [], prescriptions: [], bills: [] })
      setError('')
      setDetailModal(null)
      setLoadedSearchKey(null)
      setTenant(pharmacyTenantContext('pharmacist'))
    }
    const handleStorage = (event) => {
      if (event?.key && !['workingPharmacyId', 'workingBranchId', 'pharmacistToken', 'pharmacistAssignment'].includes(event.key)) {
        return
      }
      resetContext()
    }
    window.addEventListener('pms:auth-logout', resetContext)
    window.addEventListener('pms:tenant-updated', resetContext)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('pms:auth-logout', resetContext)
      window.removeEventListener('pms:tenant-updated', resetContext)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const loadReferences = useCallback(async ({ search = '', serverPage = 1, append = false } = {}) => {
    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller
    const seq = ++fetchSeqRef.current

    setLoading(true)
    setError('')

    const q = String(search || '').trim()
    const params = {
      page: serverPage,
      pageSize: SERVER_PAGE_SIZE,
      ...(q ? { search: q, q } : {}),
    }

    try {
      const [draftsRes, rxRes, billsRes] = await Promise.allSettled([
        listDispensingDrafts(params, { signal: controller.signal, cache: 'no-store' }),
        getPharmacyPrescriptions(params, { signal: controller.signal, cache: 'no-store' }),
        listBills(params, { signal: controller.signal, cache: 'no-store' }),
      ])

      if (controller.signal.aborted || seq !== fetchSeqRef.current) return

      const results = [draftsRes, rxRes, billsRes]
      const nonAbortedErrors = results
        .filter((r) => r.status === 'rejected' && !isAbortError(r.reason))
        .map((r) => r.reason)

      if (nonAbortedErrors.length === results.length) {
        setError(friendlyErrorMessage(nonAbortedErrors[0]))
        if (!append) setRawDatasets({ drafts: [], prescriptions: [], bills: [] })
        return
      }

      const nextDrafts = draftsRes.status === 'fulfilled'
        ? extractArrayEnvelope(draftsRes.value, ['drafts', 'Drafts'])
        : []
      const nextRx = rxRes.status === 'fulfilled'
        ? extractArrayEnvelope(rxRes.value, ['prescriptions', 'Prescriptions'])
        : []
      const nextBills = billsRes.status === 'fulfilled'
        ? extractArrayEnvelope(billsRes.value, ['bills', 'Bills'])
        : []

      const draftsMeta = draftsRes.status === 'fulfilled' ? extractPaginationMeta(draftsRes.value, nextDrafts.length) : { hasMore: false }
      const rxMeta = rxRes.status === 'fulfilled' ? extractPaginationMeta(rxRes.value, nextRx.length) : { hasMore: false }
      const billsMeta = billsRes.status === 'fulfilled' ? extractPaginationMeta(billsRes.value, nextBills.length) : { hasMore: false }

      setServerHasMore(Boolean(draftsMeta.hasMore || rxMeta.hasMore || billsMeta.hasMore))
      setLoadedSearchKey(q)
      setTenant(pharmacyTenantContext('pharmacist'))

      if (append) {
        setRawDatasets((prev) => ({
          drafts: [...prev.drafts, ...nextDrafts],
          prescriptions: [...prev.prescriptions, ...nextRx],
          bills: [...prev.bills, ...nextBills],
        }))
      } else {
        setRawDatasets({
          drafts: nextDrafts,
          prescriptions: nextRx,
          bills: nextBills,
        })
      }

      if (nonAbortedErrors.length > 0 && nextDrafts.length === 0 && nextRx.length === 0 && nextBills.length === 0) {
        setError(friendlyErrorMessage(nonAbortedErrors[0]))
      }
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err) && seq === fetchSeqRef.current) {
        setError(friendlyErrorMessage(err))
      }
    } finally {
      if (!controller.signal.aborted && seq === fetchSeqRef.current) {
        setLoading(false)
      }
    }
  }, [])

  // Fetch when opened or auto-refresh token increments
  useEffect(() => {
    if (!open) return undefined
    const timer = window.setTimeout(() => {
      loadReferences({ search: debouncedQueryRef.current })
    }, 0)
    return () => {
      window.clearTimeout(timer)
      listAbortRef.current?.abort()
    }
  }, [open, refreshToken, loadReferences])

  // Debounced server search only when query changed after initial open and server indicates more pages
  useEffect(() => {
    if (!open || loadedSearchKey === null) return undefined
    if (debouncedQuery === loadedSearchKey) return undefined
    if (!serverHasMore && loadedSearchKey === '') return undefined
    const timer = window.setTimeout(() => {
      loadReferences({ search: debouncedQuery })
    }, 0)
    return () => {
      window.clearTimeout(timer)
      listAbortRef.current?.abort()
    }
  }, [open, debouncedQuery, loadedSearchKey, serverHasMore, loadReferences])

  useEffect(() => {
    return () => {
      listAbortRef.current?.abort()
      detailAbortRef.current?.abort()
    }
  }, [])

  const collection = useMemo(
    () => buildSavedReferencesCollection({
      drafts: rawDatasets.drafts,
      prescriptions: rawDatasets.prescriptions,
      bills: rawDatasets.bills,
      tenant,
    }),
    [rawDatasets, tenant]
  )

  const currentTabRecords = collection[activeTab] || collection.all

  const filteredRecords = useMemo(
    () =>
      filterSavedReferences(currentTabRecords, {
        query: debouncedQuery,
        statusFilter,
        startDate,
        endDate,
      }),
    [currentTabRecords, debouncedQuery, statusFilter, startDate, endDate]
  )

  const pharmacistSettings = usePharmacistSettings()
  const rowsPerPage = pharmacistSettings?.dashboard?.itemsPerPage || 8
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / rowsPerPage))
  const safePage = Math.min(page, totalPages)
  const pageStart = (safePage - 1) * rowsPerPage
  const paginatedRecords = useMemo(
    () => filteredRecords.slice(pageStart, pageStart + rowsPerPage),
    [filteredRecords, pageStart, rowsPerPage]
  )

  const openDraftPreview = useCallback(async (record) => {
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller
    setDetailModal({ type: 'draft', record, detail: record.raw, medicines: extractMedicinesFromDetail(record.raw) })
    setDetailLoading(true)
    setDetailError('')

    try {
      const response = await getDispensingDraft(record.draftId, { signal: controller.signal })
      if (controller.signal.aborted) return
      const payload = response?.data || response || {}
      setDetailModal({
        type: 'draft',
        record,
        detail: payload,
        medicines: extractMedicinesFromDetail(payload),
      })
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setDetailError(friendlyErrorMessage(err))
      }
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false)
    }
  }, [])

  const openPrescriptionPreview = useCallback(async (record) => {
    const rxId = record.prescriptionId
    if (!rxId) return
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller
    setDetailModal({
      type: 'prescription',
      record,
      detail: record.raw,
      medicines: extractMedicinesFromDetail(record.raw),
    })
    setDetailLoading(true)
    setDetailError('')

    try {
      let response = null
      try {
        response = await getDispensingPrescriptionDetails(rxId, { signal: controller.signal })
      } catch (primaryErr) {
        if (controller.signal.aborted || isAbortError(primaryErr)) throw primaryErr
        response = await getPharmacyPrescription(rxId, { signal: controller.signal })
      }
      if (controller.signal.aborted) return
      const payload = response?.data?.prescription || response?.data || response?.prescription || response || {}
      setDetailModal({
        type: 'prescription',
        record,
        detail: payload,
        medicines: extractMedicinesFromDetail(payload),
      })
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setDetailError(friendlyErrorMessage(err))
      }
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false)
    }
  }, [])

  const openBillPreview = useCallback(async (record, { focusPayment = false, autoPrint = false } = {}) => {
    const billId = record.billId
    if (!billId) return
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller
    setDetailModal({
      type: 'bill',
      focusPayment,
      record,
      detail: record.raw,
      paymentStatus: null,
      paymentHistory: [],
      medicines: extractMedicinesFromDetail(record.raw),
    })
    setDetailLoading(true)
    setDetailError('')

    try {
      const [billRes, statusRes, historyRes, rxRes] = await Promise.allSettled([
        getBill(billId, { signal: controller.signal }),
        getBillPaymentStatus(billId, { signal: controller.signal }),
        getBillPaymentHistory(billId, { signal: controller.signal }),
        record.prescriptionId
          ? getDispensingPrescriptionDetails(record.prescriptionId, { signal: controller.signal }).catch(() =>
              getPharmacyPrescription(record.prescriptionId, { signal: controller.signal })
            )
          : Promise.resolve(null),
      ])

      if (controller.signal.aborted) return

      const failed = [billRes, statusRes, historyRes].filter((r) => r.status === 'rejected' && !isAbortError(r.reason))
      if (failed.length === 3) {
        setDetailError(friendlyErrorMessage(failed[0].reason))
        return
      }

      const billPayload = billRes.status === 'fulfilled'
        ? (billRes.value?.data?.bill || billRes.value?.data || billRes.value?.bill || billRes.value || {})
        : record.raw
      const statusPayload = statusRes.status === 'fulfilled'
        ? (statusRes.value?.data || statusRes.value || null)
        : null
      const histPayload = historyRes.status === 'fulfilled'
        ? extractArrayEnvelope(historyRes.value, ['history', 'transactions', 'payments'])
        : []
      const rxPayload = rxRes.status === 'fulfilled' && rxRes.value
        ? (rxRes.value?.data?.prescription || rxRes.value?.data || rxRes.value?.prescription || rxRes.value)
        : null

      const billMeds = extractMedicinesFromDetail(billPayload)
      const rxMeds = extractMedicinesFromDetail(rxPayload)

      setDetailModal({
        type: 'bill',
        focusPayment,
        record,
        detail: billPayload,
        paymentStatus: statusPayload,
        paymentHistory: histPayload,
        medicines: billMeds.length > 0 ? billMeds : rxMeds,
      })

      if (autoPrint && typeof window !== 'undefined' && typeof window.print === 'function') {
        window.setTimeout(() => {
          window.print()
        }, 80)
      }
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setDetailError(friendlyErrorMessage(err))
      }
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false)
    }
  }, [])

  async function handleDownloadBill(billId) {
    if (!billId || downloadingBillId) return
    setDownloadingBillId(String(billId))
    try {
      await downloadBillInvoicePdf(billId)
      showToast?.(`Invoice PDF for Bill #${billId} downloaded!`)
    } catch (err) {
      showToast?.(err?.message || `Unable to download Bill #${billId} PDF.`, 'error')
    } finally {
      setDownloadingBillId('')
    }
  }

  function clearAllFilters() {
    setSearchInput('')
    setDebouncedQuery('')
    setStatusFilter('all')
    setStartDate('')
    setEndDate('')
    setPage(1)
  }

  useEffect(() => {
    if (!detailModal) return undefined
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        detailAbortRef.current?.abort()
        setDetailModal(null)
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [detailModal])

  if (!open) return null

  const modalPhotoUrl = resolveSafeAttachmentUrl(
    detailModal?.detail?.photoUrl ||
    detailModal?.detail?.prescriptionPhotoUrl ||
    detailModal?.detail?.attachmentUrl ||
    detailModal?.record?.photoUrl,
    API_ASSET_BASE_URL
  )

  return (
    <section className="rx-card rx-references" aria-labelledby="rx-saved-references-title">
      <div className="rx-ref-header">
        <div>
          <h2 id="rx-saved-references-title">
            <FiBookmark />
            <span>Saved References</span>
            <span className="rx-ref-count-pill">{collection.all.length}</span>
          </h2>
          <p className="rx-ref-subtitle">
            Server-saved dispensing drafts, completed prescriptions, and generated bills for your authorized branch.
          </p>
        </div>
        <div className="rx-ref-header-actions">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadReferences({ search: debouncedQuery })}
            aria-label="Refresh saved references"
          >
            <FiRefreshCw className={loading ? 'rx-spin' : undefined} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button type="button" onClick={onClose} aria-label="Close Saved References">
            <FiX />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="rx-ref-tabs" role="tablist" aria-label="Saved Reference Categories">
        {SAVED_REFERENCE_TABS.map((t) => {
          const tabCount = (collection[t.id] || []).length
          const isActive = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`rx-ref-tab${isActive ? ' is-active' : ''}`}
              onClick={() => {
                setActiveTab(t.id)
                setPage(1)
              }}
            >
              <span>{t.label}</span>
              <span className="rx-ref-tab-badge">{tabCount}</span>
            </button>
          )
        })}
      </div>

      {/* Search & Filters */}
      <div className="rx-ref-toolbar">
        <div className="rx-ref-search">
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by Reference ID, Prescription ID, Bill ID, Patient, or Mobile..."
            aria-label="Search saved references"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          aria-label="Filter by status"
        >
          {SAVED_REFERENCE_STATUS_FILTERS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label className="rx-ref-date-field">
          <FiCalendar aria-hidden="true" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value)
              setPage(1)
            }}
            aria-label="From date"
            title="From date"
          />
        </label>

        <label className="rx-ref-date-field">
          <FiCalendar aria-hidden="true" />
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value)
              setPage(1)
            }}
            aria-label="To date"
            title="To date"
          />
        </label>

        {(searchInput || statusFilter !== 'all' || startDate || endDate) ? (
          <button type="button" onClick={clearAllFilters}>
            Clear Filters
          </button>
        ) : null}
      </div>

      {/* Loading / Error / Empty / Table States */}
      {loading && currentTabRecords.length === 0 ? (
        <div className="rx-ref-skeleton" role="status" aria-label="Loading saved references">
          <div className="rx-ref-skeleton-row" />
          <div className="rx-ref-skeleton-row" />
          <div className="rx-ref-skeleton-row" />
        </div>
      ) : error && currentTabRecords.length === 0 ? (
        <div className="rx-ref-state is-error" role="alert">
          <FiAlertCircle />
          <div>
            <strong>Unable to load saved references</strong>
            <p>{error}</p>
          </div>
          <button type="button" onClick={() => loadReferences({ search: debouncedQuery })}>
            <FiRefreshCw /> Retry
          </button>
        </div>
      ) : (
        <>
          {error ? (
            <div className="rx-ref-inline-warn" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => loadReferences({ search: debouncedQuery })}>Retry</button>
            </div>
          ) : null}

          <div className="rx-table-scroll rx-ref-table-wrap">
            <table className="rx-ref-table">
              <thead>
                <tr>
                  <th>Reference ID</th>
                  <th>Prescription ID</th>
                  <th>Bill ID</th>
                  <th>Patient Name</th>
                  <th>Mobile Number</th>
                  <th>Saved Date &amp; Time</th>
                  <th>No. of Medicines</th>
                  <th>Total Amount</th>
                  <th>Payment Status</th>
                  <th>Reference Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRecords.length > 0 ? (
                  paginatedRecords.map((item) => {
                    const isDraft = item.isEditableDraft
                    const hasRx = Boolean(item.prescriptionId)
                    const hasBill = Boolean(item.billId)
                    const isResumingThis = resumingDraftId === item.draftId
                    const isDownloadingThis = downloadingBillId === item.billId

                    return (
                      <tr key={item.key}>
                        <td><strong>{item.referenceId}</strong></td>
                        <td>{item.prescriptionId ? `#${item.prescriptionId}` : '—'}</td>
                        <td>{item.billId ? `#${item.billId}` : '—'}</td>
                        <td><span translate="no">{item.patientName}</span></td>
                        <td>{item.mobileNumber || '—'}</td>
                        <td>{formatSavedDateTime(item.savedAtRaw)}</td>
                        <td>{item.medicineCount !== null ? item.medicineCount : '—'}</td>
                        <td className="rx-line-amount">{item.totalAmount !== null ? currency(item.totalAmount) : '—'}</td>
                        <td>
                          {item.paymentStatusKey === 'none' ? (
                            '—'
                          ) : (
                            <span className={`rx-ref-badge ${statusBadgeTone(item.paymentStatusKey)}`}>
                              {item.paymentStatusLabel}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`rx-ref-badge ${statusBadgeTone(item.referenceStatusKey)}`}>
                            {item.referenceStatusLabel}
                          </span>
                        </td>
                        <td>
                          <div className="rx-ref-actions">
                            {isDraft ? (
                              <>
                                <button
                                  type="button"
                                  className="rx-ref-action-btn"
                                  onClick={() => openDraftPreview(item)}
                                  title="View saved draft"
                                >
                                  <FiEye /> View Draft
                                </button>
                                <button
                                  type="button"
                                  className="rx-primary rx-ref-action-btn"
                                  disabled={Boolean(resumingDraftId)}
                                  onClick={() => onResumeDraft?.(item.draftId)}
                                  title="Resume incomplete draft"
                                >
                                  <FiPlayCircle /> {isResumingThis ? 'Resuming...' : 'Resume Draft'}
                                </button>
                              </>
                            ) : (
                              <>
                                {hasRx ? (
                                  <button
                                    type="button"
                                    className="rx-ref-action-btn"
                                    onClick={() => openPrescriptionPreview(item)}
                                    title="View prescription details (read-only)"
                                  >
                                    <FiFileText /> View Prescription
                                  </button>
                                ) : null}
                                {hasBill ? (
                                  <>
                                    <button
                                      type="button"
                                      className="rx-ref-action-btn"
                                      onClick={() => openBillPreview(item)}
                                      title="View bill details (read-only)"
                                    >
                                      <FiEye /> View Bill
                                    </button>
                                    <button
                                      type="button"
                                      className="rx-ref-action-btn"
                                      onClick={() => openBillPreview(item, { focusPayment: true })}
                                      title="View live payment status"
                                    >
                                      <FiCreditCard /> Payment Status
                                    </button>
                                    <button
                                      type="button"
                                      className="rx-ref-action-btn"
                                      onClick={() => openBillPreview(item, { autoPrint: true })}
                                      title="Print bill"
                                    >
                                      <FiPrinter /> Print Bill
                                    </button>
                                    <button
                                      type="button"
                                      className="rx-ref-action-btn"
                                      disabled={Boolean(downloadingBillId)}
                                      onClick={() => handleDownloadBill(item.billId)}
                                      title="Download invoice PDF"
                                    >
                                      <FiDownload /> {isDownloadingThis ? 'Downloading...' : 'Download Bill'}
                                    </button>
                                  </>
                                ) : null}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={11} className="rx-ref-empty-cell">
                      No saved references found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="rx-ref-footer">
            <span>
              Showing {filteredRecords.length ? pageStart + 1 : 0} to {Math.min(pageStart + paginatedRecords.length, filteredRecords.length)} of {filteredRecords.length} references
            </span>
            <div className="rx-ref-pagination-btns">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>Page {safePage} / {totalPages}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
              {serverHasMore ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => loadReferences({
                    search: debouncedQuery,
                    serverPage: Math.floor(collection.all.length / SERVER_PAGE_SIZE) + 1,
                    append: true,
                  })}
                >
                  Load More
                </button>
              ) : null}
            </div>
          </div>
        </>
      )}

      {/* Read-only Reference / Bill / Draft Inspection Modal */}
      {detailModal ? (
        <div
          className="rx-ref-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rx-ref-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              detailAbortRef.current?.abort()
              setDetailModal(null)
            }
          }}
        >
          <div className={`rx-ref-modal${detailModal.type === 'bill' ? ' rx-printable-bill' : ''}`}>
            <header className="rx-ref-modal-head">
              <div>
                <h3 id="rx-ref-modal-title">
                  {detailModal.type === 'draft'
                    ? `Saved Draft #${detailModal.record.draftId}`
                    : detailModal.type === 'bill'
                      ? `Bill #${detailModal.record.billId} (Read-Only)`
                      : `Prescription #${detailModal.record.prescriptionId} (Read-Only)`}
                </h3>
                <p>
                  {detailModal.record.referenceId} · Saved {formatSavedDateTime(detailModal.record.savedAtRaw)}
                </p>
              </div>
              <button
                type="button"
                className="no-print"
                aria-label="Close reference details"
                onClick={() => {
                  detailAbortRef.current?.abort()
                  setDetailModal(null)
                }}
              >
                <FiX />
              </button>
            </header>

            {detailLoading ? (
              <p className="rx-ref-modal-status" role="status">Loading details...</p>
            ) : detailError ? (
              <div className="rx-ref-inline-warn" role="alert">
                <span>{detailError}</span>
              </div>
            ) : null}

            <div className="rx-ref-modal-grid">
              <div>
                <span>Patient</span>
                <strong translate="no">{detailModal.record.patientName}</strong>
              </div>
              <div>
                <span>Mobile</span>
                <strong>{detailModal.record.mobileNumber || '—'}</strong>
              </div>
              <div>
                <span>Doctor</span>
                <strong>{detailModal.detail?.doctorName || detailModal.record.doctorName || '—'}</strong>
              </div>
              <div>
                <span>Status</span>
                <span className={`rx-ref-badge ${statusBadgeTone(detailModal.record.referenceStatusKey)}`}>
                  {detailModal.record.referenceStatusLabel}
                </span>
              </div>
            </div>

            {modalPhotoUrl ? (
              <div className="rx-ref-photo-box">
                <img src={modalPhotoUrl} alt="Saved prescription attachment" />
              </div>
            ) : null}

            {detailModal.type === 'bill' ? (
              <div className={`rx-ref-payment-summary${detailModal.focusPayment ? ' is-highlighted' : ''}`}>
                <h4><FiCreditCard /> Payment Status</h4>
                <div className="rx-ref-payment-metrics">
                  <div>
                    <span>Grand Total</span>
                    <strong>
                      {currency(Number(
                        detailModal.paymentStatus?.grandTotal ??
                        detailModal.detail?.grandTotal ??
                        detailModal.detail?.totalAmount ??
                        detailModal.record.totalAmount ??
                        0
                      ))}
                    </strong>
                  </div>
                  <div>
                    <span>Paid Amount</span>
                    <strong>
                      {currency(Number(
                        detailModal.paymentStatus?.paidAmount ??
                        detailModal.detail?.paidAmount ??
                        detailModal.record.paidAmount ??
                        0
                      ))}
                    </strong>
                  </div>
                  <div>
                    <span>Balance Due</span>
                    <strong>
                      {currency(Number(
                        detailModal.paymentStatus?.balanceDue ??
                        detailModal.detail?.balanceDue ??
                        detailModal.record.balanceDue ??
                        0
                      ))}
                    </strong>
                  </div>
                  <div>
                    <span>Payment State</span>
                    <span className={`rx-ref-badge ${statusBadgeTone(detailModal.record.paymentStatusKey)}`}>
                      {detailModal.paymentStatus?.status || detailModal.record.paymentStatusLabel}
                    </span>
                  </div>
                </div>

                {detailModal.paymentHistory?.length > 0 ? (
                  <div className="rx-ref-history-list">
                    <strong>Payment History</strong>
                    <ul>
                      {detailModal.paymentHistory.map((tx, idx) => (
                        <li key={tx.paymentId || tx.id || idx}>
                          <span>
                            <FiCheckCircle /> {tx.paymentMethod || tx.method || tx.mode || 'Payment'}
                            {tx.transactionReference ? ` (${tx.transactionReference})` : ''}
                          </span>
                          <span>{formatSavedDateTime(tx.paidAt || tx.createdAt)}</span>
                          <strong>{currency(Number(tx.amount || 0))} · {tx.status || 'Recorded'}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="rx-ref-modal-meds">
              <h4>Medicines ({detailModal.medicines?.length ?? 0})</h4>
              {detailModal.medicines?.length > 0 ? (
                <table className="rx-ref-mini-table">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Strength</th>
                      <th>Schedule</th>
                      <th>Days</th>
                      <th>Qty</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailModal.medicines.map((m, i) => {
                      const qty = Number(m.remainingQuantity ?? m.quantity ?? m.prescribedQuantity ?? 0)
                      const unitPrice = Number(m.unitPrice ?? m.price ?? 0)
                      const lineTotal = Number(m.totalAmount ?? m.lineTotal ?? qty * unitPrice)
                      const dosage = m.dosage || `${m.morning ?? 0}-${m.afternoon ?? 0}-${m.evening ?? 0}`
                      return (
                        <tr key={m.prescriptionItemId || m.medicineId || i}>
                          <td translate="no">{m.medicineName || m.name || '—'}</td>
                          <td>{m.strength || '—'}</td>
                          <td>{dosage}</td>
                          <td>{m.durationDays ?? m.days ?? '—'}</td>
                          <td>{qty || '—'}</td>
                          <td>{Number.isFinite(lineTotal) && lineTotal > 0 ? currency(lineTotal) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="rx-ref-modal-empty">No medicine line items returned for this reference.</p>
              )}
            </div>

            <footer className="rx-ref-modal-footer no-print">
              {detailModal.type === 'draft' && !isRecordReadOnly(detailModal.record) ? (
                <button
                  type="button"
                  className="rx-primary"
                  disabled={Boolean(resumingDraftId)}
                  onClick={() => {
                    setDetailModal(null)
                    onResumeDraft?.(detailModal.record.draftId)
                  }}
                >
                  <FiPlayCircle /> Resume Draft
                </button>
              ) : null}

              {detailModal.type === 'bill' ? (
                <>
                  <button
                    type="button"
                    onClick={() => window.print()}
                  >
                    <FiPrinter /> Print Bill
                  </button>
                  <button
                    type="button"
                    className="rx-primary"
                    disabled={Boolean(downloadingBillId)}
                    onClick={() => handleDownloadBill(detailModal.record.billId)}
                  >
                    <FiDownload /> {downloadingBillId === detailModal.record.billId ? 'Downloading...' : 'Download Bill PDF'}
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  detailAbortRef.current?.abort()
                  setDetailModal(null)
                }}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </section>
  )
}

export default memo(SavedReferencesPanel)
