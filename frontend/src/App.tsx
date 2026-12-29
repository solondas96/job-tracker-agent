import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'

import { api } from './api/client'
import { useSummary } from './api/hooks'
import { Problem } from './components/Problem'
import { AllJobs } from './pages/AllJobs'
import { JobPage } from './pages/JobPage'
import { NewToday } from './pages/NewToday'
import { Settings } from './pages/Settings'
import { SignIn } from './pages/SignIn'
import { SourceHealth } from './pages/SourceHealth'
import { Tracker } from './pages/Tracker'

export function App() {
  const session = useQuery({ queryKey: ['session'], queryFn: api.session })
  if (session.isPending) return <p className="loading page">Loading…</p>
  if (session.isError) return <main className="page"><Problem error={session.error} retry={session.refetch} /></main>
  return session.data.signed_in ? <SignedIn /> : <SignIn />
}

function SignedIn() {
  const { pathname } = useLocation()
  const { data: summary } = useSummary()
  const client = useQueryClient()
  useEffect(() => window.scrollTo(0, 0), [pathname])

  const signOut = async () => {
    await api.logout()
    client.clear()
    client.setQueryData(['session'], { signed_in: false })
  }

  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><img src="/favicon.svg" alt="" width="26" height="26" />Job tracker</Link>
        <nav aria-label="Main">
          <NavLink to="/" end>New today{summary ? <span className="count">{summary.new_open}</span> : null}</NavLink>
          <NavLink to="/jobs">All jobs</NavLink>
          <NavLink to="/tracker">My tracker</NavLink>
          <NavLink to="/sources">Source health</NavLink>
        </nav>
        <div className="account">
          <NavLink to="/settings">Settings</NavLink>
          <button type="button" className="plain" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<NewToday />} />
          <Route path="/jobs" element={<AllJobs />} />
          <Route path="/jobs/:id" element={<JobPage />} />
          <Route path="/tracker" element={<Tracker />} />
          <Route path="/sources" element={<SourceHealth />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<><h1>Page not found</h1><p><Link to="/">Go to New today</Link></p></>} />
        </Routes>
      </main>
    </>
  )
}
