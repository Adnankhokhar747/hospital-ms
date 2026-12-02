import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../lib/api'
import { Alert, Field, Modal } from './ui'

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ current_password: '', password: '', password_confirmation: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const save = useMutation({
    mutationFn: () => api.post('/auth/change-password', f),
    onSuccess: () => setDone(true),
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (f.password !== f.password_confirmation) { setError('New passwords do not match.'); return }
    save.mutate()
  }
  return (
    <Modal open title="Change password" onClose={onClose}>
      {done ? (
        <>
          <Alert tone="success">Password changed. You were signed out on every other computer / phone.</Alert>
          <div className="flex justify-end"><button className="btn-primary btn" onClick={onClose} autoFocus>OK</button></div>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Alert>{error}</Alert>
          <Field label="Current password"><input type="password" className="input" autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} required autoFocus /></Field>
          <Field label="New password (min 8 characters)"><input type="password" className="input" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          <Field label="Repeat new password"><input type="password" className="input" autoComplete="new-password" minLength={8} value={f.password_confirmation} onChange={(e) => setF({ ...f, password_confirmation: e.target.value })} required /></Field>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
            <button className="btn-primary btn" disabled={save.isPending}>Change password</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

const EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const
const KEY = 'hms_last_activity'

/**
 * Logs out after `minutes` without mouse / keyboard use (0 = never). Activity in any tab counts,
 * so a user working in a second tab is not thrown out of the first. Shows a 60-second warning.
 */
export function IdleLogout({ minutes, onLogout }: { minutes: number; onLogout: () => void }) {
  const [left, setLeft] = useState<number | null>(null)
  const last = useRef(Date.now())

  useEffect(() => {
    if (!minutes) return
    const touch = () => {
      const now = Date.now()
      if (now - last.current < 5000) return // throttle storage writes
      last.current = now
      try { localStorage.setItem(KEY, String(now)) } catch { /* storage unavailable */ }
    }
    touch()
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const tick = setInterval(() => {
      let lastAt = last.current
      try { lastAt = Math.max(lastAt, Number(localStorage.getItem(KEY) || 0)) } catch { /* ignore */ }
      const remaining = Math.round((lastAt + minutes * 60000 - Date.now()) / 1000)
      if (remaining <= 0) { clearInterval(tick); onLogout() }
      else setLeft(remaining <= 60 ? remaining : null)
    }, 1000)
    return () => { EVENTS.forEach((e) => window.removeEventListener(e, touch)); clearInterval(tick) }
  }, [minutes, onLogout])

  if (left === null) return null
  return (
    <div className="fixed inset-x-0 bottom-4 z-[60] mx-auto w-fit max-w-[calc(100%-2rem)] rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg print:hidden" role="alert">
      No activity — you will be logged out in <b>{left}s</b> for safety.{' '}
      <button className="font-semibold underline" onClick={() => { last.current = 0; window.dispatchEvent(new Event('mousedown')) }}>Stay signed in</button>
    </div>
  )
}
