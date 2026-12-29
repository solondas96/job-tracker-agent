import type { ReactNode } from 'react'
import { Link, type Location, useLocation } from 'react-router'

/** What a job's address remembers: the screen it was opened from, and the list to step through. */
export type JobState = { background: Location; ids: string[] } | null

export function JobLink({ id, ids = [], className, children }: { id: string; ids?: string[]; className?: string; children: ReactNode }) {
  // Inside a screen this is that screen, even while a job is open beside it.
  const background = useLocation()
  const open = window.location.pathname.includes('/jobs/')
  return (
    <Link className={className} to={`/jobs/${id}`} replace={open} state={{ background, ids: ids.slice(0, 200) } satisfies JobState}>
      {children}
    </Link>
  )
}
