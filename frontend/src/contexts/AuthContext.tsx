import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  api,
  getErrorMessage,
  setAccessToken,
  UNAUTHORIZED_EVENT,
} from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import type { TokenResponse, User } from '@/types'

const LOGOUT_SYNC_KEY = 'hrms_auth_logout_at'

interface AuthContextValue {
  user: User | null
  loading: boolean
  canWrite: boolean
  isAdmin: boolean
  login: (email: string, password: string, totpCode?: string) => Promise<void>
  logout: () => Promise<void>
  updateUserLocal: (next: User) => void
  refreshMe: () => Promise<User | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  const clearClientSession = useCallback(() => {
    setAccessToken(null)
    setUser(null)
    queryClient.clear()
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Clear local session even if server logout call fails
    } finally {
      clearClientSession()
      try {
        window.localStorage.setItem(LOGOUT_SYNC_KEY, String(Date.now()))
      } catch {
        // Ignore storage errors
      }
    }
  }, [clearClientSession])

  useEffect(() => {
    const onUnauthorized = () => clearClientSession()
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [clearClientSession])

  // Cross-tab sign-out synchronization (R3)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_SYNC_KEY && e.newValue) {
        clearClientSession()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [clearClientSession])

  // Restore session silently on mount using the httpOnly refresh cookie
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api
      .post<TokenResponse>('/auth/refresh')
      .then((res) => {
        if (cancelled) return
        setAccessToken(res.data.access_token)
        setUser(res.data.user)
      })
      .catch(() => {
        if (!cancelled) clearClientSession()
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [clearClientSession])

  const login = useCallback(async (email: string, password: string, totpCode?: string) => {
    try {
      const payload: Record<string, string> = { email, password }
      if (totpCode?.trim()) payload.totp_code = totpCode.trim()
      const res = await api.post<TokenResponse>('/auth/login', payload)
      setAccessToken(res.data.access_token)
      setUser(res.data.user)
      queryClient.clear()
    } catch (err) {
      throw new Error(getErrorMessage(err, 'Invalid email or password'))
    }
  }, [])

  const updateUserLocal = useCallback((next: User) => {
    setUser(next)
  }, [])

  const refreshMe = useCallback(async (): Promise<User | null> => {
    try {
      const res = await api.get<User>('/auth/me')
      setUser(res.data)
      return res.data
    } catch {
      return null
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      canWrite: user?.role === 'admin' || user?.role === 'recruiter',
      isAdmin: user?.role === 'admin',
      login,
      logout,
      updateUserLocal,
      refreshMe,
    }),
    [user, loading, login, logout, updateUserLocal, refreshMe],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
