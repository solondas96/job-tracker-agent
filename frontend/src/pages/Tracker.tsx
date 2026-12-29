import { useState } from 'react'
import { Link } from 'react-router'

import { Problem } from '../components/Problem'
import type { SiteData } from '../data/jobs'
import { track, type TrackerEntry, type TrackerStatus, useLastBackup, useTracker } from '../data/storage'
import { isPast, plainDate, STATUSES } from '../format'

const ORDER: TrackerStatus[] = ['offer', 'interviewing', 'applied', 'saved', 'rejected']
const WEEK = 7 * 86_400_000

export function Tracker({ data }: { data: SiteData }) {
  const entries = Object.values(useTracker()).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const lastBackup = useLastBackup()
  const listed = new Set(data.jobs.map((job) => job.id))
  const changed = entries[0]?.updated_at ?? ''
  const needsBackup = changed > lastBackup && Date.parse(changed) - (Date.parse(lastBackup) || 0) > WEEK
  return (
    <>
      <h1>My tracker</h1>
      {!entries.length ? (
        <div className="empty"><p>Nothing here yet. Press Save on a job in <Link to="/">New today</Link> to follow it here.</p></div>
      ) : needsBackup ? (
        <p className="lead">These notes are kept only in this browser. <Link to="/settings">Download a backup</Link></p>
      ) : null}
      {ORDER.map((status) => {
        const jobs = entries.filter((entry) => entry.status === status)
        if (!jobs.length) return null
        return (
          <section key={status} aria-labelledby={`status-${status}`}>
            <h2 id={`status-${status}`}>{STATUSES[status]} <span className="count">{jobs.length}</span></h2>
            <ul className="tracked">{jobs.map((entry) => <TrackedJob key={entry.job.id} entry={entry} listed={listed.has(entry.job.id)} />)}</ul>
          </section>
        )
      })}
    </>
  )
}

function TrackedJob({ entry, listed }: { entry: TrackerEntry; listed: boolean }) {
  const [error, setError] = useState<Error | null>(null)
  const { job } = entry
  const overdue = isPast(entry.follow_up_on)
  const move = (status: TrackerStatus) => {
    try {
      track(job, { status, notes: entry.notes, applied_on: entry.applied_on, follow_up_on: entry.follow_up_on })
      setError(null)
    } catch (problem) {
      setError(problem as Error)
    }
  }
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
          {listed ? null : <span>No longer listed</span>}
        </p>
        {entry.notes ? <p className="note">{entry.notes}</p> : null}
        {error ? <Problem error={error} /> : null}
      </div>
      <select aria-label={`Status of ${job.title} at ${job.company}`} value={entry.status}
        onChange={(e) => move(e.target.value as TrackerStatus)}>
        {Object.entries(STATUSES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </li>
  )
}
