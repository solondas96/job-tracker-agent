import type { FeedHealth } from '../api/client'
import { useHealth } from '../api/hooks'
import { Problem } from '../components/Problem'
import { dateTime, SOURCES } from '../format'

const STATE = { ok: 'Working', suspicious: 'Check', failed: 'Failed' } as const
const RUN = { ok: 'All sources worked', partial: 'Some sources had problems', failed: 'Failed', running: 'Running now' } as const

export function SourceHealth() {
  const health = useHealth()
  if (health.isPending) return <><h1>Source health</h1><p className="loading">Loading…</p></>
  if (health.isError) return <><h1>Source health</h1><Problem error={health.error} retry={health.refetch} /></>
  const { feeds, runs } = health.data
  if (!runs.length) {
    return <><h1>Source health</h1><div className="empty"><p>No checks have run yet. The first one runs at 7:10 AM India time.</p></div></>
  }
  const isCompany = (f: FeedHealth) => f.feed.includes(':')
  const companies = feeds.filter(isCompany)
  const boards = feeds.filter((f) => !isCompany(f))
  const troubled = companies.filter((f) => f.status !== 'ok')
  const working = companies.filter((f) => f.status === 'ok')
  return (
    <>
      <h1>Source health</h1>
      <p className="lead">
        {feeds.filter((f) => f.status === 'ok').length} of {feeds.length} sources worked in the last check.
      </p>
      <h2>Job boards</h2>
      <FeedTable feeds={boards} />
      <h2>Company sites</h2>
      {troubled.length ? <FeedTable feeds={troubled} /> : <p>All {companies.length} company sites worked.</p>}
      {troubled.length && working.length ? <p>The other {working.length} company sites worked.</p> : null}
      {working.length ? (
        <details><summary>Show working company sites</summary><FeedTable feeds={working} /></details>
      ) : null}
      <h2>Recent checks</h2>
      <div className="table"><table>
        <thead><tr><th>Started</th><th>Result</th><th className="number">New jobs</th><th className="number">Closed</th></tr></thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.started_at}>
              <td>{dateTime(r.started_at)}</td>
              <td><span className={`state ${r.status}`}>{RUN[r.status]}</span></td>
              <td className="number">{r.new_jobs}</td><td className="number">{r.closed_jobs}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  )
}

function FeedTable({ feeds }: { feeds: FeedHealth[] }) {
  return (
    <div className="table"><table>
      <thead><tr><th>Source</th><th>State</th><th className="number">Jobs read</th><th className="number">Matches</th><th>Last worked</th></tr></thead>
      <tbody>
        {feeds.map((f) => (
          <tr key={f.feed}>
            <td>{f.feed.includes(':') ? f.feed.split(':')[1] : SOURCES[f.source]}</td>
            <td><span className={`state ${f.status}`}>{STATE[f.status]}</span>{f.error ? <span className="reason">{f.error}</span> : null}</td>
            <td className="number">{f.fetched.toLocaleString()}</td><td className="number">{f.matched.toLocaleString()}</td>
            <td>{f.last_success_at ? dateTime(f.last_success_at) : 'Never'}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}
