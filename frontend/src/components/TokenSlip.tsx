import { Printer } from 'lucide-react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Visit } from '../lib/types'
import { Modal } from './ui'
import { printDoc } from '../lib/print'
import { useSlip } from '../lib/slip'
import type { ReactNode } from 'react'

/** 80mm thermal token slip. */
export function TokenSlip({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const due = Number(visit.net_amount) - Number(visit.paid_amount)
  const { t, note, footer } = useSlip()
  const panelDue = visit.panel ? due : 0

  return (
    <Modal open title={`Token #${visit.token_no} booked`} onClose={onClose}>
      <div className="print-slip paper mx-auto w-[72mm] rounded border border-dashed border-slate-300 p-3 font-mono text-[12px] leading-snug text-black">
        <div className="text-center">
          <div className="text-[15px] font-bold">{h?.name}</div>
          {h?.address && <div>{h.address}</div>}
          {h?.phone && <div>Ph: {h.phone}</div>}
        </div>
        <div className="my-2 border-t border-dashed border-black" />
        <div className="text-center">
          <div className="text-[11px] font-bold tracking-wider">{t('OPD TOKEN')}</div>
          <div className="font-bold">{visit.doctor.name}</div>
          {visit.doctor.specialization && <div className="text-[11px]">{visit.doctor.specialization}</div>}
          {visit.doctor.room_no && <div>{t('Room')} {visit.doctor.room_no}</div>}
          <div className="my-1 text-[34px] font-bold leading-none">{visit.token_no}</div>
          <div className="uppercase">{visit.visit_type === 'followup' ? t('Follow-up') : t('New visit')}</div>
        </div>
        <div className="my-2 border-t border-dashed border-black" />
        <Row k={t('MR #')} v={visit.patient.mr_no} />
        <Row k={t('Patient')} v={visit.patient.name} />
        {(visit.patient.age || visit.patient.gender) && <Row k={t('Age/Sex')} v={`${visit.patient.age ?? '—'} / ${visit.patient.gender ? visit.patient.gender[0].toUpperCase() : '—'}`} />}
        {visit.patient.phone && <Row k={t('Phone')} v={visit.patient.phone} />}
        <Row k={t('Date')} v={new Date(visit.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} />
        {visit.complaint && <Row k={t('Complaint')} v={visit.complaint} />}
        {visit.referred_by && <Row k={t('Ref by')} v={visit.referred_by.name} />}
        <div className="my-2 border-t border-dashed border-black" />
        <Row k={t('Fee')} v={money(visit.fee)} />
        {Number(visit.discount) > 0 && <Row k={t('Discount')} v={`-${money(visit.discount)}`} />}
        <Row k={t('Net')} v={money(visit.net_amount)} bold />
        <Row k={<>{t('Paid')}{visit.payment_method ? ` (${visit.payment_method})` : ''}</>} v={money(visit.paid_amount)} />
        {visit.panel && <Row k={t('Billed to')} v={`${visit.panel.name} ${money(panelDue)}`} bold />}
        {due > 0 && !visit.panel && <Row k={t('Balance')} v={money(due)} bold />}
        {visit.creator && <Row k={t('Booked by')} v={visit.creator.name} />}
        <div className="my-2 border-t border-dashed border-black" />
        <div className="text-center text-[11px]">{visit.visit_date} · {note('token_note')}</div>
        <div className="text-center text-[11px]">{footer || note('get_well')}</div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-primary btn" onClick={() => printDoc('slip')} autoFocus>
          <Printer size={16} /> Print
        </button>
      </div>
    </Modal>
  )
}

function Row({ k, v, bold }: { k: ReactNode; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span>{k}</span>
      <span className="text-right">{v}</span>
    </div>
  )
}
