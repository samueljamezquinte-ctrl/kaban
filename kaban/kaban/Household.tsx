import { useState } from 'react'
import type { Data } from '../lib/types'
import type { HouseholdApi } from '../data/cloud'
import { balances, isDebt } from '../lib/finance'
import { ConfirmButton, Money, ScreenHeader, useSave } from '../ui/kit'
import { ownersOf } from '../lib/owners'

interface Props {
  data: Data
  api: HouseholdApi | null // null in sample mode
  pending: number
  write: (work: () => Promise<void>) => Promise<void>
  saveAccount: (a: Data['accounts'][number]) => Promise<void>
  onBack: () => void
  onChanged: () => void
}

export default function Household({ data, api, pending, write, saveAccount, onBack, onChanged }: Props) {
  const people = data.people ?? []
  const me = people.find((p) => p.you)
  const partner = people.find((p) => !p.you)
  const [name, setName] = useState(me?.name ?? '')
  const [invite, setInvite] = useState('')
  const [code, setCode] = useState('')
  const { error, busy, run } = useSave()
  const owners = ownersOf(data)
  const bal = balances(data.accounts, data.transactions)

  const rename = () => run(() => write(async () => {
    const next = name.trim()
    if (!next || next.toLowerCase() === 'shared' || next.toLowerCase() === partner?.name.toLowerCase())
      throw new Error('Pick a different name.')
    await api!.setName(next)
    // Accounts labelled with your old name follow the new one.
    for (const a of data.accounts) if (a.owner_label === (me?.name || 'Me')) await saveAccount({ ...a, owner_label: next })
  }))

  return (
    <div className="space-y-3">
      <ScreenHeader title="Household" onBack={onBack} />
      {error && <p role="alert" className="text-neg">{error}</p>}
      {!api ? <p className="card">Sharing with a partner needs a real sign-in. The labels below work in sample mode.</p> : (
        <>
          <div className="card space-y-3">
            <p className="text-sm text-muted">Both people see <b>everything</b> in the household: all accounts, cards and transactions. Labels below organise it; they don't hide it.</p>
            <label className="block"><span className="label">Your name</span>
              <input className="field" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn w-full" disabled={busy || !name.trim() || name.trim() === me?.name} onClick={rename}>Save name</button>
            {people.map((p) => (
              <p key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.name || '(no name yet)'}{p.you && ' (you)'}</span><span className="text-sm text-muted">{p.role === 'owner' ? 'Owner' : 'Member'}</span></p>
            ))}
          </div>

          {people.length < 2 && me?.role === 'owner' && (
            <div className="card space-y-3">
              <h2 className="font-semibold">Invite your partner</h2>
              <p className="text-sm text-muted">They create their own sign-in in Kaban, then enter this code here. It works once, for 48 hours. Share it only with them.</p>
              <button className="btn w-full" disabled={busy || !me.name} onClick={() => run(async () => setInvite(await api.invite()))}>Create invite code</button>
              {!me.name && <p className="text-sm text-muted">Save your name first.</p>}
              {invite && <p className="select-all text-center text-2xl font-bold tracking-widest">{invite}</p>}
            </div>
          )}

          {people.length < 2 && (
            <div className="card space-y-3">
              <h2 className="font-semibold">Join your partner</h2>
              <p className="text-sm text-muted">Only for a new sign-in with no records of its own.</p>
              <label className="block"><span className="label">Invite code</span>
                <input className="field" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <ConfirmButton label="Join household" confirmLabel="Tap again: you will both see everything" disabled={busy || !code.trim() || pending > 0}
                onConfirm={() => run(() => api.join(code), onChanged)} />
              {pending > 0 && <p className="text-sm text-muted">Sync your waiting entries first.</p>}
            </div>
          )}

          {partner && me && (
            <div className="card space-y-2">
              <p className="text-sm text-muted">{me.role === 'owner' ? 'Removing them' : 'Leaving'} keeps all shared records with the household owner.</p>
              <ConfirmButton label={me.role === 'owner' ? `Remove ${partner.name || 'partner'}` : 'Leave household'} confirmLabel="Tap again to confirm" disabled={busy || pending > 0}
                onConfirm={() => run(() => api.end(me.role === 'owner' ? partner.id : me.id), onChanged)} />
            </div>
          )}
        </>
      )}

      <div className="card space-y-3">
        <h2 className="font-semibold">Who each account belongs to</h2>
        {data.accounts.filter((a) => !a.archived).map((a) => (
          <label key={a.id} className="block"><span className="label">{a.name}</span>
            <select className="field" value={a.owner_label} disabled={busy} onChange={(e) => run(() => write(() => saveAccount({ ...a, owner_label: e.target.value })))}>
              {[...new Set([...owners, a.owner_label])].map((o) => <option key={o} value={o}>{o || 'Not set'}</option>)}
            </select></label>
        ))}
      </div>

      <div className="card">
        <h2 className="mb-1 font-semibold">Net worth by owner</h2>
        {[...new Set(data.accounts.map((a) => a.owner_label))].map((o) => (
          <p key={o} className="flex justify-between gap-2 py-1"><span>{o || 'Not set'}</span>
            <Money value={data.accounts.filter((a) => a.owner_label === o).reduce((s, a) => s + (bal.get(a.id) ?? 0), 0)} /></p>
        ))}
        <p className="flex justify-between gap-2 border-t border-line pt-2 font-semibold"><span>Household</span>
          <Money value={data.accounts.reduce((s, a) => s + (bal.get(a.id) ?? 0), 0)} /></p>
        {data.accounts.some(isDebt) && <p className="mt-1 text-sm text-muted">Cards and loans are subtracted.</p>}
      </div>
    </div>
  )
}
