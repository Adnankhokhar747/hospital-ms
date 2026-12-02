import type { PanelRef, Patient } from './types'

export type Bed = { id: number; ward_id: number; bed_no: string; daily_rate: string; status: 'available' | 'occupied' | 'maintenance'
  current_admission?: { id: number; admission_no: string; admitted_at: string; patient: Pick<Patient, 'id' | 'mr_no' | 'name' | 'age' | 'gender'>; doctor: { id: number; name: string } | null } | null }
export type Ward = { id: number; name: string; type: string; is_active: boolean; beds: Bed[]; beds_count?: number }

export type IpdMeta = { ward_types: Record<string, string>; discharge_types: Record<string, string>; charge_categories: Record<string, string> }

export type BillSummary = {
  days: number
  stays: { bed: string; ward: string; from: string; to: string | null; days: number; rate: number; amount: number }[]
  by_category: Record<string, number>
  charges_total: number
  bed_accrued: number
  total: number
  discount: number
  net: number
  paid: number
  refunded: number
  panel_billed: number
  balance: number
}

export type Charge = { id: number; charge_date: string; category: string; description: string; qty: string; rate: string; amount: string; creator: { id: number; name: string } | null }

export type Admission = {
  id: number
  admission_no: string
  status: 'admitted' | 'discharged' | 'cancelled'
  admitted_at: string
  discharged_at: string | null
  reason: string | null
  provisional_diagnosis: string | null
  attendant_name: string | null
  attendant_relation: string | null
  attendant_phone: string | null
  discharge_type: string | null
  final_diagnosis: string | null
  treatment: string | null
  investigations: string | null
  condition: string | null
  discharge_medicines: string | null
  discharge_advice: string | null
  follow_up_date: string | null
  discount: string
  patient: Pick<Patient, 'id' | 'mr_no' | 'name' | 'age' | 'gender' | 'phone'> & Partial<Patient> & { panel?: PanelRef | null }
  doctor: { id: number; name: string; specialization?: string | null; qualification?: string | null } | null
  referred_by?: { id: number; name: string } | null
  bed: (Pick<Bed, 'id' | 'bed_no' | 'daily_rate'> & { ward?: { id: number; name: string; type: string } }) | null
  panel: PanelRef | null
  charges?: Charge[]
  creator?: { id: number; name: string } | null
  discharger?: { id: number; name: string } | null
  bill?: Pick<BillSummary, 'days' | 'total' | 'net' | 'paid' | 'balance' | 'panel_billed'>
}

export type Payment = { id: number; entry_date: string; entry_type: 'payment' | 'refund'; description: string; debit: string; credit: string; payment_method: string | null; reference_no: string | null; created_at: string; creator: { id: number; name: string } | null }

export type AdmissionView = { admission: Admission; bill: BillSummary; payments: Payment[]; receipt?: Payment }

export const fmtDateTime = (v: string | null | undefined) => (v ? v.replace('T', ' ').slice(0, 16) : '—')
