export const PMS_THEMES = [
  { id: 'olive', name: 'Current Olive', accent: '#8b9d39', strong: '#566b17', page: '#f7faee', surface: '#ffffff', text: '#27331b', muted: '#687253', border: '#dbe5bf', sidebar: '#edf4dc' },
  { id: 'cobalt', name: 'Cobalt Blue', accent: '#3978e8', strong: '#1e4fae', page: '#f1f6ff', surface: '#ffffff', text: '#152b51', muted: '#607292', border: '#cfddf5', sidebar: '#e6efff' },
  { id: 'sapphire', name: 'Sapphire Blue', accent: '#168ed2', strong: '#075d9b', page: '#eef9ff', surface: '#ffffff', text: '#12324d', muted: '#5f7890', border: '#c8e5f5', sidebar: '#e0f3ff' },
  { id: 'ocean', name: 'Ocean Blue', accent: '#2b78d0', strong: '#154f97', page: '#f0f7ff', surface: '#ffffff', text: '#152c4d', muted: '#62758e', border: '#cfdef2', sidebar: '#e4efff' },
  { id: 'midnight', name: 'Midnight Navy', accent: '#4875a8', strong: '#203c67', page: '#edf3fb', surface: '#ffffff', text: '#14243b', muted: '#61738c', border: '#cdd9e9', sidebar: '#e1ebf8' },
  { id: 'graphite', name: 'Graphite Dark', accent: '#708096', strong: '#39485b', page: '#eef1f4', surface: '#ffffff', text: '#1f2937', muted: '#667383', border: '#d2d9e1', sidebar: '#e5e9ee' },
  { id: 'teal', name: 'Teal Breeze', accent: '#0bb5aa', strong: '#007d79', page: '#ecfbfa', surface: '#ffffff', text: '#123a4c', muted: '#5e7983', border: '#c5ebe7', sidebar: '#ddf6f3' },
  { id: 'forest', name: 'Forest Emerald', accent: '#20b866', strong: '#08743f', page: '#effbf4', surface: '#ffffff', text: '#173b2b', muted: '#5e7a69', border: '#c9ead7', sidebar: '#e1f6e9' },
  { id: 'amber', name: 'Golden Amber', accent: '#eaa817', strong: '#a86c00', page: '#fff9ed', surface: '#ffffff', text: '#453219', muted: '#806f4f', border: '#f1dfb1', sidebar: '#fff3d4' },
  { id: 'cinnamon', name: 'Warm Cinnamon', accent: '#ef7516', strong: '#b94708', page: '#fff5ed', surface: '#ffffff', text: '#482c1d', muted: '#806452', border: '#f2d1b7', sidebar: '#ffead8' },
  { id: 'bronze', name: 'Mocha Bronze', accent: '#b48b2b', strong: '#785817', page: '#fbf7ed', surface: '#ffffff', text: '#3d321f', muted: '#7a6e54', border: '#e7dcbf', sidebar: '#f3ebd6' },
  { id: 'crimson', name: 'Crimson Rose', accent: '#e84b69', strong: '#a92847', page: '#fff1f5', surface: '#ffffff', text: '#482232', muted: '#826174', border: '#f1cbd5', sidebar: '#ffe3ea' },
  { id: 'burgundy', name: 'Burgundy Wine', accent: '#b33f68', strong: '#76213e', page: '#fff2f6', surface: '#ffffff', text: '#432031', muted: '#806071', border: '#eccbd8', sidebar: '#fbe3eb' },
  { id: 'orchid', name: 'Orchid Plum', accent: '#a443d5', strong: '#70229e', page: '#faf1ff', surface: '#ffffff', text: '#382247', muted: '#766180', border: '#e5ccef', sidebar: '#f3e2fc' },
  { id: 'royal', name: 'Royal Purple', accent: '#7650c7', strong: '#4f2e96', page: '#f5f1ff', surface: '#ffffff', text: '#2f2550', muted: '#70668b', border: '#d9cef1', sidebar: '#ebe4fb' },
]

export const THEME_STORAGE_KEY = 'pms-selected-theme'
export const CUSTOM_COLOR_KEY = 'pms-custom-theme-color'

export function getStoredTheme() {
  return localStorage.getItem(THEME_STORAGE_KEY) || 'teal'
}

export function applyPmsTheme(themeId) {
  const theme = PMS_THEMES.find((item) => item.id === themeId) || PMS_THEMES[6]
  const root = document.documentElement
  root.dataset.pmsTheme = theme.id
  Object.entries({
    '--pms-accent': theme.accent,
    '--pms-accent-strong': theme.strong,
    '--pms-page-bg': theme.page,
    '--pms-surface': theme.surface,
    '--pms-text': theme.text,
    '--pms-muted': theme.muted,
    '--pms-border': theme.border,
    '--pms-sidebar': theme.sidebar,
    '--pms-gradient': `linear-gradient(135deg, ${theme.accent}, ${theme.strong})`,
    '--pms-page-gradient': `linear-gradient(135deg, ${theme.page} 0%, color-mix(in srgb, ${theme.accent} 10%, ${theme.page}) 52%, ${theme.sidebar} 100%)`,
  }).forEach(([key, value]) => root.style.setProperty(key, value))
}

export function applyCustomPmsTheme(color) {
  const accent = /^#[0-9a-f]{6}$/i.test(color) ? color : '#0bb5aa'
  const numeric = Number.parseInt(accent.slice(1), 16)
  const dark = (channel) => Math.max(0, Math.round(channel * 0.62))
  const strong = `#${[16, 8, 0].map((shift) => dark((numeric >> shift) & 255).toString(16).padStart(2, '0')).join('')}`
  const root = document.documentElement
  root.dataset.pmsTheme = 'custom'
  Object.entries({
    '--pms-accent': accent,
    '--pms-accent-strong': strong,
    '--pms-page-bg': '#f7fbfb',
    '--pms-surface': '#ffffff',
    '--pms-text': '#183044',
    '--pms-muted': '#64798a',
    '--pms-border': `${accent}55`,
    '--pms-sidebar': `${accent}16`,
    '--pms-gradient': `linear-gradient(135deg, ${accent}, ${strong})`,
    '--pms-page-gradient': `linear-gradient(135deg, #f7fbfb 0%, color-mix(in srgb, ${accent} 10%, #f7fbfb) 52%, ${accent}16 100%)`,
  }).forEach(([key, value]) => root.style.setProperty(key, value))
}

export function hueToHex(hue) {
  const channel = (offset) => {
    const value = (offset + hue / 60) % 6
    return Math.round(255 * (1 - Math.max(0, Math.min(value, 4 - value, 1)))).toString(16).padStart(2, '0')
  }
  return ('#' + channel(5) + channel(3) + channel(1)).toUpperCase()
}
