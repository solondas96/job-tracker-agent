import { useState } from 'react'
import { Link } from 'react-router'

import { Icon } from '../components/Icon'
import { JobResults } from '../components/JobResults'
import { JobCard } from '../components/JobRow'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import { Shelf } from '../components/Shelf'
import { ViewBar } from '../components/ViewBar'
import { tally, thisWeek } from '../data/insights'
import { countJobs, EVERYTHING, findJobs, type Job, newJobs, NO_FILTERS, type SiteData } from '../data/jobs'
import { preferences, profile, view as stored } from '../data/storage'
import { dateTime, todayInWords } from '../format'

/** At most one per company, so one employer cannot fill the shelf. */
function best(jobs: Job[]): Job[] {
  const seen = new Set<string>()
  return jobs.filter((job) => !seen.has(job.company) && seen.add(job.company)).slice(0, 10)
}

/** The market in one line, leading to the charts. */
function Week({ data }: { data: SiteData }) {
  const jobs = thisWeek(data)
  if (!jobs.length) return null
  const stated = jobs.filter((j) => j.workplace !== 'unstated')
  const remote = stated.length ? Math.round((100 * stated.filter((j) => j.workplace === 'remote').length) / stated.length) : 0
  const skills = tally(jobs, (j) => j.skills).slice(0, 3).map(([name]) => name)
  return (
    <section className="week">
      <Icon name="insights" size={26} />
      <div>
        <h2><Link to="/insights" className="cover">This week in data engineering</Link></h2>
        <p className="hint">
          {jobs.length === 1 ? '1 job' : `${jobs.length.toLocaleString()} jobs`} posted worldwide. {remote}% of those that say are remote.
          {skills.length ? ` Most asked for: ${skills.join(', ')}.` : ''}
        </p>
      </div>
      <Icon name="right" size={18} />
    </section>
  )
}

/** Shown until there are skills to compare jobs with. */
function Invite() {
  return (
    <section className="week">
      <Icon name="check" size={26} />
      <div>
        <h2><Link to="/match" className="cover">See how well each job fits you</Link></h2>
        <p className="hint">Add your CV or pick your skills. They stay in this browser.</p>
      </div>
      <Icon name="right" size={18} />
    </section>
  )
}

export function Today({ data }: { data: SiteData }) {
  const where = preferences.use()
  const kind = stored.use()
  const mine = profile.use()
  const [view, setView] = useState<'open' | 'unclear'>('open')
  const fresh = newJobs(data)
  const open = findJobs(fresh, where, NO_FILTERS, kind, mine)
  const vague = findJobs(fresh, where, { ...NO_FILTERS, labels: ['unclear'] }, kind, mine)
  const run = data.runs[0]
  // On a quiet day the shelf still has something good on it.
  const top = best(open.length >= 3 ? open : findJobs(data.jobs, where, NO_FILTERS, kind, mine))
  const others = findJobs(fresh, where, NO_FILTERS).length - open.length

  return (
    <Screen title="Today" eyebrow={todayInWords()}>
      <p className="lead">
        {open.length === 1 ? '1 new job' : `${open.length} new jobs`} you can apply for. Checked {dateTime(run.started_at)}.{' '}
        {run.status !== 'ok' ? <Link to="/sources">Some sources had problems</Link> : null}
      </p>
      <ViewBar silent={(change) => countJobs(fresh, where, NO_FILTERS, { ...kind, ...change })} />
      {top.length ? (
        <Shelf title="Best matches">{top.map((job) => <JobCard key={job.id} job={job} ids={top.map((j) => j.id)} />)}</Shelf>
      ) : null}
      {mine.skills.length ? null : <Invite />}
      <Week data={data} />
      <div className="section-head">
        <h2>New jobs</h2>
        <Segmented label="Which new jobs" value={view} onChange={setView} options={[
          { value: 'open', name: <>Open to you <span className="count">{open.length}</span></> },
          { value: 'unclear', name: <>Country unclear <span className="count">{vague.length}</span></> },
        ]} />
      </div>
      <JobResults key={view + JSON.stringify(kind)} jobs={view === 'open' ? open : vague}
        empty={others > 0 && view === 'open' ? (
          <><h3>Nothing new of this kind today</h3><p>{others === 1 ? '1 other new job is' : `${others} other new jobs are`} open to you.</p><button type="button" className="pill" onClick={() => stored.write(EVERYTHING)}>Show every kind</button></>
        ) : (
          <><h3>Nothing new here today</h3><p>New jobs are looked for every day.</p><Link className="pill" to="/jobs">Browse all jobs</Link></>
        )} />
    </Screen>
  )
}
