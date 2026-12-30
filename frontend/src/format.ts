import type { Job, Label, Source } from './data/jobs'
import type { TrackerStatus } from './data/storage'

export const ROLES = {
  data_engineer: 'Data engineer',
  data_architect: 'Data architect',
  data_platform: 'Data platform',
  ai_data: 'Data and AI',
  analytics_engineer: 'Analytics engineer',
} as const satisfies Record<Job['role'], string>

export const LEVELS = {
  junior: 'Junior',
  senior: 'Senior',
  lead: 'Lead',
  staff: 'Staff',
  principal: 'Principal',
  architect: 'Architect',
  manager: 'Manager',
  unstated: 'Level not stated',
} as const satisfies Record<Job['level'], string>

export const WORKPLACES = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
  unstated: 'Workplace not stated',
} as const satisfies Record<Job['workplace'], string>

export const EMPLOYMENTS = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
  unstated: 'Job type not stated',
} as const satisfies Record<Job['employment'], string>

/** Where and how someone works. Jobs saved before this was recorded were all remote. */
export const kindOf = (job: Job) =>
  [WORKPLACES[job.workplace ?? 'remote'], job.employment && job.employment !== 'unstated' ? EMPLOYMENTS[job.employment] : '']
    .filter((x) => x !== '')

export const MENTIONS = {
  degree: 'a degree',
  equity: 'stock or options',
  paid_leave: 'paid leave',
  travel: 'travel',
  on_call: 'on-call duty',
} as const satisfies Record<Job['mentions'][number], string>

export const SOURCES = {
  himalayas: 'Himalayas',
  jobicy: 'Jobicy',
  arbeitnow: 'Arbeitnow',
  platsbanken: 'Platsbanken',
  greenhouse: 'Company site',
  lever: 'Company site',
  ashby: 'Company site',
  smartrecruiters: 'Company site',
  workable: 'Company site',
  recruitee: 'Company site',
} as const satisfies Record<Source, string>

/** The services that company job pages run on. */
export const HOSTS: Partial<Record<Source, string>> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  smartrecruiters: 'SmartRecruiters',
  workable: 'Workable',
  recruitee: 'Recruitee',
}

export const STATUSES = {
  saved: 'Saved',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Rejected',
} as const satisfies Record<TrackerStatus, string>

export function labelText(label: Label, home: string): string {
  const place = home || 'your country'
  return { open: `Open to ${place}`, worldwide: 'Worldwide', unclear: 'Country unclear', relocate: 'Needs relocation', not_open: `Not open to ${place}` }[label]
}

const DAY = 86_400_000

export function ago(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / DAY)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  return months === 1 ? '1 month ago' : `${months} months ago`
}

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** A plain date such as 2026-12-30, shown without shifting it between time zones. */
export const plainDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function salary(job: Job): string {
  const { salary_min: low, salary_max: high, salary_currency: currency } = job
  if (!low && !high) return job.salary_text
  const amount = (n: number) =>
    n >= 10_000 ? `${(n / 1000).toLocaleString('en', { maximumFractionDigits: 1 })}k` : n.toLocaleString('en')
  const range = low && high && low !== high ? `${amount(low)} to ${amount(high)}` : amount((high ?? low)!)
  const period = (job.salary_period ?? 'year').replace('annual', 'year').replace(/ly$/, '')
  return `${currency ?? ''} ${range} a ${period}`.trim().replace('a hour', 'an hour')
}

/** True once the whole day is over where the person is. */
export const isPast = (date: string | null, now = Date.now()) =>
  date !== null && new Date(`${date}T23:59:59`).getTime() < now

/** Due within three days, or already late. */
export const isSoon = (date: string | null) => isPast(date, Date.now() + 3 * 86_400_000)

export const todayInWords = () =>
  new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
