export type ThemePreference = 'light' | 'dark' | 'system'

export const THEME_KEY = 'coin-keeper-theme'
const LEGACY_THEME_KEY = 'pf-theme'

export function getStoredTheme(): ThemePreference {
  const saved = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY)
  return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system'
}

export function isDark(theme: ThemePreference): boolean {
  return theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

export function applyTheme(theme: ThemePreference): void {
  document.documentElement.classList.toggle('dark', isDark(theme))
  localStorage.setItem(THEME_KEY, theme)
  window.dispatchEvent(new CustomEvent('themechange', { detail: theme }))
}

export function toggleTheme(): ThemePreference {
  const current = getStoredTheme()
  const next: ThemePreference = isDark(current) ? 'light' : 'dark'
  applyTheme(next)
  return next
}
