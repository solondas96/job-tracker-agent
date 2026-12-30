import { expect, test } from 'vitest'

import { findJobs, isStale, type Job, labelFor, newJobs, NO_FILTERS, type SiteData } from './jobs'

const make = (id: string, fields: Partial<Job> = {}): Job => ({
  id, title: 'Senior Data Engineer', company: 'Acme', location_text: 'India', apply_url: 'https://x/1', role: 'data_engineer',
  level: 'senior', workplace: 'remote', employment: 'full_time', scope: 'restricted', allowed_countries: ['IN'], excluded_countries: [], evidence: '', timezone_note: '',
  skills: [], must_skills: [], nice_skills: [], years: null, years_evidence: '', visa: 'unstated', visa_evidence: '', relocation: 'unstated', relocation_evidence: '',
  languages: [], mentions: [], hours: null, salary_min: null, salary_max: null, salary_currency: null, salary_period: null, salary_text: '',
  salary_usd_year: null, score: 60, posted_at: '2026-12-29T00:00:00Z', first_seen_at: '2026-12-30T01:40:00Z',
  postings: [{ source: 'lever', feed: 'lever:acme', external_id: id, url: 'https://x/1' }], ...fields,
})
const jobs = [
  make('india', { skills: ['dbt'], salary_max: 60_000, salary_usd_year: 60_000 }),
  make('world', { scope: 'worldwide', allowed_countries: [], company: 'Globex', level: 'lead', score: 65 }),
  make('us', { allowed_countries: ['US'] }),
  make('vague', { scope: 'unclear', allowed_countries: [] }),
  make('notin', { scope: 'worldwide', allowed_countries: [], excluded_countries: ['IN'] }),
  make('gulf', { allowed_countries: ['AE'] }),
]
const india = { home: 'IN', future: 'AE' }
const ids = (filters = {}, where = india) => findJobs(jobs, where, { ...NO_FILTERS, ...filters }).map((j) => j.id)

test('jobs open from India show first, and nothing that is closed to India', () => {
  expect(ids()).toEqual(['world', 'india'])
  expect(ids({ labels: ['unclear'] })).toEqual(['vague'])
  expect(ids({ labels: ['not_open'] })).toEqual(['gulf', 'notin', 'us'])
})

test('moving country changes who can apply', () => {
  expect(ids({}, { home: 'AE', future: '' })).toEqual(['world', 'gulf', 'notin'])
  expect(labelFor(jobs[0], 'AE')).toBe('not_open')
  expect(ids({ futureToo: true })).toEqual(['world'])
})

test('filters', () => {
  expect(ids({ search: 'globex LEAD' })).toEqual([])
  expect(ids({ search: 'globex senior' })).toEqual(['world'])
  expect(ids({ search: 'DBT' })).toEqual(['india'])
  expect(ids({ levels: ['senior'] })).toEqual(['india'])
  expect(ids({ sources: ['himalayas'] })).toEqual([])
  expect(ids({ hasSalary: true })).toEqual(['india'])
  expect(ids({ minSalaryUsd: 70_000 })).toEqual([])
})

test('workplace, job type and level', () => {
  const kinds = [
    make('remote'), make('hybrid', { workplace: 'hybrid' }), make('dubai', { workplace: 'onsite', allowed_countries: ['AE'] }),
    make('contract', { employment: 'contract', workplace: 'unstated' }), make('junior', { level: 'junior' }), make('plain', { level: 'unstated' }),
  ]
  const all = { workplace: 'all', employment: 'all', level: 'all' } as const
  const find = (view = {}, filters = {}) => findJobs(kinds, india, { ...NO_FILTERS, ...filters }, { ...all, ...view }).map((j) => j.id).sort()
  expect(find()).toEqual(['contract', 'hybrid', 'junior', 'plain', 'remote'])
  expect(find({ level: 'senior' })).toEqual(['contract', 'hybrid', 'remote'])
  expect(find({ level: 'senior' }, { levels: ['junior'] })).toEqual(['junior'])
  expect(find({ workplace: 'hybrid' })).toEqual(['hybrid'])
  expect(find({ workplace: 'unstated', employment: 'contract' })).toEqual(['contract'])
  expect(find({}, { labels: ['relocate'] })).toEqual(['dubai'])
  expect(labelFor(kinds[2], 'AE')).toBe('open')
  // Saved by the first version, which had no workplace.
  expect(labelFor({ ...make('old', { allowed_countries: ['US'] }), workplace: undefined } as unknown as Job, 'IN')).toBe('not_open')
})

test('new today means first seen on the day of the latest check', () => {
  const run = { started_at: '2026-12-30T01:40:00Z', finished_at: '2026-12-30T01:45:00Z', status: 'ok' as const, new_jobs: 1, closed_jobs: 0 }
  const data = { version: 1, feeds: [], boards: [], waiting: [], history: [], rates: {}, countries: [], companies: [], runs: [run], jobs: [make('new'), make('old', { first_seen_at: '2026-12-28T01:40:00Z' })] } as SiteData
  expect(newJobs(data).map((j) => j.id)).toEqual(['new'])
  expect(newJobs({ ...data, runs: [] })).toEqual([])
  expect(isStale(data, Date.parse('2026-12-31T02:30:00Z'))).toBe(false)
  expect(isStale(data, Date.parse('2027-01-01T02:30:00Z'))).toBe(true)
})
