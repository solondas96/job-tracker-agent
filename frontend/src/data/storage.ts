import { useSyncExternalStore } from 'react'

import type { Job, Preferences, View } from './jobs'
import type { Profile } from './match'
import { DEFAULT_PLAN, type PayPlan } from './pay'

/** Notes and settings are kept in this browser. Only sync.ts sends them on, to the person's own private repository, when they set that up. */

export const TRACKER_STATUSES = ['saved', 'applied', 'interviewing', 'offer', 'rejected'] as const
export type TrackerStatus = (typeof TRACKER_STATUSES)[number]
export type TrackerInput = { status: TrackerStatus; notes: string; applied_on: string | null; follow_up_on: string | null }
/** The job is copied in, so it can still be shown after the employer takes it down. */
export type TrackerEntry = TrackerInput & { updated_at: string; job: Job }
export type Tracker = Record<string, TrackerEntry>

const DEFAULTS: Preferences = { home: 'IN', future: 'AE' }

/** When each thing last changed, so that two devices can be put together. A job with a time but no notes was removed. */
export type Changes = Record<string, string>
export const jobKey = (id: string) => `job:${id}`
let whenChanged: (() => void) | undefined
/** One listener, told after every change made here, but not after changes brought in from another device. */
export const onChange = (listener: (() => void) | undefined) => { whenChanged = listener }

function store<T>(key: string, empty: T, valid: (value: unknown) => value is T, part = '') {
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
  const put = (next: T) => {
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      throw new Error('Your browser refused to save this. Its storage may be full or turned off.')
    }
    listeners.forEach((f) => f())
  }
  const write = (next: T) => {
    put(next)
    if (part) mark(part)
  }
  const subscribe = (listener: () => void) => {
    const other = (event: StorageEvent) => { if (event.key === key || event.key === null) listener() }
    listeners.add(listener)
    window.addEventListener('storage', other)
    return () => { listeners.delete(listener); window.removeEventListener('storage', other) }
  }
  return { read, write, put, isSet: () => localStorage.getItem(key) !== null, use: () => useSyncExternalStore(subscribe, read) }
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

const isChanges = (value: unknown): value is Changes => isObject(value) && Object.values(value).every((v) => !Number.isNaN(Date.parse(String(v))))
const changes = store<Changes>('job-tracker-changes', {}, isChanges)
function mark(...parts: string[]) {
  const now = new Date().toISOString()
  changes.put({ ...changes.read(), ...Object.fromEntries(parts.map((p) => [p, now])) })
  whenChanged?.()
}

export const preferences = store('job-tracker-settings', DEFAULTS, isPreferences, 'settings')
const tracker = store<Tracker>('job-tracker-notes', {}, isTracker)
const backedUp = store('job-tracker-last-backup', '', isText)

export const useTracker = tracker.use
export const useLastBackup = backedUp.use

export function track(job: Job, input: TrackerInput) {
  // Ask the browser not to clear these notes when it runs low on space.
  void navigator.storage?.persist?.()
  tracker.write({ ...tracker.read(), [job.id]: { ...input, job, updated_at: new Date().toISOString() } })
  mark(jobKey(job.id))
}

export function untrack(id: string) {
  const { [id]: _, ...rest } = tracker.read()
  tracker.write(rest)
  mark(jobKey(id))
}

/** Undo: return one job to exactly how it was. */
export function putBack(id: string, entry: TrackerEntry | undefined) {
  if (!entry) return untrack(id)
  tracker.write({ ...tracker.read(), [id]: entry })
  mark(jobKey(id))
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
export const profile = store('job-tracker-profile', NO_PROFILE, isProfile, 'profile')
export const forgetProfile = () => profile.write(NO_PROFILE)

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isPayPlan = (value: unknown): value is PayPlan =>
  isObject(value) && isAmount(value.india) && (value.dubai === null || isAmount(value.dubai)) && isAmount(value.rentIndia) && isAmount(value.rentDubai)
export const payPlan = store('job-tracker-pay', DEFAULT_PLAN, isPayPlan, 'pay')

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
  if (newer.length) mark(...newer.map(([id]) => jobKey(id)))
  if (isPreferences(backup.settings) && !Object.keys(current).length) preferences.write(backup.settings)
  // Backups from before the matching have no skills, and skills picked here are never replaced.
  const skills = isProfile(backup.profile) && backup.profile.skills.length > 0 && !profile.read().skills.length
  if (skills) profile.write(backup.profile as Profile)
  return { jobs: newer.length, skills }
}

/** Everything that travels between devices. The file in the private repository, which is also a valid backup. */
export type Everything = { app: 'job-tracker'; version: 1; settings?: Preferences; profile?: Profile; pay?: PayPlan; tracker: Tracker; changed: Changes }

const PARTS = { settings: preferences, profile, pay: payPlan }
/** Older than any change that was noted, for what was set before changes were. */
const LONG_AGO = '2000-01-01T00:00:00.000Z'

export function readEverything(): Everything {
  const changed = { ...changes.read() }
  const all: Everything = { app: 'job-tracker', version: 1, tracker: tracker.read(), changed }
  for (const [part, from] of Object.entries(PARTS)) {
    if (!from.isSet()) {
      delete changed[part]
      continue
    }
    Object.assign(all, { [part]: from.read() })
    changed[part] ??= LONG_AGO
  }
  for (const [id, entry] of Object.entries(all.tracker)) changed[jobKey(id)] ??= new Date(entry.updated_at).toISOString()
  return all
}

/** Takes over what `merge` made. Not noted as a change made here. */
export function writeEverything(all: Everything) {
  tracker.put(all.tracker)
  if (all.settings) preferences.put(all.settings)
  if (all.profile) profile.put(all.profile)
  if (all.pay) payPlan.put(all.pay)
  changes.put(all.changed)
}

export function isEverything(value: unknown): value is Everything {
  return isObject(value) && value.app === 'job-tracker' && value.version === 1 && isTracker(value.tracker) && isChanges(value.changed)
    && (value.settings === undefined || isPreferences(value.settings)) && (value.profile === undefined || isProfile(value.profile))
    && (value.pay === undefined || isPayPlan(value.pay))
}

/** For each job and each setting, the later change wins. A removal is a change too. When the times are equal, `there` wins. */
export function merge(here: Everything, there: Everything): Everything {
  const result: Everything = { app: 'job-tracker', version: 1, tracker: {}, changed: {} }
  for (const part of new Set([...Object.keys(there.changed), ...Object.keys(here.changed)])) {
    const from = Date.parse(here.changed[part] ?? '') > (Date.parse(there.changed[part] ?? '') || 0) ? here : there
    result.changed[part] = from.changed[part]
    if (part.startsWith('job:')) {
      const id = part.slice(4)
      if (from.tracker[id]) result.tracker[id] = from.tracker[id]
    } else if (part === 'settings') result.settings = from.settings
    else if (part === 'profile') result.profile = from.profile
    else if (part === 'pay') result.pay = from.pay
  }
  return result
}

/** The private repository, and the key that opens only that. Never part of a backup. */
export type Safe = { repository: string; key: string }
const isSafe = (value: unknown): value is Safe | null =>
  value === null || (isObject(value) && typeof value.repository === 'string' && typeof value.key === 'string')
export const safe = store<Safe | null>('job-tracker-safe', null, isSafe)
