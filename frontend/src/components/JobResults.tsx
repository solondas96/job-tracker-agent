import type { ReactNode } from 'react'

import type { Job } from '../data/jobs'
import { JobRow } from './JobRow'

const PAGE_SIZE = 25
type Props = { jobs: Job[]; page: number; onPage: (page: number) => void; empty: ReactNode }

export function JobResults({ jobs, page, onPage, empty }: Props) {
  const pages = Math.max(1, Math.ceil(jobs.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  if (!jobs.length) return <div className="empty">{empty}</div>
  return (
    <>
      <p className="total" role="status">{jobs.length === 1 ? '1 job' : `${jobs.length.toLocaleString()} jobs`}</p>
      <ul className="jobs">
        {jobs.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((job) => <JobRow key={job.id} job={job} />)}
      </ul>
      {pages > 1 ? (
        <nav className="pager" aria-label="Pages">
          <button type="button" disabled={current <= 1} onClick={() => onPage(current - 1)}>Previous</button>
          <span>Page {current} of {pages}</span>
          <button type="button" disabled={current >= pages} onClick={() => onPage(current + 1)}>Next</button>
        </nav>
      ) : null}
    </>
  )
}
