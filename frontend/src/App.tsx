import { useEffect } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'

import { Problem } from './components/Problem'
import { useSiteData } from './data/hooks'
import { canApply, isStale, labelFor, newJobs, type SiteData } from './data/jobs'
import { preferences } from './data/storage'
import { dateTime } from './format'
import { AllJobs } from './pages/AllJobs'
import { JobPage } from './pages/JobPage'
import { NewToday } from './pages/NewToday'
import { Settings } from './pages/Settings'
import { SourceHealth } from './pages/SourceHealth'
import { Tracker } from './pages/Tracker'

export function App() {
  const { pathname } = useLocation()
  const { data, error, refetch } = useSiteData()
  const { home } = preferences.use()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  const count = data && newJobs(data).filter((job) => canApply(labelFor(job, home))).length

  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="26" height="26" />Job tracker</Link>
        <nav aria-label="Main">
          <NavLink to="/" end>New today{count === undefined ? null : <span className="count">{count}</span>}</NavLink>
          <NavLink to="/jobs">All jobs</NavLink>
          <NavLink to="/tracker">My tracker</NavLink>
          <NavLink to="/sources">Source health</NavLink>
        </nav>
        <div className="account"><NavLink to="/settings">Settings</NavLink></div>
      </header>
      <main className="page">
        {data && isStale(data) ? <Stopped data={data} /> : null}
        {data ? <Screens data={data} /> : error ? <Problem error={error} retry={refetch} /> : <p className="loading">Loading…</p>}
      </main>
    </>
  )
}

function Screens({ data }: { data: SiteData }) {
  return (
    <Routes>
      <Route path="/" element={<NewToday data={data} />} />
      <Route path="/jobs" element={<AllJobs data={data} />} />
      <Route path="/jobs/:id" element={<JobPage data={data} />} />
      <Route path="/tracker" element={<Tracker data={data} />} />
      <Route path="/sources" element={<SourceHealth data={data} />} />
      <Route path="/settings" element={<Settings data={data} />} />
      <Route path="*" element={<><h1>Page not found</h1><p><Link to="/">Go to New today</Link></p></>} />
    </Routes>
  )
}

function Stopped({ data }: { data: SiteData }) {
  return (
    <div className="problem" role="alert">
      <p>The daily check last worked on {dateTime(data.runs[0].started_at)}, so this list is out of date.</p>
      <a className="button" href="https://github.com/solondas96/job-tracker-agent/actions/workflows/daily.yml">See why on GitHub</a>
    </div>
  )
}
