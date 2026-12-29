import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import type { JobDetail, TrackerInput, TrackerStatus } from '../api/client'
import { useJob, useTrack, useUntrack } from '../api/hooks'
import { CountryLabel, SourceLinks } from '../components/JobRow'
import { Problem } from '../components/Problem'
import { ago, LEVELS, ROLES, salary, STATUSES } from '../format'

export function JobPage() {
  const id = Number(useParams().id)
  const job = useJob(id)
  const navigate = useNavigate()
  if (job.isPending) return <p className="loading">Loading job…</p>
  if (job.isError) return <Problem error={job.error} retry={job.refetch} />
  const data = job.data
  const pay = salary(data)
  return (
    <article className="detail">
      <button type="button" className="plain back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        Back to the list
      </button>
      <h1>{data.title}</h1>
      <p className="company">
        <strong>{data.company}</strong>
        {data.posted_at ? <span>Posted {ago(data.posted_at)}</span> : null}
        {data.closed_at ? <span>Closed {ago(data.closed_at)}</span> : null}
      </p>
      {data.closed_at ? null : (
        <a className="button primary large" href={data.apply_url} target="_blank" rel="noreferrer">Apply on the original site</a>
      )}
      <div className="detail-columns">
        <div>
          <section className="where">
            <h2>Who can apply</h2>
            <CountryLabel job={data} />
            <blockquote>{data.evidence}</blockquote>
            {data.allowed_countries.length ? <Countries title="Open to" names={data.allowed_countries} /> : null}
            {data.excluded_countries.length ? <Countries title="Not open to" names={data.excluded_countries} /> : null}
            {data.timezone_note ? <p><strong>Working hours:</strong> {data.timezone_note}</p> : null}
          </section>
          <section>
            <h2>About the job</h2>
            <p className="facts">
              <span>{ROLES[data.role]}</span><span>{LEVELS[data.level]}</span>
              {pay ? <span>{pay}</span> : null}
              <SourceLinks job={data} />
            </p>
            <div className="description">{data.description || 'This source gave no description.'}</div>
          </section>
        </div>
        <TrackerForm key={data.id} job={data} />
      </div>
    </article>
  )
}

function Countries({ title, names }: { title: string; names: string[] }) {
  const text = names.length > 12 ? `${names.slice(0, 12).join(', ')} and ${names.length - 12} more` : names.join(', ')
  return <p><strong>{title}:</strong> {text}</p>
}

const localToday = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function TrackerForm({ job }: { job: JobDetail }) {
  const saved = job.tracker
  const [entry, setEntry] = useState<TrackerInput>({
    status: saved?.status ?? 'saved',
    notes: saved?.notes ?? '',
    applied_on: saved?.applied_on ?? null,
    follow_up_on: saved?.follow_up_on ?? null,
  })
  const track = useTrack(job.id)
  const untrack = useUntrack(job.id)
  const edit = (change: Partial<TrackerInput>) => {
    track.reset()
    setEntry((current) => ({ ...current, ...change }))
  }
  const setStatus = (status: TrackerStatus) =>
    edit({ status, applied_on: status === 'applied' && !entry.applied_on ? localToday() : entry.applied_on })

  const remove = () => {
    if (entry.notes && !window.confirm('Remove this job from your tracker? Your notes on it will be deleted.')) return
    untrack.mutate(undefined, {
      onSuccess: () => setEntry({ status: 'saved', notes: '', applied_on: null, follow_up_on: null }),
    })
  }

  return (
    <form className="tracker-form" onSubmit={(e) => { e.preventDefault(); track.mutate(entry) }}>
      <h2>My tracker</h2>
      <label className="field">
        Status
        <select value={entry.status} onChange={(e) => setStatus(e.target.value as TrackerStatus)}>
          {Object.entries(STATUSES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label className="field">
        Applied on
        <input type="date" value={entry.applied_on ?? ''} onChange={(e) => edit({ applied_on: e.target.value || null })} />
      </label>
      <label className="field">
        Follow up on
        <input type="date" value={entry.follow_up_on ?? ''} onChange={(e) => edit({ follow_up_on: e.target.value || null })} />
      </label>
      <label className="field">
        Notes
        <textarea rows={6} maxLength={20000} value={entry.notes} onChange={(e) => edit({ notes: e.target.value })} />
      </label>
      <div className="form-actions">
        <button type="submit" className="primary" disabled={track.isPending}>{saved ? 'Save changes' : 'Add to my tracker'}</button>
        {saved ? <button type="button" className="plain" onClick={remove} disabled={untrack.isPending}>Remove</button> : null}
      </div>
      <p role="status">{track.isSuccess ? 'Saved' : ''}</p>
      {track.isError ? <Problem error={track.error} /> : null}
      {untrack.isError ? <Problem error={untrack.error} /> : null}
    </form>
  )
}
