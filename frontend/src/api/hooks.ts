import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Preferences, type TrackerInput } from './client'

export const useJobs = (query: URLSearchParams) =>
  useQuery({ queryKey: ['jobs', query.toString()], queryFn: () => api.jobs(query), placeholderData: keepPreviousData })
export const useJob = (id: number) => useQuery({ queryKey: ['job', id], queryFn: () => api.job(id) })
export const useTracker = () => useQuery({ queryKey: ['tracker'], queryFn: api.tracker })
export const useSummary = () => useQuery({ queryKey: ['summary'], queryFn: api.summary })
export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: api.health })
export const usePreferences = () => useQuery({ queryKey: ['preferences'], queryFn: api.preferences })
export const useCountries = () => useQuery({ queryKey: ['countries'], queryFn: api.countries, staleTime: Infinity })

/** Names of the home and future country, for labels such as "Open to India". */
export function useCountryNames() {
  const { data: preferences } = usePreferences()
  const { data: countries } = useCountries()
  const name = (code?: string | null) => countries?.find((c) => c.code === code)?.name ?? code ?? ''
  return { home: name(preferences?.home_country), future: name(preferences?.future_country) }
}

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['jobs', 'job', 'tracker'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export function useTrack(id: number) {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (entry: TrackerInput) => api.track(id, entry), onSuccess: refresh })
}

export function useUntrack(id: number) {
  const refresh = useRefresh()
  return useMutation({ mutationFn: () => api.untrack(id), onSuccess: refresh })
}

export function useSavePreferences() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (value: Preferences) => api.savePreferences(value),
    onSuccess: () => client.invalidateQueries(),
  })
}
