import { useEffect, useMemo, useState, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchSubscriptionPlans, getSubscriptionPlans, fetchSubscriptionPlansFromServer } from '../services/subscriptionPlansService'
<<<<<<< HEAD
import { submitPlanInquiry } from '../services/planInquiryService'
import {
  submitPublicDemoRequest,
  createPublicSubscriptionCheckout,
  verifyPublicSubscriptionCheckout,
} from '../config/api'
=======
import { createPublicSubscriptionCheckout, verifyPublicSubscriptionPayment } from '../config/api'
>>>>>>> upstream/main
import { useToast } from '../components/ToastProvider'
import ThemeToggle from '../components/ThemeToggle'
import './PlanInquiry.css'

const CHECKOUT_CONTEXT_KEY = 'pms_public_subscription_checkout'

let cashfreeSdkPromise

function loadCashfreeSdk() {
  if (window.Cashfree) return Promise.resolve(window.Cashfree)
  if (cashfreeSdkPromise) return cashfreeSdkPromise

  cashfreeSdkPromise = new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-cashfree-sdk]')
    if (!script) {
      script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.async = true
      script.dataset.cashfreeSdk = 'true'
      document.head.appendChild(script)
    }
    if (window.Cashfree) return resolve(window.Cashfree)
    script.addEventListener('load', () => window.Cashfree ? resolve(window.Cashfree) : reject(new Error('Cashfree checkout could not be initialized.')), { once: true })
    script.addEventListener('error', () => reject(new Error('Unable to load secure Cashfree checkout. Please try again.')), { once: true })
  })
  return cashfreeSdkPromise
}

function checkoutContext() {
  try {
    return JSON.parse(sessionStorage.getItem(CHECKOUT_CONTEXT_KEY) || 'null')
  } catch {
    return null
  }
}

function responseData(response) {
  return response?.data?.checkout || response?.data?.subscription || response?.data || response?.checkout || response?.subscription || response || {}
}

function Logo() {
  return (
    <Link className="pms-logo" to="/">
      <span className="pms-logo-mark">+</span>
      <span>
        <strong>PMS</strong>
        <small>Pharmacy Management System</small>
      </span>
    </Link>
  )
}

export default function PlanInquiry() {
  const [searchParams] = useSearchParams()
  const { showToast } = useToast()
  const [plans, setPlans] = useState(() => getSubscriptionPlans().filter((p) => p.active !== false && p.active !== 'false'))
  const [loadingPlans, setLoadingPlans] = useState(false)
  const [planLoadError, setPlanLoadError] = useState('')

  const urlPlan = searchParams.get('plan') || ''
  const initialCycle = searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly'
  const isDemoMode = searchParams.get('type') === 'demo'
  const returnOrderId = searchParams.get('orderId') || ''
  const returnToken = searchParams.get('returnToken') || ''

  const [selectedPlanId, setSelectedPlanId] = useState(urlPlan)
  const [billingCycle, setBillingCycle] = useState(initialCycle)
  const [submitting, setSubmitting] = useState(false)
<<<<<<< HEAD
  const [payingOnline, setPayingOnline] = useState(false)
  const [verifyingPayment, setVerifyingPayment] = useState(false)
  const [verifiedCheckout, setVerifiedCheckout] = useState(null)
  const [submittedData, setSubmittedData] = useState(null)
=======
  const [paymentResult, setPaymentResult] = useState(null)
  const [paymentError, setPaymentError] = useState('')
  const [checkingPayment, setCheckingPayment] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
>>>>>>> upstream/main

  useEffect(() => {
    if (!returnOrderId || !returnToken) return
    let active = true
    setVerifyingPayment(true)
    verifyPublicSubscriptionCheckout({ orderId: returnOrderId, returnToken })
      .then((res) => {
        if (!active) return
        setVerifiedCheckout(res?.data || res)
      })
      .catch((err) => {
        if (!active) return
        showToast(err?.message || 'Unable to verify payment status.', 'error')
      })
      .finally(() => {
        if (active) setVerifyingPayment(false)
      })
    return () => { active = false }
  }, [returnOrderId, returnToken, showToast])

  const loadPlans = useCallback(async () => {
    try {
      setLoadingPlans(true)
      setPlanLoadError('')
      const list = await (fetchSubscriptionPlansFromServer ? fetchSubscriptionPlansFromServer() : fetchSubscriptionPlans())
      const activeList = Array.isArray(list) ? list.filter((p) => p.active !== false && p.active !== 'false') : []
      if (activeList.length > 0) {
        setPlans(activeList)
        setSelectedPlanId((prev) => {
          if (prev && activeList.some((p) => p.id === prev)) return prev
          const fromUrl = searchParams.get('plan')
          if (fromUrl && activeList.some((p) => p.id === fromUrl)) return fromUrl
          return activeList[0]?.id || ''
        })
      }
    } catch (err) {
      setPlanLoadError(err.message || 'Failed to load subscription plans.')
    } finally {
      setLoadingPlans(false)
    }
  }, [searchParams])

  useEffect(() => {
    loadPlans()
    function onPlansUpdated(e) {
      if (Array.isArray(e.detail)) {
        setPlans(e.detail.filter((p) => p.active !== false && p.active !== 'false'))
      }
    }
    function onStorageChange(e) {
      if (!e.key || e.key === 'pms_subscription_plans_v2') {
        setPlans(getSubscriptionPlans().filter((p) => p.active !== false && p.active !== 'false'))
      }
    }
    window.addEventListener('pms:subscription-plans-updated', onPlansUpdated)
    window.addEventListener('storage', onStorageChange)
    return () => {
      window.removeEventListener('pms:subscription-plans-updated', onPlansUpdated)
      window.removeEventListener('storage', onStorageChange)
    }
  }, [loadPlans])

  const allPlans = plans

  useEffect(() => {
    if (allPlans.length > 0 && !allPlans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(allPlans[0].id)
    }
  }, [allPlans, selectedPlanId])

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    pharmacyName: '',
    city: '',
    branchCount: '1',
    message: '',
  })

  // Keep selected plan object in sync
  const currentPlan = useMemo(() => {
    return allPlans.find((p) => p.id === selectedPlanId) || allPlans[0] || {
      id: selectedPlanId || 'starter',
      name: 'Subscription Plan',
      monthlyPrice: null,
      yearlyPrice: null,
      features: [],
    }
  }, [allPlans, selectedPlanId])

  const price = billingCycle === 'yearly' ? currentPlan.yearlyPrice : currentPlan.monthlyPrice

  const verifyReturnedPayment = useCallback(async () => {
    const orderId = searchParams.get('order_id')
    if (!orderId || checkingPayment) return
    const context = checkoutContext()
    if (!context?.orderId || context.orderId !== orderId || !context.returnToken) {
      setPaymentError('We could not securely match this payment to your checkout. Contact support with your order ID: ' + orderId)
      return
    }
    setCheckingPayment(true)
    setPaymentError('')
    try {
      const response = await verifyPublicSubscriptionPayment({ orderId, returnToken: context.returnToken })
      const result = responseData(response)
      const status = String(result.paymentStatus || result.orderStatus || result.status || '').toLowerCase()
      const credentials = result.credentials || result.accountCredentials || result.pharmacyAdminCredentials || result.adminCredentials
      const paid = ['paid', 'success', 'successful', 'completed', 'active'].includes(status) || result.paymentVerified === true
      if (paid && credentials) {
        setPaymentResult({ ...result, credentials, email: result.email || context.email })
        sessionStorage.removeItem(CHECKOUT_CONTEXT_KEY)
        showToast('Payment confirmed. Your pharmacy account is ready.', 'success')
      } else if (paid) {
        setPaymentResult({ ...result, email: result.email || context.email, provisioningPending: true })
      } else {
        setPaymentResult({ ...result, email: context.email, paymentPending: true })
        setPaymentError(result.message || 'Payment is not confirmed yet. Wait a moment and check again.')
      }
    } catch (error) {
      setPaymentError(error.message || 'Unable to verify payment right now. Please retry shortly.')
    } finally {
      setCheckingPayment(false)
    }
  }, [checkingPayment, searchParams, showToast])

  useEffect(() => {
    if (searchParams.get('order_id')) verifyReturnedPayment()
  }, [searchParams, verifyReturnedPayment])

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function validateForm() {
    if (!form.fullName.trim()) {
      showToast('Please enter your full name', 'error')
      return false
    }
    if (!form.email.trim() || !form.email.includes('@')) {
      showToast('Please enter a valid email address', 'error')
      return false
    }
    if (!form.phone.trim()) {
      showToast('Please enter your phone number', 'error')
      return false
    }
    if (!form.pharmacyName.trim() || form.pharmacyName.trim().length < 2) {
      showToast('Please enter your pharmacy name', 'error')
      return false
    }
    return true
  }

  async function loadCashfreeSdk() {
    if (window.Cashfree) return window.Cashfree
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.async = true
      script.onload = resolve
      script.onerror = () => reject(new Error('Failed to load Cashfree Checkout SDK.'))
      document.head.appendChild(script)
    })
    return window.Cashfree
  }

  async function handleCheckoutPay() {
    if (!validateForm()) return
    setPayingOnline(true)
    try {
      const idempotencyKey = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

      const checkoutRes = await createPublicSubscriptionCheckout({
        planId: Number(currentPlan.id) || 1,
        billingCycle: billingCycle === 'yearly' ? 'annual' : 'monthly',
        fullName: form.fullName.trim(),
        pharmacyName: form.pharmacyName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        city: form.city.trim() || null,
        branchCount: parseInt(form.branchCount, 10) || 1,
        returnUrl: `${window.location.origin}/plan-inquiry`,
        idempotencyKey,
      })

      const data = checkoutRes?.data || checkoutRes
      if (!data?.paymentSessionId) {
        throw new Error('Checkout session could not be created.')
      }

      const CashfreeFactory = await loadCashfreeSdk()
      const cashfree = CashfreeFactory({ mode: data.environment === 'production' ? 'production' : 'sandbox' })
      await cashfree.checkout({
        paymentSessionId: data.paymentSessionId,
        redirectTarget: '_self',
      })
    } catch (err) {
      showToast(err?.message || 'Unable to start online checkout.', 'error')
    } finally {
      setPayingOnline(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!validateForm()) return

    setSubmitting(true)
    try {
      if (isDemoMode) {
        const demoRes = await submitPublicDemoRequest({
          fullName: form.fullName.trim(),
          pharmacyName: form.pharmacyName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          city: form.city.trim() || null,
          branchCount: parseInt(form.branchCount, 10) || 1,
          message: form.message.trim() || null,
        })
        const resData = demoRes?.data || demoRes || {}
        setSubmittedData({
          ...form,
          isDemo: true,
          requestId: resData.requestId || resData.id,
          deliveryStatus: resData.deliveryStatus,
          videoUrl: resData.videoUrl,
        })
        showToast('Demo request submitted! Check your email for the demo video link.', 'success')
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }

      const payload = {
        ...form,
        planId: currentPlan.id,
        planCode: currentPlan.code,
        planName: currentPlan.name,
        billingCycle,
        returnUrl: `${window.location.origin}/plan-inquiry`,
        idempotencyKey: window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      }
      const response = await createPublicSubscriptionCheckout(payload)
      const checkout = responseData(response)
      const orderId = checkout.orderId || checkout.order_id
      const paymentSessionId = checkout.paymentSessionId || checkout.payment_session_id
      const paymentUrl = checkout.paymentUrl || checkout.checkoutUrl || checkout.redirectUrl
      const returnToken = checkout.returnToken || checkout.verificationToken
      if (!orderId || !returnToken || (!paymentSessionId && !paymentUrl)) throw new Error('The server did not return the required secure checkout details.')
      sessionStorage.setItem(CHECKOUT_CONTEXT_KEY, JSON.stringify({ orderId, returnToken, email: form.email.trim() }))
      if (paymentSessionId) {
        const Cashfree = await loadCashfreeSdk()
        const cashfree = Cashfree({ mode: String(checkout.environment || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox' })
        await cashfree.checkout({ paymentSessionId, redirectTarget: '_self' })
      } else {
        window.location.assign(paymentUrl)
      }
    } catch (err) {
      showToast(err.message || 'Unable to start secure checkout. Please try again.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="plan-inquiry-page">
      <header className="plan-inquiry-header">
        <div className="plan-inquiry-header-inner">
          <Logo />
          <div className="plan-inquiry-header-actions">
            <ThemeToggle />
            <Link className="plan-inquiry-back" to="/#pricing">
              ← Back to Pricing
            </Link>
          </div>
        </div>
      </header>

      <div className="plan-inquiry-container">
<<<<<<< HEAD
        {verifyingPayment ? (
          <div className="plan-inquiry-success-card">
            <h2>Verifying Payment...</h2>
            <p>Please wait while we confirm your Cashfree payment and provision your pharmacy account.</p>
          </div>
        ) : verifiedCheckout ? (
          <div className="plan-inquiry-success-card">
            <div className="plan-inquiry-success-icon">{verifiedCheckout.provisioned ? '✓' : '!'}</div>
            <h2>{verifiedCheckout.provisioned ? 'Payment Confirmed & Account Ready!' : `Payment Status: ${verifiedCheckout.paymentStatus || 'Pending'}`}</h2>
            <p>
              {verifiedCheckout.provisioned
                ? 'Your pharmacy, main branch, and Pharmacy Admin account have been provisioned. Login details have also been emailed to you.'
                : 'Your payment has not been confirmed yet. If you completed payment, please refresh in a moment.'}
            </p>
            {verifiedCheckout.provisioned && (
              <div className="plan-inquiry-summary-box">
                <div><span>Admin Email</span><strong>{verifiedCheckout.email}</strong></div>
                {verifiedCheckout.temporaryPassword && (
                  <div><span>Temporary Password</span><strong>{verifiedCheckout.temporaryPassword}</strong></div>
                )}
                <div><span>Pharmacy ID</span><strong>#{verifiedCheckout.pharmacyId}</strong></div>
                <div><span>Branch ID</span><strong>#{verifiedCheckout.branchId}</strong></div>
              </div>
            )}
            <div className="plan-inquiry-success-actions">
              <Link className="pms-primary" to="/">← Return to Home</Link>
              <Link className="pms-secondary" to="/login">Staff Login →</Link>
            </div>
          </div>
        ) : submittedData?.isDemo ? (
          <div className="plan-inquiry-success-card">
            <div className="plan-inquiry-success-icon">✓</div>
            <h2>Demo Request Received!</h2>
            <p>
              Thank you, <strong>{submittedData.fullName}</strong>. Your demo request (#{submittedData.requestId}) for{' '}
              <strong>{submittedData.pharmacyName}</strong> has been recorded.
            </p>
            <div className="plan-inquiry-summary-box">
              <div><span>Delivery Status</span><strong>{submittedData.deliveryStatus || 'Sent'}</strong></div>
              <div><span>Contact Email</span><strong>{submittedData.email}</strong></div>
              {submittedData.videoUrl && (
                <div>
                  <span>Demo Video</span>
                  <strong><a href={submittedData.videoUrl} target="_blank" rel="noreferrer">Watch Demo Video →</a></strong>
                </div>
              )}
            </div>
            <div className="plan-inquiry-success-actions">
              <Link className="pms-primary" to="/">← Return to Home</Link>
            </div>
          </div>
        ) : submittedData ? (
=======
        {paymentResult || paymentError ? (
>>>>>>> upstream/main
          <div className="plan-inquiry-success-card">
            <div className="plan-inquiry-success-icon">{paymentResult?.credentials ? '✓' : '…'}</div>
            <h2>{paymentResult?.credentials ? 'Payment Successful — Account Ready' : paymentResult?.provisioningPending ? 'Payment Confirmed — Preparing Your Account' : 'Checking Your Payment'}</h2>
            <p>{paymentResult?.credentials ? <>Your payment is confirmed. Sign in using the credentials below or check your email at <strong>{paymentResult.email}</strong>.</> : paymentResult?.provisioningPending ? 'Payment is confirmed. Account setup is still processing; check again shortly.' : 'We are waiting for the payment provider to confirm this order.'}</p>
            <div className="plan-inquiry-summary-box">
              <div><span>Order Status</span><strong>{paymentResult?.paymentStatus || paymentResult?.orderStatus || paymentResult?.status || (paymentResult?.credentials ? 'Paid' : 'Pending')}</strong></div>
              {(paymentResult?.orderId || paymentResult?.order_id || searchParams.get('order_id')) && <div><span>Payment Order</span><strong>{paymentResult?.orderId || paymentResult?.order_id || searchParams.get('order_id')}</strong></div>}
            </div>
            {paymentResult?.credentials && <div className="plan-inquiry-summary-box" style={{ marginTop: 16 }}>
              <div><span>Login URL</span><strong>{paymentResult.loginUrl || paymentResult.credentials.loginUrl || `${window.location.origin}/login`}</strong></div>
              <div><span>Username</span><strong>{paymentResult.credentials.username || paymentResult.credentials.email || paymentResult.credentials.userName || paymentResult.email}</strong></div>
              {(paymentResult.credentials.temporaryPassword || paymentResult.credentials.password) && <div><span>Temporary Password</span><strong>{paymentResult.credentials.temporaryPassword || paymentResult.credentials.password}</strong></div>}
              <p style={{ gridColumn: '1 / -1' }}>Save these credentials now and change the temporary password after your first sign in. Credentials are not stored in this browser.</p>
            </div>}
            {paymentError && <p role="alert" style={{ color: '#b91c1c', marginTop: 16 }}>{paymentError}</p>}
            {copyMessage && <p role="status">{copyMessage}</p>}
            <div className="plan-inquiry-success-actions">
              {paymentResult?.credentials && <Link className="pms-primary" to="/login">Sign In →</Link>}
              {!paymentResult?.credentials && <button type="button" className="pms-primary" onClick={verifyReturnedPayment} disabled={checkingPayment}>{checkingPayment ? 'Checking…' : 'Check Payment Status'}</button>}
              {paymentResult?.credentials && <button type="button" className="pms-secondary" onClick={async () => { try { await navigator.clipboard.writeText(`Username: ${paymentResult.credentials.username || paymentResult.credentials.email || paymentResult.email}${paymentResult.credentials.temporaryPassword || paymentResult.credentials.password ? `\nTemporary password: ${paymentResult.credentials.temporaryPassword || paymentResult.credentials.password}` : ''}`); setCopyMessage('Credentials copied.') } catch { setCopyMessage('Clipboard access is unavailable. Copy the credentials above manually.') } }}>Copy Credentials</button>}
              <Link className="pms-secondary" to="/">Return to Home</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="plan-inquiry-title-wrap">
              <span className="pms-eyebrow">⌁ Pharmacy Activation &amp; Onboarding</span>
              <h1>Choose Your Plan &amp; Subscribe</h1>
              <p>
                Enter your pharmacy details, pay securely with Cashfree, and get your account credentials after payment is confirmed.
              </p>
            </div>

            <div className="plan-inquiry-layout">
              {/* Plan Overview Card (Left) */}
              <aside className="plan-inquiry-preview-card">
                {currentPlan.badge && (
                  <span className="plan-inquiry-preview-badge">{currentPlan.badge}</span>
                )}
                <header className="plan-inquiry-preview-header">
                  <h2>{currentPlan.name}</h2>
                  <p>{currentPlan.tagline}</p>
                </header>

                <div className="plan-inquiry-preview-price">
                  {price != null ? (
                    <>
                      <strong>₹{Number(price).toLocaleString('en-IN')}</strong>
                      <span>{billingCycle === 'yearly' ? '/ year' : '/ month'}</span>
                    </>
                  ) : (
                    <span style={{ fontSize: '1.25rem', fontWeight: 600, color: '#94a3b8' }}>
                      Option Unavailable
                    </span>
                  )}
                </div>

                <div className="plan-inquiry-preview-features-heading">Plan Inclusions:</div>
                <ul className="plan-inquiry-preview-features">
                  {(currentPlan.features || []).map((feat, idx) => {
                    const cleanFeat = String(feat || '')
                      .replace(/\s*\+\s*Cashier/gi, '')
                      .replace(/\bCashier\b/gi, '')
                      .replace(/\(\s*Pharmacist\s*\)/gi, '(Pharmacist)')
                      .trim()
                    return <li key={idx}>{cleanFeat}</li>
                  })}
                </ul>

                <div className="plan-inquiry-preview-trust">
                  ✓ Secure Cashfree checkout &bull; Account activation after confirmed payment
                </div>
              </aside>

              {/* Inquiry Message Form (Right) */}
              <main className="plan-inquiry-form-card">
                <header className="plan-inquiry-form-header">
                  <h2>Account and Pharmacy Details</h2>
                  <p>These details are used to set up your pharmacy account after successful payment.</p>
                </header>

                {planLoadError && (
                  <div style={{ padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', marginBottom: '16px', color: '#b91c1c', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span>⚠ {planLoadError}</span>
                    <button
                      type="button"
                      onClick={loadPlans}
                      disabled={loadingPlans}
                      style={{ padding: '4px 10px', fontSize: '12px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                    >
                      ↻ Retry
                    </button>
                  </div>
                )}

                <form className="plan-inquiry-form" onSubmit={handleSubmit}>
                  {/* Plan & Cycle Selection */}
                  <div className="plan-inquiry-row">
                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-plan">
                        Selected Plan <span>*</span>
                      </label>
                      <select
                        id="inquiry-plan"
                        value={selectedPlanId}
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                        required
                      >
                        {allPlans.map((p) => {
                          const cyclePrice = billingCycle === 'yearly' ? p.yearlyPrice : p.monthlyPrice
                          const priceText = cyclePrice != null
                            ? `₹${Number(cyclePrice).toLocaleString('en-IN')}${billingCycle === 'yearly' ? '/yr' : '/mo'}`
                            : 'Unavailable'
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} ({priceText})
                            </option>
                          )
                        })}
                      </select>
                    </div>

                    <div className="plan-inquiry-field">
                      <label>Billing Frequency</label>
                      <div className="plan-inquiry-cycle-picker" role="group" aria-label="Billing frequency">
                        <button
                          type="button"
                          aria-pressed={billingCycle === 'monthly'}
                          onClick={() => setBillingCycle('monthly')}
                        >
                          Monthly Billing
                        </button>
                        <button
                          type="button"
                          aria-pressed={billingCycle === 'yearly'}
                          onClick={() => setBillingCycle('yearly')}
                        >
                          Annual (Save 20%)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Personal & Pharmacy Details */}
                  <div className="plan-inquiry-row">
                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-name">
                        Full Name / Pharmacist Name <span>*</span>
                      </label>
                      <input
                        id="inquiry-name"
                        type="text"
                        required
                        placeholder="e.g. Dr. Rajesh Kumar"
                        value={form.fullName}
                        onChange={(e) => handleChange('fullName', e.target.value)}
                      />
                    </div>

                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-pharmacy">
                        Pharmacy / Hospital Name <span>*</span>
                      </label>
                      <input
                        id="inquiry-pharmacy"
                        type="text"
                        required
                        placeholder="e.g. MedPlus City Care Pharmacy"
                        value={form.pharmacyName}
                        onChange={(e) => handleChange('pharmacyName', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="plan-inquiry-row">
                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-email">
                        Work Email Address <span>*</span>
                      </label>
                      <input
                        id="inquiry-email"
                        type="email"
                        required
                        placeholder="e.g. rajesh@carepharmacy.in"
                        value={form.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                      />
                    </div>

                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-phone">
                        Phone / WhatsApp Mobile <span>*</span>
                      </label>
                      <input
                        id="inquiry-phone"
                        type="tel"
                        required
                        placeholder="e.g. +91 98765 43210"
                        value={form.phone}
                        onChange={(e) => handleChange('phone', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="plan-inquiry-row">
                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-city">City / Branch Location</label>
                      <input
                        id="inquiry-city"
                        type="text"
                        placeholder="e.g. Hyderabad, Telangana"
                        value={form.city}
                        onChange={(e) => handleChange('city', e.target.value)}
                      />
                    </div>

                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-branches">Number of Pharmacy Branches</label>
                      <select
                        id="inquiry-branches"
                        value={form.branchCount}
                        onChange={(e) => handleChange('branchCount', e.target.value)}
                      >
                        <option value="1">1 Single Location</option>
                        <option value="2-5">2 to 5 Branches</option>
                        <option value="6-15">6 to 15 Chain Branches</option>
                        <option value="15+">15+ Multi-Hospital Network</option>
                      </select>
                    </div>
                  </div>

                  {/* Row 5: Notes & Action aligned side-by-side */}
                  <div className="plan-inquiry-row plan-inquiry-row--action">
                    <div className="plan-inquiry-field">
                      <label htmlFor="inquiry-message">
                        Message / Special Requirements
                      </label>
                      <input
                        id="inquiry-message"
                        type="text"
                        placeholder="Special requirements, data migration, notes (optional)..."
                        value={form.message}
                        onChange={(e) => handleChange('message', e.target.value)}
                      />
                    </div>

                    <div className="plan-inquiry-field plan-inquiry-field--submit">
                      <label className="plan-inquiry-label-spacer" aria-hidden="true">&nbsp;</label>
<<<<<<< HEAD
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {!isDemoMode && price != null && (
                          <button
                            type="button"
                            className="plan-inquiry-submit-btn"
                            disabled={submitting || payingOnline}
                            onClick={handleCheckoutPay}
                          >
                            {payingOnline ? 'Opening Checkout...' : 'Pay & Activate Now →'}
                          </button>
                        )}
                        <button
                          type="submit"
                          className="plan-inquiry-submit-btn"
                          disabled={submitting || payingOnline || (!isDemoMode && price == null)}
                        >
                          {submitting
                            ? 'Sending Request...'
                            : isDemoMode
                            ? 'Request Demo Video →'
                            : price == null
                            ? 'Plan Option Unavailable'
                            : 'Send Request to Super Admin →'}
                        </button>
                      </div>
=======
                      <button
                        type="submit"
                        className="plan-inquiry-submit-btn"
                        disabled={submitting || price == null}
                      >
                        {submitting
                          ? 'Creating Secure Checkout...'
                          : price == null
                          ? 'Plan Option Unavailable'
                          : 'Continue to Secure Payment →'}
                      </button>
>>>>>>> upstream/main
                    </div>
                  </div>
                </form>
              </main>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
