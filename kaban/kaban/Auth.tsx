import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

interface Props { db: SupabaseClient | null; recovery: boolean; onRecovered: () => void; onSample: () => void }

export function Auth({ db, recovery, onRecovered, onSample }: Props) {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!db) return
    setBusy(true)
    setMessage('')
    const redirect = window.location.origin
    const { data, error } = recovery ? await db.auth.updateUser({ password })
      : mode === 'in' ? await db.auth.signInWithPassword({ email, password })
      : mode === 'up' ? await db.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
      : await db.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    setBusy(false)
    if (error) setMessage(error.message)
    else if (recovery) onRecovered()
    else if (mode === 'forgot') setMessage('Check your email for a reset link.')
    else if (mode === 'up' && !(data && 'session' in data && data.session)) setMessage('Check your email and tap the confirmation link, then sign in.')
  }

  const title = recovery ? 'Set a new password' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Reset password'
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <div className="text-center">
        <img src="/icons/icon-192.png" alt="" className="mx-auto mb-3 size-20 rounded-2xl" />
        <h1 className="text-3xl font-bold">Kaban</h1>
        <p className="text-muted">Your money, in one calm place.</p>
      </div>
      {db ? (
        <form onSubmit={submit} className="space-y-3">
          <h2 className="font-semibold">{title}</h2>
          {!recovery && <input className="field" type="email" required autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          {(recovery || mode !== 'forgot') && <input className="field" type="password" required minLength={8} placeholder="Password (8+ characters)" aria-label="Password"
            autoComplete={mode === 'in' && !recovery ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}
          {message && <p role="status" className="text-sm">{message}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : title}</button>
          {!recovery && (
            <div className="flex justify-between text-sm text-accent">
              <button type="button" className="min-h-11" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMessage('') }}>{mode === 'in' ? 'Create account' : 'Back to sign in'}</button>
              {mode === 'in' && <button type="button" className="min-h-11" onClick={() => { setMode('forgot'); setMessage('') }}>Forgot password?</button>}
            </div>
          )}
        </form>
      ) : <p className="card text-sm">Cloud sync isn't set up yet. Follow the README to connect Supabase. You can try the app with sample data now.</p>}
      {!recovery && <button className="btn w-full" onClick={onSample}>Explore with sample data</button>}
    </main>
  )
}
