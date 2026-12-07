function recordKey() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}` }

export function newMedicine() {
  return { key: recordKey(), medicineId: null, medicineName: '', strength: '', morning: '', afternoon: '', evening: '', days: '1', quantity: '', unitPrice: '', instructions: '' }
}

export function newPrescription() {
  return { patient: { patientName: '', patientId: '', patientAge: '', patientGender: '', patientPhone: '', doctorName: '', prescriptionDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), notes: '' }, medicines: [newMedicine()], photo: null, prescriptionId: '', billId: '', billAmount: null, paymentComplete: false, paymentMethod: 'Cash', transactionReference: '', requestId: recordKey() }
}

export function updateMedicine(row, field, value) {
  const next = { ...row, [field]: value }
  if (['medicineName', 'strength'].includes(field) && value !== row[field]) next.medicineId = null
  if (['morning', 'afternoon', 'evening', 'days'].includes(field)) {
    const perDay = ['morning', 'afternoon', 'evening'].reduce((sum, key) => sum + (Number(next[key]) || 0), 0)
    if (perDay > 0 && Number(next.days) > 0) {
      next.quantity = String(Math.ceil(perDay * Number(next.days)))
    } else if (perDay === 0) {
      next.quantity = row.quantity || ''
    }
  }
  return next
}

export function prescriptionTotals(medicines) {
  const lines = medicines.map((row) => Math.round(Number(row.quantity || 0) * Number(row.unitPrice || 0) * 100))
  return { quantity: medicines.reduce((sum, row) => sum + Number(row.quantity || 0), 0), amount: lines.reduce((sum, cents) => sum + cents, 0) / 100, lines: lines.map((cents) => cents / 100) }
}

export function validatePrescription(draft) {
  const { patient, medicines } = draft
  if (!patient.patientName?.trim() || !patient.doctorName?.trim()) throw new Error('Enter the patient name and doctor name.')
  if (!patient.patientPhone || !/^\d{10}$/.test(String(patient.patientPhone).trim())) throw new Error('Patient phone number is required and must be exactly 10 digits.')
  if (patient.patientAge !== '' && (!Number.isInteger(Number(patient.patientAge)) || Number(patient.patientAge) < 0 || Number(patient.patientAge) > 130)) throw new Error('Enter a valid patient age.')
  if (!patient.prescriptionDate || !/^\d{4}-\d{2}-\d{2}$/.test(patient.prescriptionDate)) throw new Error('Enter a valid prescription date.')
  if (!medicines.length) throw new Error('Add at least one medicine.')
  for (const [index, row] of medicines.entries()) {
    if (!row.medicineName.trim()) throw new Error(`Enter the medicine name in row ${index + 1}.`)
    const doses = ['morning', 'afternoon', 'evening'].map((key) => Number(row[key] || 0))
    if (doses.some((dose) => !Number.isFinite(dose) || dose < 0)) throw new Error(`Enter valid doses in row ${index + 1}.`)
    if (!Number.isInteger(Number(row.days)) || Number(row.days) < 1 || !Number.isInteger(Number(row.quantity)) || Number(row.quantity) < 1 || Number(row.quantity) > 100000) throw new Error(`Enter valid days and quantity in row ${index + 1}.`)
    if (row.unitPrice === '' || !Number.isFinite(Number(row.unitPrice)) || Number(row.unitPrice) < 0) throw new Error(`Enter a valid unit price in row ${index + 1}.`)
  }
  if (!Number.isFinite(prescriptionTotals(medicines).amount)) throw new Error('Enter valid medicine amounts.')
}

export function prescriptionPayload(draft, availableMeds = []) {
  validatePrescription(draft)
  const rawPid = String(draft.patient?.patientId || '').trim()
  const cleanPatientId = rawPid && !isNaN(Number(rawPid)) ? Number(rawPid) : null
  return {
    ...draft.patient,
    patientId: cleanPatientId,
    patientAge: draft.patient.patientAge === '' || draft.patient.patientAge == null ? null : Math.round(Number(draft.patient.patientAge)),
    clientRequestId: draft.requestId,
    medicines: draft.medicines.map((row) => {
      let medId = null
      if (row.medicineId != null && !isNaN(Number(row.medicineId)) && Number(row.medicineId) > 0) {
        medId = Math.round(Number(row.medicineId))
      } else if (row.id != null && !isNaN(Number(row.id)) && Number(row.id) > 0) {
        medId = Math.round(Number(row.id))
      } else if (Array.isArray(availableMeds) && availableMeds.length > 0) {
        const found = availableMeds.find(
          (m) => String(m.name || m.medicineName || '').trim().toLowerCase() === String(row.medicineName || '').trim().toLowerCase()
        )
        const candidate = found?.medicineId ?? found?.id ?? found?.Id
        if (candidate != null && !isNaN(Number(candidate)) && Number(candidate) > 0) {
          medId = Math.round(Number(candidate))
        }
      }

      if (medId == null && typeof localStorage !== 'undefined') {
        try {
          const cacheKeys = ['pms_medicine_cache', 'pms_medicines', 'pms_admin_medicines', 'pms_cache_medicines']
          for (const k of cacheKeys) {
            const raw = localStorage.getItem(k)
            if (!raw) continue
            const parsed = JSON.parse(raw)
            const list = Array.isArray(parsed) ? parsed : Object.values(parsed)
            const found = list.find((m) =>
              String(m?.name || m?.medicineName || m?.Name || m?.MedicineName || '').trim().toLowerCase() === String(row.medicineName || '').trim().toLowerCase()
            )
            const candidate = found?.medicineId ?? found?.MedicineId ?? found?.id ?? found?.Id
            if (candidate != null && !isNaN(Number(candidate)) && Number(candidate) > 0) {
              medId = Math.round(Number(candidate))
              break
            }
          }
        } catch {}
      }

      const validMedicineId = medId != null && medId > 0 ? medId : 1

      return {
        medicineId: validMedicineId,
        MedicineId: validMedicineId,
        medicineName: row.medicineName.trim(),
        strength: row.strength.trim(),
        days: Math.max(1, Math.round(Number(row.days || 1))),
        duration: `${Math.max(1, Math.round(Number(row.days || 1)))} days`,
        dosage: `${Number(row.morning || 0)}-${Number(row.afternoon || 0)}-${Number(row.evening || 0)}`,
        morning: Math.max(0, Math.round(Number(row.morning || 0))),
        afternoon: Math.max(0, Math.round(Number(row.afternoon || 0))),
        evening: Math.max(0, Math.round(Number(row.evening || 0))),
        quantity: Math.max(1, Math.round(Number(row.quantity || 1))),
        unitPrice: Number(row.unitPrice || 0),
        instructions: (row.instructions || '').trim(),
      }
    }),
  }
}

export function savedRecord(response, type) {
  const data = response?.data ?? response
  const record = data?.[type] ?? data
  const id = record?.[`${type}Id`] ?? record?.id ?? record?._id ?? data?.[`${type}Id`]
  if (id == null || id === '') throw new Error(`The server did not return a ${type} reference. Check the saved records before trying again.`)
  return { ...record, id: String(id) }
}

export function normalizeMedicineOption(item) {
  if (!item || typeof item !== 'object') return null
  const name = String(
    item.name ||
    item.medicineName ||
    item.MedicineName ||
    item.Name ||
    item.brandName ||
    item.BrandName ||
    ''
  ).trim()
  if (!name || name === '-') return null

  const strength = String(
    item.strength ||
    item.power ||
    item.dosageForm ||
    item.DosageForm ||
    item.form ||
    ''
  ).trim()

  const candidatesPrice = [
    item.sellingPrice,
    item.SellingPrice,
    item.unitPrice,
    item.UnitPrice,
    item.price,
    item.Price,
    item.mrp,
    item.MRP,
    item.costPrice,
    item.rate
  ]
  let unitPrice = ''
  for (const c of candidatesPrice) {
    if (c !== undefined && c !== null && c !== '') {
      const n = Number(c)
      if (!Number.isNaN(n) && n >= 0) {
        unitPrice = String(n)
        break
      }
    }
  }

  const stockVal = item.stock ?? item.quantity ?? item.currentStock ?? item.availableQuantity ?? item.availableStock ?? null
  const stock = stockVal != null && !Number.isNaN(Number(stockVal)) ? Number(stockVal) : null

  const hasExplicitMedId = 'medicineId' in item || 'MedicineId' in item
  const rawMedId = hasExplicitMedId ? (item.medicineId ?? item.MedicineId) : (item.id ?? item.Id)
  const parsedMedId = rawMedId != null && rawMedId !== '' && Number.isInteger(Number(rawMedId)) && Number(rawMedId) > 0
    ? Number(rawMedId)
    : null

  const rawId = item.medicineId ?? item.MedicineId ?? item.id ?? item.Id ?? item.backendId ?? item.BackendId

  const id = String(
    rawId ||
    item._id ||
    item.medicineCode ||
    item.MedicineCode ||
    item.code ||
    item.Code ||
    name
  ).trim()

  return {
    id,
    medicineId: parsedMedId,
    name,
    medicineName: name,
    strength,
    unitPrice,
    stock,
    category: item.category || item.categoryName || '',
    batchNumber: item.batchNumber || item.batchNo || ''
  }
}

export function filterMedicineMatches(queryStr, availableMeds) {
  const q = (queryStr || '').trim().toLowerCase()
  if (!Array.isArray(availableMeds) || availableMeds.length === 0) return []
  if (!q) {
    return availableMeds.slice(0, 8)
  }
  const prefixMatches = []
  const containsMatches = []
  for (const med of availableMeds) {
    const lower = String(med.name || med.medicineName || '').toLowerCase()
    if (lower.startsWith(q)) {
      prefixMatches.push(med)
    } else if (lower.includes(q)) {
      containsMatches.push(med)
    }
  }
  return [...prefixMatches, ...containsMatches].slice(0, 10)
}

export function extractUniqueStrengths(availableMeds = [], apiStrengths = []) {
  const set = new Set()
  const result = []

  const apiList = Array.isArray(apiStrengths)
    ? apiStrengths
    : Array.isArray(apiStrengths?.data)
      ? apiStrengths.data
      : []
  for (const s of apiList) {
    const str = String(typeof s === 'string' ? s : (s?.strength || s?.name || s?.value || '')).trim()
    const k = str.toLowerCase()
    if (str && !set.has(k)) {
      set.add(k)
      result.push(str)
    }
  }

  for (const med of (availableMeds || [])) {
    const str = String(med.strength || med.power || med.dosageForm || '').trim()
    const k = str.toLowerCase()
    if (str && str !== '-' && str.toLowerCase() !== 'as prescribed' && !set.has(k)) {
      set.add(k)
      result.push(str)
    }
  }

  const common = ['100 mg', '250 mg', '500 mg', '650 mg', '1 g', '5 mg', '10 mg', '20 mg', '40 mg', '50 mg', '5 ml', '10 ml', '15 ml']
  for (const c of common) {
    const k = c.toLowerCase()
    if (!set.has(k)) {
      set.add(k)
      result.push(c)
    }
  }

  return result
}

export function filterStrengthMatches(queryStr, availableStrengths = [], currentMedicineName = '', availableMeds = []) {
  const q = String(queryStr || '').trim().toLowerCase()

  // 1. If row already has a medicineName, find strengths specific to that medicine
  const medSpecific = []
  if (currentMedicineName && Array.isArray(availableMeds)) {
    const cleanMedName = currentMedicineName.trim().toLowerCase()
    const matchingMeds = availableMeds.filter((m) => {
      const mName = String(m.name || m.medicineName || '').trim().toLowerCase()
      return mName === cleanMedName || mName.startsWith(cleanMedName)
    })
    for (const m of matchingMeds) {
      const str = String(m.strength || m.power || '').trim()
      if (str && !medSpecific.some((item) => item.strength.toLowerCase() === str.toLowerCase())) {
        const price = m.sellingPrice || m.unitPrice || m.price || m.costPrice
        medSpecific.push({
          strength: str,
          isSpecific: true,
          unitPrice: price != null && price !== '' ? String(price) : '',
        })
      }
    }
  }

  // 2. Combine medicine-specific strengths (first) and general strengths
  const allCandidates = []
  const seen = new Set()

  for (const item of medSpecific) {
    const k = item.strength.toLowerCase()
    if (k && !seen.has(k)) {
      seen.add(k)
      allCandidates.push(item)
    }
  }

  for (const s of (availableStrengths || [])) {
    const str = typeof s === 'string' ? s : (s?.strength || s?.name || s?.value || String(s))
    const cleanStr = String(str || '').trim()
    const k = cleanStr.toLowerCase()
    if (k && !seen.has(k)) {
      seen.add(k)
      allCandidates.push({ strength: cleanStr, isSpecific: false, unitPrice: '' })
    }
  }

  if (!q) {
    return allCandidates.slice(0, 8)
  }

  const prefixMatches = []
  const containsMatches = []

  for (const item of allCandidates) {
    const lower = item.strength.toLowerCase()
    if (lower.startsWith(q)) {
      prefixMatches.push(item)
    } else if (lower.includes(q)) {
      containsMatches.push(item)
    }
  }

  return [...prefixMatches, ...containsMatches].slice(0, 10)
}



// Dedicated contract for POST/PUT pharmacy/dispensing/drafts.
export function dispensingDraftPayload(draft, { patientOnly = false, availableMeds = [] } = {}) {
  const p = draft.patient || {}
  if (!p.patientName?.trim() || !p.doctorName?.trim()) throw new Error('Enter the patient name and doctor name.')
  const phone = String(p.patientPhone ?? '').trim()
  if (!/^\d{10}$/.test(phone)) throw new Error('Patient phone number is required and must be exactly 10 digits.')
  const parseIntRange = (value, min, max, label, defaultEmpty = null) => {
    if (typeof value === 'boolean') throw new Error(`${label} must be a whole number between ${min} and ${max}.`)
    const trimmed = value == null ? '' : String(value).trim()
    if (trimmed === '') {
      if (defaultEmpty !== null) return defaultEmpty
      throw new Error(`${label} is required.`)
    }
    const n = Number(trimmed)
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
      throw new Error(`${label} must be a whole number between ${min} and ${max}.`)
    }
    return n
  }
  const age = parseIntRange(p.patientAge, 0, 125, 'Patient age', 0)
  const rawPid = String(p.patientId ?? '').trim()
  const patientId = rawPid ? (/^\d+$/.test(rawPid) ? parseIntRange(rawPid, 1, 2147483647, 'Patient ID') : null) : null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.prescriptionDate || '')) throw new Error('Enter a valid prescription date.')

  const allRows = Array.isArray(draft.medicines) ? draft.medicines : []
  const rows = patientOnly ? allRows.filter((r) => r.medicineName?.trim()) : allRows
  if (!patientOnly && rows.length === 0) throw new Error('Add at least one medicine.')
  if (rows.length > 100) throw new Error('Add no more than 100 medicines.')

  return {
    patientName: p.patientName.trim(),
    patientId,
    phoneNumber: phone,
    age,
    gender: p.patientGender ? String(p.patientGender).trim() : null,
    doctorName: p.doctorName.trim(),
    prescriptionDate: `${p.prescriptionDate}T00:00:00`,
    notes: p.notes || '',
    medicines: rows.map((row, i) => {
      const label = `Medicine row ${i + 1}`
      const medName = String(row.medicineName || '').trim()
      if (!medName) throw new Error(`Enter the medicine name in row ${i + 1}.`)

      const rowStrength = String(row.strength || '').trim().toLowerCase()
      const nameMatches = availableMeds.filter(
        (m) => String(m.name || m.medicineName || '').trim().toLowerCase() === medName.toLowerCase()
      )
      const exactMatches = rowStrength
        ? nameMatches.filter((m) => String(m.strength || '').trim().toLowerCase() === rowStrength)
        : nameMatches
      const candidatePool = exactMatches.length > 0 ? exactMatches : (!rowStrength ? nameMatches : [])
      const ids = [...new Set(candidatePool.map((m) => m.medicineId).filter((id) => id != null && id !== '' && Number.isInteger(Number(id)) && Number(id) > 0).map(Number))]

      const hasSelectedId = row.medicineId != null && String(row.medicineId).trim() !== ''
      const medicineId = hasSelectedId
        ? parseIntRange(row.medicineId, 1, 2147483647, `${label} medicineId`)
        : (ids.length === 1 ? ids[0] : null)
      if (!medicineId) throw new Error(`${label}: select a valid medicine from the list.`)

      const morning = parseIntRange(row.morning, 0, 100, `${label} morning dose`, 0)
      const afternoon = parseIntRange(row.afternoon, 0, 100, `${label} afternoon dose`, 0)
      const evening = parseIntRange(row.evening, 0, 100, `${label} evening dose`, 0)
      const durationDays = parseIntRange(row.days, 1, 365, `${label} duration`)
      const defaultQty = morning + afternoon + evening > 0 ? String((morning + afternoon + evening) * durationDays) : ''
      const quantity = parseIntRange(row.quantity != null && String(row.quantity).trim() !== '' ? row.quantity : defaultQty, 1, 100000, `${label} quantity`)

      if (row.unitPrice !== '' && row.unitPrice != null) {
        const up = Number(row.unitPrice)
        if (!Number.isFinite(up) || up < 0) throw new Error(`Enter a valid unit price in row ${i + 1}.`)
      }

      return {
        medicineId,
        morning,
        afternoon,
        evening,
        durationDays,
        quantity,
        instructions: String(row.instructions || '').trim(),
      }
    }),
  }
}

/**
 * Parses prescription details from GET /api/pharmacy/dispensing/prescriptions/{prescriptionId}/details
 * extracts remaining quantities and validates whether the prescription is already dispensed.
 */
export function parsePrescriptionDispensePlan(rxDetails) {
  if (!rxDetails || typeof rxDetails !== 'object') {
    return { isAlreadyDispensed: false, itemsToDispense: [], totalItems: 0, status: 'Unknown' }
  }
  const unwrap = rxDetails?.data?.prescription || rxDetails?.data || rxDetails?.prescription || rxDetails
  const rawStatus = String(
    unwrap?.status ||
    unwrap?.dispensingStatus ||
    unwrap?.dispenseStatus ||
    unwrap?.prescriptionStatus ||
    ''
  ).trim().toLowerCase()

  const isAlreadyDispensed = rawStatus === 'dispensed' || rawStatus === 'fullydispensed' || rawStatus === 'completed'

  const rawList = Array.isArray(unwrap?.medicines)
    ? unwrap.medicines
    : Array.isArray(unwrap?.items)
      ? unwrap.items
      : Array.isArray(unwrap?.prescriptionItems)
        ? unwrap.prescriptionItems
        : Array.isArray(unwrap?.lines)
          ? unwrap.lines
          : []

  const itemsToDispense = isAlreadyDispensed
    ? []
    : rawList
        .map((item) => {
          const rawId = item?.prescriptionItemId ?? item?.PrescriptionItemId ?? item?.id ?? item?.prescriptionItem?.id
          const itemStatus = String(item?.status || item?.dispensingStatus || '').trim().toLowerCase()
          const isItemDispensed = itemStatus === 'dispensed' || itemStatus === 'completed'

          const prescribedQty = Number(item?.quantity ?? item?.Quantity ?? item?.prescribedQuantity ?? item?.qty ?? 0)
          const dispensedQty = Number(item?.dispensedQuantity ?? item?.DispensedQuantity ?? item?.dispensedQty ?? 0)
          const explicitRemaining = item?.remainingQuantity ?? item?.RemainingQuantity ?? item?.remainingQty

          let remainingQty = prescribedQty
          if (explicitRemaining != null && Number.isFinite(Number(explicitRemaining))) {
            remainingQty = Number(explicitRemaining)
          } else if (dispensedQty > 0) {
            remainingQty = Math.max(0, prescribedQty - dispensedQty)
          }

          return {
            prescriptionItemId: Number(rawId),
            quantity: Math.max(0, Math.round(remainingQty)),
            isDispensed: isItemDispensed || (dispensedQty >= prescribedQty && prescribedQty > 0)
          }
        })
        .filter((item) => {
          if (item.isDispensed) return false
          if (!Number.isInteger(item.prescriptionItemId) || item.prescriptionItemId <= 0) return false
          if (!Number.isInteger(item.quantity) || item.quantity <= 0) return false
          return true
        })
        .map(({ prescriptionItemId, quantity }) => ({ prescriptionItemId, quantity }))

  return {
    isAlreadyDispensed,
    itemsToDispense,
    totalItems: rawList.length,
    status: unwrap?.status || unwrap?.dispensingStatus || 'Pending'
  }
}
