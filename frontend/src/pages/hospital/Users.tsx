import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert, Badge, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'

type User = { id: number; name: string; email: string; phone: string | null; role: string; is_active: boolean }
type Meta = { roles: { key: string; label: string }[] }

export default function Users() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<User | null | undefined>(undefined)
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<User[]>('/users').then((r) => r.data) })
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => api.get<Meta>('/meta').then((r) => r.data) })
  const roleLabel = (k: string) => meta.data?.roles.find((r) => r.key === k)?.label ?? k

  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/users/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (e) => alert(errorMessage(e)),
  })

  return (
    <>
      <PageHeader
        title="Users & Roles"
        subtitle="Staff logins. Each role only sees the modules it needs."
        actions={<button className="btn-primary btn" onClick={() => setEditing(null)}><Plus size={16} /> Add user</button>}
      />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.id}>
                <td className="font-medium">{u.name}</td>
                <td>{u.email}</td>
                <td>{u.phone ?? '—'}</td>
                <td>{roleLabel(u.role)}</td>
                <td><Badge value={u.is_active ? 'active' : 'suspended'} /></td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" onClick={() => setEditing(u)}><Pencil size={14} /></button>
                  {u.id !== me?.id && (
                    <button className="btn px-2 py-1 text-red-600 hover:bg-red-50" onClick={() => confirm(`Delete ${u.name}?`) && remove.mutate(u.id)}><Trash2 size={14} /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing !== undefined && (
        <UserForm user={editing} roles={meta.data?.roles ?? []} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); qc.invalidateQueries({ queryKey: ['users'] }) }} />
      )}
    </>
  )
}

function UserForm({ user, roles, onClose, onSaved }: { user: User | null; roles: { key: string; label: string }[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '', role: user?.role ?? 'receptionist', password: '', is_active: user?.is_active ?? true,
  })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => (user ? api.put(`/users/${user.id}`, form) : api.post('/users', form)),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title={user ? `Edit ${user.name}` : 'Add user'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        <Field label="Name *"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
        <Field label="Email (login) *"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
        <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Role">
          <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </Field>
        <Field label={user ? 'New password (leave empty to keep)' : 'Password * (min 8)'}>
          <input className="input" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!user} minLength={8} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-brand-600" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Active
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
