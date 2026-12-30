import { expect, test } from 'vitest'

import { convertedPay, factsOf, localHours, otherSkills } from './facts'
import type { Job } from './jobs'

const rates = { USD: 1, INR: 93.46, AED: 3.6725, EUR: 0.93757 }
const job = (fields: Partial<Job>) => ({ skills: [], salary_min: null, salary_max: null, salary_currency: null, salary_usd_year: null, ...fields }) as Job

test('a job saved before facts were read has none', () => {
  expect(factsOf(job({}))).toMatchObject({ must_skills: [], years: null, visa: 'unstated', hours: null })
  expect(otherSkills(job({ skills: ['SQL'] }))).toEqual(['SQL'])
})

test('pay is shown in the currencies of both countries', () => {
  const paid = job({ salary_min: 70_000, salary_max: 95_000, salary_currency: 'USD', salary_usd_year: 95_000 })
  expect(convertedPay(paid, ['IN', 'AE'], rates)).toEqual(['₹65 to 89 lakh a year', 'AED 257k to 349k a year'])
  expect(convertedPay(paid, ['US', 'DE', 'FR', ''], rates)).toEqual(['EUR 66k to 89k a year'])
  const big = job({ salary_max: 200_000, salary_currency: 'USD', salary_usd_year: 200_000 })
  expect(convertedPay(big, ['IN'], rates)).toEqual(['₹1.87 crore a year'])
  expect(convertedPay(job({}), ['IN'], rates)).toEqual([])
  expect(convertedPay(paid, ['IN'], {})).toEqual([])
})

test('hours are turned into the reader\'s own time, in summer too', () => {
  const winter = new Date('2026-12-30T10:00:00Z')
  const paris = { zone: 'Europe/Berlin', start: 540, end: 1020, overlap: null }
  expect(localHours(paris, 'Asia/Kolkata', winter)).toBe('09:00 to 17:00 Berlin time is 13:30 to 21:30 for you')
  expect(localHours(paris, 'Asia/Kolkata', new Date('2026-07-01T10:00:00Z'))).toContain('12:30 to 20:30')
  expect(localHours({ zone: 'America/New_York', start: null, end: null, overlap: 3 }, 'Asia/Kolkata', winter)).toBe('A 09:00 to 17:00 day in New York time is 19:30 to 03:30 for you')
  expect(localHours(paris, 'Europe/Paris', winter)).toBe('09:00 to 17:00, the same as your time')
})
