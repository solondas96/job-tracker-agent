import { convert } from './facts'
import { ENOUGH_PAY, placesOf, quantile } from './insights'
import type { Job, SiteData } from './jobs'

/** Check these each April, when India's tax year starts. */
export const TAX_YEAR = '2026-27'
const SLABS: [upTo: number, rate: number][] = [[4e5, 0], [8e5, .05], [12e5, .1], [16e5, .15], [20e5, .2], [24e5, .25], [Infinity, .3]]
const STANDARD_DEDUCTION = 75_000
/** Up to this taxable income, the rebate leaves no tax. */
const REBATE_LIMIT = 12e5
const SURCHARGES: [above: number, rate: number][] = [[2e7, .25], [1e7, .15], [5e6, .1]]
const CESS = .04

function slabTax(taxable: number): number {
  let from = 0
  let tax = 0
  for (const [upTo, rate] of SLABS) {
    tax += Math.max(0, Math.min(taxable, upTo) - from) * rate
    from = upTo
  }
  return tax
}

function withSurcharge(taxable: number): number {
  const tax = slabTax(taxable)
  const step = SURCHARGES.find(([above]) => taxable > above)
  if (!step) return tax
  // Just above a limit, the surcharge may not take more than what was earned above it.
  return Math.min(tax * (1 + step[1]), withSurcharge(step[0]) + taxable - step[0])
}

/** India's income tax on a salary in rupees a year, for a resident in the new regime with no other income. */
export function taxInIndia(salary: number): number {
  const taxable = Math.max(0, salary - STANDARD_DEDUCTION)
  if (taxable <= REBATE_LIMIT) return 0
  return Math.round(Math.min(withSurcharge(taxable), taxable - REBATE_LIMIT) * (1 + CESS))
}

/** World Bank, household consumption, United States = 100. Released 16 December 2026. */
export const PRICES = { year: 2025, india: 22.45, dubai: 68.81 }
const PRICIER = PRICES.dubai / PRICES.india

/** Rupees a year, dirhams a month, rupees a month, dirhams a year: the way each is usually quoted. */
export type PayPlan = { india: number; dubai: number | null; rentIndia: number; rentDubai: number }
export const DEFAULT_PLAN: PayPlan = { india: 40e5, dubai: null, rentIndia: 0, rentDubai: 57_500 }

type Side = { salary: number; tax: number; rent: number; left: number }
/** All a year. `needed` is the Dubai salary that buys what the Indian one buys. `more` is how much more, or less, the Dubai one buys. */
export type Comparison = { india: Side; dubai: Side; needed: number; more: number | null; leftInRupees: number; worthInIndia: number }

export function comparePlaces(plan: PayPlan, rates: SiteData['rates']): Comparison | null {
  const rupees = rates?.INR
  const dirhams = rates?.AED
  if (!rupees || !dirhams) return null
  const tax = taxInIndia(plan.india)
  const rentIndia = plan.rentIndia * 12
  const india = { salary: plan.india, tax, rent: rentIndia, left: plan.india - tax - rentIndia }
  const needed = Math.max(0, india.left) / rupees * dirhams * PRICIER + plan.rentDubai
  const salary = plan.dubai === null ? needed : plan.dubai * 12
  const dubai = { salary, tax: 0, rent: plan.rentDubai, left: salary - plan.rentDubai }
  const leftInRupees = dubai.left / dirhams * rupees
  const worthInIndia = leftInRupees / PRICIER
  return { india, dubai, needed, more: plan.dubai === null || india.left <= 0 ? null : worthInIndia / india.left - 1, leftInRupees, worthInIndia }
}

/** The same pay in both places, to see what each leaves of it. */
export function planFor(job: Job, rates: SiteData['rates'], saved: PayPlan): PayPlan | null {
  const usd = job.salary_usd_year
  if (!usd || !rates?.INR || !rates.AED) return null
  return { ...saved, india: Math.round(convert(usd, 'INR', rates) / 1e4) * 1e4, dubai: Math.round(convert(usd, 'AED', rates) / 1200) * 100 }
}

export type SimilarPay = { low: number; high: number; count: number; companies: number; below: number | null }
/** Pay of open jobs with the same role and level in a shared country, in dollars a year. Nothing when fewer than 5 state it. */
export function similarPay(job: Job, jobs: Job[]): SimilarPay | null {
  const places = placesOf(job)
  const alike = jobs.filter((other) => other.id !== job.id && other.salary_usd_year && other.role === job.role && other.level === job.level
    && placesOf(other).some((place) => places.includes(place)))
  if (alike.length < ENOUGH_PAY) return null
  const pay = alike.map((other) => other.salary_usd_year!).sort((a, b) => a - b)
  const own = job.salary_usd_year
  return {
    low: quantile(pay, .25), high: quantile(pay, .75), count: pay.length, companies: new Set(alike.map((other) => other.company)).size,
    below: own ? pay.filter((amount) => amount < own).length : null,
  }
}
