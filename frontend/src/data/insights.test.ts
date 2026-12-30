import { expect, test } from 'vitest'

import { inFocus, mixOf, NO_FOCUS, payOf, placesOf, quantile, tally, thisWeek, ticks } from './insights'
import type { Job, SiteData } from './jobs'

const make = (id: string, extra: Partial<Job> = {}) => ({
  id, company: 'Acme', role: 'data_engineer', level: 'senior', workplace: 'remote', scope: 'restricted', allowed_countries: ['IN'],
  skills: ['Spark', 'SQL'], salary_usd_year: null, posted_at: '2026-12-29T00:00:00Z', ...extra,
}) as Job

test('a choice narrows the other charts but not its own', () => {
  const jobs = [make('1'), make('2', { workplace: 'hybrid' }), make('3', { skills: ['SQL'], allowed_countries: ['AE'] })]
  const focus = { ...NO_FOCUS, workplace: 'remote', skills: ['SQL', 'Spark'] }
  expect(inFocus(jobs, focus).map((j) => j.id)).toEqual(['1'])
  expect(inFocus(jobs, focus, 'workplace').map((j) => j.id)).toEqual(['1', '2'])
  expect(inFocus(jobs, { ...NO_FOCUS, country: 'AE' }).map((j) => j.id)).toEqual(['3'])
  expect(mixOf(jobs)).toEqual({ remote: 2, hybrid: 1, onsite: 0, unstated: 0 })
})

test('a job counts once for each of its skills and countries', () => {
  const jobs = [make('1', { allowed_countries: ['IN', 'AE'] }), make('2'), make('3', { scope: 'worldwide', allowed_countries: [] }), make('4', { scope: 'unclear' })]
  expect(tally(jobs, (j) => j.skills)).toEqual([['Spark', 4], ['SQL', 4]])
  expect(tally(jobs, placesOf)).toEqual([['IN', 2], ['AE', 1], ['anywhere', 1]])
})

test('pay needs enough jobs that state it', () => {
  const paid = [100, 110, 120, 130].map((n, i) => make(String(i), { salary_usd_year: n * 1000 }))
  expect(payOf([...paid, make('x')])).toBeNull()
  expect(payOf([...paid, make('y', { salary_usd_year: 140_000 })])).toEqual({ low: 110_000, middle: 120_000, high: 130_000, count: 5 })
  expect(quantile([1, 2], 0.5)).toBe(1.5)
})

test('this week counts back from the latest check', () => {
  const data = { runs: [{ started_at: '2026-12-30T01:40:00Z' }], jobs: [make('new'), make('old', { posted_at: '2026-12-20T00:00:00Z' }), make('none', { posted_at: null })] } as SiteData
  expect(thisWeek(data).map((j) => j.id)).toEqual(['new'])
})

test('axis marks are round and cover the range', () => {
  expect(ticks(0, 90)).toEqual([0, 50, 100])
  expect(ticks(3010, 3090)).toEqual([3000, 3020, 3040, 3060, 3080, 3100])
  expect(ticks(5, 5)).toEqual([5])
})
