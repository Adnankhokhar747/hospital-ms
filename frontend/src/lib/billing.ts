export type Plan = {
  id: number
  name: string
  description: string | null
  price: string
  billing_months: number
  modules: string[]
  max_doctors: number | null
  max_patients: number | null
  max_employees: number | null
  max_users: number | null
  is_active: boolean
  hospitals_count?: number
}

export type PlatformPayment = {
  id: number
  receipt_no: string
  payment_date: string
  amount: string
  payment_method: string
  reference_no: string | null
  notes: string | null
  creator?: { id: number; name: string } | null
}

export type Invoice = {
  id: number
  invoice_no: string
  hospital_id: number
  hospital?: { id: number; name: string; code: string; address?: string | null; phone?: string | null; email?: string | null }
  plan?: { id: number; name: string } | null
  invoice_date: string
  due_date: string
  period_from: string | null
  period_to: string | null
  description: string
  amount: string
  discount: string
  tax_percent: string
  tax_amount: string
  total: string
  paid_amount: string
  balance: number
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled'
  is_overdue: boolean
  applied_at: string | null
  notes: string | null
  payments?: PlatformPayment[]
  settings?: PlatformSettings
}

export type PlatformSettings = {
  company_name: string
  whatsapp?: string | null
  site_tagline?: string | null
  show_prices?: string | boolean | null
  address: string | null
  phone: string | null
  email: string | null
  tax_number: string | null
  bank_details: string | null
  tax_percent: string | null
  invoice_due_days: string | null
  reminder_days: string | null
  invoice_footer: string | null
}

export const cycleLabel = (m: number) => ({ 1: 'Monthly', 3: 'Quarterly', 6: 'Half-yearly', 12: 'Yearly' } as Record<number, string>)[m] ?? `${m} months`

/** Colour + text for days left on a subscription. */
export function expiryInfo(daysLeft: number | null | undefined): { text: string; tone: string } {
  if (daysLeft === null || daysLeft === undefined) return { text: 'No expiry', tone: 'bg-slate-100 text-slate-700' }
  if (daysLeft < 0) return { text: `Expired ${-daysLeft} day${daysLeft === -1 ? '' : 's'} ago`, tone: 'bg-red-100 text-red-700' }
  if (daysLeft === 0) return { text: 'Expires today', tone: 'bg-red-100 text-red-700' }
  if (daysLeft <= 15) return { text: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`, tone: 'bg-amber-100 text-amber-700' }
  return { text: `${daysLeft} days left`, tone: 'bg-emerald-100 text-emerald-700' }
}

export const invoiceStatus = (i: Pick<Invoice, 'status' | 'is_overdue'>) => (i.is_overdue ? 'overdue' : i.status)
