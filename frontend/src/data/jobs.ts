import { type Profile, rankOf } from './match'
import type { components } from './schema'

type Schemas = components['schemas']
export type Job = Schemas['Job']
export type SiteData = Schemas['SiteData']
export type FeedHealth = Schemas['Feed']
export type BoardGroup = Schemas['BoardGroup']
export type Company = Schemas['Company']
export type Run = Schemas['Run']
export type Role = Job['role']
export type Level = Job['level']
export type Source = Schemas['Posting']['source']
export type Workplace = Job['workplace']
export type Employment = Job['employment']
export type Label = 'open' | 'worldwide' | 'unclear' | 'relocate' | 'not_open'

export type Preferences = { home: string; future: string }

/** Whether someone living in `country` can apply. */
export function labelFor(job: Job, country: string): Label {
  if (job.excluded_countries.includes(country)) return 'not_open'
  if (job.scope !== 'restricted') return job.scope
  if (job.allowed_countries.includes(country)) return 'open'
  // Jobs saved before workplaces were recorded were all remote.
  return (job.workplace ?? 'remote') === 'remote' ? 'not_open' : 'relocate'
}

export const canApply = (label: Label) => label === 'open' || label === 'worldwide'

/** Remembered between visits, unlike the filters, which belong to one search. */
export type View = { workplace: Workplace | 'all'; employment: Employment | 'all'; level: 'senior' | 'all' }
export const EVERYTHING: View = { workplace: 'all', employment: 'all', level: 'all' }
const SENIOR: Level[] = ['senior', 'lead', 'staff', 'principal', 'architect']

export type Filters = {
  labels: Label[]
  roles: string[]
  levels: string[]
  sources: string[]
  countries: string[]
  skills: string[]
  companies: string[]
  search: string
  hasSalary: boolean
  minSalaryUsd: number
  futureToo: boolean
  maxYears: number
  visaHelp: boolean
  relocationHelp: boolean
  sort: 'best' | 'newest'
}

export const NO_FILTERS: Filters = {
  labels: [], roles: [], levels: [], sources: [], countries: [], skills: [], companies: [], search: '', hasSalary: false, minSalaryUsd: 0, futureToo: false, maxYears: 0, visaHelp: false, relocationHelp: false, sort: 'best',
}

/** Worked out once for each job, because the list holds thousands and is searched on every key press. */
const prepared = new WeakMap<Job, { text: string; age: number }>()
function prepare(job: Job) {
  let known = prepared.get(job)
  if (!known) {
    known = {
      text: `${job.title} ${job.company} ${job.skills.join(' ')} ${job.location_text}`.toLowerCase(),
      age: Date.parse(job.posted_at ?? job.first_seen_at),
    }
    prepared.set(job, known)
  }
  return known
}

/** The same choice as findJobs, without the work of sorting. */
export const countJobs = (...args: Parameters<typeof filterJobs>) => filterJobs(...args).length

/** Best first means what fits the reader, once their skills are known, and then what is a good job for anyone. */
export function findJobs(jobs: Job[], where: Preferences, filters: Filters, view?: View, profile?: Profile): Job[] {
  const newest = (a: Job, b: Job) => prepare(b).age - prepare(a).age || a.id.localeCompare(b.id)
  const fit = (a: Job, b: Job) => (profile?.skills.length ? rankOf(b, profile) - rankOf(a, profile) : 0)
  return filterJobs(jobs, where, filters, view)
    .sort((a, b) => (filters.sort === 'best' && (fit(a, b) || b.score - a.score)) || newest(a, b))
}

function filterJobs(jobs: Job[], where: Preferences, filters: Filters, view: View = EVERYTHING): Job[] {
  const labels = filters.labels.length ? filters.labels : (['open', 'worldwide'] satisfies Label[])
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const among = (chosen: string[], value: string) => !chosen.length || chosen.includes(value)
  return jobs
    .filter((job) => labels.includes(labelFor(job, where.home))
        && among(filters.roles, job.role)
        && (filters.levels.length ? filters.levels.includes(job.level) : view.level === 'all' || SENIOR.includes(job.level))
        && (view.workplace === 'all' || job.workplace === view.workplace)
        && (view.employment === 'all' || job.employment === view.employment)
        && (!filters.sources.length || job.postings.some((p) => filters.sources.includes(p.source)))
        && (!filters.countries.length || filters.countries.some((c) => (c === 'anywhere' ? job.scope === 'worldwide' : job.scope === 'restricted' && job.allowed_countries.includes(c))))
        && filters.skills.every((s) => job.skills.includes(s))
        && among(filters.companies, job.company)
        && (!filters.hasSalary || Boolean(job.salary_min || job.salary_max || job.salary_text))
        && (!filters.minSalaryUsd || (job.salary_usd_year ?? 0) >= filters.minSalaryUsd)
        && (!filters.futureToo || !where.future || canApply(labelFor(job, where.future)))
        // Jobs that do not say how many years they want stay in.
        && (!filters.maxYears || (job.years ?? 0) <= filters.maxYears)
        && (!filters.visaHelp || job.visa === 'offered')
        && (!filters.relocationHelp || job.relocation === 'offered')
        && words.every((word) => prepare(job).text.includes(word)))
}

/** Jobs first seen on the day of the latest check, in the reader's own time zone. */
export function newJobs(data: SiteData): Job[] {
  const run = data.runs[0]
  if (!run) return []
  const start = new Date(run.started_at)
  start.setHours(0, 0, 0, 0)
  return data.jobs.filter((job) => Date.parse(job.first_seen_at) >= start.getTime())
}

/** The check runs daily, so a gap this long means it has stopped. */
export const isStale = (data: SiteData, now = Date.now()) =>
  data.runs.length > 0 && now - Date.parse(data.runs[0].started_at) > 36 * 3_600_000
