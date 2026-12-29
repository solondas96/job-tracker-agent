import { Link } from 'react-router'

import type { Job, TrackerStatus } from '../api/client'
import { useTrack, useTracker } from '../api/hooks'
import { Problem } from '../components/Problem'
import { isPast, plainDate, STATUSES } from '../format'

const ORDER: TrackerStatus[] = ['offer', 'interviewing', 'applied', 'saved', 'rejected']

export function Tracker() {
  const tracked = useTracker()
  return (
    <>
      <h1>My tracker</h1>
      {tracked.isPending ? <p className="loading">Loading…</p> : null}
      {tracked.isError ? <Problem error={tracked.error} retry={tracked.refetch} /> : null}
      {tracked.data?.length === 0 ? (
        <div className="empty"><p>Nothing here yet. Press Save on a job in <Link to="/">New today</Link> to follow it here.</p></div>
      ) : null}
      {ORDER.map((status) => {
        const jobs = tracked.data?.filter((j) => j.tracker?.status === status) ?? []
        if (!jobs.length) return null
        return (
          <section key={status} aria-labelledby={`status-${status}`}>
            <h2 id={`status-${status}`}>{STATUSES[status]} <span className="count">{jobs.length}</span></h2>
            <ul className="tracked">{jobs.map((job) => <TrackedJob key={job.id} job={job} />)}</ul>
          </section>
        )
      })}
    </>
  )
}

function TrackedJob({ job }: { job: Job }) {
  const track = useTrack(job.id)
  const entry = job.tracker!
  const overdue = isPast(entry.follow_up_on)
  const move = (status: TrackerStatus) =>
    track.mutate({ status, notes: entry.notes, applied_on: entry.applied_on, follow_up_on: entry.follow_up_on })
  return (
    <li>
      <div>
        <h3><Link to={`/jobs/${job.id}`}>{job.title}</Link></h3>
        <p className="company">
          <strong>{job.company}</strong>
          {entry.applied_on ? <span>Applied {plainDate(entry.applied_on)}</span> : null}
          {entry.follow_up_on ? (
            <span className={overdue ? 'overdue' : ''}>{overdue ? 'Follow-up was due' : 'Follow up'} {plainDate(entry.follow_up_on)}</span>
          ) : null}
          {job.closed_at ? <span>Job closed</span> : null}
        </p>
        {entry.notes ? <p className="note">{entry.notes}</p> : null}
        {track.isError ? <Problem error={track.error} /> : null}
      </div>
      <select aria-label={`Status of ${job.title} at ${job.company}`} value={entry.status} disabled={track.isPending}
        onChange={(e) => move(e.target.value as TrackerStatus)}>
        {Object.entries(STATUSES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </li>
  )
}
