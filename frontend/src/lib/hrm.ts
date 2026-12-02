export type Component = { id?: number; name: string; type: 'allowance' | 'deduction'; amount: string | number }

export type Employee = {
  id: number
  emp_code: string
  name: string
  father_name: string | null
  cnic: string | null
  phone: string | null
  email: string | null
  address: string | null
  gender: string | null
  dob: string | null
  department_id: number | null
  department?: { id: number; name: string } | null
  designation: string | null
  employment_type: string
  join_date: string
  leave_date: string | null
  status: 'active' | 'resigned' | 'terminated'
  user_id: number | null
  doctor_id: number | null
  basic_salary: string
  duty_start: string | null
  duty_end: string | null
  bank_name: string | null
  account_no: string | null
  emergency_contact: string | null
  notes: string | null
  components: Component[]
  monthly_gross?: number
}

export type LeaveType = { id: number; name: string; days_per_year: number; is_paid: boolean; is_active: boolean }
export type LeaveBalance = { leave_type_id: number; name: string; is_paid: boolean; quota: number; used: number; remaining: number | null }

export type LeaveRequest = {
  id: number
  employee_id: number
  employee?: { id: number; emp_code: string; name: string; designation: string | null }
  leave_type?: { id: number; name: string; is_paid?: boolean }
  from_date: string
  to_date: string
  days: number
  reason: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  decider?: { name: string } | null
  creator?: { name: string } | null
  decision_note: string | null
}

export type Payslip = {
  id: number
  payroll_run_id: number
  employee_id: number
  slip_no: string
  month: string
  days_in_month: number
  payable_days: number
  present_days: number
  late_days: number
  half_days: number
  absent_days: number
  paid_leave_days: number
  unpaid_leave_days: number
  not_employed_days: number
  basic: string
  allowances: { name: string; amount: number }[] | null
  fixed_deductions: { name: string; amount: number }[] | null
  total_allowances: string
  bonus: string
  gross: string
  attendance_deduction: string
  late_deduction: string
  advance_deduction: string
  other_deduction: string
  total_deductions: string
  net: string
  remarks: string | null
  status: 'unpaid' | 'paid'
  paid_date: string | null
  payment_method: string | null
  reference_no: string | null
  payer?: { name: string } | null
  run?: { id: number; month: string; status: string }
  employee?: {
    id: number; emp_code: string; name: string; father_name?: string | null; cnic?: string | null; designation: string | null
    join_date?: string; bank_name?: string | null; account_no?: string | null; department?: { name: string } | null
  }
}

export type PayrollRun = {
  id: number
  month: string
  status: 'draft' | 'finalized'
  days_in_month: number
  gross: string
  deductions: string
  net: string
  creator?: { name: string } | null
  finalizer?: { name: string } | null
  finalized_at: string | null
  payslips_count?: number
  paid_count?: number
  paid_amount?: string | null
  payslips?: Payslip[]
}

export const attendanceCodes: Record<string, { short: string; label: string; cls: string }> = {
  present: { short: 'P', label: 'Present', cls: 'bg-emerald-100 text-emerald-800' },
  late: { short: 'L', label: 'Late', cls: 'bg-amber-100 text-amber-800' },
  half_day: { short: 'H', label: 'Half day', cls: 'bg-orange-100 text-orange-800' },
  absent: { short: 'A', label: 'Absent', cls: 'bg-red-100 text-red-700' },
  leave: { short: 'LV', label: 'Leave', cls: 'bg-sky-100 text-sky-800' },
  off: { short: 'O', label: 'Off', cls: 'bg-slate-200 text-slate-600' },
}

export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
export const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7)
export const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('en-CA').slice(0, 7) }
export const canManageHr = (role?: string) => role === 'hospital_admin' || role === 'hr'
export const canPayHr = (role?: string) => role === 'hospital_admin' || role === 'hr' || role === 'accountant'
