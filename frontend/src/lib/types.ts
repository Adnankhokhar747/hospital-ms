export type Usage = Record<'doctors' | 'patients' | 'employees' | 'users', { used: number; limit: number | null }>

export type Hospital = {
  id: number
  name: string
  code: string
  phone: string | null
  email: string | null
  address: string | null
  status: 'active' | 'suspended'
  subscription_expires_at: string | null
  modules: string[]
  max_doctors: number | null
  max_patients: number | null
  max_employees: number | null
  max_users: number | null
  notes: string | null
  usage: Usage
  is_active: boolean
  plan_id: number | null
  plan?: { id: number; name: string } | null
  billing_price: string | null
  billing_months: number
  subscription_started_at: string | null
  days_left: number | null
  cycle_price: number
  outstanding: number
}

export type AuthUser = {
  id: number
  name: string
  email: string
  role: string
  is_super_admin: boolean
  modules: string[]
  /** cloud = platform server; offline = hospital's own computer with a license key */
  mode?: 'cloud' | 'offline'
  license?: { status: 'valid' | 'grace' | 'expired' | 'missing' | 'clock'; days_left: number | null; message: string | null } | null
  hospital: {
    id: number; name: string; code: string; phone: string | null; address: string | null; subscription_expires_at: string | null
    settings?: HospitalSettings
  } | null
}

export type HospitalSettings = { slip_language: 'en' | 'ur' | 'both'; slip_footer: string | null; idle_minutes: number }

export type PanelRef = { id: number; name: string; discount_percent?: string }

export type Doctor = {
  id: number
  name: string
  specialization: string | null
  qualification: string | null
  phone: string | null
  room_no: string | null
  type: 'internal' | 'external'
  consultation_fee: string
  followup_fee: string
  followup_days: number
  opd_share_type: 'percent' | 'fixed'
  opd_share_value: string
  referral_share_type: 'percent' | 'fixed'
  referral_share_value: string
  lab_share_type: 'percent' | 'fixed'
  lab_share_value: string
  daily_token_limit: number | null
  is_active: boolean
  user_id: number | null
  today_tokens?: number
}

export type Patient = {
  id: number
  mr_no: string
  name: string
  guardian_name: string | null
  gender: string | null
  dob: string | null
  age: number | null
  phone: string | null
  cnic: string | null
  blood_group: string | null
  address: string | null
  created_at: string
  panel_id?: number | null
  panel_member_no?: string | null
  panel?: PanelRef | null
}

export type Visit = {
  id: number
  token_no: number
  visit_date: string
  visit_type: 'new' | 'followup'
  fee: string
  discount: string
  net_amount: string
  paid_amount: string
  doctor_share: string
  referral_share: string
  status: 'waiting' | 'in_progress' | 'completed' | 'cancelled'
  complaint: string | null
  created_at: string
  patient: Pick<Patient, 'id' | 'mr_no' | 'name' | 'phone' | 'gender' | 'age'>
  doctor: Pick<Doctor, 'id' | 'name' | 'room_no'> & Partial<Doctor>
  referred_by: Pick<Doctor, 'id' | 'name'> | null
  creator?: { id: number; name: string } | null
  payment_method?: string | null
  panel?: PanelRef | null
  has_prescription?: boolean
}

export type LedgerRow = {
  id: number
  entry_date: string
  entry_type: string
  module: string
  description: string
  debit: string
  credit: string
  payment_method: string | null
  reference_no: string | null
  balance: number
  creator: { id: number; name: string } | null
}

/** Demo request from the public website (platform "Leads"). */
export type Lead = {
  id: number; name: string; hospital_name: string; city: string | null; phone: string; email: string | null
  size: string | null; deployment: string | null; modules: string[] | null; message: string | null
  status: 'new' | 'contacted' | 'demo' | 'converted' | 'closed'; notes: string | null; hospital_id: number | null
  hospital?: { id: number; name: string; code: string } | null; ip: string | null; created_at: string
}
