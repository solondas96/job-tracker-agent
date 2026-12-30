import { useLayoutEffect, useState } from 'react'
import { Link } from 'react-router'

import { colorsOf } from '../colors'
import { Artwork } from '../components/Artwork'
import { Icon } from '../components/Icon'
import { KeyFacts, Skills } from '../components/JobFacts'
import { JobMatch } from '../components/JobMatch'
import { CountryLabel, SourceLinks } from '../components/JobRow'
import { Problem } from '../components/Problem'
import { companyOf } from '../data/companies'
import { useCountryNames } from '../data/hooks'
import type { Job, SiteData } from '../data/jobs'
import { track, TRACKER_STATUSES, type TrackerInput, type TrackerStatus, untrack, useTracker } from '../data/storage'
import { EMPTY } from '../data/useSave'
import { ago, LEVELS, ROLES, salary, STATUSES } from '../format'

type Props = { data: SiteData; id: string; close?: () => void; previous?: () => void; next?: () => void }

/** One job, on a page of its own or inside a sheet. */
export function JobPage({ data, id, close, previous, next }: Props) {
  const saved = useTracker()[id]
  const listed = data.jobs.find((job) => job.id === id)
  // Kept so that removing a job that is no longer listed does not blank the page under the reader.
  const [first] = useState(saved?.job)
  const job = listed ?? saved?.job ?? first
  const { nameOf } = useCountryNames()

  // Ready as soon as the job is on screen. A plain effect runs a moment later, and a key pressed in between was lost.
  useLayoutEffect(() => {
    const step = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      const go = e.key === 'ArrowDown' ? next : e.key === 'ArrowUp' ? previous : undefined
      if (!go) return
      e.preventDefault()
      go()
    }
    window.addEventListener('keydown', step)
    return () => window.removeEventListener('keydown', step)
  }, [next, previous])

  const bar = close ? (
    <div className="job-bar">
      <button type="button" className="round" aria-label="Previous job" disabled={!previous} onClick={previous}><Icon name="up" size={18} /></button>
      <button type="button" className="round" aria-label="Next job" disabled={!next} onClick={next}><Icon name="down" size={18} /></button>
      <button type="button" className="round" aria-label="Close" onClick={close}><Icon name="close" size={18} /></button>
    </div>
  ) : null
  if (!job) {
    return (
      <article className="detail">
        {bar}
        <div className="empty"><h1>This job is no longer listed</h1><p>It was probably filled or withdrawn.</p><Link className="pill" to="/jobs">Browse open jobs</Link></div>
      </article>
    )
  }
  const pay = salary(job)
  const company = companyOf(data, job.company)
  const names = (codes: string[]) => codes.map(nameOf).sort()
  return (
    <article className="detail" style={colorsOf(job.company)}>
      <header className="hero">
        {bar}
        <Artwork company={job.company} />
        <h1>{job.title}</h1>
        <p className="hero-company">{company ? <Link to={`/companies/${encodeURIComponent(company.id)}`}>{job.company}<Icon name="right" size={16} /></Link> : job.company}</p>
        <p className="hero-facts">
          {[listed ? (job.posted_at ? `Posted ${ago(job.posted_at)}` : 'New') : 'No longer listed', ROLES[job.role], LEVELS[job.level], pay]
            .filter(Boolean).join(' · ')}
        </p>
        {listed ? (
          <a className="hero-apply" href={job.apply_url} target="_blank" rel="noreferrer">Read and apply on the original site<Icon name="out" size={18} /></a>
        ) : null}
      </header>
      <Tracking job={job} />
      <JobMatch job={job} />
      <KeyFacts job={job} rates={data.rates} />
      <section>
        <h2>Who can apply</h2>
        <CountryLabel job={job} />
        <blockquote>{job.evidence}</blockquote>
        {job.allowed_countries.length ? <Countries title="Open to" names={names(job.allowed_countries)} /> : null}
        {job.excluded_countries.length ? <Countries title="Not open to" names={names(job.excluded_countries)} /> : null}
      </section>
      <Skills job={job} />
      <p className="facts"><SourceLinks job={job} /></p>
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

/** Every change is kept at once, so there is nothing to lose by closing. */
function Tracking({ job }: { job: Job }) {
  const entry = useTracker()[job.id]
  const [error, setError] = useState<Error | null>(null)
  const [changed, setChanged] = useState(false)
  const { status, notes, applied_on, follow_up_on } = entry ?? EMPTY
  const attempt = (action: () => void) => {
    try {
      action()
      setError(null)
      setChanged(true)
    } catch (problem) {
      setError(problem as Error)
    }
  }
  const edit = (change: Partial<TrackerInput>) =>
    attempt(() => track(job, { status, notes, applied_on, follow_up_on, ...change }))
  const move = (to: TrackerStatus) => edit({ status: to, applied_on: to === 'applied' && !applied_on ? localToday() : applied_on })
  const remove = () => {
    if (notes && !window.confirm('Remove this job from your tracker? Your notes on it will be deleted.')) return
    attempt(() => untrack(job.id))
    setChanged(false)
  }

  return (
    <section className="tracking">
      <h2>My tracker</h2>
      <div className="steps" role="group" aria-label="Status">
        {TRACKER_STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={entry?.status === s} onClick={() => move(s)}>{STATUSES[s]}</button>
        ))}
      </div>
      {entry ? (
        <>
          <div className="group">
            <label className="row">Applied on<input type="date" value={applied_on ?? ''} onChange={(e) => edit({ applied_on: e.target.value || null })} /></label>
            <label className="row">Follow up on<input type="date" value={follow_up_on ?? ''} onChange={(e) => edit({ follow_up_on: e.target.value || null })} /></label>
            <label className="row stacked">Notes<textarea rows={4} maxLength={20000} value={notes} placeholder="Contacts, questions, next steps" onChange={(e) => edit({ notes: e.target.value })} /></label>
          </div>
          <div className="tracking-foot">
            <p role="status">{changed && !error ? 'Saved' : ''}</p>
            <button type="button" className="text danger" onClick={remove}>Remove from tracker</button>
          </div>
        </>
      ) : <p className="hint">Choose a step to start following this job.</p>}
      {error ? <Problem error={error} /> : null}
    </section>
  )
}
