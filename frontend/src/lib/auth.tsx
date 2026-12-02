import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, TOKEN_KEY } from './api'
import type { AuthUser } from './types'

type AuthState = {
  user: AuthUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<AuthUser>
  logout: () => Promise<void>
  hasModule: (m: string) => boolean
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // no saved token = visitor: don't ask the server (avoids a 401 on the public website)
    let token: string | null = null
    try { token = localStorage.getItem(TOKEN_KEY) } catch { /* storage blocked */ }
    if (!token) { setLoading(false); return }
    api
      .get<AuthUser>('/auth/me')
      .then((r) => setUser(r.data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<{ token: string; user: AuthUser }>('/auth/login', { email, password })
    setToken(data.token)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {})
    setToken(null)
    setUser(null)
  }, [])

  const refresh = useCallback(async () => {
    const { data } = await api.get<AuthUser>('/auth/me')
    setUser(data)
  }, [])

  const hasModule = useCallback((m: string) => !!user?.modules.includes(m), [user])

  return <AuthContext.Provider value={{ user, loading, login, logout, hasModule, refresh }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
