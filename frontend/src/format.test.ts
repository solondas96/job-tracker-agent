import { expect, test } from 'vitest'

import type { Job } from './data/jobs'
import { ago, isPast, labelText, salary } from './format'

const pay = (fields: Partial<Job>) =>
  salary({ salary_min: null, salary_max: null, salary_currency: null, salary_period: null, salary_text: '', ...fields } as Job)

test('salary shows a range, one amount, or the source text', () => {
  expect(pay({ salary_min: 70_000, salary_max: 95_000, salary_currency: 'USD', salary_period: 'annual' })).toBe('USD 70k to 95k a year')
  expect(pay({ salary_min: 60, salary_max: 60, salary_currency: 'EUR', salary_period: 'hourly' })).toBe('EUR 60 an hour')
  expect(pay({ salary_text: 'Competitive' })).toBe('Competitive')
})

test('age is given in whole days and months', () => {
  const now = Date.parse('2026-12-30T12:00:00Z')
  expect(ago('2026-12-30T01:00:00Z', now)).toBe('today')
  expect(ago('2026-12-29T01:00:00Z', now)).toBe('yesterday')
  expect(ago('2026-12-20T12:00:00Z', now)).toBe('10 days ago')
  expect(ago('2026-10-20T12:00:00Z', now)).toBe('2 months ago')
})

test('a follow-up is overdue only after its day has ended', () => {
  const now = new Date('2026-12-30T12:00:00').getTime()
  expect(isPast('2026-12-29', now)).toBe(true)
  expect(isPast('2026-12-30', now)).toBe(false)
  expect(isPast(null, now)).toBe(false)
})

test('labels name the home country, also before it has loaded', () => {
  expect(labelText('open', 'India')).toBe('Open to India')
  expect(labelText('not_open', '')).toBe('Not open to your country')
})
