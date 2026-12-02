import { Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { doseUrdu, INSTRUCTIONS_UR, VITALS, type Prescription } from '../lib/clinical'
import { printDoc } from '../lib/print'
import { Ur } from '../lib/slip'
import { Modal } from './ui'

/** A4 prescription (nuskha) the patient takes home / to the medical store. */
export function PrescriptionDoc({ rx }: { rx: Prescription }) {
  const { user } = useAuth()
  const h = user?.hospital
  const urdu = (h?.settings?.slip_language ?? 'en') !== 'en'
  const vitals = VITALS.filter((v) => rx.vitals?.[v.key])
  const p = rx.patient

  return (
    <div className="print-area-a4 paper rounded p-4 text-[13px] leading-snug text-black">
      <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-2">
        <div>
          <div className="text-lg font-bold">{rx.doctor?.name}</div>
          {rx.doctor?.qualification && <div className="text-xs">{rx.doctor.qualification}</div>}
          {rx.doctor?.specialization && <div className="text-xs">{rx.doctor.specialization}</div>}
        </div>
        <div className="text-right">
          <div className="text-base font-bold">{h?.name}</div>
          <div className="text-xs">{h?.address}</div>
          {h?.phone && <div className="text-xs">Ph: {h.phone}</div>}
          {rx.doctor?.room_no && <div className="text-xs">Room {rx.doctor.room_no}</div>}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 border-b border-slate-400 py-2 text-xs">
        <div className="col-span-2"><b>Patient:</b> {p.name}{p.guardian_name ? ` (${p.guardian_name})` : ''}</div>
        <div><b>Rx #:</b> {rx.rx_no}</div>
        <div><b>MR #:</b> {p.mr_no}</div>
        <div><b>Age / Sex:</b> {p.age ?? '—'} / <span className="capitalize">{p.gender ?? '—'}</span></div>
        <div><b>Date:</b> {(rx.visit?.visit_date ?? rx.created_at.slice(0, 10))}{rx.visit ? ` · Token ${rx.visit.token_no}` : ''}</div>
        {p.phone && <div><b>Phone:</b> {p.phone}</div>}
        {p.blood_group && <div><b>Blood group:</b> {p.blood_group}</div>}
        {p.panel && <div><b>Panel:</b> {p.panel.name}</div>}
      </div>
      {vitals.length > 0 && (
        <div className="flex flex-wrap gap-x-5 border-b border-slate-300 py-1.5 text-xs">
          {vitals.map((v) => <span key={v.key}><b>{v.label}:</b> {rx.vitals?.[v.key]} {v.unit}</span>)}
        </div>
      )}

      <div className="mt-3 grid grid-cols-[38%_1fr] gap-5">
        <div className="space-y-3 border-r border-slate-300 pr-4 text-xs">
          {rx.complaint && <Block title="Complaints">{rx.complaint}</Block>}
          {rx.history && <Block title="History">{rx.history}</Block>}
          {rx.examination && <Block title="Examination">{rx.examination}</Block>}
          {rx.diagnosis && <Block title="Diagnosis">{rx.diagnosis}</Block>}
          {rx.lab_tests && rx.lab_tests.length > 0 && (
            <Block title="Investigations advised">
              <ul className="list-inside list-disc">{rx.lab_tests.map((t) => <li key={t.id}>{t.name}</li>)}</ul>
            </Block>
          )}
        </div>
        <div>
          <div className="mb-2 font-serif text-3xl font-bold italic leading-none">℞</div>
          {rx.items.length === 0 && <div className="text-xs text-slate-500">No medicines.</div>}
          <ol className="space-y-2">
            {rx.items.map((i, n) => (
              <li key={i.id ?? n} className="break-inside-avoid">
                <div className="font-semibold">{n + 1}. {i.name}</div>
                <div className="pl-4 text-xs">
                  {[i.dose, i.days ? `${i.days} day${i.days > 1 ? 's' : ''}` : null, i.instructions].filter(Boolean).join(' — ')}
                  {i.qty ? <span className="text-slate-600"> · Qty {i.qty}</span> : null}
                </div>
                {urdu && (doseUrdu(i.dose) || (i.instructions && INSTRUCTIONS_UR[i.instructions])) && (
                  <div className="pl-4 text-xs">
                    <Ur>{[doseUrdu(i.dose), i.instructions ? INSTRUCTIONS_UR[i.instructions] : null, i.days ? `${i.days} دن` : null].filter(Boolean).join(' — ')}</Ur>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {rx.advice && <div className="mt-4 text-xs"><b>Advice:</b> <span className="whitespace-pre-line">{rx.advice}</span></div>}
          {rx.follow_up_date && <div className="mt-2 text-xs font-semibold">Follow-up on: {rx.follow_up_date}{urdu && <> · <Ur>دوبارہ معائنہ</Ur></>}</div>}
        </div>
      </div>

      <div className="mt-14 flex items-end justify-between text-xs">
        <div className="text-[10px] text-slate-500">Printed {new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
        <div className="w-48 border-t border-black pt-1 text-center">{rx.doctor?.name}<div className="text-[10px]">Signature</div></div>
      </div>
      <div className="mt-2 text-center text-[10px] text-slate-500">Not valid for medico-legal purposes. Bring this prescription on your next visit.</div>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="font-semibold uppercase tracking-wide text-[10px] text-slate-600">{title}</div>
      <div className="whitespace-pre-line">{children}</div>
    </div>
  )
}

export function PrescriptionModal({ rx, onClose }: { rx: Prescription; onClose: () => void }) {
  return (
    <Modal open wide title={`Prescription ${rx.rx_no}`} onClose={onClose}>
      <PrescriptionDoc rx={rx} />
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-primary btn" autoFocus onClick={() => printDoc('a4')}><Printer size={16} /> Print</button>
      </div>
    </Modal>
  )
}
