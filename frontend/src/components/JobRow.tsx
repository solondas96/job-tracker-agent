import { Link } from 'react-router'

import type { Job } from '../api/client'
import { useCountryNames, useTrack, useUntrack } from '../api/hooks'
import { ago, labelText, LEVELS, ROLES, salary, SOURCES, STATUSES } from '../format'

export function CountryLabel({ job }: { job: Job }) {
  const { home, future } = useCountryNames()
  return (
    <span className="labels">
      <span className={`label ${job.label}`}>{labelText(job.label, home)}</span>
      {job.open_in_future_country && future ? <span className="label future">Also {future}</span> : null}
    </span>
  )
}

export function SourceLinks({ job }: { job: Job }) {
  return (
    <span className="sources">
      Seen on{' '}
      {job.sources.map((s, i) => (
        <span key={s.url}>
          {i ? ', ' : ''}
          <a href={s.url} target="_blank" rel="noreferrer">{SOURCES[s.source]}</a>
        </span>
      ))}
    </span>
  )
}

export function SaveButton({ job }: { job: Job }) {
  const track = useTrack(job.id)
  const untrack = useUntrack(job.id)
  const failed = track.isError || untrack.isError
  if (job.tracker && job.tracker.status !== 'saved') {
    return <Link className="button" to={`/jobs/${job.id}`}>{STATUSES[job.tracker.status]}</Link>
  }
  // Removing a saved job that has notes happens on its own page, where the notes are visible.
  if (job.tracker?.notes) return <Link className="button" to={`/jobs/${job.id}`}>Saved, with notes</Link>
  const saved = Boolean(job.tracker)
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${job.title} at ${job.company}`}
      disabled={track.isPending || untrack.isPending}
      onClick={() =>
        saved ? untrack.mutate() : track.mutate({ status: 'saved', notes: '', applied_on: null, follow_up_on: null })
      }
    >
      {failed ? 'Not saved, try again' : saved ? 'Saved' : 'Save'}
    </button>
  )
}

export function JobRow({ job }: { job: Job }) {
  const pay = salary(job)
  return (
    <li className={job.closed_at ? 'job closed' : 'job'}>
      <div className="job-main">
        <h3><Link to={`/jobs/${job.id}`}>{job.title}</Link></h3>
        <p className="company">
          <strong>{job.company}</strong>
          {job.posted_at ? <span>Posted {ago(job.posted_at)}</span> : null}
          {job.closed_at ? <span>Closed {ago(job.closed_at)}</span> : null}
        </p>
        <CountryLabel job={job} />
        <p className="evidence">{job.evidence}</p>
        <p className="facts">
          <span>{ROLES[job.role]}</span>
          <span>{LEVELS[job.level]}</span>
          {pay ? <span>{pay}</span> : null}
          <SourceLinks job={job} />
        </p>
      </div>
      <div className="job-actions">
        <SaveButton job={job} />
        {job.closed_at ? null : (
          <a className="button primary" href={job.apply_url} target="_blank" rel="noreferrer"
            aria-label={`Apply for ${job.title} at ${job.company}`}>Apply</a>
        )}
      </div>
    </li>
  )
}
