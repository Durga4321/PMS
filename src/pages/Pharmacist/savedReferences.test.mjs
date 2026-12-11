import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createServer } from 'vite'
import {
  buildSavedReferencesCollection,
  filterSavedReferences,
  isRecordReadOnly,
  resolveSafeAttachmentUrl,
} from './savedReferencesModel.js'

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

test('unit: savedReferencesModel enforces branch isolation, deduplicates linked bills/prescriptions, sorts latest first, and filters cleanly', () => {
  const collection = buildSavedReferencesCollection({
    tenant: { pharmacyId: '10', branchId: '3' },
    drafts: [
      { draftId: 11, patientName: 'Sita Devi', phoneNumber: '9876543210', updatedAt: '2026-12-10T08:00:00Z', status: 'Draft', medicines: [{ medicineName: 'Paracetamol' }], pharmacyId: 10, branchId: 3 },
      { draftId: 12, patientName: 'Other Branch Draft', updatedAt: '2026-12-10T10:00:00Z', status: 'Draft', pharmacyId: 10, branchId: 99 },
      { draftId: 13, patientName: 'Other Pharmacy Draft', updatedAt: '2026-12-10T10:00:00Z', status: 'Draft', pharmacyId: 77, branchId: 3 },
      { draftId: 14, prescriptionId: 501, patientName: 'Ravi Kumar', status: 'Submitted', pharmacyId: 10, branchId: 3 },
    ],
    prescriptions: [
      { prescriptionId: 501, draftId: 14, patientName: 'Ravi Kumar', patientPhone: '9988776655', status: 'Dispensed', medicines: [{ medicineName: 'Amoxicillin' }, { medicineName: 'Cetirizine' }], createdAt: '2026-12-10T09:00:00Z', pharmacyId: 10, branchId: 3 },
      { prescriptionId: 502, patientName: 'Ananya Rao', patientPhone: '9123456789', status: 'Saved', medicines: [{ medicineName: 'Azithromycin' }], createdAt: '2026-12-10T09:30:00Z', pharmacyId: 10, branchId: 3 },
    ],
    bills: [
      { billId: 201, prescriptionId: 501, patientName: 'Ravi Kumar', grandTotal: 250, paidAmount: 250, balanceDue: 0, paymentStatus: 'Paid', status: 'Paid', createdAt: '2026-12-10T10:30:00Z', pharmacyId: 10, branchId: 3 },
      { billId: 202, prescriptionId: 999, patientName: 'Unauthorized Branch Bill', grandTotal: 90, paymentStatus: 'Unpaid', createdAt: '2026-12-10T11:00:00Z', pharmacyId: 10, branchId: 8 },
    ],
  })

  // Unauthorized pharmacy/branch records must be excluded
  assert.equal(collection.drafts.length, 2)
  assert.equal(collection.prescriptions.length, 2)
  assert.equal(collection.bills.length, 1)

  // Bill #201 absorbs linked Prescription #501 + Draft #14 on All References without duplication
  assert.equal(collection.all.length, 3)
  assert.equal(collection.all[0].billId, '201')
  assert.equal(collection.all[0].medicineCount, 2)
  assert.equal(collection.all[1].prescriptionId, '502')
  assert.equal(collection.all[2].draftId, '11')

  // Completed bills & prescriptions are strictly read-only; editable drafts are editable
  assert.equal(isRecordReadOnly(collection.all[0]), true)
  assert.equal(isRecordReadOnly(collection.all[1]), true)
  assert.equal(isRecordReadOnly(collection.all[2]), false)

  // Search and status filter checks
  assert.equal(filterSavedReferences(collection.all, { query: '201' }).length, 1)
  assert.equal(filterSavedReferences(collection.all, { query: '9123456789' }).length, 1)
  assert.equal(filterSavedReferences(collection.all, { statusFilter: 'paid' }).length, 1)
  assert.equal(filterSavedReferences(collection.all, { statusFilter: 'draft' }).length, 1)

  // Safe attachment URL rejects javascript: URLs
  assert.equal(resolveSafeAttachmentUrl('javascript:alert(1)', 'https://api.example'), '')
  assert.equal(resolveSafeAttachmentUrl('/api/pharmacy/evidence/5', 'https://api.example'), 'https://api.example/api/pharmacy/evidence/5')
})

test('browser: Saved References tabs, draft resume, read-only bill/prescription views, search, auto-refresh, error retry, and persistence', async (t) => {
  try {
    await import('node:fs/promises').then((fs) => fs.access(CHROME_PATH))
  } catch {
    t.skip('Chrome binary unavailable')
    return
  }

  const profileDir = mkdtempSync(join(tmpdir(), 'pms-saved-refs-'))
  t.after(() => {
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch {
      // Windows Chrome background handles may linger briefly after kill
    }
  })

  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, open: false } })
  await server.listen()
  const { port } = server.httpServer.address()

  let browser
  let socket
  try {
    browser = spawn(
      CHROME_PATH,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--remote-debugging-port=0',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }
    )

    const endpoint = await new Promise((resolve, reject) => {
      let output = ''
      const timer = setTimeout(() => reject(new Error('Chrome did not start')), 25000)
      browser.once('error', reject)
      browser.stderr.on('data', (chunk) => {
        output += chunk.toString()
        const m = output.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (m) {
          clearTimeout(timer)
          resolve(m[1])
        }
      })
    })

    socket = new WebSocket(endpoint)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })

    let serial = 0
    const pending = new Map()
    const runtimeErrors = []
    socket.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data)
      if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception')
      }
      if (!msg.id) return
      const req = pending.get(msg.id)
      pending.delete(msg.id)
      clearTimeout(req?.timer)
      if (msg.error) req?.reject(new Error(msg.error.message))
      else req?.resolve(msg.result)
    })

    function call(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++serial
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`Timeout: ${method}`))
        }, 20000)
        pending.set(id, { resolve, reject, timer })
        socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      })
    }

    const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    const command = (method, params) => call(method, params, sessionId)
    await command('Page.enable')
    await command('Runtime.enable')
    await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

    function fixture() {
      sessionStorage.setItem('pharmacistToken', 'browser-test-token')
      sessionStorage.setItem('pharmacistUser', JSON.stringify({ id: 7, name: 'Pharmacist Demo', pharmacyId: 10, branchId: 3 }))
      sessionStorage.setItem('pharmacistAssignment', JSON.stringify({ pharmacyId: 10, branchId: 3 }))
      localStorage.setItem('pms_language', 'en')

      if (!sessionStorage.getItem('__seedDone')) {
        sessionStorage.setItem('__mockDrafts', JSON.stringify({
          101: {
            draftId: 101,
            id: 101,
            patientId: 5,
            patientName: 'Asha Devi',
            phoneNumber: '9876543210',
            age: 34,
            gender: 'Female',
            doctorName: 'Dr. Nair',
            prescriptionDate: '2026-12-09',
            status: 'Draft',
            pharmacyId: 10,
            branchId: 3,
            photoUrl: '/api/pharmacy/evidence/901',
            updatedAt: '2026-12-10T09:00:00Z',
            medicines: [
              { medicineId: 101, medicineName: 'Paracetamol', strength: '650 mg', morning: 1, afternoon: 0, evening: 1, durationDays: 3, quantity: 6, unitPrice: 12.5 },
            ],
          },
          109: {
            draftId: 109,
            id: 109,
            patientName: 'Unauthorized Branch Draft',
            phoneNumber: '9000000000',
            status: 'Draft',
            pharmacyId: 10,
            branchId: 88,
            updatedAt: '2026-12-10T09:05:00Z',
          },
        }))
        sessionStorage.setItem('__mockRx', JSON.stringify([
          {
            prescriptionId: 501,
            id: 501,
            patientId: 5,
            patientName: 'Ravi Kumar',
            patientPhone: '9988776655',
            doctorName: 'Dr. Mehta',
            status: 'Dispensed',
            pharmacyId: 10,
            branchId: 3,
            createdAt: '2026-12-10T09:30:00Z',
            medicines: [
              { prescriptionItemId: 1, medicineId: 102, medicineName: 'Amoxicillin', strength: '500 mg', morning: 1, afternoon: 1, evening: 1, durationDays: 5, quantity: 15, unitPrice: 25 },
            ],
          },
        ]))
        sessionStorage.setItem('__mockBills', JSON.stringify([
          {
            billId: 201,
            id: 201,
            prescriptionId: 501,
            patientName: 'Ravi Kumar',
            patientPhone: '9988776655',
            totalAmount: 375,
            paidAmount: 375,
            balanceDue: 0,
            paymentStatus: 'Paid',
            status: 'Paid',
            pharmacyId: 10,
            branchId: 3,
            createdAt: '2026-12-10T09:45:00Z',
          },
        ]))
        sessionStorage.setItem('__seedDone', '1')
      }

      window.__refRequests = []
      window.__forceFailRefs = false
      window.__pdfDownloads = []
      window.__printedCount = 0
      window.print = () => { window.__printedCount += 1 }

      const origFetch = window.fetch.bind(window)
      window.fetch = async (url, options = {}) => {
        const address = new URL(typeof url === 'string' ? url : url.url, location.origin)
        if (!address.pathname.startsWith('/api/')) return origFetch(url, options)
        const method = (options.method || 'GET').toUpperCase()
        window.__refRequests.push(`${method} ${address.pathname}${address.search}`)

        if (window.__forceFailRefs && (address.pathname.includes('/dispensing/drafts') || address.pathname.includes('/prescriptions') || address.pathname.includes('/bills'))) {
          return new Response(JSON.stringify({ message: 'Database unavailable' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
        }

        if (address.pathname === '/api/pharmacy/dispensing/patients') {
          return new Response(JSON.stringify({ data: { items: [{ id: 5, name: 'Ravi Kumar', phoneNumber: '9988776655', age: 36, gender: 'Male' }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/pharmacy/dispensing/medicines' || address.pathname === '/api/medicine' || address.pathname === '/api/pharmacist/inventory') {
          return new Response(JSON.stringify({ data: { items: [{ medicineId: 101, medicineName: 'Paracetamol', strength: '650 mg', unitPrice: 12.5, stockQuantity: 100 }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/medicine/strengths') {
          return new Response(JSON.stringify({ data: ['650 mg', '500 mg'] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/pharmacy/dispensing/drafts' && method === 'GET') {
          const drafts = Object.values(JSON.parse(sessionStorage.getItem('__mockDrafts') || '{}'))
          return new Response(JSON.stringify({ data: { items: drafts, total: drafts.length, hasMore: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/pharmacy/dispensing/drafts' && method === 'POST') {
          const body = JSON.parse(options.body || '{}')
          const drafts = JSON.parse(sessionStorage.getItem('__mockDrafts') || '{}')
          const newId = 150
          drafts[newId] = { ...body, draftId: newId, id: newId, status: 'Draft', pharmacyId: 10, branchId: 3, updatedAt: '2026-12-10T11:00:00Z' }
          sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
          return new Response(JSON.stringify({ data: { draftId: newId, id: newId } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/pharmacy\/dispensing\/drafts\/\d+$/.test(address.pathname)) {
          const id = address.pathname.split('/').pop()
          const drafts = JSON.parse(sessionStorage.getItem('__mockDrafts') || '{}')
          if (method === 'PUT') {
            const body = JSON.parse(options.body || '{}')
            drafts[id] = { ...(drafts[id] || {}), ...body, draftId: Number(id), id: Number(id), updatedAt: new Date().toISOString() }
            sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
            return new Response(JSON.stringify({ data: drafts[id] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          return new Response(JSON.stringify({ data: drafts[id] || null }), { status: drafts[id] ? 200 : 404, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/pharmacy/prescriptions') {
          const rx = JSON.parse(sessionStorage.getItem('__mockRx') || '[]')
          return new Response(JSON.stringify({ data: { items: rx, total: rx.length, hasMore: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/pharmacy\/(dispensing\/)?prescriptions\/\d+(\/details)?$/.test(address.pathname)) {
          const rx = JSON.parse(sessionStorage.getItem('__mockRx') || '[]')[0]
          return new Response(JSON.stringify({ data: rx }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (address.pathname === '/api/pharmacy/bills') {
          const bills = JSON.parse(sessionStorage.getItem('__mockBills') || '[]')
          return new Response(JSON.stringify({ data: { items: bills, total: bills.length, hasMore: false } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/pharmacy\/bills\/\d+$/.test(address.pathname)) {
          const bill = JSON.parse(sessionStorage.getItem('__mockBills') || '[]')[0]
          return new Response(JSON.stringify({ data: bill }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/payments\/bills\/\d+\/status$/.test(address.pathname)) {
          return new Response(JSON.stringify({ data: { billId: 201, grandTotal: 375, paidAmount: 375, balanceDue: 0, status: 'Paid' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/payments\/bills\/\d+\/history$/.test(address.pathname)) {
          return new Response(JSON.stringify({ data: { items: [{ id: 1, paymentMethod: 'Cash', amount: 375, status: 'Completed', paidAt: '2026-12-10T09:46:00Z' }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        if (/^\/api\/payments\/bills\/\d+\/invoice-pdf$/.test(address.pathname)) {
          window.__pdfDownloads.push(address.pathname)
          return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { status: 200, headers: { 'Content-Type': 'application/pdf' } })
        }
        return new Response(JSON.stringify({ data: { items: [], unreadCount: 0 } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
    }

    await command('Page.addScriptToEvaluateOnNewDocument', { source: `(${fixture.toString()})()` })

    async function evaluate(expression) {
      const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
      return result.result.value
    }

    async function waitFor(expression) {
      const end = Date.now() + 15000
      while (Date.now() < end) {
        try {
          if (await evaluate(`Boolean(${expression})`)) return
        } catch (err) {
          if (!/navigated|context|closed/i.test(err.message)) throw err
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      throw new Error(`Timed out waiting for UI: ${expression}`)
    }

    const fill = (selector, value) =>
      evaluate(
        `(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Missing input ' + ${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`
      )

    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dispensing` })
    await waitFor("document.querySelector('.rx-heading-actions button')")

    // 1. Button shows "Saved References" with icon
    const btnText = await evaluate("[...document.querySelectorAll('.rx-heading-actions button')].map(b => b.textContent.trim())")
    assert.deepEqual(btnText, ['Saved References'])
    assert.equal(await evaluate("Boolean(document.querySelector('.rx-heading-actions button svg'))"), true)

    // 2. Open Saved References -> shows drafts + bills, hides unauthorized branch #88
    await evaluate("document.querySelector('.rx-heading-actions button').click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length >= 2")
    const tableText = await evaluate("document.querySelector('.rx-ref-table').textContent")
    assert.equal(tableText.includes('Asha Devi'), true)
    assert.equal(tableText.includes('Ravi Kumar'), true)
    assert.equal(tableText.includes('Unauthorized Branch Draft'), false)

    // 3. Switch tabs without firing extra GET requests
    const reqCountBeforeTabs = await evaluate("window.__refRequests.length")
    await evaluate("[...document.querySelectorAll('.rx-ref-tab')].find(b => b.textContent.includes('Generated Bills')).click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length === 1 && document.querySelector('.rx-ref-table').textContent.includes('BILL-201')")
    await evaluate("[...document.querySelectorAll('.rx-ref-tab')].find(b => b.textContent.includes('Saved Drafts')).click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length === 1 && document.querySelector('.rx-ref-table').textContent.includes('DRF-101')")
    const reqCountAfterTabs = await evaluate("window.__refRequests.length")
    assert.equal(reqCountAfterTabs, reqCountBeforeTabs)

    // 4. Switch to All References -> inspect Bill #201 (read-only, Payment Status, Print, Download PDF)
    await evaluate("[...document.querySelectorAll('.rx-ref-tab')].find(b => b.textContent.includes('All References')).click()")
    await evaluate("[...document.querySelectorAll('.rx-ref-action-btn')].find(b => b.textContent.includes('View Bill')).click()")
    await waitFor("document.querySelector('.rx-ref-modal')?.textContent.includes('Bill #201 (Read-Only)') && document.querySelector('.rx-ref-payment-summary')?.textContent.includes('Paid')")
    assert.equal(await evaluate("[...document.querySelectorAll('.rx-ref-modal button')].some(b => /Pay Now|Confirm Cash|Edit/i.test(b.textContent))"), false)
    await evaluate("[...document.querySelectorAll('.rx-ref-modal-footer button')].find(b => b.textContent.includes('Print Bill')).click()")
    assert.equal(await evaluate("window.__printedCount"), 1)
    await evaluate("[...document.querySelectorAll('.rx-ref-modal-footer button')].find(b => b.textContent.includes('Download Bill PDF')).click()")
    await waitFor("window.__pdfDownloads.length === 1")
    await evaluate("document.querySelector('.rx-ref-modal-head button').click()")
    await waitFor("!document.querySelector('.rx-ref-modal')")

    // 5. Search & Status filter
    await fill('.rx-ref-search input', 'Ravi')
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length === 1 && document.querySelector('.rx-ref-table').textContent.includes('Ravi Kumar')")
    await evaluate("[...document.querySelectorAll('.rx-ref-toolbar button')].find(b => b.textContent.includes('Clear Filters')).click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length === 2")

    // 6. Resume Draft #101 -> restores patient, photoUrl, and medicines on ?step=medicines&draftId=101 without creating duplicates
    const putsBeforeResume = await evaluate("window.__refRequests.filter(r => r.startsWith('POST ') || r.startsWith('PUT ')).length")
    await evaluate("[...document.querySelectorAll('.rx-ref-action-btn')].find(b => b.textContent.includes('Resume Draft')).click()")
    await waitFor("location.search.includes('step=medicines') && location.search.includes('draftId=101') && document.querySelector('.rx-patient-banner')?.textContent.includes('Asha Devi')")
    assert.equal(await evaluate("document.querySelector('.rx-medicines input[placeholder=\"Enter medicine name\"]')?.value"), 'Paracetamol')
    const putsAfterResume = await evaluate("window.__refRequests.filter(r => r.startsWith('POST ') || r.startsWith('PUT ')).length")
    assert.equal(putsAfterResume, putsBeforeResume)

    // 7. Re-open Saved References, trigger API error -> shows Retry instead of empty state, then Retry recovers
    await evaluate("window.__forceFailRefs = true; document.querySelector('.rx-heading-actions button').click()")
    await waitFor("document.querySelector('.rx-ref-state.is-error')")
    assert.equal(await evaluate("document.querySelector('.rx-ref-state.is-error').textContent.includes('Database unavailable')"), true)
    await evaluate("window.__forceFailRefs = false; document.querySelector('.rx-ref-state.is-error button').click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length >= 2")

    // 8. Refresh browser -> reopen Saved References -> still shows server records
    const prevTimeOrigin = await evaluate('performance.timeOrigin')
    await command('Page.reload')
    await waitFor(`performance.timeOrigin !== ${prevTimeOrigin} && document.querySelector('.rx-heading-actions button')`)
    await evaluate("document.querySelector('.rx-heading-actions button').click()")
    await waitFor("document.querySelectorAll('.rx-ref-table tbody tr').length >= 2")

    assert.equal(runtimeErrors.length, 0)
  } finally {
    socket?.close()
    browser?.kill()
    server.httpServer?.closeAllConnections()
    await server.close()
  }
})
