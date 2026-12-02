import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileDown, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import { downloadPdf } from '../../lib/pdf'

type Category = { id: number; name: string; is_active: boolean; expenses_count?: number }
type Expense = {
  id: number; voucher_no: string; expense_date: string; expense_category_id: number; amount: string; paid_to: string | null; description: string | null
  payment_method: string; reference_no: string | null; category: { id: number; name: string } | null; creator: { name: string } | null
}
type Data = { from: string; to: string; total: number; cash: number; by_category: Record<string, number>; rows: Expense[] }

export const useCategories = () => useQuery({ queryKey: ['expense-categories'], queryFn: () => api.get<Category[]>('/finance/categories').then((r) => r.data) })

export default function Expenses() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01')
  const [to, setTo] = useState(today())
  const [cat, setCat] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [managing, setManaging] = useState(false)
  const [error, setError] = useState('')
  const cats = useCategories()

  const params = { from, to, category_id: cat || undefined, search: search || undefined }
  const { data } = useQuery({ queryKey: ['expenses', params], queryFn: () => api.get<Data>('/finance/expenses', { params }).then((r) => r.data) })
  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/finance/expenses/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['profit-loss'] }) },
    onError: (e) => setError(errorMessage(e)),
  })
  const noCats = cats.isSuccess && cats.data.length === 0

  return (
    <>
      <PageHeader title="Expenses" subtitle="Rent, bills, repairs and other running costs (stock purchases and salaries are tracked in their own modules)"
        actions={<div className="flex gap-2">
          <button className="btn-light btn" onClick={() => setManaging(true)}><Tags size={15} /> Categories</button>
          <button className="btn-primary btn" disabled={noCats} onClick={() => setEditing('new')}><Plus size={16} /> Add expense</button>
        </div>} />
      {noCats && <div className="mb-3"><Alert tone="info">No expense categories yet. Open Categories and load the standard list.</Alert></div>}
      <div className="mb-3"><Alert>{error}</Alert></div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input className="input w-56" placeholder="Voucher / paid to / details" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="ml-auto flex gap-2">
          <button className="btn-light btn" onClick={() => downloadPdf('/finance/pdf/expenses', params, `expenses-${from}-${to}`)}><FileDown size={15} /> PDF</button>
          {data && <button className="btn-light btn" onClick={() => downloadCsv(`expenses-${from}-${to}`, ['Date', 'Voucher', 'Category', 'Paid to', 'Details', 'Method', 'Reference', 'Amount', 'By'],
            data.rows.map((x) => [x.expense_date, x.voucher_no, x.category?.name, x.paid_to, x.description, x.payment_method, x.reference_no, x.amount, x.creator?.name]))}><Download size={15} /> CSV</button>}
        </div>
      </div>
      {data && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Total expenses" value={money(data.total)} hint={`${data.rows.length} vouchers`} />
            <Stat label="Paid in cash" value={money(data.cash)} />
            {Object.entries(data.by_category).slice(0, 2).map(([k, v]) => <Stat key={k} label={k} value={money(v)} hint="Top category" />)}
          </div>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Date</th><th>Voucher</th><th>Category</th><th>Paid to / details</th><th>Method</th><th className="text-right">Amount</th><th>By</th><th /></tr></thead>
              <tbody>
                {data.rows.map((x) => (
                  <tr key={x.id}>
                    <td>{x.expense_date}</td><td className="font-mono text-xs">{x.voucher_no}</td><td>{x.category?.name}</td>
                    <td>{x.paid_to}<div className="text-xs text-slate-500">{x.description}</div></td>
                    <td className="text-xs capitalize">{x.payment_method}{x.reference_no ? ` · ${x.reference_no}` : ''}</td>
                    <td className="text-right font-medium">{money(x.amount)}</td>
                    <td className="text-xs">{x.creator?.name}</td>
                    <td className="whitespace-nowrap text-right">
                      <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => setEditing(x)} aria-label="Edit"><Pencil size={14} /></button>
                      {user?.role === 'hospital_admin' && <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => window.confirm(`Delete ${x.voucher_no}?`) && del.mutate(x.id)} aria-label="Delete"><Trash2 size={14} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <Empty />}
          </div>
        </>
      )}
      {editing && cats.data && <ExpenseForm expense={editing === 'new' ? null : editing} categories={cats.data} onClose={() => setEditing(null)} />}
      {managing && <CategoryManager onClose={() => setManaging(false)} />}
    </>
  )
}

function ExpenseForm({ expense, categories, onClose }: { expense: Expense | null; categories: Category[]; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({
    expense_date: expense?.expense_date ?? today(), expense_category_id: String(expense?.expense_category_id ?? ''), amount: expense ? String(Number(expense.amount)) : '',
    paid_to: expense?.paid_to ?? '', description: expense?.description ?? '', payment_method: expense?.payment_method ?? 'cash', reference_no: expense?.reference_no ?? '',
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, expense_category_id: Number(f.expense_category_id), amount: Number(f.amount), paid_to: f.paid_to || null, description: f.description || null, reference_no: f.reference_no || null }
      return expense ? api.put(`/finance/expenses/${expense.id}`, payload) : api.post('/finance/expenses', payload)
    },
    onSuccess: () => { for (const k of ['expenses', 'profit-loss', 'expense-categories', 'r-cash']) qc.invalidateQueries({ queryKey: [k] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={expense ? `Edit ${expense.voucher_no}` : 'Add expense'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input className="input" type="date" max={today()} value={f.expense_date} onChange={set('expense_date')} /></Field>
        <Field label="Category *">
          <select className="input" value={f.expense_category_id} onChange={set('expense_category_id')}>
            <option value="">Select…</option>
            {categories.filter((c) => c.is_active || String(c.id) === f.expense_category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Amount *"><input className="input" type="number" min={1} value={f.amount} onChange={set('amount')} autoFocus /></Field>
        <Field label="Paid to"><input className="input" placeholder="Vendor / person" value={f.paid_to} onChange={set('paid_to')} /></Field>
        <Field label="Details" className="col-span-2"><input className="input" placeholder="e.g. November electricity bill" value={f.description} onChange={set('description')} /></Field>
        <Field label="Method">
          <select className="input" value={f.payment_method} onChange={set('payment_method')}>
            <option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option><option value="card">Card</option>
          </select>
        </Field>
        <Field label={f.payment_method === 'cash' ? 'Reference / bill #' : 'Reference / transaction # *'}><input className="input" value={f.reference_no} onChange={set('reference_no')} /></Field>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={!f.expense_category_id || !(Number(f.amount) > 0) || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}

function CategoryManager({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const cats = useCategories()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { setError(''); qc.invalidateQueries({ queryKey: ['expense-categories'] }) },
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title="Expense categories" onClose={onClose}>
      {cats.data?.length === 0 && <button className="btn-primary btn mb-3" onClick={() => run.mutate(() => api.post('/finance/categories/defaults'))}>Load standard categories</button>}
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run.mutate(() => api.post('/finance/categories', { name: name.trim() }).then(() => setName(''))) }}>
        <input className="input" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary btn" aria-label="Add"><Plus size={15} /></button>
      </form>
      <Alert>{error}</Alert>
      <div className="max-h-80 overflow-y-auto">
        {cats.data?.map((c) => (
          <div key={c.id} className={`flex items-center justify-between border-b border-slate-100 py-1.5 text-sm ${c.is_active ? '' : 'opacity-50'}`}>
            <span>{c.name} <span className="text-xs text-slate-400">{c.expenses_count} vouchers{c.is_active ? '' : ' · inactive'}</span></span>
            {c.is_active
              ? <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => run.mutate(() => api.delete(`/finance/categories/${c.id}`))} aria-label="Remove"><Trash2 size={14} /></button>
              : <button className="text-xs text-brand-700" onClick={() => run.mutate(() => api.put(`/finance/categories/${c.id}`, { name: c.name, is_active: true }))}>Activate</button>}
          </div>
        ))}
      </div>
    </Modal>
  )
}
