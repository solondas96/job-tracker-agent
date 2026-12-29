import type { ReactNode } from 'react'

import { useJobs } from '../api/hooks'
import { JobRow } from './JobRow'
import { Problem } from './Problem'

type Props = { query: URLSearchParams; page: number; onPage: (page: number) => void; empty: ReactNode }

export function JobResults({ query, page, onPage, empty }: Props) {
  const full = new URLSearchParams(query)
  full.set('page', String(page))
  const jobs = useJobs(full)
  if (jobs.isError) return <Problem error={jobs.error} retry={jobs.refetch} />
  if (jobs.isPending) return <p className="loading">Loading jobs…</p>

  const { items, total, page_size } = jobs.data
  const pages = Math.max(1, Math.ceil(total / page_size))
  if (!total) return <div className="empty">{empty}</div>
  return (
    <div aria-busy={jobs.isPlaceholderData}>
      <p className="total" role="status">{total === 1 ? '1 job' : `${total.toLocaleString()} jobs`}</p>
      <ul className="jobs">{items.map((job) => <JobRow key={job.id} job={job} />)}</ul>
      {pages > 1 ? (
        <nav className="pager" aria-label="Pages">
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </nav>
      ) : null}
    </div>
  )
}
