import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Printer, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, money, today } from '../lib/api'
import { useAuth } from '../lib/auth'
import { downloadCsv } from '../lib/csv'
import { monthStart, payoutTypeLabel, type EarningRow, type Payout, type Statement } from '../lib/doctorShare'
import { PayoutForm } from './PayoutForm'
import { PayoutVoucher } from './PayoutVoucher'
import { Badge, Empty, PageHeader, Stat } from './ui'
import { printDoc } from '../lib/print'

/** Doctor account: statement (running balance) + patient-wise earnings. Used by admin and by the doctor himself. */
export function DoctorStatementView({ doctorId, canManage }: { doctorId: number; canManage: boolean }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'statement' | 'patients'>('statement')
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [paying, setPaying] = useState(false)
  const [voucher, setVoucher] = useState<Payout | null>(null)

  const st = useQuery({
    queryKey: ['ds-statement', doctorId, from, to],
    queryFn: () => api.get<Statement>(`/doctor-share/doctors/${doctorId}/statement`, { params: { from, to } }).then((r) => r.data),
  })
  const earnings = useQuery({
    queryKey: ['ds-earnings', doctorId, from, to],
    queryFn: () => api.get<{ rows: EarningRow[]; total: number }>(`/doctor-share/doctors/${doctorId}/earnings`, { params: { from, to } }).then((r) => r.data),
    enabled: tab === 'patients',
  })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['ds-statement', doctorId] })
    qc.invalidateQueries({ queryKey: ['ds-summary'] })
    qc.invalidateQueries({ queryKey: ['ds-payouts'] })
  }

  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/doctor-share/payouts/${id}`),
    onSuccess: refresh,
    onError: (e) => alert(errorMessage(e)),
  })

  const openVoucher = async (id: number) => {
    const { data } = await api.get<Payout>(`/doctor-share/payouts/${id}`)
    setVoucher(data)
  }

  const s = st.data
  if (!s) return null
  const earned = s.entries.filter((e) => e.type === 'opd_share' || e.type === 'referral' || e.type === 'lab').reduce((a, e) => a + e.credit, 0)
  const paid = s.entries.filter((e) => e.type === 'payout').reduce((a, e) => a + e.debit, 0)

  return (
    <>
      <PageHeader
        title={s.doctor.name}
        subtitle={s.doctor.type === 'external' ? 'Outside referring doctor' : s.doctor.specialization ?? 'Hospital doctor'}
        actions={
          <>
            <button className="btn-light btn" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>
            {canManage && <button className="btn-primary btn" onClick={() => setPaying(true)}><Wallet size={15} /> Pay / adjust</button>}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Payable now" value={<span className={s.current_balance > 0 ? 'text-red-600' : s.current_balance < 0 ? 'text-amber-600' : ''}>Rs {money(s.current_balance)}</span>} hint={s.current_balance < 0 ? 'Advance given' : 'All time'} />
        <Stat label="Earned in period" value={`Rs ${money(earned)}`} />
        <Stat label="Paid in period" value={`Rs ${money(paid)}`} />
        <Stat label="Closing (period end)" value={`Rs ${money(s.closing_balance)}`} hint={`Opening ${money(s.opening_balance)}`} />
      </div>

      <div className="my-4 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          <button onClick={() => setTab('statement')} className={`rounded-md px-4 py-1.5 ${tab === 'statement' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Statement</button>
          <button onClick={() => setTab('patients')} className={`rounded-md px-4 py-1.5 ${tab === 'patients' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Patient-wise earning</button>
        </div>
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {tab === 'statement' && (
        <div className="card print-area overflow-x-auto">
          <div className="flex items-center justify-between p-3">
            <div className="font-semibold">Statement — {s.doctor.name} ({from} to {to})</div>
            <button className="btn-light btn print:hidden" onClick={() => downloadCsv(`statement-${s.doctor.name}-${from}-${to}`, ['Date', 'Description', 'Voucher', 'Earned', 'Paid/Deducted', 'Balance'],
              s.entries.map((e) => [e.date, e.description, e.voucher_no, e.credit, e.debit, e.balance]))}>
              <Download size={15} /> CSV
            </button>
          </div>
          <table className="table">
            <thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Voucher / Ref</th><th className="text-right">Earned (+)</th><th className="text-right">Paid (−)</th><th className="text-right">Balance</th><th className="print:hidden" /></tr></thead>
            <tbody>
              <tr className="bg-slate-50"><td colSpan={6} className="font-medium">Opening balance</td><td className="text-right font-medium">{money(s.opening_balance)}</td><td className="print:hidden" /></tr>
              {s.entries.map((e, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap">{e.date}</td>
                  <td>{e.description}</td>
                  <td><Badge value={payoutTypeLabel[e.type]} /></td>
                  <td className="text-xs">{e.voucher_no}{e.reference_no ? ` · ${e.reference_no}` : ''}{e.payment_method ? ` · ${e.payment_method}` : ''}</td>
                  <td className="text-right">{e.credit ? money(e.credit) : ''}</td>
                  <td className="text-right">{e.debit ? money(e.debit) : ''}</td>
                  <td className="text-right font-medium">{money(e.balance)}</td>
                  <td className="whitespace-nowrap text-right print:hidden">
                    {e.payout_id && canManage && (
                      <button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" title="Voucher" onClick={() => openVoucher(e.payout_id!)}><Printer size={14} /></button>
                    )}
                    {e.payout_id && user?.role === 'hospital_admin' && (
                      <button className="btn px-2 py-1 text-red-600 hover:bg-red-50" title="Delete entry" onClick={() => confirm(`Delete ${e.voucher_no}? Balance will be recalculated.`) && del.mutate(e.payout_id!)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td colSpan={4} className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right">{money(s.total_credit)}</td>
                <td className="px-3 py-2 text-right">{money(s.total_debit)}</td>
                <td className="px-3 py-2 text-right">{money(s.closing_balance)}</td>
                <td className="print:hidden" />
              </tr>
            </tfoot>
          </table>
          {s.entries.length === 0 && <Empty>No entries in this period.</Empty>}
        </div>
      )}

      {tab === 'patients' && (
        <div className="card print-area overflow-x-auto">
          <div className="flex items-center justify-between p-3">
            <div className="font-semibold">Patient-wise earning — {s.doctor.name} ({from} to {to})</div>
            {earnings.data && (
              <button className="btn-light btn print:hidden" onClick={() => downloadCsv(`earning-${s.doctor.name}-${from}-${to}`, ['Date', 'Token', 'MR', 'Patient', 'Kind', 'Consultant', 'Bill', 'Earning'],
                earnings.data.rows.map((r) => [r.date, r.token_no, r.patient.mr_no, r.patient.name, r.kind, r.consultant, r.net_amount, r.earning]))}>
                <Download size={15} /> CSV
              </button>
            )}
          </div>
          <table className="table">
            <thead><tr><th>Date</th><th>Token</th><th>Patient</th><th>Kind</th><th>Consultant / tests</th><th className="text-right">Bill</th><th className="text-right">Earning</th></tr></thead>
            <tbody>
              {earnings.data?.rows.map((r) => (
                <tr key={`${r.kind}-${r.id}`}>
                  <td>{r.date}</td>
                  <td className="whitespace-nowrap">{r.kind === 'lab' ? r.token_no : `#${r.token_no}`}</td>
                  <td>{canManage ? <Link to={`/app/patients/${r.patient.id}`} className="hover:text-brand-700">{r.patient.name}</Link> : r.patient.name} <span className="text-xs text-slate-500">{r.patient.mr_no}</span></td>
                  <td><Badge value={r.kind === 'opd' ? 'OPD' : r.kind === 'lab' ? 'lab' : 'referral'} /></td>
                  <td>{r.consultant}</td>
                  <td className="text-right">{money(r.net_amount)}</td>
                  <td className="text-right font-medium">{money(r.earning)}</td>
                </tr>
              ))}
            </tbody>
            {earnings.data && (
              <tfoot><tr className="font-semibold"><td colSpan={6} className="px-3 py-2">Total ({earnings.data.rows.length} patients)</td><td className="px-3 py-2 text-right">{money(earnings.data.total)}</td></tr></tfoot>
            )}
          </table>
          {earnings.isSuccess && earnings.data.rows.length === 0 && <Empty />}
        </div>
      )}

      {paying && (
        <PayoutForm
          doctor={s.doctor}
          balance={s.current_balance}
          from={from}
          to={to}
          onClose={() => setPaying(false)}
          onSaved={(p) => { setPaying(false); setVoucher(p); refresh() }}
        />
      )}
      {voucher && <PayoutVoucher payout={voucher} onClose={() => setVoucher(null)} />}
    </>
  )
}
