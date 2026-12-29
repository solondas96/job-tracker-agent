import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { CountryLabel, SourceLinks } from '../components/JobRow'
import { Problem } from '../components/Problem'
import { useCountryNames } from '../data/hooks'
import type { Job, SiteData } from '../data/jobs'
import { track, type TrackerInput, type TrackerStatus, untrack, useTracker } from '../data/storage'
import { ago, LEVELS, ROLES, salary, STATUSES } from '../format'

export function JobPage({ data }: { data: SiteData }) {
  const id = useParams().id ?? ''
  const saved = useTracker()[id]
  const listed = data.jobs.find((job) => job.id === id)
  const job = listed ?? saved?.job
  const navigate = useNavigate()
  const { nameOf } = useCountryNames()
  if (!job) {
    return <><h1>This job is no longer listed</h1><p>It was probably filled or withdrawn. <Link to="/jobs">Browse open jobs</Link></p></>
  }
  const pay = salary(job)
  const names = (codes: string[]) => codes.map(nameOf).sort()
  return (
    <article className="detail">
      <button type="button" className="plain back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        Back to the list
      </button>
      <h1>{job.title}</h1>
      <p className="company">
        <strong>{job.company}</strong>
        {job.posted_at ? <span>Posted {ago(job.posted_at)}</span> : null}
        {listed ? null : <span>No longer listed</span>}
      </p>
      {listed ? (
        <a className="button primary large" href={job.apply_url} target="_blank" rel="noreferrer">Read and apply on the original site</a>
      ) : null}
      <div className="detail-columns">
        <div>
          <section className="where">
            <h2>Who can apply</h2>
            <CountryLabel job={job} />
            <blockquote>{job.evidence}</blockquote>
            {job.allowed_countries.length ? <Countries title="Open to" names={names(job.allowed_countries)} /> : null}
            {job.excluded_countries.length ? <Countries title="Not open to" names={names(job.excluded_countries)} /> : null}
            {job.timezone_note ? <p><strong>Working hours:</strong> {job.timezone_note}</p> : null}
          </section>
          <section>
            <h2>About the job</h2>
            <p className="facts">
              <span>{ROLES[job.role]}</span><span>{LEVELS[job.level]}</span>
              {pay ? <span>{pay}</span> : null}
              <SourceLinks job={job} />
            </p>
            {job.skills.length ? <p><strong>Tools named:</strong> {job.skills.join(', ')}</p> : null}
          </section>
        </div>
        <TrackerForm key={job.id} job={job} />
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

function TrackerForm({ job }: { job: Job }) {
  const saved = useTracker()[job.id]
  const [entry, setEntry] = useState<TrackerInput>({
    status: saved?.status ?? 'saved',
    notes: saved?.notes ?? '',
    applied_on: saved?.applied_on ?? null,
    follow_up_on: saved?.follow_up_on ?? null,
  })
  const [result, setResult] = useState<'saved' | Error | null>(null)
  const edit = (change: Partial<TrackerInput>) => {
    setResult(null)
    setEntry((current) => ({ ...current, ...change }))
  }
  const setStatus = (status: TrackerStatus) =>
    edit({ status, applied_on: status === 'applied' && !entry.applied_on ? localToday() : entry.applied_on })

  const save = () => {
    try {
      track(job, entry)
      setResult('saved')
    } catch (problem) {
      setResult(problem as Error)
    }
  }
  const remove = () => {
    if (saved?.notes && !window.confirm('Remove this job from your tracker? Your notes on it will be deleted.')) return
    untrack(job.id)
    setResult(null)
    setEntry({ status: 'saved', notes: '', applied_on: null, follow_up_on: null })
  }

  return (
    <form className="tracker-form" onSubmit={(e) => { e.preventDefault(); save() }}>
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
        <button type="submit" className="primary">{saved ? 'Save changes' : 'Add to my tracker'}</button>
        {saved ? <button type="button" className="plain" onClick={remove}>Remove</button> : null}
      </div>
      <p role="status">{result === 'saved' ? 'Saved' : ''}</p>
      {result instanceof Error ? <Problem error={result} /> : null}
    </form>
  )
}
