import { useQuery } from '@tanstack/react-query'
import { api } from './api'

export type LicenseInfo = {
  id: string | null
  hospital: { code: string; name: string }
  modules: string[]
  limits: { doctors?: number | null; patients?: number | null; employees?: number | null; users?: number | null }
  issued: string | null
  expires: string
  install_id: string | null
}

export type LicenseState = 'valid' | 'grace' | 'expired' | 'missing' | 'clock'

export type LicenseStatus =
  | { mode: 'cloud' }
  | {
      mode: 'offline'
      activated: boolean
      hospital: { name: string; code: string } | null
      status: LicenseState
      install_id: string
      license: LicenseInfo | null
      days_left: number | null
      message: string | null
    }

/** Offline (LAN) installs only; cloud answers { mode: 'cloud' }. */
export function useLicenseStatus() {
  return useQuery({
    queryKey: ['license-status'],
    queryFn: () => api.get<LicenseStatus>('/license/status').then((r) => r.data),
    staleTime: 60000,
  })
}

export const usableLicense = (s: LicenseState) => s === 'valid' || s === 'grace'
