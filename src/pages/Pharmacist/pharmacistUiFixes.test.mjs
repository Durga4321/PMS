import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const chrome = process.env.PMS_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

test('browser: Saved button in Dispensing and Confirm Cash button styling & submission in Bills', { skip: !existsSync(chrome), timeout: 90000 }, async () => {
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
        `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'pms-ui-fixes-'))}`,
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
      sessionStorage.setItem('pharmacistToken', 'pharmacist-token')
      sessionStorage.setItem('pharmacistUser', JSON.stringify({ id: 3, name: 'Pharmacist', email: 'pharm@example.com', pharmacyId: 10, branchId: 3 }))
      sessionStorage.setItem('pharmacistAssignment', JSON.stringify({ pharmacyId: 10, branchId: 3 }))
      localStorage.setItem('pms_language', 'en')

      let paidAmount = 0
      const history = []
      window.__cashCalls = []

      const fetchOriginal = window.fetch.bind(window)
      window.fetch = async (url, options = {}) => {
        const address = new URL(typeof url === 'string' ? url : url.url, location.origin)
        if (!address.pathname.startsWith('/api/')) return fetchOriginal(url, options)

        const method = options.method || 'GET'
        const payload = options.body && typeof options.body === 'string' ? JSON.parse(options.body) : null

        if (address.pathname === '/api/pharmacy/dispensing/drafts' && method === 'GET') {
          return new Response(
            JSON.stringify({ data: { items: [{ id: 11, draftId: 11, patientName: 'Ravi Kumar', doctorName: 'Dr. Rao', prescriptionDate: '2026-12-09' }] } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (address.pathname === '/api/pharmacy/dispensing/drafts/11') {
          return new Response(
            JSON.stringify({ data: { id: 11, publicPatientId: 5, patientName: 'Ravi Kumar', patientPhone: '9876543210', doctorName: 'Dr. Rao', status: 'Draft', medicines: [] } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (address.pathname === '/api/pharmacy/bills') {
          return new Response(
            JSON.stringify({ data: { items: [{ id: 2, billId: 2, patientName: 'Ravi Kumar', grandTotal: 250, status: paidAmount >= 250 ? 'Paid' : 'Unpaid' }] } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (address.pathname === '/api/payments/bills/2/status') {
          return new Response(
            JSON.stringify({
              data: {
                billId: 2,
                grandTotal: 250,
                paidAmount,
                balanceDue: Math.max(0, 250 - paidAmount),
                status: paidAmount >= 250 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid',
                currency: 'INR',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (address.pathname === '/api/payments/bills/2/history') {
          return new Response(JSON.stringify({ data: { items: history, total: history.length } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        if (address.pathname === '/api/payments/manual' && method === 'POST') {
          window.__cashCalls.push(payload)
          paidAmount += Number(payload.amount || 0)
          history.unshift({
            paymentId: 501,
            method: 'Cash',
            amount: payload.amount,
            status: 'Paid',
            notes: payload.notes || '',
            createdAt: '2026-12-09T11:30:00Z',
          })
          return new Response(JSON.stringify({ data: { paymentId: 501, status: 'Paid' } }), {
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

    const fill = (selector, value) =>
      evaluate(
        `(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Missing input ' + ${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`
      )

    // Issue 1: Verify only one "Saved" button and zero "Saved References" text
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dispensing` })
    await waitFor("document.querySelector('.rx-heading-actions button')")
    const headingButtons = await evaluate("[...document.querySelectorAll('.rx-heading-actions button')].map(b => b.textContent.trim())")
    assert.deepEqual(headingButtons, ['Saved'])
    assert.equal(await evaluate("document.body.innerText.includes('Saved References')"), false)

    await evaluate("document.querySelector('.rx-heading-actions button').click()")
    await waitFor("document.querySelector('.rx-references')")
    assert.equal(await evaluate("document.querySelector('.rx-references h2')?.textContent.trim()"), 'Saved')
    assert.equal(await evaluate("document.querySelector('.rx-references')?.textContent.includes('Ravi Kumar')"), true)

    // Issue 2: Navigate to /pharmacist/bills?billId=2 and verify Confirm Cash styling & behavior
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/bills?billId=2` })
    await waitFor("document.querySelector('.pm-cash-confirm-btn')")

    const cashBtnStyles = await evaluate(`(() => {
      const btn = document.querySelector('.pm-cash-confirm-btn');
      const cs = getComputedStyle(btn);
      return {
        text: btn.textContent.trim(),
        color: cs.color,
        backgroundImage: cs.backgroundImage,
        minHeight: cs.minHeight,
        disabled: btn.disabled,
      };
    })()`)
    assert.match(cashBtnStyles.text, /Confirm Cash of/)
    assert.equal(cashBtnStyles.color, 'rgb(255, 255, 255)')
    assert.notEqual(cashBtnStyles.backgroundImage, 'none')
    assert.equal(cashBtnStyles.disabled, false)

    // Verify hover state retains high-contrast white text and gradient background
    const btnRect = await evaluate("(() => { const r = document.querySelector('.pm-cash-confirm-btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()")
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: btnRect.x, y: btnRect.y })
    const hoverStyles = await evaluate("(() => { const cs = getComputedStyle(document.querySelector('.pm-cash-confirm-btn')); return { color: cs.color, backgroundImage: cs.backgroundImage }; })()")
    assert.equal(hoverStyles.color, 'rgb(255, 255, 255)')
    assert.notEqual(hoverStyles.backgroundImage, 'none')

    // Verify disabled state when amount is empty or exceeds balanceDue
    await fill('.pm-mode-content input[type="number"]', '')
    assert.equal(await evaluate("document.querySelector('.pm-cash-confirm-btn').disabled"), true)
    await fill('.pm-mode-content input[type="number"]', '300')
    assert.equal(await evaluate("document.querySelector('.pm-cash-confirm-btn').disabled"), true)

    // Verify valid partial cash payment submits and refreshes history
    await fill('.pm-mode-content input[type="number"]', '100')
    assert.equal(await evaluate("document.querySelector('.pm-cash-confirm-btn').disabled"), false)
    await fill('.pm-mode-content input[type="text"]', 'Received Counter Cash')
    await evaluate("document.querySelector('.pm-cash-confirm-btn').click()")
    await waitFor("window.__cashCalls.length === 1 && document.body.innerText.includes('₹150.00')")
    assert.equal(await evaluate("window.__cashCalls.length"), 1)
    assert.equal(await evaluate("window.__cashCalls[0].amount"), 100)
    assert.equal(await evaluate("window.__cashCalls[0].notes"), 'Received Counter Cash')
    assert.equal(runtimeErrors.length, 0)
  } finally {
    socket?.close()
    browser?.kill()
    server.httpServer?.closeAllConnections()
    await server.close()
  }
})
