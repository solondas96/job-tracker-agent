import { expect, test } from 'vitest'

import { hiringOf, lookUp } from './companies'
import type { Job } from './jobs'

const make = (fields: Partial<Job>) => ({ workplace: 'remote', scope: 'worldwide', allowed_countries: [], skills: [], visa: 'unstated', posted_at: null, ...fields }) as unknown as Job

test('a company is summed up from what its jobs state', () => {
  const now = Date.parse('2026-12-30T12:00:00Z')
  const hiring = hiringOf([
    make({ skills: ['dbt', 'SQL'], years: 3, salary_usd_year: 90_000, visa: 'offered', posted_at: '2026-12-29T00:00:00Z' }),
    make({ skills: ['SQL'], years: 8, workplace: 'hybrid', scope: 'restricted', allowed_countries: ['IN'], posted_at: '2026-12-10T00:00:00Z' }),
    make({ visa: 'not_offered', posted_at: '2026-12-20T00:00:00Z' }),
  ], now)
  expect(hiring).toEqual({
    workplaces: [['remote', 2], ['hybrid', 1]], places: [['anywhere', 2], ['IN', 1]], skills: [['SQL', 2], ['dbt', 1]],
    years: { low: 3, high: 8, count: 2 }, payUsd: { low: 90_000, high: 90_000, count: 1 }, visa: { offered: 1, refused: 1 }, age: 10,
  })
  expect(hiringOf([make({})], now)).toMatchObject({ years: null, payUsd: null, age: null })
})

test('names with special characters are safe in a search address', () => {
  expect(lookUp('Elm & Oak')[0][1]).toBe('https://www.google.com/search?q=site%3Alinkedin.com%2Fcompany%20%22Elm%20%26%20Oak%22')
})
