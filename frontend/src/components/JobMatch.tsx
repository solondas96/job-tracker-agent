import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'

import { factsOf } from '../data/facts'
import type { Job } from '../data/jobs'
import { type Match, matchOf, type PartName, similarTo, WORTH } from '../data/match'
import { profile } from '../data/storage'
import { LEVELS, ROLES } from '../format'

/** The score in a list. Nothing until the reader has picked skills. */
export function MatchScore({ job }: { job: Job }) {
  const match = matchOf(job, profile.use())
  if (!match) return null
  return match.score === null ? <span className="match thin">Too little detail to match</span> : <span className="match">{match.score}% match</span>
}

/** The score of one job and where each point came from. */
export function JobMatch({ job }: { job: Job }) {
  const mine = profile.use()
  const match = matchOf(job, mine)
  if (!match) {
    return (
      <section>
        <h2>Match to you</h2>
        <p className="hint">See how well this job fits your skills. <Link to="/match">Add your CV or pick your skills</Link></p>
      </section>
    )
  }
  const { years } = factsOf(job)
  const wish = [ROLES[job.role], job.level === 'unstated' ? '' : LEVELS[job.level]].filter(Boolean).join(', ')
  return (
    <section>
      <h2>Match to you</h2>
      {match.score === null ? (
        <p className="hint">This posting names fewer than 3 tools, which is too little detail for a score.</p>
      ) : (
        <>
          <div className="match-total">
            <div className="ring" style={{ '--score': match.score } as CSSProperties} aria-hidden="true"><span>{match.score}</span></div>
            <p><strong>{match.score} out of 100</strong><span className="hint">What the posting leaves out is not counted. Neither is where you can apply from, which is under Who can apply.</span></p>
          </div>
          <dl className="group key-facts">
            <Part match={match} part="skills" name="Skills asked for">{match.asked.length - match.missing.length} of {match.asked.length}</Part>
            <Part match={match} part="years" name="Experience" missing={years ? 'Add your years' : 'Not stated'}>Asks for {years}, you have {mine.years}</Part>
            <Part match={match} part="wish" name="Role and level" missing="Not stated">{wish}</Part>
            <Part match={match} part="nice" name="Nice to have" missing="Not stated">{match.nice.length - match.niceMissing.length} of {match.nice.length}</Part>
          </dl>
          <Missing title="Missing" skills={match.missing} />
          <Missing title="Missing, but optional" skills={match.niceMissing} />
        </>
      )}
      <p className="match-foot"><Link to="/match">Change your skills</Link></p>
    </section>
  )
}

function Part({ match, part, name, missing = '', children }: { match: Match; part: PartName; name: string; missing?: string; children: ReactNode }) {
  const points = match.earned[part]
  return (
    <div className="row fact">
      <dt>{name}</dt>
      {points === null ? <dd className="unstated">{missing}</dd> : <dd><strong>{children}</strong><span className="hint">{Math.round(points)} of {WORTH[part]} points</span></dd>}
    </div>
  )
}

function Missing({ title, skills }: { title: string; skills: string[] }) {
  const mine = profile.use()
  if (!skills.length) return null
  return (
    <>
      <h3 className="skills-title">{title}</h3>
      <ul className="missing" aria-label={title}>
        {skills.map((skill) => {
          const near = similarTo(skill, mine)
          return <li key={skill}><strong>{skill}</strong>{near.length ? <span className="hint"> similar to {near.join(' and ')}, which you know</span> : null}</li>
        })}
      </ul>
    </>
  )
}
