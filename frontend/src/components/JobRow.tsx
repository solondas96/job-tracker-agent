import { type CSSProperties, type PointerEvent, useRef, useState } from 'react'

import { colorsOf } from '../colors'
import { useCountryNames } from '../data/hooks'
import { canApply, type Job, labelFor } from '../data/jobs'
import { preferences } from '../data/storage'
import { useSave } from '../data/useSave'
import { ago, kindOf, labelText, LEVELS, ROLES, salary, SOURCES, STATUSES } from '../format'
import { Artwork } from './Artwork'
import { Icon } from './Icon'
import { JobLink } from './JobLink'
import { MatchScore } from './JobMatch'

export function CountryLabel({ job }: { job: Job }) {
  const names = useCountryNames()
  const { home, future } = preferences.use()
  const label = labelFor(job, home)
  const also = label === 'relocate' || label === 'not_open' ? 'Open to' : 'Also'
  return (
    <span className="labels">
      {kindOf(job).map((text) => <span key={text} className="label kind">{text}</span>)}
      <span className={`label ${label}`}>{labelText(label, names.home)}</span>
      {future && canApply(labelFor(job, future)) ? <span className="label future">{also} {names.future}</span> : null}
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
  const { entry, toggle } = useSave(job)
  const name = `${job.title} at ${job.company}`
  // A job with notes or further along is changed where those are visible, never by one tap here.
  if (entry && (entry.status !== 'saved' || entry.notes)) {
    return <span className="status-pill">{STATUSES[entry.status]}</span>
  }
  return (
    <button type="button" className="round save" aria-pressed={Boolean(entry)} aria-label={`Save ${name}`} onClick={toggle}>
      <Icon name="bookmark" />
    </button>
  )
}

export function ApplyButton({ job }: { job: Job }) {
  return (
    <a className="pill" href={job.apply_url} target="_blank" rel="noreferrer" aria-label={`Apply for ${job.title} at ${job.company}`}>Apply</a>
  )
}

const SWIPE = 84

export function JobRow({ job, ids }: { job: Job; ids: string[] }) {
  const pay = salary(job)
  const { entry, toggle } = useSave(job)
  const locked = Boolean(entry && (entry.status !== 'saved' || entry.notes))
  const start = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const [offset, setOffset] = useState(0)

  // Touch only: pull a row to the right to save it, like marking an episode.
  const down = (e: PointerEvent) => {
    swiped.current = false
    if (e.pointerType === 'touch' && !locked && e.clientX > 28) start.current = { x: e.clientX, y: e.clientY }
  }
  const moveTo = (e: PointerEvent) => {
    if (!start.current) return
    const x = e.clientX - start.current.x
    if (offset || (x > 10 && x > Math.abs(e.clientY - start.current.y) * 1.5)) {
      swiped.current = true
      setOffset(Math.max(0, x < SWIPE ? x : SWIPE + (x - SWIPE) / 4))
    }
  }
  const up = (save: boolean) => {
    if (save && offset >= SWIPE) toggle()
    start.current = null
    setOffset(0)
  }

  return (
    <li className={offset ? 'job swiping' : 'job'} style={{ '--x': `${offset}px` } as CSSProperties}
      onPointerDown={down} onPointerMove={moveTo} onPointerUp={() => up(true)} onPointerCancel={() => up(false)}
      onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false } }}>
      {offset ? <span className={offset >= SWIPE ? 'swipe ready' : 'swipe'} aria-hidden="true"><Icon name="bookmark" />{entry ? 'Remove' : 'Save'}</span> : null}
      <div className="job-face">
        <Artwork company={job.company} />
        <div className="job-main">
          <p className="when">{job.posted_at ? ago(job.posted_at) : 'New'}<MatchScore job={job} /></p>
          <h3><JobLink id={job.id} ids={ids} className="cover">{job.title}</JobLink></h3>
          <p className="company"><strong>{job.company}</strong>{pay ? <span>{pay}</span> : null}</p>
          <CountryLabel job={job} />
          <p className="evidence">{job.evidence}</p>
          <p className="facts"><span>{ROLES[job.role]}</span><span>{LEVELS[job.level]}</span>{job.years ? <span>{job.years}+ years</span> : null}{job.visa === 'offered' ? <span>Visa help offered</span> : null}<SourceLinks job={job} /></p>
        </div>
        <div className="job-actions"><SaveButton job={job} /><ApplyButton job={job} /></div>
      </div>
    </li>
  )
}

/** A large, coloured card for a shelf. */
export function JobCard({ job, ids }: { job: Job; ids: string[] }) {
  const names = useCountryNames()
  const { home } = preferences.use()
  const pay = salary(job)
  return (
    <li className="card" style={colorsOf(job.company)}>
      <Artwork company={job.company} />
      <p className="when">{[labelText(labelFor(job, home), names.home), kindOf(job)[0]].join(' · ')}</p>
      <h3><JobLink id={job.id} ids={ids} className="cover">{job.title}</JobLink></h3>
      <p>{job.company}</p>
      <p className="card-facts">{pay || job.skills.slice(0, 3).join(', ') || ROLES[job.role]}</p>
      <p><MatchScore job={job} /></p>
      <div className="card-actions"><ApplyButton job={job} /><SaveButton job={job} /></div>
    </li>
  )
}
