import type { CSSProperties } from 'react'

import { Screen } from '../components/Screen'
import type { FeedHealth, SiteData } from '../data/jobs'
import { dateTime, SOURCES } from '../format'

const STATE = { ok: 'Working', suspicious: 'Check', failed: 'Failed' } as const
const RUN = { ok: 'All sources worked', partial: 'Some sources had problems', failed: 'Failed' } as const

export function SourceHealth({ data: { feeds, runs } }: { data: SiteData }) {
  const isCompany = (f: FeedHealth) => f.feed.includes(':')
  const companies = feeds.filter(isCompany)
  const troubled = companies.filter((f) => f.status !== 'ok')
  const working = companies.filter((f) => f.status === 'ok')
  const good = feeds.filter((f) => f.status === 'ok').length
  const read = feeds.reduce((n, f) => n + f.fetched, 0)
  return (
    <Screen title="Source health">
      <div className="health">
        <span className="ring" style={{ '--part': good / Math.max(1, feeds.length) } as CSSProperties} aria-hidden="true"><b>{good}</b></span>
        <div>
          <p className="big">{good} of {feeds.length} sources worked in the last check.</p>
          <p className="lead">{read.toLocaleString()} jobs read on {dateTime(runs[0].started_at)}</p>
        </div>
      </div>
      <h2>Job boards</h2>
      <FeedList feeds={feeds.filter((f) => !isCompany(f))} />
      <h2>Company sites</h2>
      {troubled.length ? <FeedList feeds={troubled} /> : null}
      {working.length ? (
        <details><summary>{working.length === 1 ? '1 working company site' : `${working.length} working company sites`}</summary><FeedList feeds={working} /></details>
      ) : null}
      <h2>Recent checks</h2>
      <ul className="group">
        {runs.map((r) => (
          <li key={r.started_at} className="row">
            <span className={`dot ${r.status}`} />
            <div><p>{dateTime(r.started_at)}</p><p className="hint">{RUN[r.status]}</p></div>
            <p className="value">{r.new_jobs} new<br />{r.closed_jobs} closed</p>
          </li>
        ))}
      </ul>
    </Screen>
  )
}

function FeedList({ feeds }: { feeds: FeedHealth[] }) {
  return (
    <ul className="group">
      {feeds.map((f) => (
        <li key={f.feed} className="row">
          <span className={`dot ${f.status}`} />
          <div>
            <p>{f.feed.includes(':') ? f.feed.split(':')[1] : SOURCES[f.source]}</p>
            <p className="hint">{STATE[f.status]}{f.error ? `. ${f.error}` : ''}{f.status !== 'ok' ? `. Last worked: ${f.last_success_at ? dateTime(f.last_success_at) : 'never'}` : ''}</p>
          </div>
          <p className="value">{f.fetched.toLocaleString()} read<br />{f.matched.toLocaleString()} matched</p>
        </li>
      ))}
    </ul>
  )
}
