import { useSyncExternalStore } from 'react'

import type { Job, Preferences, View } from './jobs'
import type { Profile } from './match'
import { DEFAULT_PLAN, type PayPlan } from './pay'

/** Notes and settings stay in this browser. Nothing here is ever sent anywhere. */

export const TRACKER_STATUSES = ['saved', 'applied', 'interviewing', 'offer', 'rejected'] as const
export type TrackerStatus = (typeof TRACKER_STATUSES)[number]
export type TrackerInput = { status: TrackerStatus; notes: string; applied_on: string | null; follow_up_on: string | null }
/** The job is copied in, so it can still be shown after the employer takes it down. */
export type TrackerEntry = TrackerInput & { updated_at: string; job: Job }
export type Tracker = Record<string, TrackerEntry>

const DEFAULTS: Preferences = { home: 'IN', future: 'AE' }

function store<T>(key: string, empty: T, valid: (value: unknown) => value is T) {
  const listeners = new Set<() => void>()
  let raw: string | null = null
  let value = empty
  const read = (): T => {
    const now = localStorage.getItem(key)
    if (now !== raw) {
      raw = now
      value = empty
      if (now !== null) {
        const parsed = parse(now)
        if (valid(parsed)) value = parsed
        // Never lose something unreadable: keep a copy before it can be overwritten.
        else localStorage.setItem(`${key}-unreadable`, now)
      }
    }
    return value
  }
  const write = (next: T) => {
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      throw new Error('Your browser refused to save this. Its storage may be full or turned off.')
    }
    listeners.forEach((f) => f())
  }
  const subscribe = (listener: () => void) => {
    const other = (event: StorageEvent) => { if (event.key === key || event.key === null) listener() }
    listeners.add(listener)
    window.addEventListener('storage', other)
    return () => { listeners.delete(listener); window.removeEventListener('storage', other) }
  }
  return { read, write, use: () => useSyncExternalStore(subscribe, read) }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isDate = (value: unknown) => value === null || (typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value))
const isUrl = (value: unknown) => typeof value === 'string' && /^https?:\/\//.test(value)
const isEntry = (value: unknown): value is TrackerEntry =>
  isObject(value) && TRACKER_STATUSES.includes(value.status as TrackerStatus) && typeof value.notes === 'string'
  && isDate(value.applied_on) && isDate(value.follow_up_on) && !Number.isNaN(Date.parse(String(value.updated_at)))
  && isObject(value.job) && typeof value.job.id === 'string' && typeof value.job.title === 'string'
  && typeof value.job.company === 'string' && isUrl(value.job.apply_url)
  && Array.isArray(value.job.postings) && value.job.postings.every((p) => isObject(p) && isUrl(p.url))
  && ['skills', 'allowed_countries', 'excluded_countries'].every((k) => Array.isArray((value.job as Record<string, unknown>)[k]))
const isTracker = (value: unknown): value is Tracker =>
  isObject(value) && Object.entries(value).every(([id, entry]) => isEntry(entry) && entry.job.id === id)
const isPreferences = (value: unknown): value is Preferences =>
  isObject(value) && typeof value.home === 'string' && typeof value.future === 'string'
const isText = (value: unknown): value is string => typeof value === 'string'

export const preferences = store('job-tracker-settings', DEFAULTS, isPreferences)
const tracker = store<Tracker>('job-tracker-notes', {}, isTracker)
const backedUp = store('job-tracker-last-backup', '', isText)

export const useTracker = tracker.use
export const useLastBackup = backedUp.use

export function track(job: Job, input: TrackerInput) {
  // Ask the browser not to clear these notes when it runs low on space.
  void navigator.storage?.persist?.()
  tracker.write({ ...tracker.read(), [job.id]: { ...input, job, updated_at: new Date().toISOString() } })
}

export function untrack(id: string) {
  const { [id]: _, ...rest } = tracker.read()
  tracker.write(rest)
}

/** Undo: return one job to exactly how it was. */
export function putBack(id: string, entry: TrackerEntry | undefined) {
  if (entry) tracker.write({ ...tracker.read(), [id]: entry })
  else untrack(id)
}

export type Appearance = 'system' | 'light' | 'dark'
const isAppearance = (value: unknown): value is Appearance => value === 'system' || value === 'light' || value === 'dark'
export const appearance = store<Appearance>('job-tracker-appearance', 'system', isAppearance)

const DEFAULT_VIEW: View = { workplace: 'all', employment: 'all', level: 'senior' }
const isView = (value: unknown): value is View =>
  isObject(value) && ['all', 'remote', 'hybrid', 'onsite', 'unstated'].includes(value.workplace as string)
  && ['all', 'full_time', 'part_time', 'contract', 'internship', 'unstated'].includes(value.employment as string)
  && ['senior', 'all'].includes(value.level as string)
export const view = store('job-tracker-view', DEFAULT_VIEW, isView)

const NO_PROFILE: Profile = { skills: [], years: null, roles: ['data_engineer', 'data_architect', 'data_platform', 'ai_data'], levels: ['senior', 'lead', 'staff', 'principal', 'architect'] }
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText)
const isProfile = (value: unknown): value is Profile =>
  isObject(value) && isTexts(value.skills) && isTexts(value.roles) && isTexts(value.levels)
  && (value.years === null || (typeof value.years === 'number' && value.years >= 0))
export const profile = store('job-tracker-profile', NO_PROFILE, isProfile)
export const forgetProfile = () => profile.write(NO_PROFILE)

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isPayPlan = (value: unknown): value is PayPlan =>
  isObject(value) && isAmount(value.india) && (value.dubai === null || isAmount(value.dubai)) && isAmount(value.rentIndia) && isAmount(value.rentDubai)
export const payPlan = store('job-tracker-pay', DEFAULT_PLAN, isPayPlan)

export function makeBackup(): string {
  return JSON.stringify({ app: 'job-tracker', version: 1, settings: preferences.read(), profile: profile.read(), tracker: tracker.read() }, null, 2)
}

export const noteBackup = () => backedUp.write(new Date().toISOString())

/** Adds a backup to what is here. Where both have the same job, the later change wins. Says what was taken. */
export function restoreBackup(text: string): { jobs: number; skills: boolean } {
  const backup = parse(text)
  if (!isObject(backup) || backup.app !== 'job-tracker' || backup.version !== 1 || !isTracker(backup.tracker)) {
    throw new Error('This is not an Upstream backup, or it is damaged. Nothing was changed.')
  }
  const current = tracker.read()
  const newer = Object.entries(backup.tracker)
    .filter(([id, entry]) => !current[id] || Date.parse(entry.updated_at) > Date.parse(current[id].updated_at))
  tracker.write({ ...current, ...Object.fromEntries(newer) })
  if (isPreferences(backup.settings) && !Object.keys(current).length) preferences.write(backup.settings)
  // Backups from before the matching have no skills, and skills picked here are never replaced.
  const skills = isProfile(backup.profile) && backup.profile.skills.length > 0 && !profile.read().skills.length
  if (skills) profile.write(backup.profile as Profile)
  return { jobs: newer.length, skills }
}
