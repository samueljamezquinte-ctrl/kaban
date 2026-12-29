import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import type { Data, Transaction } from '../lib/types'
import type { Store } from '../data/store'
import { findDuplicates, guessMapping, importIds, parseCsv, parseRows, suggestCategory, type Cell, type DateOrder, type Duplicate, type Mapping, type ParsedRow } from '../lib/importer'
import { makeBackup, parseBackup, planRestore, TABLES } from '../lib/backup'
import { buildSheet, DATASETS, toCsv, toJson, toPdf, toXlsx, type Dataset } from '../lib/exporter'
import { isDebt } from '../lib/finance'
import { formatDate, manilaNow, monthLabel, shiftMonth } from '../lib/dates'
import { activeMonths } from '../lib/reports'
import { ConfirmButton, Money, ScreenHeader, useSave } from '../ui/kit'

interface Props { data: Data; store: Store; write: (work: () => Promise<void>) => Promise<void>; onBack: () => void; sample: boolean }

export default function ImportExport({ data, store, write, onBack, sample }: Props) {
  const [tab, setTab] = useState<'import' | 'export' | 'backup'>('import')
  return (
    <div className="space-y-3">
      <ScreenHeader title="Import and export" onBack={onBack} />
      <div className="grid grid-cols-3 gap-2">
        {(['import', 'export', 'backup'] as const).map((k) => (
          <button key={k} className={`${tab === k ? 'btn-primary' : 'btn'} capitalize`} onClick={() => setTab(k)}>{k}</button>
        ))}
      </div>
      {tab === 'import' && <Import data={data} store={store} write={write} />}
      {tab === 'export' && <Export data={data} />}
      {tab === 'backup' && <Backup data={data} store={store} write={write} sample={sample} />}
    </div>
  )
}

/** Creates the file first, then saves on a second tap (iPhone only allows sharing straight from a tap). */
function SaveFile({ file }: { file: File }) {
  const [url] = useState(() => URL.createObjectURL(file))
  const share = /iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })
  const label = `${share ? 'Save or share' : 'Download'} ${file.name.split('.').pop()!.toUpperCase()} file`
  return (
    <>
      {share
        ? <button className="btn-primary w-full" onClick={() => navigator.share({ files: [file] }).catch(() => {})}><Download size={18} /> {label}</button>
        : <a className="btn-primary w-full" href={url} download={file.name}><Download size={18} /> {label}</a>}
      <p className="break-all text-center text-sm text-muted">{file.name}</p>
    </>
  )
}

function Export({ data }: { data: Data }) {
  const today = manilaNow().date
  const [kind, setKind] = useState<Dataset>('transactions')
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'json' | 'pdf'>('csv')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [file, setFile] = useState<File | null>(null)
  const { error, busy, run } = useSave()
  const months = [...new Set([...activeMonths(data, today), shiftMonth(today.slice(0, 7), -1)])].sort().reverse()
  const needsMonth = kind === 'month' || kind === 'budgets' || kind === 'year'

  const create = () => run(async () => {
    const sheet = buildSheet(data, kind, month, today)
    const blob = format === 'xlsx' ? await toXlsx(sheet) : format === 'pdf' ? await toPdf(sheet)
      : new Blob([format === 'csv' ? toCsv(sheet) : toJson(sheet)], { type: format === 'csv' ? 'text/csv' : 'application/json' })
    const suffix = kind === 'year' ? month.slice(0, 4) : needsMonth ? month : today
    setFile(new File([blob], `kaban-${kind}-${suffix}.${format}`, { type: blob.type }))
  })

  return (
    <div className="card space-y-3">
      <label className="block"><span className="label">What to export</span>
        <select className="field" value={kind} onChange={(e) => { setKind(e.target.value as Dataset); setFile(null) }}>
          {Object.entries(DATASETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      {needsMonth && <label className="block"><span className="label">{kind === 'year' ? 'Year (pick any month in it)' : 'Month'}</span>
        <select className="field" value={month} onChange={(e) => { setMonth(e.target.value); setFile(null) }}>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>}
      <label className="block"><span className="label">File type</span>
        <select className="field" value={format} onChange={(e) => { setFormat(e.target.value as typeof format); setFile(null) }}>
          <option value="csv">CSV</option><option value="xlsx">Excel (XLSX)</option><option value="pdf">PDF</option><option value="json">JSON</option>
        </select></label>
      {error && <p role="alert" className="text-neg">{error}</p>}
      <button className="btn w-full" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create file'}</button>
      {file && <SaveFile key={file.name + file.size + file.lastModified} file={file} />}
      <p className="text-sm text-muted">Exported files are not protected by a password. Keep them somewhere private.</p>
    </div>
  )
}

function Backup({ data, store, write, sample }: Pick<Props, 'data' | 'store' | 'write' | 'sample'>) {
  const [file, setFile] = useState<File | null>(null)
  const [incoming, setIncoming] = useState<Data | null>(null)
  const [replace, setReplace] = useState(false)
  const [done, setDone] = useState('')
  const { error, setError, busy, run } = useSave()
  const plan = incoming ? planRestore(data, incoming, replace) : null

  const restore = () => run(() => write(async () => {
    for (const table of TABLES) if (plan!.plan[table].length) await store.put(table, plan!.plan[table] as never)
  }), () => { setDone(`Restored: ${plan!.added} added, ${plan!.replaced} replaced.`); setIncoming(null) })

  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <h2 className="font-semibold">Back up everything</h2>
        <p className="text-sm text-muted">One file with all your {sample ? 'sample ' : ''}records. Save it to Files or iCloud, about once a month.</p>
        <button className="btn w-full" onClick={() => setFile(new File([makeBackup(data)], `kaban-backup-${manilaNow().date}.json`, { type: 'application/json' }))}>Create backup</button>
        {file && <SaveFile key={file.lastModified} file={file} />}
      </div>
      <div className="card space-y-3">
        <h2 className="font-semibold">Restore a backup</h2>
        <label className="btn w-full"><Upload size={18} /> Choose backup file
          <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setDone(''); setError('')
            try { setIncoming(parseBackup(await f.text())) } catch (x) { setIncoming(null); setError((x as Error).message) }
          }} /></label>
        {plan && (
          <>
            <p className="text-sm">{plan.added} record{plan.added === 1 ? '' : 's'} missing here will be added{replace ? ` and ${plan.replaced} changed ones will be replaced` : ''}. Nothing is deleted.</p>
            <label className="flex min-h-11 items-center justify-between gap-3"><span className="text-sm">Also replace records that changed since the backup</span>
              <input type="checkbox" className="size-6 shrink-0 accent-(--accent)" checked={replace} onChange={(e) => setReplace(e.target.checked)} /></label>
            <ConfirmButton label="Restore" confirmLabel="Tap again to restore" disabled={busy || plan.added + plan.replaced === 0} onConfirm={restore} />
          </>
        )}
        {done && <p role="status">{done}</p>}
        {error && <p role="alert" className="text-neg">{error}</p>}
      </div>
    </div>
  )
}

interface Template { name: string; headers: string; mapping: Mapping }
const TEMPLATE_KEY = 'kaban-import-templates'
const loadTemplates = (): Template[] => { try { return JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? '[]') } catch { return [] } }
const signature = (rows: Cell[][], m: Mapping) => (rows[m.headerRow] ?? []).map((c) => String(c ?? '').trim().toLowerCase()).join('|')

interface Choice { type: 'expense' | 'income' | 'transfer' | 'skip'; category: string; other: string }
interface Review { rows: ParsedRow[]; ids: string[]; dups: Duplicate[]; choices: Choice[]; bad: number[] }

function Import({ data, store, write }: Pick<Props, 'data' | 'store' | 'write'>) {
  const accounts = data.accounts.filter((a) => !a.archived)
  const [rows, setRows] = useState<Cell[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '')
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [done, setDone] = useState('')
  const [templates, setTemplates] = useState(loadTemplates)
  const [templateName, setTemplateName] = useState('')
  const { error, setError, busy, run } = useSave()
  const account = data.accounts.find((a) => a.id === accountId)

  const autoMapping = (r: Cell[][], id: string) => {
    const card = data.accounts.find((a) => a.id === id)?.type === 'credit'
    const guess = guessMapping(r, card)
    const saved = templates.find((t) => t.headers === signature(r, guess))
    return saved ? saved.mapping : guess
  }

  async function open(f: File) {
    setDone(''); setError(''); setReview(null); setRows(null)
    try {
      if (f.size > 5_000_000) throw new Error('That file is over 5 MB. Split it into smaller periods.')
      let r: Cell[][]
      if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import('read-excel-file/browser')
        r = (await readSheet(f)) as Cell[][]
      } else if (/\.(csv|txt|tsv)$/i.test(f.name)) r = parseCsv(await f.text())
      else throw new Error('Choose a .csv or .xlsx file. Old .xls and PDF statements are not supported.')
      if (r.length < 2) throw new Error('No rows found in that file.')
      if (r.length > 3000) throw new Error('More than 3,000 rows. Split it into smaller periods.')
      setRows(r); setFileName(f.name); setMapping(autoMapping(r, accountId))
    } catch (x) { setError((x as Error).message) }
  }

  const preview = () => run(async () => {
    const { ok, bad } = parseRows(rows!, mapping!)
    if (!ok.length) throw new Error('No rows could be read. Check the columns and date order.')
    const ids = await importIds(accountId, ok)
    const dups = findDuplicates(data, accountId, ok, ids)
    const debt = account && isDebt(account)
    const choices = ok.map((r, i): Choice => ({
      // Money arriving on a card is usually your payment, not income, so you decide.
      type: dups[i] ? 'skip' : r.out ? 'expense' : debt ? 'skip' : 'income',
      category: suggestCategory(data, r) ?? '', other: '',
    }))
    setReview({ rows: ok, ids, dups, choices, bad })
  })

  const choose = (i: number, p: Partial<Choice>) => setReview((r) => r && { ...r, choices: r.choices.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  const sourceCategories = review ? [...new Set(review.rows.map((r) => r.category).filter(Boolean))] : []
  const chosen = review?.choices.filter((c) => c.type !== 'skip').length ?? 0

  function confirm() {
    const { rows: list, choices, ids } = review!
    const missing = choices.findIndex((c) => c.type === 'transfer' && !c.other)
    if (missing >= 0) return setError(`Row ${list[missing].line}: choose the other account for the transfer.`)
    const txs: Transaction[] = list.flatMap((r, i): Transaction[] => {
      const c = choices[i]
      if (c.type === 'skip') return []
      const transfer = c.type === 'transfer'
      return [{
        id: ids[i], type: c.type, amount: r.amount, date: r.date, time: '12:00',
        account_id: transfer && !r.out ? c.other : accountId, to_account_id: transfer ? (r.out ? c.other : accountId) : null,
        category_id: transfer ? null : data.categories.find((x) => x.id === c.category && x.kind === c.type)?.id ?? null,
        merchant: r.description.slice(0, 200), payment_method: '', description: '', notes: `Imported from ${fileName}`, tags: [], fund_id: null, fund_withdraw: false,
      }]
    })
    run(() => write(() => store.put('transactions', txs)), () => { setDone(`Imported ${txs.length} transaction${txs.length === 1 ? '' : 's'}.`); setReview(null); setRows(null) })
  }

  const column = (label: string, key: keyof Mapping, optional?: boolean) => (
    <label className="block"><span className="label">{label}</span>
      <select className="field" value={mapping![key] as number} onChange={(e) => { setMapping({ ...mapping!, [key]: Number(e.target.value) }); setReview(null) }}>
        {optional && <option value={-1}>None</option>}
        {(rows![mapping!.headerRow] ?? []).map((h, i) => <option key={i} value={i}>{String(h ?? '') || `Column ${i + 1}`}</option>)}
      </select></label>
  )

  if (!accounts.length) return <p className="card">Add an account first, then import into it.</p>

  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <label className="block"><span className="label">Import into account or card</span>
          <select className="field" value={accountId} onChange={(e) => { setAccountId(e.target.value); setReview(null); if (rows) setMapping(autoMapping(rows, e.target.value)) }}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
        <label className="btn w-full"><Upload size={18} /> Choose CSV or Excel file
          <input type="file" accept=".csv,.tsv,.txt,.xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f) }} /></label>
        {rows && <p className="text-sm text-muted">{fileName}</p>}
        {done && <p role="status">{done}</p>}
        {error && <p role="alert" className="text-neg">{error}</p>}
      </div>

      {rows && mapping && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Match the columns</h2>
          <label className="block"><span className="label">Row with the column titles</span>
            <select className="field" value={mapping.headerRow} onChange={(e) => { setMapping({ ...mapping, headerRow: Number(e.target.value) }); setReview(null) }}>
              {rows.slice(0, 20).map((r, i) => <option key={i} value={i}>{i + 1}: {r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ''))).join(' | ').slice(0, 40)}</option>)}
            </select></label>
          <div className="grid grid-cols-2 gap-3">
            {column('Date', 'date')}
            {column('Description', 'description')}
            {column('Amount (one column)', 'amount', true)}
            {column('Category', 'category', true)}
            {mapping.amount < 0 && column('Money out', 'debit', true)}
            {mapping.amount < 0 && column('Money in', 'credit', true)}
            <label className="col-span-2 block"><span className="label">Date order</span>
              <select className="field" value={mapping.dateOrder} onChange={(e) => { setMapping({ ...mapping, dateOrder: e.target.value as DateOrder }); setReview(null) }}>
                <option value="mdy">Month/Day/Year</option><option value="dmy">Day/Month/Year</option><option value="ymd">Year-Month-Day</option>
              </select></label>
            {mapping.amount >= 0 && <label className="col-span-2 block"><span className="label">A positive amount is</span>
              <select className="field" value={mapping.positiveIsExpense ? 'out' : 'in'} onChange={(e) => { setMapping({ ...mapping, positiveIsExpense: e.target.value === 'out' }); setReview(null) }}>
                <option value="out">Money spent</option><option value="in">Money received</option>
              </select></label>}
          </div>
          <div className="flex gap-2">
            <input className="field" placeholder="Template name (optional)" aria-label="Template name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} />
            <button className="btn shrink-0" disabled={!templateName.trim()} onClick={() => {
              const headers = signature(rows, mapping)
              const next = [...templates.filter((t) => t.headers !== headers), { name: templateName.trim(), headers, mapping }]
              setTemplates(next); setTemplateName('')
              try { localStorage.setItem(TEMPLATE_KEY, JSON.stringify(next)) } catch { /* private mode */ }
              setDone('Template saved on this device.')
            }}>Save</button>
          </div>
          <button className="btn-primary w-full" disabled={busy} onClick={preview}>Preview</button>
        </div>
      )}

      {review && (
        <>
          <div className="card space-y-3">
            <h2 className="font-semibold">Check before importing</h2>
            <p className="text-sm">{review.rows.length} rows read{review.bad.length ? `, ${review.bad.length} skipped as unreadable (line ${review.bad.slice(0, 8).join(', ')})` : ''}. {review.dups.filter(Boolean).length} possible duplicates are set to Skip.</p>
            {sourceCategories.map((name) => (
              <label key={name} className="block"><span className="label">File category “{name}” is</span>
                <select className="field" defaultValue="" onChange={(e) => review.rows.forEach((r, i) => { if (r.category === name) choose(i, { category: e.target.value }) })}>
                  <option value="">Keep suggestion</option>
                  {data.categories.map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
                </select></label>
            ))}
          </div>
          {review.rows.map((r, i) => {
            const c = review.choices[i]
            const imported = review.dups[i] === 'imported'
            return (
              <div key={review.ids[i]} className="card space-y-2 !p-3">
                <p className="flex justify-between gap-2"><span className="min-w-0 truncate font-medium">{r.description || 'No description'}</span><Money value={r.out ? -r.amount : r.amount} sign /></p>
                <p className="text-sm text-muted">{formatDate(r.date)}{review.dups[i] && ` · ${imported ? 'Already imported' : 'Looks like one you already have'}`}</p>
                {!imported && (
                  <div className="grid grid-cols-2 gap-2">
                    <select className="field" aria-label={`Type for row ${r.line}`} value={c.type} onChange={(e) => choose(i, { type: e.target.value as Choice['type'] })}>
                      <option value="skip">Skip</option>
                      <option value={r.out ? 'expense' : 'income'}>{r.out ? 'Expense' : 'Income'}</option>
                      <option value="transfer">{r.out ? 'Transfer to…' : 'Transfer from…'}</option>
                    </select>
                    {c.type === 'transfer' ? (
                      <select className="field" aria-label={`Other account for row ${r.line}`} value={c.other} onChange={(e) => choose(i, { other: e.target.value })}>
                        <option value="">Account…</option>
                        {accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    ) : c.type !== 'skip' && (
                      <select className="field" aria-label={`Category for row ${r.line}`} value={c.category} onChange={(e) => choose(i, { category: e.target.value })}>
                        <option value="">Uncategorized</option>
                        {data.categories.filter((x) => x.kind === c.type).map((x) => <option key={x.id} value={x.id}>{x.parent_id ? '— ' : ''}{x.name}</option>)}
                      </select>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          {error && <p role="alert" className="text-neg">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !chosen} onClick={confirm}>{busy ? 'Importing…' : `Import ${chosen} transaction${chosen === 1 ? '' : 's'}`}</button>
        </>
      )}
    </div>
  )
}
