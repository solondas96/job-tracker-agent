import { Children, type ReactNode } from 'react'
import { Link } from 'react-router'

import { convertedPay, factsOf, localHours, money, otherSkills } from '../data/facts'
import type { Job, SiteData } from '../data/jobs'
import { similarPay } from '../data/pay'
import { preferences } from '../data/storage'
import { MENTIONS, salary } from '../format'

const HELP = { offered: 'Offered', not_offered: 'Not offered', unstated: 'Not stated' } as const

/** What the posting says about experience, pay, moving and hours, each with the employer's own words. */
export function KeyFacts({ job, data }: { job: Job; data: SiteData }) {
  const facts = factsOf(job)
  const { home, future } = preferences.use()
  const pay = salary(job)
  const rates = data.rates ?? {}
  const similar = similarPay(job, data.jobs)
  return (
    <section>
      <h2>Key facts</h2>
      <dl className="group key-facts">
        <Fact name="Experience" value={facts.years ? `${facts.years}+ years` : ''} source={facts.years_evidence} />
        <Fact name="Pay" value={pay}>{convertedPay(job, [home, future], rates).map((text) => <span key={text}>{text}</span>)}</Fact>
        {similar ? (
          <Fact name="Similar jobs pay" value={money(similar.low, similar.high, 'USD')}>
            <span>the middle half of {similar.count} jobs at {similar.companies === 1 ? '1 company' : `${similar.companies} companies`}, same role, level and country</span>
            {similar.below === null ? null : <span>This one pays more than {similar.below} of them</span>}
          </Fact>
        ) : null}
        <Fact name="Visa help" value={HELP[facts.visa]} tone={facts.visa} source={facts.visa_evidence} />
        <Fact name="Relocation help" value={HELP[facts.relocation]} tone={facts.relocation} source={facts.relocation_evidence} />
        {job.timezone_note ? (
          <Fact name="Working hours" value={facts.hours?.overlap ? `${facts.hours.overlap} hours must overlap` : facts.hours ? '' : 'See the posting'} source={job.timezone_note}>
            {facts.hours ? <span>{localHours(facts.hours)}</span> : null}
          </Fact>
        ) : null}
        {facts.languages.length ? <Fact name="Languages" value={facts.languages.join(', ')} /> : null}
        {facts.mentions.length ? <Fact name="Also mentions" value={facts.mentions.map((m) => MENTIONS[m]).join(', ')} /> : null}
      </dl>
      {job.salary_usd_year ? <p className="match-foot"><Link to={`/pay?job=${job.id}`}>See what this pay leaves in India and Dubai</Link></p> : null}
    </section>
  )
}

export function Fact({ name, value, tone = '', source, children }: { name: string; value: string; tone?: string; source?: string; children?: ReactNode }) {
  const empty = !value && !Children.toArray(children).length // an empty list counts as nothing too
  return (
    <div className="row fact">
      <dt>{name}</dt>
      {empty && source ? null : <dd className={empty ? 'unstated' : tone}>{empty ? 'Not stated' : <>{value ? <strong>{value}</strong> : null}{children}</>}</dd>}
      {source ? <dd className="source">“{source}”</dd> : null}
    </div>
  )
}

export function Skills({ job }: { job: Job }) {
  const { must_skills: must, nice_skills: nice } = factsOf(job)
  const rest = otherSkills(job)
  if (!job.skills.length) return null
  return (
    <section>
      <h2>Skills</h2>
      <SkillList title="Must have" skills={must} />
      <SkillList title="Nice to have" skills={nice} />
      <SkillList title={must.length || nice.length ? 'Also named' : ''} skills={rest} />
    </section>
  )
}

function SkillList({ title, skills }: { title: string; skills: string[] }) {
  if (!skills.length) return null
  return (
    <>
      {title ? <h3 className="skills-title">{title}</h3> : null}
      <ul className="skills" aria-label={title || 'Skills'}>{skills.map((s) => <li key={s}><Link to={`/jobs?q=${encodeURIComponent(s)}`}>{s}</Link></li>)}</ul>
    </>
  )
}
