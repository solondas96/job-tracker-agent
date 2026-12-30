import type { Job } from './jobs'

/** What a posting states. Jobs saved before these were read have none of them. */
export type Facts = Pick<Job, 'must_skills' | 'nice_skills' | 'years' | 'years_evidence' | 'visa' | 'visa_evidence' | 'relocation' | 'relocation_evidence' | 'languages' | 'mentions' | 'hours'>
const NONE: Facts = {
  must_skills: [], nice_skills: [], years: null, years_evidence: '', visa: 'unstated', visa_evidence: '', relocation: 'unstated', relocation_evidence: '', languages: [], mentions: [], hours: null,
}
export const factsOf = (job: Job): Facts => ({ ...NONE, ...job })

/** Skills named somewhere in the text, in neither list. */
export function otherSkills(job: Job): string[] {
  const { must_skills, nice_skills } = factsOf(job)
  return job.skills.filter((s) => !must_skills.includes(s) && !nice_skills.includes(s))
}

const CURRENCIES: Record<string, string> = {
  IN: 'INR', AE: 'AED', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', SG: 'SGD', CH: 'CHF', PL: 'PLN', BR: 'BRL', MX: 'MXN', SE: 'SEK', NO: 'NOK', DK: 'DKK', NZ: 'NZD', PH: 'PHP', JP: 'JPY',
  ...Object.fromEntries('AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ').map((c) => [c, 'EUR'])),
}

export const convert = (usd: number, currency: string, rates: Record<string, number>) => usd * rates[currency]

export function money(low: number, high: number, currency: string): string {
  const [unit, name] = currency === 'INR' ? (high >= 1e7 ? [1e7, ' crore'] : [1e5, ' lakh']) : [1000, 'k']
  const show = (n: number) => (n / unit).toLocaleString('en', { maximumFractionDigits: unit === 1e7 ? 2 : high / unit < 10 ? 1 : 0 })
  const range = show(low) === show(high) ? show(high) : `${show(low)}${currency === 'INR' ? '' : 'k'} to ${show(high)}`
  return `${currency === 'INR' ? '₹' : `${currency} `}${range}${name} a year`
}

/** The salary a year in the currencies of the countries in Settings, leaving out the one it is stated in. */
export function convertedPay(job: Job, countries: string[], rates: Record<string, number>): string[] {
  const top = job.salary_max ?? job.salary_min
  if (!job.salary_usd_year || !top) return []
  const usd = job.salary_usd_year
  const low = (usd * (job.salary_min ?? top)) / top
  return [...new Set(countries.map((c) => CURRENCIES[c]))]
    .filter((c) => c && rates[c] && c !== job.salary_currency)
    .map((c) => money(low * rates[c], usd * rates[c], c))
}

/** Minutes by which a time zone is ahead of UTC at a moment. */
function ahead(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return Math.round((Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000)
}

const clock = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function localHours(hours: NonNullable<Job['hours']>, mine = Intl.DateTimeFormat().resolvedOptions().timeZone, at = new Date()): string {
  const place = hours.zone.split('/').pop()!.replaceAll('_', ' ')
  const shift = ahead(mine, at) - ahead(hours.zone, at)
  const stated = hours.start !== null && hours.end !== null
  const [start, end] = stated ? [hours.start!, hours.end!] : [540, 1020]
  const there = `${clock(start)} to ${clock(end)}`
  const here = `${clock(start + shift)} to ${clock(end + shift)}`
  const place_time = `${place} time`
  if (!shift) return stated ? `${there}, the same as your time` : `Follows ${place_time}, the same as yours`
  return stated ? `${there} ${place_time} is ${here} for you` : `A 09:00 to 17:00 day in ${place_time} is ${here} for you`
}
