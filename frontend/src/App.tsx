import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router'

import { colorsOf } from './colors'
import { Artwork } from './components/Artwork'
import { Icon, type IconName } from './components/Icon'
import { JobLink, type JobState } from './components/JobLink'
import { Problem } from './components/Problem'
import { Sheet } from './components/Sheet'
import { ToastArea } from './components/Toast'
import { useSiteData } from './data/hooks'
import { findJobs, isStale, newJobs, NO_FILTERS, type SiteData } from './data/jobs'
import { appearance, preferences, useTracker, view as stored } from './data/storage'
import { dateTime, isPast, isSoon, plainDate } from './format'
import { AllJobs } from './pages/AllJobs'
import { CompanyPage } from './pages/CompanyPage'
import { JobPage } from './pages/JobPage'
import { MatchPage } from './pages/MatchPage'
import { PayPage } from './pages/PayPage'
import { SourceHealth } from './pages/SourceHealth'
import { Settings } from './pages/Settings'
import { Today } from './pages/Today'
import { Tracker } from './pages/Tracker'

// The charts and the map are loaded only when they are opened.
const Insights = lazy(() => import('./pages/Insights'))

export function App() {
  const location = useLocation()
  const state = location.state as JobState
  const screen = state?.background ?? location
  const { data, error, refetch } = useSiteData()
  const look = appearance.use()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen.pathname])
  useLayoutEffect(() => {
    document.documentElement.dataset.look = look
    // The bar around the page on a phone follows the choice too.
    document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]').forEach((meta) => {
      const own = meta.media.includes('dark') ? 'dark' : 'light'
      meta.content = (look === 'system' ? own : look) === 'dark' ? '#000000' : '#ffffff'
    })
  }, [look])
  const beside = Boolean(state?.background && data)

  return (
    <ToastArea>
      <div className={beside ? 'app beside' : 'app'}>
        <Navigation data={data} current={screen.pathname} />
        <main>
          {data && isStale(data) ? <Stopped data={data} /> : null}
          {data ? <Screens data={data} location={screen} /> : error ? <Problem error={error} retry={refetch} /> : <Waiting />}
        </main>
        <FollowUp />
        {data && state?.background ? <OpenJob data={data} state={state} id={location.pathname.split('/').pop()!} /> : null}
      </div>
    </ToastArea>
  )
}

function Navigation({ data, current }: { data?: SiteData; current: string }) {
  const where = preferences.use()
  const view = stored.use()
  const followed = Object.values(useTracker()).filter((e) => e.status !== 'rejected').length
  const fresh = data ? findJobs(newJobs(data), where, NO_FILTERS, view).length : 0
  const link = (to: string, name: string, icon: IconName, count = 0, className = '') => {
    const active = to === '/' ? current === '/' : current.startsWith(to)
    return (
      <Link to={to} className={active ? `active ${className}` : className} aria-current={active ? 'page' : undefined}>
        <Icon name={icon} /><span>{name}</span>{count ? <span className="count">{count}</span> : null}
      </Link>
    )
  }
  return (
    <div className="navigation glass">
      <Link to="/" className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" />Upstream</Link>
      <nav aria-label="Main">
        {link('/', 'Today', 'today', fresh)}
        {link('/jobs', 'Browse', 'search')}
        {link('/insights', 'Insights', 'insights')}
        {link('/tracker', 'Tracker', 'tracker', followed)}
        {link('/sources', 'Sources', 'sources', 0, 'wide-only')}
        {link('/settings', 'Settings', 'settings')}
      </nav>
    </div>
  )
}

function Screens({ data, location }: { data: SiteData; location: ReturnType<typeof useLocation> }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<Today data={data} />} />
      <Route path="/jobs" element={<AllJobs data={data} />} />
      <Route path="/jobs/:id" element={<JobPage data={data} id={location.pathname.split('/').pop()!} />} />
      <Route path="/insights" element={<Suspense fallback={<Waiting />}><Insights data={data} /></Suspense>} />
      <Route path="/tracker" element={<Tracker data={data} />} />
      <Route path="/sources" element={<SourceHealth data={data} />} />
      <Route path="/companies/:id" element={<CompanyPage data={data} id={decodeURIComponent(location.pathname.split('/').pop()!)} />} />
      <Route path="/match" element={<MatchPage data={data} />} />
      <Route path="/pay" element={<PayPage key={location.search} data={data} jobId={new URLSearchParams(location.search).get('job')} />} />
      <Route path="/settings" element={<Settings data={data} />} />
      <Route path="*" element={<><h1>Page not found</h1><p><Link to="/">Go to Today</Link></p></>} />
    </Routes>
  )
}

function OpenJob({ data, state, id }: { data: SiteData; state: NonNullable<JobState>; id: string }) {
  const navigate = useNavigate()
  const at = state.ids.indexOf(id)
  const step = (way: number) => {
    const next = at < 0 ? undefined : state.ids[at + way]
    return next ? () => navigate(`/jobs/${next}`, { replace: true, state }) : undefined
  }
  return (
    <Sheet label="Job" side onClose={() => navigate(-1)}>
      {(close) => <JobPage key={id} data={data} id={id} close={close} previous={step(-1)} next={step(1)} />}
    </Sheet>
  )
}

/** Like the mini player: the next thing to do, always in reach. */
function FollowUp() {
  const next = Object.values(useTracker())
    .filter((e) => e.follow_up_on && e.status !== 'rejected' && isSoon(e.follow_up_on))
    .sort((a, b) => a.follow_up_on!.localeCompare(b.follow_up_on!))[0]
  if (!next) return null
  const late = isPast(next.follow_up_on)
  return (
    <div className="follow-up glass" style={colorsOf(next.job.company)}>
      <Artwork company={next.job.company} />
      <div>
        <p className={late ? 'late' : ''}>{late ? 'Follow-up was due' : 'Follow up'} {plainDate(next.follow_up_on!)}</p>
        <JobLink id={next.job.id} className="cover">{next.job.title}, {next.job.company}</JobLink>
      </div>
      <Icon name="right" size={18} />
    </div>
  )
}

function Waiting() {
  return (
    <div className="screen" role="status" aria-label="Loading">
      <div className="ghost ghost-title" />
      <div className="ghost-row"><div className="ghost" /><div className="ghost" /><div className="ghost" /></div>
      <div className="ghost" /><div className="ghost" />
    </div>
  )
}

function Stopped({ data }: { data: SiteData }) {
  return (
    <div className="problem" role="alert">
      <p>The daily check last worked on {dateTime(data.runs[0].started_at)}, so this list is out of date.</p>
      <a className="pill" href="https://github.com/solondas96/job-tracker-agent/actions/workflows/daily.yml">See why on GitHub</a>
    </div>
  )
}
