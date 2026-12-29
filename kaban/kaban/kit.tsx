import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, X, ArrowLeftRight, ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react'
import { formatPeso } from '../lib/money'
import { monthLabel, shiftMonth } from '../lib/dates'
import type { Data, Transaction } from '../lib/types'

export const HideContext = createContext(false)

export function Money({ value, sign, className = '' }: { value: number; sign?: boolean; className?: string }) {
  const hidden = useContext(HideContext)
  return <span className={`whitespace-nowrap ${className}`}>{hidden ? '₱••••••' : formatPeso(value, { sign })}</span>
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.body.style.overflow = before }
  }, [])
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl bg-bg px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] outline-none">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-bg py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={22} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center justify-between">
      <button className="icon-btn" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft /></button>
      <h2 className="font-semibold">{monthLabel(month)}</h2>
      <button className="icon-btn" onClick={() => onChange(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight /></button>
    </div>
  )
}

/** A delete/confirm button that needs a second tap. */
export function ConfirmButton({ label, confirmLabel, onConfirm, disabled }:
  { label: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  return (
    <button type="button" className="btn w-full text-neg" disabled={disabled}
      onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirmLabel : label}
    </button>
  )
}

export function TxRow({ tx, data, onClick, perspective }:
  { tx: Transaction; data: Data; onClick: () => void; perspective?: string }) {
  const account = data.accounts.find((a) => a.id === tx.account_id)?.name ?? '?'
  const to = data.accounts.find((a) => a.id === tx.to_account_id)?.name
  const cat = data.categories.find((c) => c.id === tx.category_id)?.name
  const toType = data.accounts.find((a) => a.id === tx.to_account_id)?.type
  const title = tx.merchant || tx.description ||
    (tx.type === 'transfer' ? (toType === 'credit' ? 'Card payment' : toType === 'loan' ? 'Loan payment' : 'Transfer') : tx.type === 'adjustment' ? 'Balance adjustment' : cat ?? 'Uncategorized')
  const sub = tx.type === 'transfer' ? `${account} → ${to}` :
    [tx.type === 'adjustment' ? null : cat ?? 'Uncategorized', account].filter(Boolean).join(' · ')
  const Icon = { expense: ArrowUpRight, income: ArrowDownLeft, transfer: ArrowLeftRight, adjustment: Scale }[tx.type]
  let value = tx.type === 'expense' ? -tx.amount : tx.amount
  if (tx.type === 'transfer' && perspective === tx.account_id) value = -tx.amount
  return (
    <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-soft text-accent"><Icon size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-sm text-muted">{sub}</span>
        {tx.pending && <span className={`block text-sm font-medium ${tx.pending === 'waiting' ? 'text-accent' : 'text-neg'}`}>{tx.pending === 'waiting' ? 'Waiting to sync' : "Couldn't sync"}</span>}
      </span>
      <Money value={value} sign={tx.type !== 'transfer' || !!perspective}
        className={value > 0 && tx.type === 'income' ? 'font-semibold text-accent' : 'font-medium'} />
    </button>
  )
}

export function Bar({ percent, warn }: { percent: number; warn?: boolean }) {
  return (
    <span role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="mt-1 block h-2 rounded-full bg-soft">
      <span className={`block h-full rounded-full ${warn ? 'bg-neg' : 'bg-accent'}`} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </span>
  )
}

/** Runs a save and shows why if it fails. */
export function useSave() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(work: () => Promise<unknown>, done?: () => void) {
    setBusy(true)
    setError('')
    try { await work(); setBusy(false); done?.() }
    catch (e) { setError(`Not saved. ${(e as Error).message}`); setBusy(false) }
  }
  return { error, setError, busy, run }
}

export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="flex items-center gap-1">
      <button className="icon-btn" onClick={onBack} aria-label="Back"><ChevronLeft /></button>
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  )
}
