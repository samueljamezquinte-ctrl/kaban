import { useContext, useState, type ReactNode } from 'react'
import { Bar as Column, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Data } from '../lib/types'
import { activeMonths, change, monthReport, positionAt, yearReport } from '../lib/reports'
import { ownersOf, rangeReport } from '../lib/owners'
import { toCsv } from '../lib/exporter'
import { fundBalance } from '../lib/planning'
import { cardSummary } from '../lib/cards'
import { formatPeso } from '../lib/money'
import { manilaNow, monthLabel, shiftMonth } from '../lib/dates'
import { Bar, HideContext, Money, ScreenHeader } from '../ui/kit'

const short = (centavos: number) => {
  const p = centavos / 100
  return Math.abs(p) >= 1e6 ? `${+(p / 1e6).toFixed(1)}M` : Math.abs(p) >= 1e3 ? `${+(p / 1e3).toFixed(1)}k` : String(Math.round(p))
}

interface Series { key: string; name: string; color: string }
type Point = { month: string } & Record<string, string | number>

function Chart({ title, points, series, line }: { title: string; points: Point[]; series: Series[]; line?: boolean }) {
  const hidden = useContext(HideContext)
  const rows = points.map((p) => ({ ...p, label: monthLabel(p.month).slice(0, 3) }))
  const common = [
    <CartesianGrid key="g" vertical={false} stroke="var(--line)" />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />,
    <YAxis key="y" width={42} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={(v) => (hidden ? '••' : short(v))} />,
    <Tooltip key="t" cursor={{ fill: 'var(--accent-soft)' }} contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12 }}
      labelStyle={{ color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} formatter={(v) => (hidden ? '₱••••' : formatPeso(Number(v)))} />,
  ]
  return (
    <section className="card">
      <h2 className="font-semibold">{title}</h2>
      {series.length > 1 && <p className="flex gap-4 text-sm text-muted">{series.map((s) => (
        <span key={s.key} className="flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>
      ))}</p>}
      <div className="mt-2 h-48" role="img" aria-label={`${title} chart. Figures are listed below.`}>
        <ResponsiveContainer width="100%" height="100%">
          {line ? (
            <LineChart data={rows} margin={{ top: 8, right: 8 }}>
              {common}
              {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 4, fill: s.color }} isAnimationActive={false} />)}
            </LineChart>
          ) : (
            <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8 }}>
              {common}
              {series.map((s) => <Column key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <details>
        <summary className="min-h-11 content-center text-sm text-accent">Show figures</summary>
        {points.map((p) => (
          <p key={p.month} className="flex justify-between gap-2 py-1 text-sm">
            <span>{monthLabel(p.month)}</span>
            <span className="text-right">{series.map((s) => <span key={s.key} className="block">{series.length > 1 && `${s.name} `}<Money value={Number(p[s.key])} /></span>)}</span>
          </p>
        ))}
      </details>
    </section>
  )
}

const Stat = ({ label, children }: { label: string; children: ReactNode }) =>
  <p className="flex justify-between gap-2 py-1"><span className="text-muted">{label}</span><span className="text-right">{children}</span></p>

export default function Reports({ data, onBack }: { data: Data; onBack: () => void }) {
  const today = manilaNow().date
  const now = today.slice(0, 7)
  const [tab, setTab] = useState<'compare' | 'year' | 'charts' | 'custom'>('compare')
  const [from, setFrom] = useState(`${now}-01`)
  const [to, setTo] = useState(today)
  const [owner, setOwner] = useState('')
  const [a, setA] = useState(shiftMonth(now, -1))
  const [b, setB] = useState(now)
  const months = activeMonths(data, today)
  const choices = [...new Set([...months, shiftMonth(now, -1), now])].sort().reverse()
  const years = [...new Set(choices.map((m) => Number(m.slice(0, 4))))]
  const [year, setYear] = useState(years[0])
  const [versus, setVersus] = useState(years[0] - 1)

  const monthSelect = (label: string, value: string, set: (v: string) => void) => (
    <label className="block"><span className="label">{label}</span>
      <select className="field" value={value} onChange={(e) => set(e.target.value)}>{choices.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
  )

  function compare() {
    const x = monthReport(data, a), y = monthReport(data, b)
    const names = [...new Set([...x.categories, ...y.categories].map((c) => c.name))]
    const total = (r: typeof x, n: string) => r.categories.find((c) => c.name === n)?.total ?? 0
    const rows: [string, number, number][] = [
      ['Income', x.income, y.income], ['Expenses', x.expense, y.expense], ['Put into savings', x.saved, y.saved],
      ['Invested', x.invested, y.invested], ['Cash flow', x.cashFlow, y.cashFlow], ['Card spending', x.cardSpend, y.cardSpend],
    ]
    const block = (title: string, list: [string, number, number][]) => (
      <section className="card">
        <h2 className="font-semibold">{title}</h2>
        {!list.length && <p className="text-sm text-muted">Nothing recorded in either month.</p>}
        {list.map(([label, from, to]) => {
          const pct = change(from, to)
          return (
            <div key={label} className="border-b border-line py-2 last:border-0">
              <p className="flex justify-between gap-2"><span>{label}</span><Money value={to} className="font-medium" /></p>
              <p className="flex flex-wrap justify-between gap-x-2 text-sm text-muted">
                <span>{monthLabel(a)}: <Money value={from} /></span>
                <span><Money value={to - from} sign />{pct === null ? '' : ` (${pct > 0 ? '+' : ''}${pct}%)`}</span>
              </p>
            </div>
          )
        })}
      </section>
    )
    return (
      <>
        <div className="grid grid-cols-2 gap-3">{monthSelect('Compare', a, setA)}{monthSelect('With', b, setB)}</div>
        {b === now && <p className="text-sm text-muted">{monthLabel(now)} is still in progress.</p>}
        {block('Overview', rows)}
        {block('By category', names.map((n): [string, number, number] => [n, total(x, n), total(y, n)]))}
      </>
    )
  }

  function annual() {
    const y = yearReport(data, year, today), other = yearReport(data, versus, today)
    const goals = data.funds.filter((f) => f.kind === 'goal' && f.status !== 'archived')
    const reached = goals.filter((f) => fundBalance(data, f.id) >= f.target_amount).length
    const rows: [string, number, number][] = [
      ['Total income', y.income, other.income], ['Total expenses', y.expense, other.expense], ['Average monthly spending', y.averageSpend, other.averageSpend],
      ['Put into savings', y.saved, other.saved], ['Invested', y.invested, other.invested], ['Debt reduction', y.debtReduction, other.debtReduction],
    ]
    const select = (label: string, value: number, set: (v: number) => void, list: number[]) => (
      <label className="block"><span className="label">{label}</span>
        <select className="field" value={value} onChange={(e) => set(Number(e.target.value))}>{list.map((n) => <option key={n}>{n}</option>)}</select></label>
    )
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          {select('Year', year, setYear, years)}
          {select('Compare with', versus, setVersus, [...new Set([...years, years.at(-1)! - 1, versus])].sort((p, q) => q - p))}
        </div>
        {!y.months.length ? <p className="card text-muted">No records in {year}.</p> : (
          <>
            <section className="card">
              {rows.map(([label, v, o]) => (
                <div key={label} className="border-b border-line py-2">
                  <p className="flex justify-between gap-2"><span>{label}</span><Money value={v} className="font-medium" /></p>
                  <p className="text-right text-sm text-muted">{versus}: {other.months.length ? <Money value={o} /> : 'no records'}</p>
                </div>
              ))}
              <Stat label="Savings rate">{y.savingsRate === null ? '—' : `${y.savingsRate}%`}{other.savingsRate !== null && ` (${versus}: ${other.savingsRate}%)`}</Stat>
              <Stat label="Goals reached now">{reached} of {goals.length}</Stat>
            </section>
            <section className="card">
              <h2 className="font-semibold">Highest spending categories</h2>
              {y.categories.slice(0, 5).map((c) => <Stat key={c.name} label={c.name}><Money value={c.total} /></Stat>)}
            </section>
            <section className="card">
              <h2 className="font-semibold">Highest spending months</h2>
              {y.highestMonths.map((m) => <Stat key={m.month} label={monthLabel(m.month)}><Money value={m.expense} /></Stat>)}
              <h2 className="mt-3 font-semibold">Lowest spending months</h2>
              {y.lowestMonths.map((m) => <Stat key={m.month} label={monthLabel(m.month)}><Money value={m.expense} /></Stat>)}
              {!y.highestMonths.length && <p className="text-sm text-muted">Needs at least one completed month.</p>}
              <p className="mt-2 text-sm text-muted">The month in progress isn't ranked.</p>
            </section>
            <Chart title={`Net worth in ${year}`} line points={y.netWorth} series={[{ key: 'value', name: 'Net worth', color: 'var(--series-1)' }]} />
          </>
        )}
      </>
    )
  }

  function charts() {
    const last = months.slice(-12).map((m) => monthReport(data, m))
    const points = last.map((r): Point => ({ month: r.month, income: r.income, expense: r.expense, cashFlow: r.cashFlow, saved: r.saved, worth: positionAt(data, `${r.month}-31`).netWorth }))
    const spend = monthReport(data, b)
    const cards = data.accounts.filter((x) => x.type === 'credit' && !x.archived)
    const one = (key: string, name: string) => [{ key, name, color: 'var(--series-1)' }]
    return (
      <>
        <Chart title="Income and expenses" points={points} series={[{ key: 'income', name: 'Income', color: 'var(--series-1)' }, { key: 'expense', name: 'Expenses', color: 'var(--series-2)' }]} />
        <Chart title="Monthly cash flow" points={points} series={one('cashFlow', 'Cash flow')} />
        <Chart title="Put into savings each month" points={points} series={one('saved', 'Saved')} />
        <Chart title="Net worth" line points={points} series={one('worth', 'Net worth')} />
        <section className="card space-y-2">
          <h2 className="font-semibold">Spending by category</h2>
          {monthSelect('Month', b, setB)}
          {!spend.categories.length && <p className="text-sm text-muted">No expenses.</p>}
          {spend.categories.map((c) => (
            <div key={c.name}><p className="flex justify-between gap-2"><span>{c.name}</span><Money value={c.total} /></p><Bar percent={(c.total * 100) / spend.expense} /></div>
          ))}
        </section>
        {!!cards.length && <section className="card space-y-2">
          <h2 className="font-semibold">Credit card utilization</h2>
          {cards.map((x) => {
            const s = cardSummary(data, x, today)
            return <div key={x.id}><p className="flex justify-between gap-2"><span>{x.name}</span><span>{s.utilization}%</span></p><Bar percent={s.utilization} warn={s.utilization >= 80} /></div>
          })}
        </section>}
        {!!data.funds.length && <section className="card space-y-2">
          <h2 className="font-semibold">Goal and fund progress</h2>
          {data.funds.filter((f) => f.status !== 'archived').map((f) => {
            const pct = Math.floor((Math.max(0, fundBalance(data, f.id)) * 100) / f.target_amount)
            return <div key={f.id}><p className="flex justify-between gap-2"><span>{f.name}</span><span>{pct}%</span></p><Bar percent={pct} /></div>
          })}
        </section>}
      </>
    )
  }

  function custom() {
    const r = rangeReport(data, from, to, owner || null)
    const list = (title: string, rows: { name: string; total: number }[]) => !!rows.length && (
      <section className="card"><h2 className="font-semibold">{title}</h2>
        {rows.map((x) => <Stat key={x.name} label={x.name}><Money value={x.total} /></Stat>)}</section>
    )
    const download = () => {
      const name = (id: string) => data.accounts.find((x) => x.id === id)?.name ?? ''
      const csv = toCsv({
        title: 'Custom report', headers: ['Date', 'Type', 'Amount', 'Account', 'Merchant'],
        rows: r.transactions.map((t) => [t.date, t.type, { money: t.amount }, name(t.account_id), t.merchant]),
      })
      const file = new File([csv], `kaban-report-${from}-to-${to}.csv`, { type: 'text/csv' })
      // iPhone saves files through the share sheet.
      if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {})
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = file.name
      link.click()
    }
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">From</span><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="block"><span className="label">To</span><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <label className="block"><span className="label">Whose accounts</span>
          <select className="field" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Everyone</option>{ownersOf(data).map((o) => <option key={o}>{o}</option>)}
          </select></label>
        <section className="card">
          <Stat label="Income"><Money value={r.income} /></Stat>
          <Stat label="Expenses"><Money value={r.expense} /></Stat>
          <Stat label="Cash flow"><Money value={r.cashFlow} sign /></Stat>
          {!r.transactions.length && <p className="text-sm text-muted">No income or expenses in this range.</p>}
        </section>
        {list('Spending by category', r.categories)}
        {list('Top merchants', r.merchants)}
        {!owner && r.owners.length > 1 && list('Spending by owner', r.owners)}
        {!!r.transactions.length && <button className="btn w-full" onClick={download}>Download these as CSV</button>}
      </>
    )
  }

  return (
    <div className="space-y-3">
      <ScreenHeader title="Reports" onBack={onBack} />
      <div className="grid grid-cols-4 gap-2">
        {([['compare', 'Compare'], ['year', 'Annual'], ['charts', 'Charts'], ['custom', 'Custom']] as const).map(([k, label]) => (
          <button key={k} className={`${tab === k ? 'btn-primary' : 'btn'} !px-1 text-sm`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'compare' ? compare() : tab === 'year' ? annual() : tab === 'charts' ? charts() : custom()}
    </div>
  )
}
