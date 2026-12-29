import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import type { SiteData } from './jobs'
import { preferences } from './storage'

export async function loadData(): Promise<SiteData> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/jobs.json`, { cache: 'no-cache' }).catch(() => {
    throw new Error('Could not load the job list. Check your connection and try again.')
  })
  if (!response.ok) throw new Error(`The job list could not be loaded (${response.status}). Try again in a minute.`)
  const data = await response.json().catch(() => null)
  if (data?.version !== 1) throw new Error('The job list has an unexpected format. Reload the page.')
  return data
}

export const useSiteData = () => useQuery({ queryKey: ['site-data'], queryFn: loadData, staleTime: 5 * 60_000, retry: 2 })

/** Names of the home and future country, for labels such as "Open to India". */
export function useCountryNames() {
  const { data } = useSiteData()
  const chosen = preferences.use()
  const names = useMemo(() => new Map(data?.countries.map((c) => [c.code, c.name])), [data])
  const nameOf = (code: string) => names.get(code) ?? code
  return { home: nameOf(chosen.home), future: nameOf(chosen.future), nameOf }
}
