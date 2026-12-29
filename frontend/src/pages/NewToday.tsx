import { useState } from 'react'
import { Link } from 'react-router'

import { JobResults } from '../components/JobResults'
import { findJobs, newJobs, NO_FILTERS, type SiteData } from '../data/jobs'
import { preferences } from '../data/storage'
import { dateTime } from '../format'

export function NewToday({ data }: { data: SiteData }) {
  const where = preferences.use()
  const [unclear, setUnclear] = useState(false)
  const [page, setPage] = useState(1)
  const fresh = newJobs(data)
  const open = findJobs(fresh, where, NO_FILTERS)
  const vague = findJobs(fresh, where, { ...NO_FILTERS, labels: ['unclear'] })
  const run = data.runs[0]
  const show = (value: boolean) => {
    setUnclear(value)
    setPage(1)
  }

  return (
    <>
      <h1>New today</h1>
      <p className="lead">
        Last checked {dateTime(run.started_at)}. {run.status !== 'ok' ? <Link to="/sources">See which sources had problems</Link> : null}
      </p>
      <div className="switch" role="group" aria-label="Which new jobs">
        <button type="button" aria-pressed={!unclear} onClick={() => show(false)}>
          Open to you <span className="count">{open.length}</span>
        </button>
        <button type="button" aria-pressed={unclear} onClick={() => show(true)}>
          Country unclear <span className="count">{vague.length}</span>
        </button>
      </div>
      <JobResults
        jobs={unclear ? vague : open}
        page={page}
        onPage={(next) => { setPage(next); window.scrollTo(0, 0) }}
        empty={<p>Nothing new here today. <Link to="/jobs">Browse all open jobs</Link></p>}
      />
    </>
  )
}
