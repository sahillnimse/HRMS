import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'

export type ThemePreference = 'system' | 'light' | 'dark'
export type DensityPreference = 'comfortable' | 'compact'

const THEME_KEY = 'hrms_theme'
const DENSITY_KEY = 'hrms_density'

interface ThemeContextValue {
  theme: ThemePreference
  resolvedTheme: 'light' | 'dark'
  density: DensityPreference
  setTheme: (next: ThemePreference) => void
  setDensity: (next: DensityPreference) => void
  cycleTheme: () => void
  toggleDensity: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readStoredTheme(): ThemePreference {
  try {
    const val = window.localStorage.getItem(THEME_KEY)
    if (val === 'light' || val === 'dark' || val === 'system') return val
  } catch {
    // Ignore storage access errors
  }
  return 'system'
}

function readStoredDensity(): DensityPreference {
  try {
    const val = window.localStorage.getItem(DENSITY_KEY)
    if (val === 'comfortable' || val === 'compact') return val
  } catch {
    // Ignore storage access errors
  }
  return 'comfortable'
}

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyDomTheme(resolved: 'light' | 'dark', density: DensityPreference) {
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.classList.toggle('density-compact', density === 'compact')
  root.classList.toggle('density-comfortable', density === 'comfortable')
  root.style.colorScheme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0b1220' : '#f6f7f5')
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, updateUserLocal } = useAuth()
  const [theme, setThemeState] = useState<ThemePreference>(readStoredTheme)
  const [density, setDensityState] = useState<DensityPreference>(readStoredDensity)
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(getSystemTheme)

  const resolvedTheme: 'light' | 'dark' = theme === 'system' ? systemTheme : theme

  // Sync from server-persisted user.preferences when user loads/switches
  useEffect(() => {
    const prefs = user?.preferences
    if (!prefs) return
    if (prefs.theme === 'system' || prefs.theme === 'light' || prefs.theme === 'dark') {
      setThemeState(prefs.theme)
      try {
        window.localStorage.setItem(THEME_KEY, prefs.theme)
      } catch {
        // Ignore
      }
    }
    if (prefs.density === 'comfortable' || prefs.density === 'compact') {
      setDensityState(prefs.density)
      try {
        window.localStorage.setItem(DENSITY_KEY, prefs.density)
      } catch {
        // Ignore
      }
    }
  }, [user?.id, user?.preferences?.theme, user?.preferences?.density])

  // Track OS color scheme when theme === 'system'
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Apply DOM classes immediately whenever resolved theme or density changes
  useEffect(() => {
    applyDomTheme(resolvedTheme, density)
  }, [resolvedTheme, density])

  // Cross-tab synchronization (R3)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark' || e.newValue === 'system')) {
        setThemeState(e.newValue)
      }
      if (e.key === DENSITY_KEY && (e.newValue === 'comfortable' || e.newValue === 'compact')) {
        setDensityState(e.newValue)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const persistRemote = useCallback(
    (patch: { theme?: ThemePreference; density?: DensityPreference }) => {
      if (!user) return
      api
        .patch('/auth/me/preferences', patch)
        .then((res) => {
          if (res.data) updateUserLocal(res.data)
        })
        .catch(() => {
          // Local storage remains applied even if offline
        })
    },
    [user, updateUserLocal],
  )

  const setTheme = useCallback(
    (next: ThemePreference) => {
      setThemeState(next)
      try {
        window.localStorage.setItem(THEME_KEY, next)
      } catch {
        // Ignore
      }
      persistRemote({ theme: next })
    },
    [persistRemote],
  )

  const setDensity = useCallback(
    (next: DensityPreference) => {
      setDensityState(next)
      try {
        window.localStorage.setItem(DENSITY_KEY, next)
      } catch {
        // Ignore
      }
      persistRemote({ density: next })
    },
    [persistRemote],
  )

  const cycleTheme = useCallback(() => {
    const order: ThemePreference[] = ['light', 'dark', 'system']
    const next = order[(order.indexOf(theme) + 1) % order.length]
    setTheme(next)
  }, [theme, setTheme])

  const toggleDensity = useCallback(() => {
    setDensity(density === 'comfortable' ? 'compact' : 'comfortable')
  }, [density, setDensity])

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      density,
      setTheme,
      setDensity,
      cycleTheme,
      toggleDensity,
    }),
    [theme, resolvedTheme, density, setTheme, setDensity, cycleTheme, toggleDensity],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
