import { ArrowDownUp, BarChart3, ChevronRight, CreditCard, LogOut, PiggyBank, Repeat, RotateCcw, Tags, Users } from 'lucide-react'
import { ConfirmButton } from '../ui/kit'

export type Theme = 'system' | 'light' | 'dark'
interface Props {
  theme: Theme
  setTheme: (t: Theme) => void
  hidden: boolean
  toggleHidden: () => void
  openCategories: () => void
  openBudgets: () => void
  openCards: () => void
  openReports: () => void
  openFiles: () => void
  openHousehold: () => void
  waiting: number
  openRecurring: () => void
  email: string | null // null in sample mode
  onExit: () => void
  onReset?: () => void
}

export function More({ theme, setTheme, hidden, toggleHidden, openCategories, openBudgets, openCards, openReports, openFiles, openHousehold, waiting, openRecurring, email, onExit, onReset }: Props) {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">More</h1>
      <button className="card flex w-full items-center gap-3" onClick={openBudgets}>
        <PiggyBank size={20} /><span className="flex-1 text-left">Budgets</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openCards}>
        <CreditCard size={20} /><span className="flex-1 text-left">Credit cards</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openRecurring}>
        <Repeat size={20} /><span className="flex-1 text-left">Recurring and bills</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openHousehold}>
        <Users size={20} /><span className="flex-1 text-left">Household</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openReports}>
        <BarChart3 size={20} /><span className="flex-1 text-left">Reports</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openFiles}>
        <ArrowDownUp size={20} /><span className="flex-1 text-left">Import and export</span><ChevronRight size={18} />
      </button>
      <button className="card flex w-full items-center gap-3" onClick={openCategories}>
        <Tags size={20} /><span className="flex-1 text-left">Categories</span><ChevronRight size={18} />
      </button>
      <div className="card space-y-4">
        <h2 className="font-semibold">Settings</h2>
        <label className="block"><span className="label">Appearance</span>
          <select className="field" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
            <option value="system">Match iPhone</option><option value="light">Light</option><option value="dark">Dark</option>
          </select></label>
        <label className="flex min-h-11 items-center justify-between">
          <span>Hide balances</span>
          <input type="checkbox" className="size-6 accent-(--accent)" checked={hidden} onChange={toggleHidden} />
        </label>
        <p className="text-sm text-muted">Currency: Philippine peso (₱) · Time zone: Asia/Manila</p>
      </div>
      <div className="card space-y-3">
        <p className="text-sm text-muted">{email ? `Signed in as ${email}` : 'You are exploring made-up sample data, saved only on this device.'}</p>
        {waiting > 0 && <p className="text-sm">{waiting} unsynced change{waiting === 1 ? '' : 's'}. They stay on this device and are sent after you sign in again.</p>}
        {onReset && <ConfirmButton label="Reset sample data" confirmLabel="Tap again to reset" onConfirm={onReset} />}
        <button className="btn w-full" onClick={onExit}>
          {email ? <><LogOut size={18} /> Sign out</> : <><RotateCcw size={18} /> Leave sample mode</>}
        </button>
      </div>
    </div>
  )
}
