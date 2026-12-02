import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { DoctorStatementView } from '../../components/DoctorStatementView'

export default function DoctorStatement() {
  const { id } = useParams()
  return (
    <>
      <Link to="/app/doctor-share" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700 print:hidden">
        <ArrowLeft size={14} /> All doctors
      </Link>
      <DoctorStatementView key={id} doctorId={Number(id)} canManage />
    </>
  )
}
