import { useState } from 'react'
import type { Data, Transaction } from '../lib/types'
import type { Pending } from '../data/offline'
import { formatDate } from '../lib/dates'
import { ConfirmButton, Money, Sheet } from './kit'

interface Props {
  online: boolean; cloud: boolean; queue: Pending[]; data: Data
  onSync: () => void; onOpen: (t: Transaction) => void; onDiscard: (key: string) => void
}

/** Says what hasn't reached the database yet, and lets you fix it. */
export function SyncBar({ online, cloud, queue, data, onSync, onOpen, onDiscard }: Props) {
  const [open, setOpen] = useState(false)
  const failed = queue.filter((p) => p.error).length
  if (online && !queue.length) return null
  const count = `${queue.length} change${queue.length === 1 ? '' : 's'}`
  const text = !online ? `Offline${cloud ? (queue.length ? ` · ${count} waiting to sync` : ' · new transactions will sync later') : ''}`
    : failed ? `${failed} change${failed === 1 ? '' : 's'} couldn't sync` : `${count} waiting to sync`
  return (
    <>
      <button role="status" disabled={!queue.length} onClick={() => setOpen(true)}
        className={`mb-3 min-h-11 w-full rounded-xl border px-3 py-2 text-center text-sm ${failed ? 'border-neg text-neg' : 'border-line'}`}>
        {text}{queue.length > 0 && ' · View'}
      </button>
      {open && !!queue.length && (
        <Sheet title="Waiting to sync" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <p className="text-sm text-muted">Saved on this device only. Nothing is removed unless you discard it.</p>
            {queue.map((p) => {
              const tx = p.table === 'transactions' ? data.transactions.find((t) => t.id === p.row.id) : undefined
              return (
                <div key={p.key} className="card space-y-2">
                  {tx ? <p className="flex justify-between gap-2"><span className="min-w-0 truncate">{tx.merchant || tx.type} · {formatDate(tx.date)}</span><Money value={tx.amount} /></p>
                    : <p>{p.table === 'installments' ? 'Installment plan' : 'Recurring item'}</p>}
                  {p.error && <p className="text-sm text-neg">{p.error}</p>}
                  <div className="grid grid-cols-2 gap-2">
                    {tx ? <button className="btn" onClick={() => { setOpen(false); onOpen(tx) }}>Edit</button> : <span />}
                    <ConfirmButton label="Discard" confirmLabel="Tap to discard" onConfirm={() => onDiscard(p.key)} />
                  </div>
                </div>
              )
            })}
            <button className="btn-primary w-full" disabled={!online} onClick={onSync}>Sync now</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
