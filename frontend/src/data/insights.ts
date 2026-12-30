import { type Job, labelFor, canApply, type Level, type Preferences, type Role, type SiteData, type Workplace } from './jobs'

/** What the reader tapped. Every chart shows only the jobs that fit all of it. */
export type Focus = {
  workplace: string
  country: string
  role: string
  level: string
  company: string
  skills: string[]
}
export const NO_FOCUS: Focus = { workplace: '', country: '', role: '', level: '', company: '', skills: [] }
export type Part = keyof Focus
export const PARTS = Object.keys(NO_FOCUS) as Part[]

/** Stands in for a country when a remote job has no country limit. */
export const ANYWHERE = 'anywhere'
export const placesOf = (job: Job): string[] => (job.scope === 'worldwide' ? [ANYWHERE] : job.scope === 'restricted' ? job.allowed_countries : [])
export const workplaceOf = (job: Job): Workplace => job.workplace ?? 'remote'

/** `except` leaves one choice out, so the chart it was made in still shows the alternatives. */
export function inFocus(jobs: Job[], focus: Focus, except?: Part): Job[] {
  const on = (part: Part) => part !== except && focus[part].length > 0
  return jobs.filter((job) =>
    (!on('workplace') || workplaceOf(job) === focus.workplace)
    && (!on('country') || placesOf(job).includes(focus.country))
    && (!on('role') || job.role === focus.role)
    && (!on('level') || job.level === focus.level)
    && (!on('company') || job.company === focus.company)
    && (!on('skills') || focus.skills.every((s) => job.skills.includes(s))))
}

/** Counts, most first. A job with several values, such as skills, counts once for each. */
export function tally<T extends string>(jobs: Job[], valuesOf: (job: Job) => T[]): [T, number][] {
  const counts = new Map<T, number>()
  for (const job of jobs) for (const value of new Set(valuesOf(job))) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export const WORKPLACE_ORDER = ['remote', 'hybrid', 'onsite', 'unstated'] as const
export type Mix = Record<Workplace, number>
export function mixOf(jobs: Job[]): Mix {
  const mix: Mix = { remote: 0, hybrid: 0, onsite: 0, unstated: 0 }
  for (const job of jobs) mix[workplaceOf(job)] += 1
  return mix
}

export const LEVEL_ORDER: Level[] = ['junior', 'senior', 'lead', 'staff', 'principal', 'architect', 'manager', 'unstated']
export const ROLE_ORDER: Role[] = ['data_engineer', 'data_platform', 'data_architect', 'ai_data', 'analytics_engineer']

/** Fewer than this many salaries say little about what a job pays. */
export const ENOUGH_PAY = 5
export type Pay = { low: number; middle: number; high: number; count: number }
export function payOf(jobs: Job[]): Pay | null {
  const pay = jobs.flatMap((job) => job.salary_usd_year ?? []).sort((a, b) => a - b)
  if (pay.length < ENOUGH_PAY) return null
  return { low: quantile(pay, 0.25), middle: quantile(pay, 0.5), high: quantile(pay, 0.75), count: pay.length }
}
export function quantile(sorted: number[], part: number): number {
  const at = (sorted.length - 1) * part
  const below = sorted[Math.floor(at)]
  return below + (sorted[Math.ceil(at)] - below) * (at % 1)
}

const WEEK = 7 * 86_400_000
/** Jobs the employer posted in the week before the latest check. */
export function thisWeek(data: SiteData, jobs = data.jobs): Job[] {
  const end = Date.parse(data.runs[0]?.started_at ?? '')
  return jobs.filter((job) => job.posted_at && Date.parse(job.posted_at) > end - WEEK)
}

export const openTo = (jobs: Job[], where: Preferences) => jobs.filter((job) => canApply(labelFor(job, where.home)))

/** Round numbers that cover the range, for the axis of a chart. */
export function ticks(low: number, high: number, about = 4): number[] {
  const rough = (high - low || 1) / about
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!)
  const first = Math.floor(low / step) * step
  const marks = [first]
  while (marks[marks.length - 1] < high) marks.push(marks[marks.length - 1] + step)
  return marks
}
