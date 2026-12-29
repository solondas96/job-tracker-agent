import { useState } from 'react'
import { Link } from 'react-router'

import { useCountryNames } from '../data/hooks'
import { canApply, type Job, labelFor } from '../data/jobs'
import { preferences, track, untrack, useTracker } from '../data/storage'
import { ago, labelText, LEVELS, ROLES, salary, SOURCES, STATUSES } from '../format'

export function CountryLabel({ job }: { job: Job }) {
  const names = useCountryNames()
  const { home, future } = preferences.use()
  const label = labelFor(job, home)
  return (
    <span className="labels">
      <span className={`label ${label}`}>{labelText(label, names.home)}</span>
      {future && canApply(labelFor(job, future)) ? <span className="label future">Also {names.future}</span> : null}
    </span>
  )
}

export function SourceLinks({ job }: { job: Job }) {
  return (
    <span className="sources">
      Seen on{' '}
      {job.postings.map((p, i) => (
        <span key={p.url}>
          {i ? ', ' : ''}
          <a href={p.url} target="_blank" rel="noreferrer">{SOURCES[p.source]}</a>
        </span>
      ))}
    </span>
  )
}

export function SaveButton({ job }: { job: Job }) {
  const entry = useTracker()[job.id]
  const [failed, setFailed] = useState(false)
  if (entry && entry.status !== 'saved') {
    return <Link className="button" to={`/jobs/${job.id}`}>{STATUSES[entry.status]}</Link>
  }
  // Removing a saved job that has notes happens on its own page, where the notes are visible.
  if (entry?.notes) return <Link className="button" to={`/jobs/${job.id}`}>Saved, with notes</Link>
  const toggle = () => {
    try {
      if (entry) untrack(job.id)
      else track(job, { status: 'saved', notes: '', applied_on: null, follow_up_on: null })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  return (
    <button type="button" aria-pressed={Boolean(entry)} aria-label={`Save ${job.title} at ${job.company}`} onClick={toggle}>
      {failed ? 'Not saved, try again' : entry ? 'Saved' : 'Save'}
    </button>
  )
}

export function JobRow({ job }: { job: Job }) {
  const pay = salary(job)
  return (
    <li className="job">
      <div className="job-main">
        <h3><Link to={`/jobs/${job.id}`}>{job.title}</Link></h3>
        <p className="company">
          <strong>{job.company}</strong>
          {job.posted_at ? <span>Posted {ago(job.posted_at)}</span> : null}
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
        <a className="button primary" href={job.apply_url} target="_blank" rel="noreferrer"
          aria-label={`Apply for ${job.title} at ${job.company}`}>Apply</a>
      </div>
    </li>
  )
}
