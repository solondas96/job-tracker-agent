import { placesOf, quantile, tally, workplaceOf } from './insights'
import type { Company, Job, SiteData } from './jobs'

export const companyOf = (data: SiteData, name: string): Company | undefined => (data.companies ?? []).find((c) => c.names.includes(name))

const DAY = 86_400_000

function span(values: number[]) {
  return values.length ? { low: Math.min(...values), high: Math.max(...values), count: values.length } : null
}

/** What a company's open jobs say together. Every number is a count of jobs that state it. */
export function hiringOf(jobs: Job[], now = Date.now()) {
  const ages = jobs
    .flatMap((job) => (job.posted_at ? [Math.max(0, Math.floor((now - Date.parse(job.posted_at)) / DAY))] : []))
    .sort((a, b) => a - b)
  return {
    workplaces: tally(jobs, (job) => [workplaceOf(job)]),
    places: tally(jobs, placesOf),
    skills: tally(jobs, (job) => job.skills),
    years: span(jobs.flatMap((job) => job.years ?? [])),
    payUsd: span(jobs.flatMap((job) => job.salary_usd_year ?? [])),
    visa: { offered: jobs.filter((job) => job.visa === 'offered').length, refused: jobs.filter((job) => job.visa === 'not_offered').length },
    age: ages.length ? Math.round(quantile(ages, 0.5)) : null,
  }
}

/** Where to read on. These are searches, because no free source gives the exact pages. */
export function lookUp(name: string): [string, string][] {
  const search = (site: string) => `https://www.google.com/search?q=${encodeURIComponent(`site:${site} "${name}"`)}`
  return [['LinkedIn', search('linkedin.com/company')], ['Crunchbase', search('crunchbase.com/organization')], ['Glassdoor', search('glassdoor.com')]]
}
