import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiCircle,
  FiEdit3,
  FiEye,
  FiEyeOff,
  FiGlobe,
  FiInfo,
  FiLayout,
  FiLock,
  FiRefreshCw,
  FiSave,
  FiShield,
  FiSliders,
  FiSun,
  FiUser,
} from 'react-icons/fi'
import PharmacistLayout from './PharmacistLayout'
import { changeSignedInPharmacistPassword } from '../../config/api'
import { readPharmacistPermissions } from '../../config/permissions'
import { useToast } from '../../components/ToastProvider'
import { CUSTOM_COLOR_KEY, PMS_THEMES, THEME_STORAGE_KEY } from '../../components/themeOptions'
import { LANGUAGES, setLanguage, useLanguage } from '../../i18n/language'
import {
  DEFAULT_PHARMACIST_SETTINGS,
  ITEMS_PER_PAGE_OPTIONS,
  NOTIFICATION_PREFERENCE_FIELDS,
  evaluatePasswordStrength,
  getPermittedLandingOptions,
  loadPharmacistSettings,
  readPharmacistProfileSnapshot,
  resetPharmacistSettings,
  savePharmacistSettings,
} from './pharmacistSettingsStorage'
import './Settings.css'

const SECTION_NAV = [
  { id: 'all', label: 'All Settings', subtitle: 'Overview of all sections', icon: FiSliders },
  { id: 'account', label: 'Account Settings', subtitle: 'Profile & branch details', icon: FiUser },
  { id: 'security', label: 'Security Settings', subtitle: 'Password & protection', icon: FiShield },
  { id: 'notifications', label: 'Notifications', subtitle: 'Alert preferences', icon: FiBell },
  { id: 'appearance', label: 'Appearance', subtitle: 'Light mode & colour theme', icon: FiSun },
  { id: 'language', label: 'Language', subtitle: 'Display language', icon: FiGlobe },
  { id: 'dashboard', label: 'Dashboard Preferences', subtitle: 'Landing & table density', icon: FiLayout },
  { id: 'about', label: 'About & Info', subtitle: 'App details & support', icon: FiInfo },
]

export default function PharmacistSettings() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const language = useLanguage()

  const [activeSection, setActiveSection] = useState('all')
  const [profile, setProfile] = useState(readPharmacistProfileSnapshot)
  const [permissions, setPermissions] = useState(readPharmacistPermissions)

  // Scoped notification & dashboard preferences (persisted locally per pharmacist/branch)
  const [savedSettings, setSavedSettings] = useState(loadPharmacistSettings)
  const [draftSettings, setDraftSettings] = useState(loadPharmacistSettings)
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [prefsError, setPrefsError] = useState('')

  // Global ThemeToggle state (synced with localStorage & pms:theme-changed)
  const [selectedTheme, setSelectedTheme] = useState(() => localStorage.getItem(THEME_STORAGE_KEY) || 'teal')
  const [customThemeColor, setCustomThemeColor] = useState(() => localStorage.getItem(CUSTOM_COLOR_KEY) || '#0BB5AA')

  // Change Password form state (reusing changeSignedInPharmacistPassword + same strength rules as SuperAdminProfile)
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [passwordVisible, setPasswordVisible] = useState({
    current: false,
    next: false,
    confirm: false,
  })
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)

  useEffect(() => {
    const syncIdentity = () => {
      setProfile(readPharmacistProfileSnapshot())
      setPermissions(readPharmacistPermissions())
      const fresh = loadPharmacistSettings()
      setSavedSettings(fresh)
      setDraftSettings(fresh)
    }
    const syncTheme = (event) => {
      const nextTheme = event?.detail?.themeId || localStorage.getItem(THEME_STORAGE_KEY) || 'teal'
      const nextColor = event?.detail?.color || localStorage.getItem(CUSTOM_COLOR_KEY) || '#0BB5AA'
      setSelectedTheme(nextTheme)
      if (/^#[0-9a-f]{6}$/i.test(nextColor)) setCustomThemeColor(nextColor.toUpperCase())
    }
    window.addEventListener('pms:permissions-updated', syncIdentity)
    window.addEventListener('pms:tenant-updated', syncIdentity)
    window.addEventListener('pms:theme-changed', syncTheme)
    window.addEventListener('storage', syncTheme)
    return () => {
      window.removeEventListener('pms:permissions-updated', syncIdentity)
      window.removeEventListener('pms:tenant-updated', syncIdentity)
      window.removeEventListener('pms:theme-changed', syncTheme)
      window.removeEventListener('storage', syncTheme)
    }
  }, [])

  const landingOptions = useMemo(() => getPermittedLandingOptions(permissions), [permissions])
  const passwordStrength = useMemo(() => evaluatePasswordStrength(passwordForm.newPassword), [passwordForm.newPassword])

  const hasUnsavedPreferences = useMemo(
    () =>
      JSON.stringify({
        notifications: draftSettings.notifications,
        dashboard: draftSettings.dashboard,
      }) !==
      JSON.stringify({
        notifications: savedSettings.notifications,
        dashboard: savedSettings.dashboard,
      }),
    [draftSettings, savedSettings]
  )

  const enabledNotificationCount = useMemo(
    () => Object.values(draftSettings.notifications || {}).filter(Boolean).length,
    [draftSettings.notifications]
  )

  function toggleNotification(key) {
    setPrefsError('')
    setDraftSettings((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        [key]: !prev.notifications[key],
      },
    }))
  }

  function setAllNotifications(enabled) {
    setPrefsError('')
    setDraftSettings((prev) => {
      const nextNotif = { ...prev.notifications }
      for (const item of NOTIFICATION_PREFERENCE_FIELDS) {
        nextNotif[item.key] = enabled
      }
      return { ...prev, notifications: nextNotif }
    })
  }

  function updateDashboardPref(key, value) {
    setPrefsError('')
    setDraftSettings((prev) => ({
      ...prev,
      dashboard: {
        ...prev.dashboard,
        [key]: value,
      },
    }))
  }

  function handleSavePreferences() {
    setSavingPrefs(true)
    setPrefsError('')
    try {
      const persisted = savePharmacistSettings(draftSettings)
      setSavedSettings(persisted)
      setDraftSettings(persisted)
      showToast('Pharmacist preferences saved successfully.')
    } catch (err) {
      const msg = err?.message || 'Unable to save preferences in browser storage.'
      setPrefsError(msg)
      showToast(msg, 'error')
    } finally {
      setSavingPrefs(false)
    }
  }

  function handleResetPreferences() {
    setPrefsError('')
    try {
      const reset = resetPharmacistSettings()
      setSavedSettings(reset)
      setDraftSettings(reset)
      showToast('Notification and dashboard preferences reset to defaults.')
    } catch (err) {
      const msg = err?.message || 'Unable to reset preferences.'
      setPrefsError(msg)
      showToast(msg, 'error')
    }
  }

  function chooseTheme(themeId) {
    try {
      setSelectedTheme(themeId)
      localStorage.setItem(THEME_STORAGE_KEY, themeId)
      window.dispatchEvent(new CustomEvent('pms:theme-changed', { detail: { themeId } }))
      const themeObj = PMS_THEMES.find((t) => t.id === themeId)
      showToast(`Theme updated to ${themeObj?.name || themeId}.`)
    } catch (err) {
      showToast(err?.message || 'Unable to save selected theme.', 'error')
    }
  }

  function applyCustomColor() {
    if (!/^#[0-9a-f]{6}$/i.test(customThemeColor)) {
      showToast('Enter a valid 6-digit hex color code (e.g. #0BB5AA).', 'error')
      return
    }
    try {
      const normalized = customThemeColor.toUpperCase()
      setCustomThemeColor(normalized)
      setSelectedTheme('custom')
      localStorage.setItem(CUSTOM_COLOR_KEY, normalized)
      localStorage.setItem(THEME_STORAGE_KEY, 'custom')
      window.dispatchEvent(new CustomEvent('pms:theme-changed', { detail: { themeId: 'custom', color: normalized } }))
      showToast(`Custom theme colour ${normalized} applied.`)
    } catch (err) {
      showToast(err?.message || 'Unable to save custom theme colour.', 'error')
    }
  }

  function handleLanguageSelect(nextLang) {
    setLanguage(nextLang)
    const label = LANGUAGES.find((l) => l.value === nextLang)?.label || nextLang
    showToast(`Display language switched to ${label}.`)
  }

  async function handleSavePassword(event) {
    event.preventDefault()
    setPasswordError('')

    const currentPassword = passwordForm.currentPassword.trim()
    const newPassword = passwordForm.newPassword.trim()
    const confirmPassword = passwordForm.confirmPassword.trim()

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill in Current Password, New Password, and Confirm New Password.')
      return
    }
    if (
      !passwordStrength.checks.minLength ||
      !passwordStrength.checks.upper ||
      !passwordStrength.checks.lower ||
      !passwordStrength.checks.number ||
      !passwordStrength.checks.special
    ) {
      setPasswordError('New password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation password do not match.')
      return
    }
    if (currentPassword === newPassword) {
      setPasswordError('New password must be different from your current password.')
      return
    }

    setPasswordSaving(true)
    try {
      await changeSignedInPharmacistPassword({ currentPassword, newPassword })
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setPasswordError('')
      showToast('Password changed successfully.')
    } catch (err) {
      const msg = err?.message || 'Failed to update password. Please verify your current password.'
      setPasswordError(msg)
      showToast(msg, 'error')
    } finally {
      setPasswordSaving(false)
    }
  }

  const showSection = (id) => activeSection === 'all' || activeSection === id

  const headerAction = (
    <div className="ps-header-actions">
      <button
        type="button"
        className="ps-btn-secondary"
        disabled={savingPrefs}
        onClick={handleResetPreferences}
      >
        <FiRefreshCw />
        <span>Reset Defaults</span>
      </button>
      <button
        type="button"
        className="ps-btn-primary"
        disabled={savingPrefs || !hasUnsavedPreferences}
        onClick={handleSavePreferences}
      >
        <FiSave />
        <span>{savingPrefs ? 'Saving...' : 'Save Preferences'}</span>
      </button>
    </div>
  )

  return (
    <PharmacistLayout
      activeLabel="Settings"
      title="Settings"
      subtitle="Manage your account, security, notifications, appearance, language, and dashboard preferences."
      headerAction={headerAction}
    >
      <div className="ps-shell">
        <aside className="ps-nav-panel" aria-label="Settings sections">
          <div className="ps-nav-header">
            <FiSliders />
            <span>Settings Menu</span>
          </div>
          <nav className="ps-nav-list">
            {SECTION_NAV.map((sec) => {
              const IconComp = sec.icon
              const isActive = activeSection === sec.id
              return (
                <button
                  key={sec.id}
                  type="button"
                  className={`ps-nav-item${isActive ? ' is-active' : ''}`}
                  onClick={() => setActiveSection(sec.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="ps-nav-icon">
                    <IconComp />
                  </span>
                  <span className="ps-nav-copy">
                    <strong>{sec.label}</strong>
                    <small>{sec.subtitle}</small>
                  </span>
                </button>
              )
            })}
          </nav>

          {hasUnsavedPreferences ? (
            <div className="ps-unsaved-pill" role="status">
              <span>Unsaved preference changes</span>
              <button type="button" onClick={handleSavePreferences} disabled={savingPrefs}>
                Save Now
              </button>
            </div>
          ) : null}
        </aside>

        <div className="ps-content">
          {prefsError ? (
            <div className="ps-alert ps-alert-error" role="alert">
              <span>{prefsError}</span>
            </div>
          ) : null}

          {/* A. Account Settings */}
          {showSection('account') ? (
            <section className="ps-card" aria-labelledby="ps-account-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiUser /></span>
                  <div>
                    <h2 id="ps-account-heading">Account Settings</h2>
                    <p>Signed-in pharmacist account details and station assignment.</p>
                  </div>
                </div>
                <div className="ps-card-actions">
                  <button
                    type="button"
                    data-action="view-profile"
                    className="ps-btn-secondary"
                    onClick={() => navigate('/pharmacist/profile')}
                  >
                    <FiUser />
                    <span>View Profile</span>
                  </button>
                  <button
                    type="button"
                    data-action="edit-profile"
                    className="ps-btn-primary"
                    onClick={() => navigate('/pharmacist/profile')}
                  >
                    <FiEdit3 />
                    <span>Edit Profile</span>
                  </button>
                </div>
              </header>

              <div className="ps-info-grid">
                <div className="ps-info-item">
                  <span>Pharmacist Name</span>
                  <strong translate="no">{profile.name}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Email Address</span>
                  <strong translate="no">{profile.email}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Phone Number</span>
                  <strong>{profile.phone}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Role</span>
                  <strong>{profile.role}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Assigned Pharmacy</span>
                  <strong translate="no">{profile.pharmacyName}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Assigned Branch</span>
                  <strong translate="no">{profile.branchName}</strong>
                </div>
              </div>
              <p className="ps-hint">
                Staff profile and branch assignment records are maintained via your Pharmacy Administrator and Staff Profile console.
              </p>
            </section>
          ) : null}

          {/* B. Security Settings */}
          {showSection('security') ? (
            <section className="ps-card" aria-labelledby="ps-security-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiShield /></span>
                  <div>
                    <h2 id="ps-security-heading">Security Settings</h2>
                    <p>Update your pharmacist account password using your verified credentials.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ps-btn-secondary"
                  onClick={() => navigate('/pharmacist/change-password')}
                >
                  <FiLock />
                  <span>Full Security View</span>
                </button>
              </header>

              <form className="ps-password-form" onSubmit={handleSavePassword} noValidate>
                {passwordError ? (
                  <div className="ps-alert ps-alert-error" role="alert">
                    <span>{passwordError}</span>
                  </div>
                ) : null}

                <div className="ps-form-grid">
                  <label className="ps-field">
                    <span>Current Password</span>
                    <div className="ps-password-input-wrap">
                      <input
                        type={passwordVisible.current ? 'text' : 'password'}
                        value={passwordForm.currentPassword}
                        autoComplete="current-password"
                        placeholder="Enter current password"
                        required
                        onChange={(e) => {
                          setPasswordError('')
                          setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                        }}
                      />
                      <button
                        type="button"
                        className="ps-eye-btn"
                        aria-label={passwordVisible.current ? 'Hide current password' : 'Show current password'}
                        onClick={() => setPasswordVisible((prev) => ({ ...prev, current: !prev.current }))}
                      >
                        {passwordVisible.current ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </label>

                  <label className="ps-field">
                    <span>New Password</span>
                    <div className="ps-password-input-wrap">
                      <input
                        type={passwordVisible.next ? 'text' : 'password'}
                        value={passwordForm.newPassword}
                        autoComplete="new-password"
                        placeholder="Enter new password"
                        minLength={8}
                        required
                        onChange={(e) => {
                          setPasswordError('')
                          setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))
                        }}
                      />
                      <button
                        type="button"
                        className="ps-eye-btn"
                        aria-label={passwordVisible.next ? 'Hide new password' : 'Show new password'}
                        onClick={() => setPasswordVisible((prev) => ({ ...prev, next: !prev.next }))}
                      >
                        {passwordVisible.next ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </label>

                  <label className="ps-field">
                    <span>Confirm New Password</span>
                    <div className="ps-password-input-wrap">
                      <input
                        type={passwordVisible.confirm ? 'text' : 'password'}
                        value={passwordForm.confirmPassword}
                        autoComplete="new-password"
                        placeholder="Confirm new password"
                        minLength={8}
                        required
                        onChange={(e) => {
                          setPasswordError('')
                          setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                        }}
                      />
                      <button
                        type="button"
                        className="ps-eye-btn"
                        aria-label={passwordVisible.confirm ? 'Hide confirm password' : 'Show confirm password'}
                        onClick={() => setPasswordVisible((prev) => ({ ...prev, confirm: !prev.confirm }))}
                      >
                        {passwordVisible.confirm ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </label>
                </div>

                <div className="ps-strength-box" aria-live="polite">
                  <div className="ps-strength-head">
                    <span>Password Strength</span>
                    <strong className={`ps-strength-label is-${passwordStrength.tone}`}>
                      {passwordStrength.label}
                    </strong>
                  </div>
                  <div className="ps-strength-bar" aria-hidden="true">
                    <span
                      className={`ps-strength-fill is-${passwordStrength.tone}`}
                      style={{ width: `${(passwordStrength.score / 5) * 100}%` }}
                    />
                  </div>
                  <ul className="ps-strength-checks">
                    {[
                      ['minLength', 'At least 8 characters'],
                      ['upper', '1 uppercase letter'],
                      ['lower', '1 lowercase letter'],
                      ['number', '1 number'],
                      ['special', '1 special character'],
                    ].map(([key, text]) => {
                      const met = passwordStrength.checks[key]
                      return (
                        <li key={key} className={met ? 'is-met' : undefined}>
                          {met ? <FiCheckCircle /> : <FiCircle />}
                          <span>{text}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>

                <div className="ps-form-actions">
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    disabled={passwordSaving}
                    onClick={() => {
                      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
                      setPasswordError('')
                    }}
                  >
                    Clear
                  </button>
                  <button type="submit" className="ps-btn-primary" disabled={passwordSaving}>
                    <FiLock />
                    <span>{passwordSaving ? 'Saving Password...' : 'Save Password'}</span>
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {/* C. Notification Settings */}
          {showSection('notifications') ? (
            <section className="ps-card" aria-labelledby="ps-notifications-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiBell /></span>
                  <div>
                    <h2 id="ps-notifications-heading">Notification Settings</h2>
                    <p>
                      Control local pharmacist alert preferences ({enabledNotificationCount} of {NOTIFICATION_PREFERENCE_FIELDS.length} enabled). Saved for your active branch profile in browser storage.
                    </p>
                  </div>
                </div>
                <div className="ps-card-actions">
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    onClick={() => setAllNotifications(true)}
                  >
                    Enable All
                  </button>
                  <button
                    type="button"
                    className="ps-btn-primary"
                    disabled={savingPrefs || !hasUnsavedPreferences}
                    onClick={handleSavePreferences}
                  >
                    <FiSave />
                    <span>Save Preferences</span>
                  </button>
                </div>
              </header>

              <div className="ps-toggle-list">
                {NOTIFICATION_PREFERENCE_FIELDS.map((item) => {
                  const checked = Boolean(draftSettings.notifications[item.key])
                  return (
                    <div className="ps-toggle-row" key={item.key}>
                      <div className="ps-toggle-copy">
                        <strong>{item.label}</strong>
                        <small>{item.description}</small>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-setting-key={item.key}
                        aria-checked={checked}
                        aria-label={item.label}
                        className={`ps-switch${checked ? ' is-on' : ''}`}
                        onClick={() => toggleNotification(item.key)}
                      >
                        <span className="ps-switch-thumb" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          {/* D. Appearance Settings */}
          {showSection('appearance') ? (
            <section className="ps-card" aria-labelledby="ps-appearance-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiSun /></span>
                  <div>
                    <h2 id="ps-appearance-heading">Appearance Settings</h2>
                    <p>Customize the global PMS colour palette. Changes sync immediately with the topbar Theme picker.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ps-btn-secondary"
                  onClick={() => chooseTheme('teal')}
                >
                  Light Default (Teal)
                </button>
              </header>

              <div className="ps-mode-row">
                <div className="ps-mode-pill is-active">
                  <FiSun />
                  <div>
                    <strong>Light Mode (Active)</strong>
                    <small>PMS uses light-surface palettes managed globally via ThemeToggle. Full Dark Mode and OS System Default switching are not implemented in the global theme engine.</small>
                  </div>
                </div>
              </div>

              <div className="ps-theme-grid" role="radiogroup" aria-label="PMS Colour Themes">
                {PMS_THEMES.map((theme) => {
                  const active = selectedTheme === theme.id
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`ps-theme-chip${active ? ' is-selected' : ''}`}
                      onClick={() => chooseTheme(theme.id)}
                    >
                      <span
                        className="ps-theme-swatch"
                        style={{ background: `linear-gradient(135deg, ${theme.accent} 0 50%, ${theme.strong} 50%)` }}
                      />
                      <span>{theme.name}</span>
                      {active ? <FiCheck className="ps-theme-check" /> : null}
                    </button>
                  )
                })}
              </div>

              <div className="ps-custom-color-bar">
                <label className="ps-custom-color-input">
                  <span>Custom Accent Colour</span>
                  <div>
                    <input
                      type="color"
                      aria-label="Choose custom colour"
                      value={/^#[0-9a-f]{6}$/i.test(customThemeColor) ? customThemeColor : '#0BB5AA'}
                      onChange={(e) => setCustomThemeColor(e.target.value.toUpperCase())}
                    />
                    <input
                      type="text"
                      maxLength={7}
                      aria-label="Custom hex colour code"
                      value={customThemeColor}
                      onChange={(e) => setCustomThemeColor(e.target.value)}
                    />
                    <button type="button" className="ps-btn-secondary" onClick={applyCustomColor}>
                      Apply Custom
                    </button>
                  </div>
                </label>
              </div>
            </section>
          ) : null}

          {/* E. Language Settings */}
          {showSection('language') ? (
            <section className="ps-card" aria-labelledby="ps-language-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiGlobe /></span>
                  <div>
                    <h2 id="ps-language-heading">Language Settings</h2>
                    <p>Select your preferred display language across the Pharmacist workspace.</p>
                  </div>
                </div>
              </header>

              <div className="ps-lang-grid" role="radiogroup" aria-label="Supported languages">
                {LANGUAGES.map((item) => {
                  const isCurrent = language === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="radio"
                      data-lang-value={item.value}
                      aria-checked={isCurrent}
                      className={`ps-lang-card${isCurrent ? ' is-selected' : ''}`}
                      onClick={() => handleLanguageSelect(item.value)}
                    >
                      <div>
                        <strong>{item.label}</strong>
                        <small>{item.value === 'en' ? 'Default interface language' : 'Telugu translation support'}</small>
                      </div>
                      {isCurrent ? <FiCheckCircle /> : <FiCircle />}
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}

          {/* F. Dashboard Preferences */}
          {showSection('dashboard') ? (
            <section className="ps-card" aria-labelledby="ps-dashboard-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiLayout /></span>
                  <div>
                    <h2 id="ps-dashboard-heading">Dashboard Preferences</h2>
                    <p>Configure default landing page, table density, pagination size, and dashboard display panels.</p>
                  </div>
                </div>
                <div className="ps-card-actions">
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    onClick={handleResetPreferences}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className="ps-btn-primary"
                    disabled={savingPrefs || !hasUnsavedPreferences}
                    onClick={handleSavePreferences}
                  >
                    <FiSave />
                    <span>Save Preferences</span>
                  </button>
                </div>
              </header>

              <div className="ps-form-grid">
                <label className="ps-field">
                  <span>Default Dashboard Landing Page</span>
                  <select
                    data-setting-key="defaultLandingPage"
                    aria-label="Default Dashboard Landing Page"
                    value={draftSettings.dashboard.defaultLandingPage}
                    onChange={(e) => updateDashboardPref('defaultLandingPage', e.target.value)}
                  >
                    {landingOptions.map((opt) => (
                      <option key={opt.path} value={opt.path}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ps-field">
                  <span>Items Per Page</span>
                  <select
                    data-setting-key="itemsPerPage"
                    aria-label="Items Per Page"
                    value={String(draftSettings.dashboard.itemsPerPage)}
                    onChange={(e) => updateDashboardPref('itemsPerPage', Number(e.target.value))}
                  >
                    {ITEMS_PER_PAGE_OPTIONS.map((size) => (
                      <option key={size} value={String(size)}>
                        {size} rows per page
                      </option>
                    ))}
                  </select>
                </label>

                <div className="ps-field">
                  <span>Table Density</span>
                  <div className="ps-segmented" role="group" aria-label="Table Density">
                    {[
                      ['comfortable', 'Comfortable'],
                      ['compact', 'Compact'],
                    ].map(([mode, label]) => {
                      const active = draftSettings.dashboard.tableDensity === mode
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          className={active ? 'is-active' : undefined}
                          onClick={() => updateDashboardPref('tableDensity', mode)}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="ps-toggle-list ps-toggle-list-spaced">
                {[
                  [
                    'showGreetingBanner',
                    'Show Dashboard Greeting Card',
                    'Display the daily pharmacist greeting header on Dashboard Overview.',
                  ],
                  [
                    'showLiveSyncIndicator',
                    'Show Live Sync & Refresh Controls',
                    'Display live data status pill and manual refresh controls on Dashboard Overview.',
                  ],
                  [
                    'highlightLowStockAlerts',
                    'Show Needs Attention Stock & Expiry Panel',
                    'Display inventory low-stock and expiry highlights on Dashboard Overview.',
                  ],
                ].map(([key, label, desc]) => {
                  const checked = Boolean(draftSettings.dashboard[key])
                  return (
                    <div className="ps-toggle-row" key={key}>
                      <div className="ps-toggle-copy">
                        <strong>{label}</strong>
                        <small>{desc}</small>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        aria-label={label}
                        className={`ps-switch${checked ? ' is-on' : ''}`}
                        onClick={() => updateDashboardPref(key, !checked)}
                      >
                        <span className="ps-switch-thumb" />
                      </button>
                    </div>
                  )
                })}
              </div>
              <p className="ps-hint">
                Preferences persist cleanly across reloads for your active pharmacist account and branch ({DEFAULT_PHARMACIST_SETTINGS.dashboard.itemsPerPage} rows default).
              </p>
            </section>
          ) : null}

          {/* G. About & Application Information */}
          {showSection('about') ? (
            <section className="ps-card" aria-labelledby="ps-about-heading">
              <header className="ps-card-head">
                <div className="ps-card-title-wrap">
                  <span className="ps-section-icon"><FiInfo /></span>
                  <div>
                    <h2 id="ps-about-heading">About &amp; Application Information</h2>
                    <p>System details for this Pharmacist workspace.</p>
                  </div>
                </div>
              </header>

              <div className="ps-info-grid">
                <div className="ps-info-item">
                  <span>Application Name</span>
                  <strong>{profile.appName} — Pharmacy Management System</strong>
                </div>
                <div className="ps-info-item">
                  <span>Application Version</span>
                  <strong>0.0.0 (Package build)</strong>
                </div>
                <div className="ps-info-item">
                  <span>Dashboard Workspace</span>
                  <strong>Pharmacist Dashboard</strong>
                </div>
                <div className="ps-info-item">
                  <span>Assigned Branch</span>
                  <strong translate="no">{profile.branchName}</strong>
                </div>
                <div className="ps-info-item">
                  <span>Support Information</span>
                  <strong>Contact your Pharmacy Administrator</strong>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </PharmacistLayout>
  )
}
