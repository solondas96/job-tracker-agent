import { beforeEach, expect, test, vi } from 'vitest'

import type { Job } from './jobs'
import { forgetProfile, makeBackup, preferences, profile, restoreBackup, track, untrack } from './storage'

const job = (id: string) => ({
  id, title: 'Data Architect', company: 'Acme', apply_url: 'https://x/1', postings: [{ url: 'https://x/1' }],
  skills: [], allowed_countries: [], excluded_countries: [],
}) as unknown as Job
const saved = { status: 'saved', notes: '', applied_on: null, follow_up_on: null } as const
const entries = () => JSON.parse(makeBackup()).tracker

beforeEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

test('a restored backup keeps the later change on each side', () => {
  vi.useFakeTimers({ now: new Date('2026-12-30') })
  track(job('a'), { ...saved, notes: 'old' })
  track(job('b'), { ...saved, notes: 'only in the backup' })
  const backup = makeBackup()
  vi.setSystemTime(new Date('2026-12-31'))
  track(job('a'), { ...saved, notes: 'new' })
  untrack('b')
  expect(restoreBackup(backup)).toEqual({ jobs: 1, skills: false })
  expect(entries().a.notes).toBe('new')
  expect(entries().b.notes).toBe('only in the backup')
})

test('a wrong file changes nothing', () => {
  track(job('a'), saved)
  const before = makeBackup()
  const unsafe = JSON.parse(before)
  unsafe.tracker.a.job.apply_url = 'javascript:alert(1)'
  for (const text of ['', 'hello', '{}', '[]', before.replace('"saved"', '"hired"'), JSON.stringify(unsafe)]) {
    expect(() => restoreBackup(text), text).toThrow(/not a job tracker backup/)
  }
  expect(makeBackup()).toBe(before)
})

test('unreadable notes are set aside, not overwritten', () => {
  localStorage.setItem('job-tracker-notes', '{"broken')
  track(job('a'), saved)
  expect(localStorage.getItem('job-tracker-notes-unreadable')).toBe('{"broken')
  expect(Object.keys(entries())).toEqual(['a'])
})

test('a full browser storage is reported', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  expect(() => track(job('a'), saved)).toThrow(/refused to save/)
})

test('India now and the UAE later are the starting settings', () => {
  expect(preferences.read()).toEqual({ home: 'IN', future: 'AE' })
})

test('skills travel in a backup, never replace newer ones, and older backups still work', () => {
  profile.write({ ...profile.read(), skills: ['dbt'], years: 9 })
  const backup = makeBackup()
  profile.write({ ...profile.read(), skills: ['Kafka'] })
  expect(restoreBackup(backup)).toEqual({ jobs: 0, skills: false })
  expect(profile.read().skills).toEqual(['Kafka'])
  forgetProfile()
  expect(restoreBackup(backup)).toEqual({ jobs: 0, skills: true })
  expect(profile.read()).toMatchObject({ skills: ['dbt'], years: 9 })
  const { profile: _, ...old } = JSON.parse(backup)
  expect(restoreBackup(JSON.stringify(old))).toEqual({ jobs: 0, skills: false })
})
