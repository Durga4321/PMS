import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createServer } from 'vite'
import {
  DEFAULT_PHARMACIST_SETTINGS,
  NOTIFICATION_PREFERENCE_FIELDS,
  evaluatePasswordStrength,
  normalizePharmacistSettings,
} from './pharmacistSettingsStorage.js'

const CHROME_PATH = process.env.PMS_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

test('unit: pharmacistSettingsStorage normalizes preferences, validates fields, and evaluates password strength accurately', () => {
  const normalized = normalizePharmacistSettings({
    notifications: { lowStock: false, newPrescriptions: 'invalid' },
    dashboard: {
      defaultLandingPage: '/malicious/route',
      tableDensity: 'compact',
      itemsPerPage: 25,
      showGreetingBanner: false,
    },
  })

  assert.equal(Object.keys(normalized.notifications).length, NOTIFICATION_PREFERENCE_FIELDS.length)
  assert.equal(normalized.notifications.lowStock, false)
  assert.equal(normalized.notifications.newPrescriptions, DEFAULT_PHARMACIST_SETTINGS.notifications.newPrescriptions)
  assert.equal(normalized.dashboard.defaultLandingPage, '/pharmacist/dashboard')
  assert.equal(normalized.dashboard.tableDensity, 'compact')
  assert.equal(normalized.dashboard.itemsPerPage, 25)
  assert.equal(normalized.dashboard.showGreetingBanner, false)

  assert.equal(evaluatePasswordStrength('').score, 0)
  assert.equal(evaluatePasswordStrength('weak').tone, 'weak')
  assert.equal(evaluatePasswordStrength('Pass123!').score, 5)
  assert.equal(evaluatePasswordStrength('Pass123!').tone, 'strong')
})

test('unit: pharmacistNavigation includes Settings while adminNavigation keeps Admin settings separate', async () => {
  const { readFile } = await import('node:fs/promises')
  const [pharmNav, adminNav] = await Promise.all([
    readFile(new URL('./pharmacistNavigation.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Admin/adminNavigation.jsx', import.meta.url), 'utf8'),
  ])
  assert.equal(pharmNav.includes("'/pharmacist/settings'"), true)
  assert.equal(adminNav.includes("'/pharmacist/settings'"), false)
})

test('browser: Pharmacist Settings sidebar link, direct URL refresh, sections, persistence, theme, language, and password workflow', { skip: !existsSync(CHROME_PATH), timeout: 90000 }, async (t) => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pms-pharm-settings-'))
  t.after(() => {
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch {
      /* ignore locked Chrome handle on Windows */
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
      sessionStorage.setItem('pharmacistToken', 'pharm-settings-token')
      sessionStorage.setItem(
        'pharmacistUser',
        JSON.stringify({
          id: 17,
          name: 'Sai Rajesh',
          email: 'sai.rajesh@pms.test',
          phoneNumber: '9988776655',
          pharmacyId: 10,
          branchId: 3,
        })
      )
      sessionStorage.setItem(
        'pharmacistAssignment',
        JSON.stringify({
          pharmacyId: 10,
          branchId: 3,
          pharmacyName: 'CarePlus Pharmacy',
          branchName: 'Madhapur Branch',
        })
      )
      if (!localStorage.getItem('pms_language')) {
        localStorage.setItem('pms_language', 'en')
      }

      window.__passwordCalls = []
      const origFetch = window.fetch.bind(window)
      window.fetch = async (url, options = {}) => {
        const address = new URL(typeof url === 'string' ? url : url.url, location.origin)
        if (!address.pathname.startsWith('/api/')) return origFetch(url, options)
        const method = (options.method || 'GET').toUpperCase()
        if (address.pathname.includes('change-password') && method === 'POST') {
          const body = JSON.parse(options.body || '{}')
          if (body.currentPassword === 'WrongPass@1') {
            return new Response(JSON.stringify({ message: 'Current password is incorrect.' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            })
          }
          window.__passwordCalls.push(body)
          return new Response(JSON.stringify({ success: true, message: 'Password updated' }), {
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
        `(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Missing input ' + ${JSON.stringify(selector)}); const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`
      )

    // 1. Open Pharmacist Dashboard and navigate to Settings via Sidebar
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/dashboard` })
    await waitFor("[...document.querySelectorAll('.branch-admin-nav-link')].some(b => b.textContent.includes('Settings'))")
    await evaluate("[...document.querySelectorAll('.branch-admin-nav-link')].find(b => b.textContent.includes('Settings')).click()")
    await waitFor("location.pathname === '/pharmacist/settings' && document.querySelector('#ps-account-heading')")

    // Sidebar item is highlighted active
    const isSettingsActive = await evaluate("[...document.querySelectorAll('.branch-admin-nav-link')].find(b => b.textContent.includes('Settings')).classList.contains('is-active')")
    assert.equal(isSettingsActive, true)

    // 2. Account Settings shows Pharmacist Name, Email, Phone, and Branch
    const pageText = await evaluate("document.querySelector('.ps-content').textContent")
    assert.equal(pageText.includes('Sai Rajesh'), true)
    assert.equal(pageText.includes('sai.rajesh@pms.test'), true)
    assert.equal(pageText.includes('9988776655'), true)
    assert.equal(pageText.includes('CarePlus Pharmacy'), true)
    assert.equal(pageText.includes('Madhapur Branch'), true)

    // 3. Security Settings: toggle show/hide, check strength indicator, reject mismatch, submit valid password
    await fill('input[autocomplete="current-password"]', 'OldPass@123')
    await fill('input[autocomplete="new-password"]', 'NewStrong@2026')
    await fill('input[placeholder="Confirm new password"]', 'Mismatch@2026')
    await evaluate("document.querySelector('button[aria-label=\"Show new password\"]').click()")
    assert.equal(await evaluate("document.querySelector('input[autocomplete=\"new-password\"]').type"), 'text')
    assert.equal(await evaluate("document.querySelector('.ps-strength-label').textContent.trim()"), 'Strong')

    await evaluate("document.querySelector('.ps-password-form button[type=\"submit\"]').click()")
    await waitFor("document.querySelector('.ps-password-form .ps-alert-error')?.textContent.includes('do not match')")
    assert.equal(await evaluate("window.__passwordCalls.length"), 0)

    await fill('input[placeholder="Confirm new password"]', 'NewStrong@2026')
    await evaluate("document.querySelector('.ps-password-form button[type=\"submit\"]').click()")
    await waitFor("window.__passwordCalls.length === 1")
    assert.equal(await evaluate("window.__passwordCalls[0].newPassword"), 'NewStrong@2026')

    // Server error on wrong current password must show error and not report success
    await fill('input[autocomplete="current-password"]', 'WrongPass@1')
    await fill('input[autocomplete="new-password"]', 'NewStrong@2026')
    await fill('input[placeholder="Confirm new password"]', 'NewStrong@2026')
    await evaluate("document.querySelector('.ps-password-form button[type=\"submit\"]').click()")
    await waitFor("document.querySelector('.ps-password-form .ps-alert-error')?.textContent.includes('Current password is incorrect.')")

    // Left-side section nav isolates a section and restores All Settings cleanly
    await evaluate("[...document.querySelectorAll('.ps-nav-item')].find(b => b.textContent.includes('Notifications')).click()")
    await waitFor("document.querySelectorAll('.ps-card').length === 1 && document.querySelector('#ps-notifications-heading')")
    await evaluate("[...document.querySelectorAll('.ps-nav-item')].find(b => b.textContent.includes('All Settings')).click()")
    await waitFor("document.querySelectorAll('.ps-card').length === 7")

    // 4. Toggle notification & dashboard preferences, save, verify compact class + reload persistence
    await evaluate("document.querySelector('button[role=\"switch\"][aria-label=\"Low Stock Notifications\"]').click()")
    await evaluate("[...document.querySelectorAll('.ps-segmented button')].find(b => b.textContent.trim() === 'Compact').click()")
    await fill('select[aria-label="Default Dashboard Landing Page"]', '/pharmacist/dispensing')
    await fill('select[aria-label="Items Per Page"]', '25')
    await evaluate("[...document.querySelectorAll('.ps-header-actions button')].find(b => b.textContent.includes('Save Preferences')).click()")
    await waitFor("document.querySelector('.pharmacist-page')?.classList.contains('is-compact-tables')")

    // 5. Switch Theme & Language and verify persistence across browser reload
    await evaluate("[...document.querySelectorAll('.ps-theme-chip')].find(b => b.textContent.includes('Cobalt Blue')).click()")
    assert.equal(await evaluate("document.documentElement.dataset.pmsTheme"), 'cobalt')
    await evaluate("[...document.querySelectorAll('.ps-lang-card')].find(b => b.textContent.includes('Telugu')).click()")
    assert.equal(await evaluate("document.documentElement.lang"), 'te')

    const prevOrigin = await evaluate('performance.timeOrigin')
    await command('Page.reload')
    await waitFor(`performance.timeOrigin !== ${prevOrigin} && document.querySelector('#ps-dashboard-heading')`)

    assert.equal(await evaluate("document.querySelector('button[data-setting-key=\"lowStock\"]').getAttribute('aria-checked')"), 'false')
    assert.equal(await evaluate("document.querySelector('.pharmacist-page').classList.contains('is-compact-tables')"), true)
    assert.equal(await evaluate("document.querySelector('select[data-setting-key=\"defaultLandingPage\"]').value"), '/pharmacist/dispensing')
    assert.equal(await evaluate("document.querySelector('select[data-setting-key=\"itemsPerPage\"]').value"), '25')
    assert.equal(await evaluate("document.documentElement.dataset.pmsTheme"), 'cobalt')
    assert.equal(await evaluate("document.documentElement.lang"), 'te')

    // 6. Reset Language back to English and test Reset Defaults + Profile navigation
    await evaluate("document.querySelector('.ps-lang-card[data-lang-value=\"en\"]').click()")
    await waitFor("document.documentElement.lang === 'en'")
    await evaluate("[...document.querySelectorAll('.ps-header-actions button')].find(b => b.textContent.includes('Reset Defaults')).click()")
    await waitFor("!document.querySelector('.pharmacist-page').classList.contains('is-compact-tables')")
    assert.equal(await evaluate("document.querySelector('select[data-setting-key=\"defaultLandingPage\"]').value"), '/pharmacist/dashboard')

    await evaluate("document.querySelector('button[data-action=\"view-profile\"]').click()")
    await waitFor("location.pathname === '/pharmacist/profile'")

    // 7. Navigate back via Edit Profile and verify mobile + tablet responsiveness without horizontal overflow
    await command('Page.navigate', { url: `http://127.0.0.1:${port}/pharmacist/settings` })
    await waitFor("document.querySelector('#ps-account-heading')")
    await command('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 1, mobile: true })
    assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), true)
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
    assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), true)

    await evaluate("document.querySelector('button[data-action=\"edit-profile\"]').click()")
    await waitFor("location.pathname === '/pharmacist/profile'")

    assert.equal(runtimeErrors.length, 0)
  } finally {
    socket?.close()
    browser?.kill()
    server.httpServer?.closeAllConnections()
    await server.close()
  }
})
