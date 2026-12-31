// Light, dark or follow the system. Applied as <html data-theme> (index.html sets it before paint).
export type Theme = 'system' | 'light' | 'dark'
const KEY = 'tthoron.theme'

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY)
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
}

export function setTheme(t: Theme) {
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
  try {
    if (t === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, t)
  } catch {
    /* storage unavailable: lasts for this visit */
  }
}

/** What the person sees right now, whichever way it was chosen. */
export const isDark = () => getTheme() === 'dark' || (getTheme() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
