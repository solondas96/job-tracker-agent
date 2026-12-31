import { type DragEvent, useState } from 'react'
import { Link } from 'react-router'

import { Artwork } from '../components/Artwork'
import { JobLink } from '../components/JobLink'
import { Screen } from '../components/Screen'
import { useToast } from '../data/toast'
import type { SiteData } from '../data/jobs'
import { putBack, safe, track, TRACKER_STATUSES, type TrackerEntry, type TrackerStatus, useLastBackup, useTracker } from '../data/storage'
import { useSync } from '../data/sync'
import { isPast, plainDate, STATUSES } from '../format'

const WEEK = 7 * 86_400_000

export function Tracker({ data }: { data: SiteData }) {
  const all = useTracker()
  const entries = Object.values(all).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const lastBackup = useLastBackup()
  const connected = safe.use() !== null
  const { problem } = useSync()
  const toast = useToast()
  const [over, setOver] = useState<TrackerStatus | null>(null)
  const listed = new Set(data.jobs.map((job) => job.id))
  const changed = entries[0]?.updated_at ?? ''
  const needsBackup = changed > lastBackup && Date.parse(changed) - (Date.parse(lastBackup) || 0) > WEEK

  const move = (entry: TrackerEntry, status: TrackerStatus) => {
    if (entry.status === status) return
    const { notes, applied_on, follow_up_on, job } = entry
    try {
      track(job, { status, notes, applied_on, follow_up_on })
      toast(`Moved to ${STATUSES[status]}`, () => putBack(job.id, entry))
    } catch (problem) {
      toast((problem as Error).message)
    }
  }
  const drop = (event: DragEvent, status: TrackerStatus) => {
    event.preventDefault()
    setOver(null)
    const entry = all[event.dataTransfer.getData('text/plain')]
    if (entry) move(entry, status)
  }

  return (
    <Screen title="My tracker">
      {!entries.length ? (
        <div className="empty">
          <h3>Follow the jobs you like</h3>
          <p>Press the bookmark on a job and it appears here, ready to move from saved to offer.</p>
          <Link className="pill" to="/">See today&rsquo;s jobs</Link>
        </div>
      ) : problem ? (
        <p className="lead" role="alert">Your last changes are only in this browser. <Link to="/settings">See why</Link></p>
      ) : needsBackup && !connected ? (
        <p className="lead">These notes are kept only in this browser. <Link to="/settings">Keep them safe</Link></p>
      ) : null}
      {entries.length ? (
        <div className="board">
          {TRACKER_STATUSES.map((status) => {
            const jobs = entries.filter((entry) => entry.status === status)
            const ids = jobs.map((e) => e.job.id)
            return (
              <section key={status} aria-labelledby={`status-${status}`}
                className={`column ${status}${over === status ? ' over' : ''}${jobs.length ? '' : ' vacant'}`}
                onDragOver={(e) => { e.preventDefault(); setOver(status) }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}
                onDrop={(e) => drop(e, status)}>
                <h2 id={`status-${status}`}>{STATUSES[status]} <span className="count">{jobs.length}</span></h2>
                <ul>
                  {jobs.map((entry) => (
                    <TrackedJob key={entry.job.id} entry={entry} ids={ids} listed={listed.has(entry.job.id)} move={(to) => move(entry, to)} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      ) : null}
    </Screen>
  )
}

function TrackedJob({ entry, ids, listed, move }: { entry: TrackerEntry; ids: string[]; listed: boolean; move: (to: TrackerStatus) => void }) {
  const { job } = entry
  const overdue = isPast(entry.follow_up_on)
  return (
    <li className="tracked" draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', job.id); e.dataTransfer.effectAllowed = 'move' }}>
      <Artwork company={job.company} />
      <div>
        <h3><JobLink id={job.id} ids={ids} className="cover">{job.title}</JobLink></h3>
        <p className="company"><strong>{job.company}</strong></p>
        {entry.applied_on ? <p className="note">Applied {plainDate(entry.applied_on)}</p> : null}
        {entry.follow_up_on ? <p className={overdue ? 'note late' : 'note'}>{overdue ? 'Follow-up was due' : 'Follow up'} {plainDate(entry.follow_up_on)}</p> : null}
        {listed ? null : <p className="note">No longer listed</p>}
        {entry.notes ? <p className="note clamp">{entry.notes}</p> : null}
      </div>
      <select aria-label={`Status of ${job.title} at ${job.company}`} value={entry.status} onChange={(e) => move(e.target.value as TrackerStatus)}>
        {TRACKER_STATUSES.map((value) => <option key={value} value={value}>{STATUSES[value]}</option>)}
      </select>
    </li>
  )
}
