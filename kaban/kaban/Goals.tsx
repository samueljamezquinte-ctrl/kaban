import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import type { Data, Fund, FundEntry } from '../lib/types'
import type { Store } from '../data/store'
import { completionMonth, fundBalance, requiredMonthly } from '../lib/planning'
import { isDebt } from '../lib/finance'
import { evaluateAmount, toInput } from '../lib/money'
import { formatDate, manilaNow, monthLabel } from '../lib/dates'
import { Bar, ConfirmButton, Money, Sheet, useSave } from '../ui/kit'

type Write = (work: () => Promise<void>) => Promise<void>
interface Props { data: Data; store: Store; write: Write }

export function Goals({ data, store, write }: Props) {
  const [kind, setKind] = useState<Fund['kind']>('goal')
  const [openId, setOpenId] = useState('')
  const [editing, setEditing] = useState<{ fund: Fund | null } | null>(null)
  const today = manilaNow().date
  const list = data.funds.filter((f) => f.kind === kind).sort((a, b) => a.name.localeCompare(b.name))
  const active = list.filter((f) => f.status !== 'archived')
  const archived = list.filter((f) => f.status === 'archived')
  const opened = data.funds.find((f) => f.id === openId)

  const card = (f: Fund) => {
    const bal = fundBalance(data, f.id)
    const pct = Math.floor((Math.max(0, bal) * 100) / f.target_amount)
    return (
      <button key={f.id} className="card block w-full text-left" onClick={() => setOpenId(f.id)}>
        <span className="flex justify-between gap-2">
          <span className="min-w-0 truncate font-medium">{f.name}</span>
          <span className="text-sm text-muted">{f.status === 'paused' ? 'Paused · ' : ''}{pct}%</span>
        </span>
        <Bar percent={pct} />
        <span className="mt-2 flex flex-wrap justify-between gap-x-2 text-sm">
          <span><Money value={bal} className="font-semibold" /> of <Money value={f.target_amount} /></span>
          <span className="text-muted">Left <Money value={Math.max(0, f.target_amount - bal)} /></span>
        </span>
        <span className="block text-sm text-muted">
          <Money value={f.monthly_contribution} /> a month{f.target_date ? ` · by ${formatDate(f.target_date)}` : ''}
        </span>
        {f.target_date && bal < f.target_amount && (
          <span className="block text-sm text-muted">Needs <Money value={requiredMonthly(f.target_amount, bal, f.target_date, today)} /> a month to arrive on time</span>
        )}
      </button>
    )
  }

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Goals</h1>
      <div className="grid grid-cols-2 gap-2">
        {([['goal', 'Savings goals'], ['sinking', 'Sinking funds']] as const).map(([k, label]) => (
          <button key={k} className={kind === k ? 'btn-primary' : 'btn'} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-muted">{kind === 'goal' ? 'Money you are building up.' : 'Money put aside for costs you know are coming.'} It stays in your accounts; this only earmarks it.</p>
      {active.map(card)}
      <button className="btn w-full" onClick={() => setEditing({ fund: null })}><Plus size={18} /> Add {kind === 'goal' ? 'goal' : 'sinking fund'}</button>
      {!!archived.length && <details><summary className="min-h-11 text-muted">Archived ({archived.length})</summary><div className="space-y-3">{archived.map(card)}</div></details>}
      {opened && !editing && <FundDetail data={data} fund={opened} store={store} write={write}
        onEdit={() => setEditing({ fund: opened })} onClose={() => setOpenId('')} />}
      {editing && <FundForm data={data} kind={kind} initial={editing.fund} store={store} write={write} onClose={() => setEditing(null)} />}
    </div>
  )
}

function FundForm({ data, kind, initial, store, write, onClose }: Props & { kind: Fund['kind']; initial: Fund | null; onClose: () => void }) {
  const [f, setF] = useState<Fund>(() => initial ?? {
    id: crypto.randomUUID(), kind, name: '', target_amount: 0, target_date: null, monthly_contribution: 0,
    account_id: data.accounts.find((a) => !a.archived && !isDebt(a))?.id ?? null, status: 'active',
  })
  const [target, setTarget] = useState(initial ? toInput(initial.target_amount) : '')
  const [monthly, setMonthly] = useState(initial ? toInput(initial.monthly_contribution) : '')
  const [start, setStart] = useState('')
  const [entryId] = useState(() => crypto.randomUUID())
  const { error, setError, busy, run } = useSave()
  const today = manilaNow().date
  const targetValue = evaluateAmount(target)
  const have = (initial ? fundBalance(data, initial.id) : evaluateAmount(start) ?? 0)
  const needed = targetValue && f.target_date ? requiredMonthly(targetValue, have, f.target_date, today) : null

  function submit(e: FormEvent) {
    e.preventDefault()
    const m = monthly.trim() ? evaluateAmount(monthly) : 0
    const s = start.trim() ? evaluateAmount(start) : 0
    if (!f.name.trim()) return setError('Give it a name.')
    if (!targetValue || targetValue <= 0) return setError('Enter a target amount.')
    if (m === null || m < 0 || s === null || s < 0) return setError('Enter valid amounts.')
    run(() => write(async () => {
      await store.put('funds', [{ ...f, name: f.name.trim(), target_amount: targetValue, monthly_contribution: m }])
      if (!initial && s) await store.put('fund_entries', [{ id: entryId, fund_id: f.id, amount: s, date: today, note: 'Starting amount' }])
    }), onClose)
  }

  return (
    <Sheet title={`${initial ? 'Edit' : 'New'} ${f.kind === 'goal' ? 'goal' : 'sinking fund'}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">Name</span>
          <input className="field" maxLength={80} value={f.name} placeholder={f.kind === 'goal' ? 'e.g. Emergency fund' : 'e.g. Christmas gifts'} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="block"><span className="label">Target amount (₱)</span>
          <input className="field" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        <label className="block"><span className="label">Target date (optional)</span>
          <input type="date" className="field" value={f.target_date ?? ''} onChange={(e) => setF({ ...f, target_date: e.target.value || null })} /></label>
        <label className="block"><span className="label">Monthly contribution (₱)</span>
          <input className="field" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
        {needed !== null && <button type="button" className="btn w-full text-sm" onClick={() => setMonthly(toInput(needed))}>Use what's needed: <Money value={needed} /></button>}
        <label className="block"><span className="label">Where the money is kept</span>
          <select className="field" value={f.account_id ?? ''} onChange={(e) => setF({ ...f, account_id: e.target.value || null })}>
            <option value="">Not assigned</option>
            {data.accounts.filter((a) => (!a.archived && !isDebt(a)) || a.id === f.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
        {!initial && <label className="block"><span className="label">Already set aside (₱)</span>
          <input className="field" inputMode="decimal" placeholder="0.00" value={start} onChange={(e) => setStart(e.target.value)} /></label>}
        {error && <p role="alert" className="text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Save</button>
      </form>
    </Sheet>
  )
}

function FundDetail({ data, fund, store, write, onEdit, onClose }: Props & { fund: Fund; onEdit: () => void; onClose: () => void }) {
  const today = manilaNow().date
  const [amount, setAmount] = useState('')
  const [source, setSource] = useState('')
  const [what, setWhat] = useState(fund.monthly_contribution ? toInput(fund.monthly_contribution) : '')
  const [newId, setNewId] = useState(() => crypto.randomUUID())
  const { error, setError, busy, run } = useSave()
  const bal = fundBalance(data, fund.id)
  const monthly = evaluateAmount(what) ?? 0
  const done = completionMonth(fund.target_amount, bal, monthly, today)
  const home = data.accounts.find((a) => a.id === fund.account_id)
  const history = [
    ...data.fund_entries.filter((e) => e.fund_id === fund.id).map((e) => ({ ...e, entry: true })),
    ...data.transactions.filter((t) => t.fund_id === fund.id).map((t) => ({
      id: t.id, date: t.date, entry: false, note: t.merchant || (t.type === 'expense' ? 'Paid from fund' : 'Transfer'),
      amount: t.type === 'expense' || t.fund_withdraw ? -t.amount : t.amount,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date))

  function move(withdraw: boolean) {
    const v = evaluateAmount(amount)
    if (!v || v <= 0) return setError('Enter an amount.')
    if (withdraw && v > bal) return setError("That's more than is set aside.")
    if (source && !home) return setError('Assign this fund to an account first (Edit).')
    run(() => write(async () => {
      if (!source) {
        const entry: FundEntry = { id: newId, fund_id: fund.id, amount: withdraw ? -v : v, date: today, note: withdraw ? 'Withdrawal' : 'Contribution' }
        await store.put('fund_entries', [entry])
      } else {
        await store.saveTransaction({
          id: newId, type: 'transfer', amount: v, ...manilaNow(), account_id: withdraw ? home!.id : source,
          to_account_id: withdraw ? source : home!.id, category_id: null, merchant: '', payment_method: '',
          description: `${withdraw ? 'Withdrawal from' : 'Contribution to'} ${fund.name}`, notes: '', tags: [],
          fund_id: fund.id, fund_withdraw: withdraw,
        })
      }
    }), () => { setAmount(''); setNewId(crypto.randomUUID()) })
  }

  return (
    <Sheet title={fund.name} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-center"><Money value={bal} className="text-3xl font-bold" /><span className="block text-sm text-muted">of <Money value={fund.target_amount} />{home ? ` · kept in ${home.name}` : ''}</span></p>
        {fund.status !== 'archived' && (
          <div className="card space-y-3">
            <input className="field" inputMode="decimal" placeholder="Amount (₱)" aria-label="Contribution amount" value={amount} onChange={(e) => { setAmount(e.target.value); setError('') }} />
            <label className="block"><span className="label">Also move money between accounts?</span>
              <select className="field" value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="">No, just earmark it</option>
                {data.accounts.filter((a) => !a.archived && !isDebt(a) && a.id !== fund.account_id).map((a) => <option key={a.id} value={a.id}>Yes, with {a.name}</option>)}
              </select></label>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-primary" disabled={busy} onClick={() => move(false)}>Add money</button>
              <button className="btn" disabled={busy} onClick={() => move(true)}>Withdraw</button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-center text-neg">{error}</p>}
        <div className="card space-y-2">
          <p className="font-medium">Forecast</p>
          <label className="block"><span className="label">If you add each month (₱)</span>
            <input className="field" inputMode="decimal" value={what} onChange={(e) => setWhat(e.target.value)} /></label>
          {[6, 12, 24].map((n) => (
            <p key={n} className="flex justify-between text-sm"><span>In {n} months</span><Money value={bal + monthly * n} /></p>
          ))}
          <p className="text-sm font-medium">{bal >= fund.target_amount ? 'Target reached.' : done ? `Target reached around ${monthLabel(done)}.` : 'Enter a monthly amount to see a date.'}</p>
        </div>
        <div className="card">
          <p className="font-medium">History</p>
          {!history.length && <p className="text-sm text-muted">Nothing yet.</p>}
          {history.map((h) => (
            <div key={h.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{formatDate(h.date)} · {h.note}</span>
              <Money value={h.amount} sign />
              {h.entry && <button className="min-h-11 px-1 text-neg" disabled={busy} aria-label={`Remove entry ${h.note}`} onClick={() => run(() => write(() => store.remove('fund_entries', h.id)))}>✕</button>}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={onEdit}>Edit</button>
          {fund.status !== 'archived'
            ? <button className="btn" disabled={busy} onClick={() => run(() => write(() => store.put('funds', [{ ...fund, status: fund.status === 'paused' ? 'active' : 'paused' }])))}>{fund.status === 'paused' ? 'Resume' : 'Pause'}</button>
            : <button className="btn" disabled={busy} onClick={() => run(() => write(() => store.put('funds', [{ ...fund, status: 'active' }])))}>Restore</button>}
        </div>
        {fund.status !== 'archived' && <ConfirmButton label="Archive" confirmLabel="Tap again: its money is no longer set aside" disabled={busy}
          onConfirm={() => run(() => write(() => store.put('funds', [{ ...fund, status: 'archived' }])), onClose)} />}
        <ConfirmButton label="Delete" confirmLabel="Tap again to delete (transactions stay)" disabled={busy}
          onConfirm={() => run(() => write(() => store.remove('funds', fund.id)), onClose)} />
      </div>
    </Sheet>
  )
}
