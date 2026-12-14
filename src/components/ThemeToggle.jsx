import { useEffect, useState } from 'react'
import {
  CUSTOM_COLOR_KEY,
  PMS_THEMES,
  THEME_STORAGE_KEY,
  applyCustomPmsTheme,
  applyPmsTheme,
  getStoredTheme,
  hueToHex,
} from './themeOptions'
import './ThemeToggle.css'

function ThemeToggle() {
  const [open, setOpen] = useState(false)
  const [showCustomPicker, setShowCustomPicker] = useState(true)
  const [hue, setHue] = useState(185)
  const [appliedColor, setAppliedColor] = useState(() => localStorage.getItem(CUSTOM_COLOR_KEY) || '#0BB5AA')
  const [selected, setSelected] = useState(getStoredTheme)
  const [customColor, setCustomColor] = useState(() => localStorage.getItem(CUSTOM_COLOR_KEY) || '#0BB5AA')

  useEffect(() => {
    if (selected === 'custom') applyCustomPmsTheme(appliedColor)
    else applyPmsTheme(selected)
  }, [appliedColor, selected])

  useEffect(() => {
    const syncFromEvent = (event) => {
      const nextId = event?.detail?.themeId || getStoredTheme()
      const nextColor = event?.detail?.color || localStorage.getItem(CUSTOM_COLOR_KEY) || '#0BB5AA'
      setSelected(nextId)
      if (/^#[0-9a-f]{6}$/i.test(nextColor)) {
        setAppliedColor(nextColor.toUpperCase())
        setCustomColor(nextColor.toUpperCase())
      }
    }
    const syncFromStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY || event.key === CUSTOM_COLOR_KEY || event.key === null) {
        syncFromEvent()
      }
    }
    window.addEventListener('pms:theme-changed', syncFromEvent)
    window.addEventListener('storage', syncFromStorage)
    return () => {
      window.removeEventListener('pms:theme-changed', syncFromEvent)
      window.removeEventListener('storage', syncFromStorage)
    }
  }, [])

  function chooseTheme(themeId) {
    setSelected(themeId)
    localStorage.setItem(THEME_STORAGE_KEY, themeId)
    window.dispatchEvent(new CustomEvent('pms:theme-changed', { detail: { themeId } }))
  }

  function applyCustomTheme() {
    if (!/^#[0-9a-f]{6}$/i.test(customColor)) return
    const normalized = customColor.toUpperCase()
    setAppliedColor(normalized)
    setCustomColor(normalized)
    setSelected('custom')
    localStorage.setItem(CUSTOM_COLOR_KEY, normalized)
    localStorage.setItem(THEME_STORAGE_KEY, 'custom')
    window.dispatchEvent(new CustomEvent('pms:theme-changed', { detail: { themeId: 'custom', color: normalized } }))
  }

  return <div className="pms-theme-picker">
    <button className="pms-theme-trigger" type="button" aria-label="Choose theme colour" title="Choose theme colour" onClick={() => setOpen((value) => !value)}>
      <svg className="pms-theme-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" />
        <circle cx="13.5" cy="6.5" r="1.1" />
        <circle cx="17.5" cy="10.5" r="1.1" />
        <circle cx="6.5" cy="12.5" r="1.1" />
        <circle cx="8.5" cy="7.5" r="1.1" />
      </svg>
    </button>
    {open ? <div className="pms-theme-panel" role="dialog" aria-label="Choose a theme colour">
      <div className="pms-theme-panel-head"><div><strong>Pick a theme colour</strong><small>Choose a colourful palette for your application.</small></div><button type="button" aria-label="Close theme picker" onClick={() => setOpen(false)}>×</button></div>
      <div className="pms-theme-options">{PMS_THEMES.map((theme) => <button key={theme.id} type="button" className={`pms-theme-option${theme.id === selected ? ' is-selected' : ''}`} onClick={() => chooseTheme(theme.id)}><span style={{ background: `linear-gradient(135deg, ${theme.accent} 0 50%, ${theme.strong} 50%)` }} />{theme.name}{theme.id === selected ? <b>✓</b> : null}</button>)}
      <button className={`pms-theme-option pms-custom-option${selected === 'custom' ? ' is-selected' : ''}`} type="button" onClick={() => setShowCustomPicker(true)} aria-expanded={showCustomPicker}>
        <span style={{ background: /^#[0-9a-f]{6}$/i.test(customColor) ? customColor : '#0BB5AA' }}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 5 5 5M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z" /></svg></span>Custom
      </button>
      </div>
      {showCustomPicker ? <section className="pms-custom-theme" aria-label="Custom colour picker">
        <header><strong>Colour picker</strong><button className="pms-custom-close" type="button" aria-label="Close colour picker" onClick={() => setShowCustomPicker(false)}>?</button></header>
        <input className="pms-hue-slider" aria-label="Colour hue" type="range" min="0" max="359" value={hue} onChange={(event) => { const next = Number(event.target.value); setHue(next); setCustomColor(hueToHex(next)) }} />
        <div><input aria-label="Choose custom theme colour" type="color" value={/^#[0-9a-f]{6}$/i.test(customColor) ? customColor : '#0BB5AA'} onChange={(event) => setCustomColor(event.target.value.toUpperCase())} /><input type="text" aria-label="Custom theme hex value" value={customColor} onChange={(event) => setCustomColor(event.target.value)} maxLength={7} aria-invalid={!/^#[0-9a-f]{6}$/i.test(customColor)} /><button type="button" onClick={applyCustomTheme} disabled={!/^#[0-9a-f]{6}$/i.test(customColor)}>Apply</button></div>
      </section> : null}
      <button className="pms-theme-done" type="button" onClick={() => setOpen(false)}>Done</button>
    </div> : null}
  </div>
}

export default ThemeToggle
