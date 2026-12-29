import { useState, type PointerEvent } from 'react'
import { ChevronDown, ChevronLeft, GripVertical, Pencil, Plus } from 'lucide-react'
import type { Category, Data } from '../lib/types'
import { ConfirmButton, Sheet } from '../ui/kit'

interface Props {
  data: Data
  onSave: (c: Category[]) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onBack: () => void
}

/** Moves one item and renumbers, returning only the rows whose position changed. */
export function reorder(siblings: Category[], fromId: string, toId: string): Category[] {
  const list = [...siblings]
  const from = list.findIndex((c) => c.id === fromId), to = list.findIndex((c) => c.id === toId)
  if (from < 0 || to < 0 || from === to) return []
  list.splice(to, 0, ...list.splice(from, 1))
  return list.map((c, i) => ({ ...c, sort_order: i })).filter((c) => siblings.find((s) => s.id === c.id)!.sort_order !== c.sort_order)
}

export function Categories({ data, onSave, onDelete, onBack }: Props) {
  const [kind, setKind] = useState<Category['kind']>('expense')
  const [expanded, setExpanded] = useState('')
  const [editing, setEditing] = useState<{ c: Category; isNew: boolean } | null>(null)
  const [drag, setDrag] = useState('')
  const [error, setError] = useState('')
  const siblings = (parent: string | null) =>
    data.categories.filter((c) => c.kind === kind && c.parent_id === parent).sort((a, b) => a.sort_order - b.sort_order)

  const attempt = async (work: () => Promise<void>) => {
    setError('')
    try { await work(); setEditing(null) } catch (e) { setError(`Not saved. ${(e as Error).message}`) }
  }
  const create = (parent_id: string | null) => {
    const last = siblings(parent_id).at(-1)?.sort_order ?? -1
    setEditing({ isNew: true, c: { id: crypto.randomUUID(), parent_id, kind, name: '', sort_order: last + 1 } })
  }

  // Drag by the handle. Works with a finger or a mouse.
  const drop = (e: PointerEvent, c: Category) => {
    setDrag('')
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cat]')?.dataset.cat
    if (!target) return
    const changed = reorder(siblings(c.parent_id), c.id, target)
    if (changed.length) attempt(() => onSave(changed))
  }

  const row = (c: Category) => (
    <div data-cat={c.id} className={`flex min-h-12 items-center ${drag === c.id ? 'opacity-40' : ''}`}>
      <button className="icon-btn cursor-grab touch-none text-muted" aria-label={`Drag ${c.name}, or use arrow keys`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(c.id) }}
        onPointerUp={(e) => drop(e, c)} onPointerCancel={() => setDrag('')}
        onKeyDown={(e) => {
          const list = siblings(c.parent_id)
          const next = list[list.findIndex((x) => x.id === c.id) + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)]
          if (next && next.id !== c.id) { e.preventDefault(); attempt(() => onSave(reorder(list, c.id, next.id))) }
        }}>
        <GripVertical size={18} />
      </button>
      {c.parent_id ? <span className="flex-1">{c.name}</span> : (
        <button className="flex min-h-12 flex-1 items-center gap-1 text-left font-medium" aria-expanded={expanded === c.id}
          onClick={() => setExpanded(expanded === c.id ? '' : c.id)}>
          {c.name}<ChevronDown size={14} className={expanded === c.id ? 'rotate-180' : ''} />
        </button>
      )}
      <button className="icon-btn text-muted" aria-label={`Edit ${c.name}`} onClick={() => setEditing({ c, isNew: false })}><Pencil size={16} /></button>
    </div>
  )

  return (
    <div className="space-y-3">
      <header className="flex items-center gap-1">
        <button className="icon-btn" onClick={onBack} aria-label="Back"><ChevronLeft /></button>
        <h1 className="text-2xl font-bold">Categories</h1>
      </header>
      <div className="grid grid-cols-2 gap-2">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} className={`${kind === k ? 'btn-primary' : 'btn'} capitalize`} onClick={() => setKind(k)}>{k}</button>
        ))}
      </div>
      <p className="text-sm text-muted">Tap a category to see its subcategories. Drag the dots to reorder.</p>
      {error && <p role="alert" className="text-neg">{error}</p>}
      {siblings(null).map((p) => (
        <div key={p.id} className="card !p-2">
          {row(p)}
          {expanded === p.id && (
            <div className="ml-6 border-l border-line pl-2">
              {siblings(p.id).map((c) => <div key={c.id}>{row(c)}</div>)}
              <button className="flex min-h-11 items-center gap-2 pl-3 text-sm text-accent" onClick={() => create(p.id)}><Plus size={16} /> Add subcategory</button>
            </div>
          )}
        </div>
      ))}
      <button className="btn w-full" onClick={() => create(null)}><Plus size={18} /> Add category</button>

      {editing && (
        <Sheet title={editing.isNew ? 'New category' : 'Edit category'} onClose={() => setEditing(null)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault()
            const name = editing.c.name.trim()
            if (!name) return setError('Give it a name.')
            attempt(() => onSave([{ ...editing.c, name }]))
          }}>
            <input className="field" autoFocus maxLength={60} aria-label="Category name" placeholder="Name" value={editing.c.name}
              onChange={(e) => setEditing({ ...editing, c: { ...editing.c, name: e.target.value } })} />
            {error && <p role="alert" className="text-neg">{error}</p>}
            <button className="btn-primary w-full">Save</button>
            {!editing.isNew && <>
              <p className="text-sm text-muted">Deleting keeps your transactions; they become Uncategorized.{!editing.c.parent_id && ' Its subcategories are deleted too.'}</p>
              <ConfirmButton label="Delete category" confirmLabel="Tap again to delete" onConfirm={() => attempt(() => onDelete(editing.c.id))} />
            </>}
          </form>
        </Sheet>
      )}
    </div>
  )
}
