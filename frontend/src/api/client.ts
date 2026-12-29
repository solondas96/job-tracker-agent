import type { components } from './schema'

type Schemas = components['schemas']
export type Job = Schemas['JobOut']
export type JobDetail = Schemas['JobDetail']
export type JobPage = Schemas['JobPage']
export type Summary = Schemas['Summary']
export type Health = Schemas['Health']
export type FeedHealth = Schemas['FeedHealth']
export type Preferences = Schemas['Preferences']
export type Country = Schemas['Country']
export type TrackerInput = Required<Schemas['TrackerIn']>
export type TrackerStatus = TrackerInput['status']
export type Label = Job['label']

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { 'X-App': 'job-tracker', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : null
    throw new ApiError(response.status, detail ?? `The server had a problem (${response.status}). Try again in a minute.`)
  }
  if (data === null) throw new ApiError(response.status, 'The server sent an unexpected answer. Try again in a minute.')
  return data as T
}

export const api = {
  session: () => call<{ signed_in: boolean }>('GET', '/auth/session'),
  login: (password: string) => call('POST', '/auth/login', { password }),
  logout: () => call('POST', '/auth/logout'),
  jobs: (query: URLSearchParams) => call<JobPage>('GET', `/jobs?${query}`),
  job: (id: number) => call<JobDetail>('GET', `/jobs/${id}`),
  track: (id: number, entry: TrackerInput) => call<JobDetail>('PUT', `/jobs/${id}/tracker`, entry),
  untrack: (id: number) => call<void>('DELETE', `/jobs/${id}/tracker`),
  tracker: () => call<Job[]>('GET', '/tracker'),
  summary: () => call<Summary>('GET', '/summary'),
  health: () => call<Health>('GET', '/health/sources'),
  preferences: () => call<Preferences>('GET', '/preferences'),
  savePreferences: (value: Preferences) => call<Preferences>('PUT', '/preferences', value),
  countries: () => call<Country[]>('GET', '/countries'),
}
