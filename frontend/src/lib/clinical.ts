import type { Patient, PanelRef, Visit } from './types'

export type RxItem = {
  id?: number
  medicine_id: number | null
  name: string
  dose: string | null
  days: number | null
  instructions: string | null
  qty: number | null
}

export type Vitals = Partial<Record<'bp' | 'pulse' | 'temp' | 'weight' | 'spo2' | 'sugar' | 'resp', string>>

export type Prescription = {
  id: number
  rx_no: string
  visit_id: number | null
  patient_id: number
  doctor_id: number | null
  vitals: Vitals | null
  complaint: string | null
  history: string | null
  examination: string | null
  diagnosis: string | null
  advice: string | null
  lab_tests: { id: number; name: string; price?: number }[] | null
  follow_up_date: string | null
  pharmacy_sale_id: number | null
  created_at: string
  items: RxItem[]
  patient: Pick<Patient, 'id' | 'mr_no' | 'name' | 'age' | 'gender' | 'phone' | 'guardian_name' | 'blood_group'> & { panel?: PanelRef | null }
  doctor: { id: number; name: string; specialization: string | null; qualification: string | null; room_no: string | null } | null
  visit: Pick<Visit, 'id' | 'token_no' | 'visit_date' | 'visit_type' | 'status'> | null
  creator: { id: number; name: string } | null
  sale: { id: number; sale_no: string; net_amount: string } | null
}

export const VITALS: { key: keyof Vitals; label: string; unit: string }[] = [
  { key: 'bp', label: 'BP', unit: 'mmHg' },
  { key: 'pulse', label: 'Pulse', unit: '/min' },
  { key: 'temp', label: 'Temp', unit: '°F' },
  { key: 'resp', label: 'Resp', unit: '/min' },
  { key: 'spo2', label: 'SpO₂', unit: '%' },
  { key: 'weight', label: 'Weight', unit: 'kg' },
  { key: 'sugar', label: 'Sugar', unit: 'mg/dl' },
]

export const DOSES = ['1+0+1', '1+1+1', '1+0+0', '0+0+1', '0+1+0', '1+1+1+1', '½+0+½', '2+0+2', 'SOS', 'Once a week', 'Stat']
export const INSTRUCTIONS = ['After meal', 'Before meal', 'Empty stomach', 'At bedtime', 'With water', 'Apply locally', 'In each eye', 'Inhale', 'Dissolve in water']

/** Units needed for a course: "1+0+1" × 5 days = 10. Non-numeric doses (SOS) → null. */
export function doseQty(dose: string | null, days: number | null): number | null {
  if (!dose || !days) return null
  const parts = dose.replace(/½/g, '0.5').split('+').map((p) => Number(p.trim()))
  if (parts.some((n) => Number.isNaN(n))) return null
  const perDay = parts.reduce((a, b) => a + b, 0)
  return perDay > 0 ? Math.ceil(perDay * days) : null
}

/** Urdu reading of a dose pattern for the patient: 1+0+1 → صبح، رات */
export function doseUrdu(dose: string | null): string | null {
  if (!dose) return null
  const p = dose.split('+').map((x) => x.trim())
  if (p.length === 3) {
    const t = ['صبح', 'دوپہر', 'رات'].filter((_, i) => p[i] && p[i] !== '0')
    return t.length ? t.join('، ') : null
  }
  if (dose === 'SOS') return 'ضرورت کے وقت'
  return null
}

export const INSTRUCTIONS_UR: Record<string, string> = {
  'After meal': 'کھانے کے بعد', 'Before meal': 'کھانے سے پہلے', 'Empty stomach': 'خالی پیٹ', 'At bedtime': 'سوتے وقت',
  'With water': 'پانی کے ساتھ', 'Apply locally': 'متاثرہ جگہ پر لگائیں', 'In each eye': 'ہر آنکھ میں', 'Inhale': 'سانس کے ذریعے',
  'Dissolve in water': 'پانی میں حل کر کے',
}
