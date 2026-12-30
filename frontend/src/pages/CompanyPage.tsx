import { Fragment } from 'react'
import { Link, useNavigate } from 'react-router'

import { colorsOf } from '../colors'
import { Artwork } from '../components/Artwork'
import { Icon } from '../components/Icon'
import { Fact } from '../components/JobFacts'
import { JobResults } from '../components/JobResults'
import { Screen } from '../components/Screen'
import { hiringOf, lookUp } from '../data/companies'
import { useCountryNames } from '../data/hooks'
import { ANYWHERE } from '../data/insights'
import { EVERYTHING, findJobs, type Label, NO_FILTERS, type SiteData } from '../data/jobs'
import { preferences, profile } from '../data/storage'
import { WORKPLACES } from '../format'

const REGISTER = 'https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers'
const EVERY_LABEL: Label[] = ['open', 'worldwide', 'unclear', 'relocate', 'not_open']
const jobsIn = (n: number) => (n === 1 ? '1 job' : `${n} jobs`)
const inDays = (n: number) => (n === 1 ? '1 day' : `${n} days`)
const thousands = (n: number) => `$${Math.round(n / 1000)}k`
const range = (low: string, high: string) => (low === high ? low : `${low} to ${high}`)

/** A company as its own postings describe it. */
export function CompanyPage({ data, id }: { data: SiteData; id: string }) {
  const company = (data.companies ?? []).find((c) => c.id === id)
  const { nameOf } = useCountryNames()
  const navigate = useNavigate()
  const where = preferences.use()
  const mine = profile.use()
  const back = <button type="button" className="text back" onClick={() => navigate(-1)}><Icon name="left" size={18} />Back</button>
  if (!company) {
    return (
      <Screen title="Company">
        {back}
        <div className="empty"><h3>No open data jobs here now</h3><p>A company has a page while it has open jobs.</p><Link className="pill" to="/jobs">Browse open jobs</Link></div>
      </Screen>
    )
  }
  const jobs = findJobs(data.jobs.filter((j) => company.names.includes(j.company)), where, { ...NO_FILTERS, labels: EVERY_LABEL }, EVERYTHING, mine)
  const name = jobs[0]?.company ?? company.names[0]
  const { age, payUsd: pay, places, skills, visa, workplaces, years } = hiringOf(jobs)
  // The posting may have been taken down since.
  const source = jobs.flatMap((j) => j.postings).find((p) => p.url === company.url)?.url
  const open = places.map(([code]) => (code === ANYWHERE ? 'Anywhere' : nameOf(code)))
  const answers = [visa.offered ? `Offered in ${jobsIn(visa.offered)}` : '', visa.refused ? `Not offered in ${jobsIn(visa.refused)}` : ''].filter(Boolean)
  return (
    <Screen title={name} eyebrow="Company">
      {back}
      <div className="company-head" style={colorsOf(name)}>
        <Artwork company={name} />
        {company.about ? (
          <div>
            <p className="about">“{company.about}”</p>
            <p className="hint">In their own words{source ? <>, from <a href={source} target="_blank" rel="noreferrer">a job posting</a></> : null}.</p>
          </div>
        ) : <p className="hint">Their postings do not say what the company does.</p>}
      </div>

      <h2>How they hire</h2>
      <dl className="group key-facts company-facts">
        <Fact name="Open data jobs" value={String(jobs.length)}><span>{workplaces.map(([w, n]) => `${n} ${WORKPLACES[w].toLowerCase()}`).join(', ')}</span></Fact>
        <Fact name="Open to" value={open.slice(0, 5).join(', ') + (open.length > 5 ? ` and ${open.length - 5} more` : '')} />
        <Fact name="Experience" value={years ? `${range(String(years.low), String(years.high))}+ years` : ''}>{years ? <span>asked for in {jobsIn(years.count)}</span> : null}</Fact>
        <Fact name="Pay" value={pay ? `${range(thousands(pay.low), thousands(pay.high))} a year` : ''}>{pay ? <span>the top of the range in {jobsIn(pay.count)}</span> : null}</Fact>
        <Fact name="Visa help" value={answers.join(', ')} />
        {company.uk_sponsor ? (
          <Fact name="UK visas" value="Licensed sponsor"><span>A company of this name is on <a href={REGISTER} target="_blank" rel="noreferrer">the UK register</a></span></Fact>
        ) : null}
        {age === null ? null : <Fact name="Jobs posted" value={(jobs.length > 1 ? 'Typically ' : '') + (age ? `${inDays(age)} ago` : 'today')} />}
        {company.closed ? <Fact name="Jobs closed" value={`${company.closed} in the last 90 days`}>{company.days_open == null ? null : <span>after about {inDays(company.days_open)}</span>}</Fact> : null}
        <Fact name="Size" value="" source={company.size} />
        <Fact name="Funding" value="" source={company.funding} />
      </dl>
      <p className="hint look-up">
        Read more on {lookUp(name).map(([site, url], i) => <Fragment key={site}>{['', ', ', ' or '][i]}<a href={url} target="_blank" rel="noreferrer">{site}</a></Fragment>)}. These links open a web search.
      </p>

      {skills.length ? (
        <>
          <h2>Tools they ask for</h2>
          <ul className="skills" aria-label="Tools they ask for">
            {skills.slice(0, 24).map(([skill, n]) => <li key={skill} className="plain">{skill}{jobs.length > 1 ? <span className="count"> {n}</span> : null}</li>)}
          </ul>
        </>
      ) : null}

      <h2>Open data jobs</h2>
      <JobResults jobs={jobs} empty={null} />
    </Screen>
  )
}
