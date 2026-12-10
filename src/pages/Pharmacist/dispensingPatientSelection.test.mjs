import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const chrome = process.env.PMS_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

test('browser: patient selection, step navigation, refresh persistence, and error handling in dispensing workflow', { skip: !existsSync(chrome), timeout: 90000 }, async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, open: false } })
  let browser
  let socket
  try {
    await server.listen()
    const port = server.httpServer.address().port
    browser = spawn(
      chrome,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--remote-debugging-port=0',
        `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'pms-dispense-patient-'))}`,
        'about:blank',
      ],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }
    )
    const endpoint = await new Promise((resolve, reject) => {
      let output = ''
      const timer = setTimeout(() => reject(new Error('Chrome did not expose DevTools endpoint.')), 15000)
      browser.once('error', reject)
      browser.stderr.on('data', (chunk) => {
        output += chunk.toString()
        const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (match) {
          clearTimeout(timer)
          resolve(match[1])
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
      const message = JSON.parse(event.data)
      if (message.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(message.params?.exceptionDetails?.text || 'Uncaught exception')
      }
      if (!message.id) return
      const request = pending.get(message.id)
      pending.delete(message.id)
      clearTimeout(request?.timer)
      if (message.error) request?.reject(new Error(message.error.message))
      else request?.resolve(message.result)
    })
    function call(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++serial
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`Browser command timed out: ${method}`))
        }, method === 'Runtime.evaluate' ? 20000 : 10000)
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
      sessionStorage.setItem(
        'pharmacistUser',
        JSON.stringify({ id: 7, name: 'Pharmacist Demo', email: 'pharmacist@example.com', pharmacyId: 10, branchId: 3 })
      )
      sessionStorage.setItem('pharmacistAssignment', JSON.stringify({ pharmacyId: 10, branchId: 3 }))
      localStorage.setItem('pms_language', 'en')

      const activePharmacyPatients = [
        { id: 5, name: 'Ravi Kumar', phoneNumber: '9876543210', age: 36, gender: 'Male' },
        { id: 8, name: 'Ananya Rao', phoneNumber: '9988776655', age: 29, gender: 'Female' },
      ]
      const otherPharmacyPatientIds = new Set([42])
      const drafts = JSON.parse(sessionStorage.getItem('__mockDrafts') || '{}')
      const bills = JSON.parse(sessionStorage.getItem('__mockBills') || '{}')
      let nextDraftId = Number(sessionStorage.getItem('__nextDraftId') || 100)
      let nextRxId = Number(sessionStorage.getItem('__nextRxId') || 500)

      window.__apiCalls = JSON.parse(sessionStorage.getItem('__apiCalls') || '[]')
      const recordCall = (entry) => {
        window.__apiCalls.push(entry)
        sessionStorage.setItem('__apiCalls', JSON.stringify(window.__apiCalls))
      }

      const fetchOriginal = window.fetch.bind(window)
      window.fetch = async (url, options = {}) => {
        const address = new URL(typeof url === 'string' ? url : url.url, location.origin)
        if (!address.pathname.startsWith('/api/')) return fetchOriginal(url, options)

        if (window.__networkFailOnce) {
          window.__networkFailOnce = false
          throw new TypeError('Failed to fetch')
        }
        if (window.__timeoutOnce) {
          window.__timeoutOnce = false
          return new Response(JSON.stringify({ message: 'Gateway timeout' }), { status: 504, headers: { 'Content-Type': 'application/json' } })
        }

        const method = options.method || 'GET'
        const payload = options.body && typeof options.body === 'string' ? JSON.parse(options.body) : null
        const headers = options.headers || {}
        recordCall({
          path: address.pathname,
          search: address.search,
          method,
          payload,
          pharmacyHeader: headers['X-Pharmacy-Id'] || headers['x-pharmacy-id'] || '',
        })

        if (address.pathname === '/api/pharmacy/dispensing/patients') {
          const q = (address.searchParams.get('search') || '').trim().toLowerCase()
          const items = q
            ? activePharmacyPatients.filter(
                (p) =>
                  p.name.toLowerCase().includes(q) ||
                  p.phoneNumber.includes(q) ||
                  String(p.id) === q
              )
            : activePharmacyPatients
          return new Response(JSON.stringify({ data: { items, total: items.length, hasMore: false } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        if (address.pathname === '/api/pharmacy/dispensing/medicines') {
          return new Response(
            JSON.stringify({
              data: {
                items: [
                  { medicineId: 101, medicineName: 'Paracetamol', strength: '650 mg', unitPrice: 12.5, stockQuantity: 100 },
                  { medicineId: 102, medicineName: 'Amoxicillin', strength: '500 mg', unitPrice: 25, stockQuantity: 50 },
                ],
                total: 2,
                hasMore: false,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (address.pathname === '/api/pharmacy/dispensing/drafts' && method === 'GET') {
          const items = Object.values(drafts)
            .filter((d) => d.status === 'Draft')
            .map((d) => ({ draftId: d.id, patientName: d.patientName, doctorName: d.doctorName }))
          return new Response(JSON.stringify({ data: { items, total: items.length, hasMore: false } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        if (address.pathname === '/api/pharmacy/dispensing/drafts' && method === 'POST') {
          const id = ++nextDraftId
          sessionStorage.setItem('__nextDraftId', String(nextDraftId))
          drafts[id] = {
            id,
            publicPatientId: payload.patientId ?? payload.PatientId ?? null,
            patientName: payload.patientName,
            patientPhone: payload.phoneNumber,
            patientAge: payload.age,
            patientGender: payload.gender,
            doctorName: payload.doctorName,
            prescriptionDate: payload.prescriptionDate,
            notes: payload.notes || '',
            status: 'Draft',
            medicines: (payload.medicines || []).map((m) => ({
              ...m,
              medicineName: m.medicineId === 101 ? 'Paracetamol' : 'Amoxicillin',
              strength: m.medicineId === 101 ? '650 mg' : '500 mg',
              unitPrice: m.medicineId === 101 ? 12.5 : 25,
            })),
          }
          sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
          return new Response(JSON.stringify({ data: { draftId: id, status: 'Draft' } }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        const draftMatch = address.pathname.match(/^\/api\/pharmacy\/dispensing\/drafts\/(\d+)$/)
        if (draftMatch) {
          const id = Number(draftMatch[1])
          const draft = drafts[id]
          if (!draft) {
            return new Response(JSON.stringify({ message: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
          }
          if (method === 'GET') {
            return new Response(JSON.stringify({ data: draft }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          if (method === 'PUT') {
            drafts[id] = {
              ...draft,
              publicPatientId: payload.patientId ?? payload.PatientId ?? null,
              patientName: payload.patientName,
              patientPhone: payload.phoneNumber,
              patientAge: payload.age,
              patientGender: payload.gender,
              doctorName: payload.doctorName,
              prescriptionDate: payload.prescriptionDate,
              notes: payload.notes || '',
              medicines: (payload.medicines || []).map((m) => ({
                ...m,
                medicineName: m.medicineId === 101 ? 'Paracetamol' : 'Amoxicillin',
                strength: m.medicineId === 101 ? '650 mg' : '500 mg',
                unitPrice: m.medicineId === 101 ? 12.5 : 25,
              })),
            }
            sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
            return new Response(JSON.stringify({ data: { draftId: id } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
        }

        const submitMatch = address.pathname.match(/^\/api\/pharmacy\/dispensing\/drafts\/(\d+)\/submit$/)
        if (submitMatch && method === 'POST') {
          const id = Number(submitMatch[1])
          const draft = drafts[id]
          const pid = draft?.publicPatientId
          const matchedPatient = activePharmacyPatients.find((p) => p.id === Number(pid))
          if (pid != null && (!matchedPatient || otherPharmacyPatientIds.has(Number(pid)))) {
            return new Response(JSON.stringify({ message: 'Patient ID not found in this pharmacy.' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            })
          }
          if (matchedPatient && matchedPatient.name.toLowerCase() !== String(draft.patientName || '').toLowerCase()) {
            return new Response(JSON.stringify({ message: 'Patient ID and patient name do not match.' }), {
              status: 409,
              headers: { 'Content-Type': 'application/json' },
            })
          }
          const rxId = ++nextRxId
          sessionStorage.setItem('__nextRxId', String(nextRxId))
          draft.status = 'Submitted'
          draft.submittedPrescriptionId = rxId
          sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
          return new Response(JSON.stringify({ data: { prescriptionId: rxId, patientId: matchedPatient.id, status: 'Pending' } }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        const detailsMatch = address.pathname.match(/^\/api\/pharmacy\/dispensing\/prescriptions\/(\d+)\/details$/)
        if (detailsMatch) {
          const rxId = Number(detailsMatch[1])
          const submittedDraft = Object.values(drafts).find((d) => d.submittedPrescriptionId === rxId)
          return new Response(
            JSON.stringify({
              data: {
                prescriptionId: rxId,
                patientId: submittedDraft?.publicPatientId || 5,
                patientName: submittedDraft?.patientName || 'Ravi Kumar',
                phoneNumber: submittedDraft?.patientPhone || '9876543210',
                status: submittedDraft?.dispensed ? 'Dispensed' : 'Pending',
                medicines: (submittedDraft?.medicines || []).map((m, idx) => ({
                  prescriptionItemId: 900 + idx,
                  medicineId: m.medicineId,
                  medicineName: m.medicineName,
                  quantity: m.quantity,
                })),
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (address.pathname === '/api/pharmacy/dispense' && method === 'POST') {
          const submittedDraft = Object.values(drafts).find((d) => d.submittedPrescriptionId === payload.prescriptionId)
          if (submittedDraft) submittedDraft.dispensed = true
          sessionStorage.setItem('__mockDrafts', JSON.stringify(drafts))
          return new Response(JSON.stringify({ success: true, prescription: { status: 'Dispensed' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        if (address.pathname === '/api/pharmacy/generate-bill' && method === 'POST') {
          const billId = 777
          bills[billId] = { billId, prescriptionId: payload.prescriptionId, totalAmount: 125 }
          sessionStorage.setItem('__mockBills', JSON.stringify(bills))
          return new Response(JSON.stringify({ data: { billId, totalAmount: 125 } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        return new Response(JSON.stringify({ data: { items: [], unreadCount: 0 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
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
    const click = (text) =>
      evaluate(
        `(() => { const button = [...document.querySelectorAll('.rx-workspace button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw new Error('Missing button: ' + ${JSON.stringify(text)}); button.click(); })()`
      )
    const fill = (selector, value) =>
      evaluate(
        `(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Missing input ' + ${JSON.stringify(selector)}); const prototype = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`
      )

    // Verify Patient ID input field is removed from Patient Details form
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dispensing` })
    await waitFor("document.querySelector('.rx-workspace input[name=patientName]')")
    assert.equal(await evaluate("document.querySelector('[name=patientId]')"), null)

    // Scenario 6: Dispensing with no patient selected (both step=0 and direct step=medicines)
    await click('Next: Add Medicines')
    await waitFor("document.querySelector('.rx-error')?.textContent.includes('Please select a patient.')")
    assert.equal(await evaluate("window.__apiCalls.filter(c => c.path.endsWith('/drafts') && c.method === 'POST').length"), 0)

    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dispensing?step=medicines` })
    await waitFor("document.querySelector('.rx-patient-banner.rx-error')?.textContent.includes('Please select a patient')")
    await click('Proceed to Payment')
    await waitFor("document.querySelector('.rx-error')?.textContent.includes('Please select a patient.')")
    assert.equal(await evaluate("window.__apiCalls.filter(c => c.path.endsWith('/drafts') && c.method === 'POST').length"), 0)

    // Scenario 7 & 8: Draft with patient ID belonging to another pharmacy (42) surfaces backend error without bypass
    await evaluate(`sessionStorage.setItem('__mockDrafts', JSON.stringify({
      99: {
        id: 99,
        publicPatientId: 42,
        patientName: 'External Patient',
        patientPhone: '9000011111',
        patientAge: 40,
        patientGender: 'Male',
        doctorName: 'Dr. Verma',
        prescriptionDate: '2026-12-09T00:00:00',
        notes: '',
        status: 'Draft',
        medicines: [
          { medicineId: 101, medicineName: 'Paracetamol', strength: '650 mg', morning: 1, afternoon: 0, evening: 0, durationDays: 2, quantity: 2, unitPrice: 12.5 }
        ]
      }
    }))`)
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dispensing?step=medicines&draftId=99` })
    await waitFor("document.querySelector('.rx-patient-banner')?.textContent.includes('#42')")
    await click('Proceed to Payment')
    await waitFor("document.querySelector('.rx-error')?.textContent.includes('Patient ID not found in this pharmacy.')")

    // Scenario 9: API network failure & timeout without crashing
    await evaluate('window.__networkFailOnce = true')
    await click('Save Draft')
    await waitFor("document.querySelector('.rx-error')?.textContent.includes('Cannot connect to the backend server')")
    await evaluate('window.__timeoutOnce = true')
    await click('Save Draft')
    await waitFor("document.querySelector('.rx-error')?.textContent.includes('timed out')")

    // Scenario 1, 2, 3, 4, 10, 5: Select active pharmacy patient -> Next: Add Medicines -> Refresh -> Proceed to Payment
    await click('Back')
    await waitFor("document.querySelector('.rx-patient-search-field input')")
    assert.equal(await evaluate("document.querySelector('[name=patientId]')"), null)
    await fill('.rx-patient-search-field input', 'Ravi')
    await waitFor("document.querySelector('.rx-patient-dropdown li')")
    await evaluate("document.querySelector('.rx-patient-dropdown li').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))")
    assert.equal(await evaluate("document.querySelector('.rx-selected-patient-pill')?.textContent.includes('ID #5')"), true)
    assert.equal(await evaluate("document.querySelector('[name=patientName]').value"), 'Ravi Kumar')
    assert.equal(await evaluate("document.querySelector('[name=patientPhone]').value"), '9876543210')

    await click('Next: Add Medicines')
    await waitFor("document.querySelector('.rx-patient-banner')?.textContent.includes('Ravi Kumar') && document.querySelector('.rx-patient-banner')?.textContent.includes('#5')")
    assert.match(await evaluate('location.search'), /step=medicines/)
    assert.match(await evaluate('location.search'), /draftId=/)

    // Verify PUT draft payload sent integer patientId: 5 and active X-Pharmacy-Id: 10
    const latestDraftCall = await evaluate("window.__apiCalls.filter(c => c.path.includes('/drafts') && (c.method === 'POST' || c.method === 'PUT')).slice(-1)[0]")
    assert.equal(latestDraftCall.payload.patientId, 5)
    assert.equal(latestDraftCall.pharmacyHeader, '10')

    // Scenario 10: Refresh on /pharmacist/dispensing?step=medicines and verify patient + medicines retained
    await evaluate("document.querySelector('[aria-label=\"medicineName 1\"]').focus()")
    await fill('[aria-label="medicineName 1"]', 'Paracetamol')
    await waitFor("document.querySelector('.rx-autocomplete-dropdown li')")
    await evaluate("document.querySelector('.rx-autocomplete-dropdown li').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))")
    await fill('[aria-label="morning 1"]', '1')
    await fill('[aria-label="evening 1"]', '1')
    await fill('[aria-label="days 1"]', '5')
    assert.equal(await evaluate("document.querySelector('[aria-label=\"quantity 1\"]').value"), '10')
    await click('Save Draft')
    await waitFor("document.querySelector('.rx-message[role=\"status\"]')?.textContent.includes('Draft saved to server')")

    const prevOrigin = await evaluate('performance.timeOrigin')
    await command('Page.reload')
    await waitFor(`performance.timeOrigin !== ${prevOrigin} && document.querySelector('.rx-patient-banner')?.textContent.includes('#5')`)
    assert.equal(await evaluate("document.querySelector('.rx-patient-banner').textContent.includes('Ravi Kumar')"), true)
    assert.equal(await evaluate("document.querySelector('[aria-label=\"medicineName 1\"]').value"), 'Paracetamol')
    assert.equal(await evaluate("document.querySelector('[aria-label=\"quantity 1\"]').value"), '10')

    // Scenario 5: Proceed to Payment -> submits draft -> dispenses -> generates bill -> navigates to bills
    await click('Proceed to Payment')
    await waitFor("location.pathname === '/pharmacist/bills'")
    const submitCall = await evaluate("window.__apiCalls.find(c => c.path.endsWith('/submit'))")
    const dispenseCall = await evaluate("window.__apiCalls.find(c => c.path === '/api/pharmacy/dispense')")
    const billCall = await evaluate("window.__apiCalls.find(c => c.path === '/api/pharmacy/generate-bill')")
    assert.ok(submitCall)
    assert.ok(dispenseCall)
    assert.ok(billCall)
    assert.equal(runtimeErrors.length, 0)
  } finally {
    socket?.close()
    browser?.kill()
    server.httpServer?.closeAllConnections()
    await server.close()
  }
})
