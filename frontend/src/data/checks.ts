import type { SiteData } from './jobs'

/** Was the list ready each morning? Counted from the checks that were published, so a failed one shows as a missing day. */
export type DayCheck = { date: string; ready: string | null; state: 'on_time' | 'late' | 'waiting' | 'missed' }

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A morning starts at 6:30 AM in India, and the list should be ready by 8 AM. Same start as in daily.yml. */
const STARTS = 1 * HOUR
const READY_BY = 2.5 * HOUR
const DAYS = 14

/** Newest first. */
export function dailyChecks(runs: SiteData['runs'], now = Date.now()): DayCheck[] {
  const dayOf = (time: number) => Math.floor((time - STARTS) / DAY)
  const ready = new Map<number, number>()
  for (const run of runs) {
    const end = Date.parse(run.finished_at)
    const day = dayOf(Date.parse(run.started_at))
    if (run.status !== 'failed') ready.set(day, Math.min(end, ready.get(day) ?? end))
  }
  const today = dayOf(now)
  // The oldest day may be cut off or have started halfway, so it is not judged.
  const first = Math.max(Math.min(...ready.keys()) + 1, today - DAYS + 1)
  const days: DayCheck[] = []
  for (let day = today; day >= first; day--) {
    const end = ready.get(day)
    const due = day * DAY + READY_BY
    days.push({
      date: new Date(day * DAY).toISOString().slice(0, 10),
      ready: end === undefined ? null : new Date(end).toISOString(),
      state: end !== undefined ? (end <= due ? 'on_time' : 'late') : now <= due ? 'waiting' : 'missed',
    })
  }
  return days
}
