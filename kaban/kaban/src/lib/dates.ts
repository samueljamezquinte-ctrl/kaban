const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Current date and time in the Philippines, whatever the phone is set to. */
export function manilaNow(now = new Date()): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** "2026-12-05" -> "05 Dec 2026" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`
}

/** month is "YYYY-MM" */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + by
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function weekdayOfFirst(month: string): number {
  return new Date(`${month}-01T00:00:00Z`).getUTCDay()
}

export const monthOf = (date: string) => date.slice(0, 7)

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** Weeks start on Monday. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

export function monthsBetween(fromMonth: string, toMonth: string): number {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))
  return n(toMonth) - n(fromMonth)
}

/** The next occurrence. A monthly item on the 31st uses the last day in shorter months. */
export function nextDate(date: string, frequency: 'weekly' | 'monthly' | 'yearly', anchorDay: number): string {
  if (frequency === 'weekly') return addDays(date, 7)
  const month = shiftMonth(monthOf(date), frequency === 'monthly' ? 1 : 12)
  return `${month}-${String(Math.min(anchorDay, daysInMonth(month))).padStart(2, '0')}`
}
