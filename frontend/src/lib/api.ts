import axios, { AxiosError } from 'axios'

export const TOKEN_KEY = 'hms_token'

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export const api = axios.create({ baseURL: '/api', headers: { Accept: 'application/json' } })

api.interceptors.request.use((config) => {
  const token = readToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    // session ended: back to login — but never from public pages (website, report check, activation)
    const publicPage = location.pathname === '/' || /^\/(login|report|activate)(\/|$)/.test(location.pathname)
    if (error.response?.status === 401 && !publicPage) {
      try {
        localStorage.removeItem(TOKEN_KEY)
      } catch {
        /* ignore */
      }
      location.href = '/login'
    }
    return Promise.reject(error)
  },
)

/** Human-readable message from a Laravel error response. */
export function errorMessage(err: unknown): string {
  const e = err as AxiosError<{ message?: string; errors?: Record<string, string[]> }>
  const data = e?.response?.data
  if (data?.errors) return Object.values(data.errors).flat().join(' ')
  return data?.message || e?.message || 'Something went wrong'
}

export const money = (v: number | string | null | undefined) =>
  Number(v ?? 0).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD

export type Paginated<T> = { data: T[]; current_page: number; last_page: number; total: number }
