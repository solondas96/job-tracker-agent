import { expect, test } from 'vitest'

import type { Job } from './jobs'
import { comparePlaces, DEFAULT_PLAN, planFor, similarPay, taxInIndia } from './pay'

const rates = { USD: 1, INR: 93.46, AED: 3.6725 }

test('income tax in India follows the new regime of 2026-27', () => {
  expect(taxInIndia(0)).toBe(0)
  expect(taxInIndia(12_75_000)).toBe(0) // the rebate covers it all
  expect(taxInIndia(12_85_000)).toBe(10_400) // never more than what was earned above the limit, plus 4%
  expect(taxInIndia(15_75_000)).toBe(1_09_200) // 1,05,000 plus 4%
  expect(taxInIndia(40_00_000)).toBe(7_87_800)
  expect(taxInIndia(50_75_000)).toBe(11_23_200) // no surcharge yet
  expect(taxInIndia(50_85_000)).toBe(11_33_600) // relief just above 50 lakh
  expect(taxInIndia(80_75_000)).toBe(Math.round(19_80_000 * 1.1 * 1.04))
  expect(taxInIndia(1_50_75_000)).toBe(Math.round(40_80_000 * 1.15 * 1.04))
  expect(taxInIndia(3_00_75_000)).toBe(Math.round(85_80_000 * 1.25 * 1.04))
})

test('tax never falls and take-home never shrinks as the salary grows, apart from the 4% on relief', () => {
  let last = 0
  for (let salary = 0; salary < 3e7; salary += 25_000) {
    const tax = taxInIndia(salary)
    expect(tax).toBeGreaterThanOrEqual(last)
    expect(tax - last).toBeLessThanOrEqual(25_000 * 1.04 + 1)
    last = tax
  }
})

test('a Dubai salary is compared by what it buys after tax and rent', () => {
  const without = comparePlaces({ ...DEFAULT_PLAN, rentDubai: 0 }, rates)!
  expect(Math.round(without.needed / 1000)).toBe(387) // the example in the plan
  expect(without.more).toBeNull()
  const same = comparePlaces({ ...DEFAULT_PLAN, dubai: comparePlaces(DEFAULT_PLAN, rates)!.needed / 12 }, rates)!
  expect(same.more).toBeCloseTo(0)
  expect(same.worthInIndia).toBeCloseTo(same.india.left)
  expect(comparePlaces({ ...DEFAULT_PLAN, dubai: 50_000 }, rates)!.more).toBeGreaterThan(0.3)
  expect(comparePlaces({ ...DEFAULT_PLAN, india: 10e5, rentIndia: 90_000, dubai: 20_000 }, rates)!.more).toBeNull()
  expect(comparePlaces(DEFAULT_PLAN, {})).toBeNull()
})

const make = (id: string, fields: Partial<Job> = {}) => ({ id, company: id, role: 'data_engineer', level: 'senior', scope: 'restricted', allowed_countries: ['IN'], salary_usd_year: null, ...fields }) as unknown as Job

test('a job fills in the same pay for both places', () => {
  expect(planFor(make('a', { salary_usd_year: 95_000 }), rates, DEFAULT_PLAN)).toEqual({ ...DEFAULT_PLAN, india: 88_80_000, dubai: 29_100 })
  expect(planFor(make('a'), rates, DEFAULT_PLAN)).toBeNull()
})

test('pay is compared only with enough jobs of the same role, level and country', () => {
  const paid = [50, 60, 70, 80, 90].map((k, i) => make(`p${i}`, { salary_usd_year: k * 1000, company: i < 2 ? 'Same' : `c${i}` }))
  const others = [make('us', { salary_usd_year: 200_000, allowed_countries: ['US'] }), make('lead', { salary_usd_year: 200_000, level: 'lead' }), make('none')]
  const job = make('x', { salary_usd_year: 75_000 })
  expect(similarPay(job, [job, ...paid, ...others])).toEqual({ low: 60_000, high: 80_000, count: 5, companies: 4, below: 3 })
  expect(similarPay(make('y'), paid)!.below).toBeNull()
  expect(similarPay(job, paid.slice(1))).toBeNull()
})
