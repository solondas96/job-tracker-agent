import { useState } from 'react'
import { Link } from 'react-router'

import { JobResults } from '../components/JobResults'
import { JobCard } from '../components/JobRow'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import { Shelf } from '../components/Shelf'
import { ViewBar } from '../components/ViewBar'
import { countJobs, EVERYTHING, findJobs, type Job, newJobs, NO_FILTERS, type SiteData } from '../data/jobs'
import { preferences, view as stored } from '../data/storage'
import { dateTime, todayInWords } from '../format'

/** At most one per company, so one employer cannot fill the shelf. */
function best(jobs: Job[]): Job[] {
  const seen = new Set<string>()
  return jobs.filter((job) => !seen.has(job.company) && seen.add(job.company)).slice(0, 10)
}

export function Today({ data }: { data: SiteData }) {
  const where = preferences.use()
  const kind = stored.use()
  const [view, setView] = useState<'open' | 'unclear'>('open')
  const fresh = newJobs(data)
  const open = findJobs(fresh, where, NO_FILTERS, kind)
  const vague = findJobs(fresh, where, { ...NO_FILTERS, labels: ['unclear'] }, kind)
  const run = data.runs[0]
  // On a quiet day the shelf still has something good on it.
  const top = best(open.length >= 3 ? open : findJobs(data.jobs, where, NO_FILTERS, kind))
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
