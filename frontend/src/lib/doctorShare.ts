export type SummaryRow = {
  doctor: { id: number; name: string; type: 'internal' | 'external'; specialization: string | null; phone: string | null }
  opening: number
  opd_share: number
  opd_count: number
  referral_share: number
  referral_count: number
  lab_share: number
  lab_count: number
  bonus: number
  deduction: number
  paid: number
  net: number
  closing: number
}

export type Payout = {
  id: number
  voucher_no: string
  payout_date: string
  type: 'payout' | 'bonus' | 'deduction'
  amount: string
  payment_method: string | null
  reference_no: string | null
  period_from: string | null
  period_to: string | null
  notes: string | null
  doctor: { id: number; name: string; type?: string; specialization?: string | null }
  creator: { id: number; name: string } | null
  balance_now?: number
  created_at: string
}

export type StatementRow = {
  date: string
  type: 'opd_share' | 'referral' | 'lab' | 'payout' | 'bonus' | 'deduction'
  description: string
  credit: number
  debit: number
  balance: number
  voucher_no?: string
  payout_id?: number
  payment_method?: string | null
  reference_no?: string | null
  by?: string | null
}

export type Statement = {
  doctor: { id: number; name: string; type: string; specialization: string | null }
  from: string
  to: string
  opening_balance: number
  total_credit: number
  total_debit: number
  closing_balance: number
  current_balance: number
  entries: StatementRow[]
}

export type EarningRow = {
  id: number
  date: string
  token_no: number | string
  patient: { id: number; mr_no: string; name: string }
  kind: 'opd' | 'referral' | 'lab'
  consultant: string
  net_amount: number
  earning: number
}

export const payoutTypeLabel: Record<string, string> = {
  payout: 'Payment',
  bonus: 'Bonus (+)',
  deduction: 'Deduction (−)',
  opd_share: 'OPD share',
  referral: 'Referral',
  lab: 'Lab commission',
}

export const monthStart = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA')
}
