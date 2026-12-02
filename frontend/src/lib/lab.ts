export type LabParameter = {
  id?: number
  name: string
  unit: string | null
  result_type: 'numeric' | 'text'
  min_value: number | null
  max_value: number | null
  female_min: number | null
  female_max: number | null
  normal_text: string | null
  options: string | null
  sort_order?: number
}

export type LabTest = {
  id: number
  code: string | null
  name: string
  category: string
  sample_type: string | null
  price: string
  turnaround_hours: number | null
  notes: string | null
  is_active: boolean
  parameters_count?: number
  parameters?: LabParameter[]
}

export type LabResult = {
  id: number
  lab_test_parameter_id: number | null
  parameter_name: string
  unit: string | null
  normal_range: string | null
  value: string | null
  flag: 'L' | 'H' | null
}

export type LabItem = {
  id: number
  lab_test_id: number | null
  test_name: string
  category: string | null
  sample_type: string | null
  price: string
  status: 'pending' | 'collected' | 'resulted' | 'verified'
  collected_at: string | null
  resulted_at: string | null
  verified_at: string | null
  remarks: string | null
  results?: LabResult[]
  test?: (LabTest & { parameters: (LabParameter & { id: number })[] }) | null
  resulted_by_user?: { id: number; name: string } | null
  verified_by_user?: { id: number; name: string } | null
}

export type LabOrder = {
  id: number
  order_no: string
  public_token?: string
  panel?: { id: number; name: string } | null
  order_date: string
  gross: string
  discount: string
  net_amount: string
  paid_amount: string
  referral_share: string
  status: 'pending' | 'collected' | 'in_progress' | 'completed' | 'cancelled'
  remarks: string | null
  created_at: string
  patient: { id: number; mr_no: string; name: string; phone: string | null; gender: string | null; age: number | null; guardian_name?: string | null }
  referred_by: { id: number; name: string; specialization?: string | null } | null
  creator?: { id: number; name: string } | null
  items: LabItem[]
}

export const labStatusLabel: Record<string, string> = {
  pending: 'Sample pending',
  collected: 'Sample collected',
  in_progress: 'In progress',
  resulted: 'Result entered',
  verified: 'Verified',
  completed: 'Report ready',
  cancelled: 'Cancelled',
}

/** Same rule as the server: female range if defined, numeric only. */
export function flagFor(p: LabParameter, value: string, gender: string | null | undefined): 'L' | 'H' | null {
  if (p.result_type !== 'numeric' || value.trim() === '' || isNaN(Number(value))) return null
  const useF = gender === 'female' && (p.female_min !== null || p.female_max !== null)
  const min = useF ? p.female_min : p.min_value
  const max = useF ? p.female_max : p.max_value
  const v = Number(value)
  if (min !== null && v < min) return 'L'
  if (max !== null && v > max) return 'H'
  return null
}

export function rangeText(p: LabParameter, gender: string | null | undefined): string {
  if (p.normal_text) return p.normal_text
  const useF = gender === 'female' && (p.female_min !== null || p.female_max !== null)
  const min = useF ? p.female_min : p.min_value
  const max = useF ? p.female_max : p.max_value
  if (min !== null && max !== null) return `${min} - ${max}`
  if (min !== null) return `> ${min}`
  if (max !== null) return `< ${max}`
  return ''
}
