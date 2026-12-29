import { useState } from 'react'
import { Link } from 'react-router'

import { useSummary } from '../api/hooks'
import { JobResults } from '../components/JobResults'
import { dateTime } from '../format'

const CLEAR = new URLSearchParams({ new_only: 'true' })
const UNCLEAR = new URLSearchParams({ new_only: 'true', label: 'unclear' })

export function NewToday() {
  const { data: summary } = useSummary()
  const [unclear, setUnclear] = useState(false)
  const [page, setPage] = useState(1)
  const run = summary?.last_run
  const show = (value: boolean) => {
    setUnclear(value)
    setPage(1)
  }

  return (
    <>
      <h1>New today</h1>
      {run ? (
        <p className="lead">
          {run.status === 'failed'
            ? <>The last check, {dateTime(run.started_at)}, failed, so this list may be out of date. </>
            : <>Last checked {dateTime(run.started_at)}. </>}
          {run.status !== 'ok' ? <Link to="/sources">See which sources had problems</Link> : null}
        </p>
      ) : null}
      {summary && !run ? (
        <div className="empty"><p>No jobs yet. They appear here after the first daily check.</p></div>
      ) : (
        <>
          <div className="switch" role="group" aria-label="Which new jobs">
            <button type="button" aria-pressed={!unclear} onClick={() => show(false)}>
              Open to you <span className="count">{summary?.new_open ?? ''}</span>
            </button>
            <button type="button" aria-pressed={unclear} onClick={() => show(true)}>
              Country unclear <span className="count">{summary?.new_unclear ?? ''}</span>
            </button>
          </div>
          <JobResults
            query={unclear ? UNCLEAR : CLEAR}
            page={page}
            onPage={(next) => { setPage(next); window.scrollTo(0, 0) }}
            empty={<p>Nothing new here today. <Link to="/jobs">Browse all open jobs</Link></p>}
          />
        </>
      )}
    </>
  )
}
