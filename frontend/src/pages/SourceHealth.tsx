import type { CSSProperties } from 'react'

import { Screen } from '../components/Screen'
import type { BoardGroup, FeedHealth, SiteData } from '../data/jobs'
import { dateTime, HOSTS, SOURCES } from '../format'

const STATE = { ok: 'Working', suspicious: 'Check', failed: 'Failed' } as const
const RUN = { ok: 'All sources worked', partial: 'Some sources had problems', failed: 'Failed' } as const

export function SourceHealth({ data: { feeds, runs, boards = [] } }: { data: SiteData }) {
  const isCompany = (f: FeedHealth) => f.feed.includes(':')
  const companies = feeds.filter(isCompany)
  const troubled = companies.filter((f) => f.status !== 'ok')
  const working = companies.filter((f) => f.status === 'ok' && !f.found)
  // Boards found automatically are counted, because most of them have no data jobs to list.
  const listed = feeds.filter((f) => !f.found)
  const sum = (key: 'total' | 'checked' | 'failed') => boards.reduce((n, b) => n + b[key], 0)
  const good = listed.filter((f) => f.status === 'ok').length + sum('checked') - sum('failed')
  const all = listed.length + sum('checked')
  const read = feeds.reduce((n, f) => n + f.fetched, 0)
  return (
    <Screen title="Source health">
      <div className="health">
        <span className="ring" style={{ '--part': good / Math.max(1, all) } as CSSProperties} aria-hidden="true"><b>{Math.floor((100 * good) / Math.max(1, all))}%</b></span>
        <div>
          <p className="big">{good.toLocaleString()} of {all.toLocaleString()} sources worked in the last check.</p>
          <p className="lead">{read.toLocaleString()} jobs read on {dateTime(runs[0].started_at)}{boards.length ? `. ${(listed.length + sum('total')).toLocaleString()} sources in all` : ''}</p>
        </div>
      </div>
      <h2>Job boards</h2>
      <FeedList feeds={feeds.filter((f) => !isCompany(f))} />
      {boards.length ? (
        <>
          <h2>Company job boards</h2>
          <ul className="group">{boards.map((b) => <Boards key={b.source} group={b} />)}</ul>
          <p className="hint note">Boards with data jobs are read every day. The rest are read once a week, or every two weeks on Workable.</p>
        </>
      ) : null}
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

function Boards({ group: { source, total, checked, failed, with_jobs } }: { group: BoardGroup }) {
  return (
    <li className="row">
      <span className={`dot ${failed > checked / 10 ? 'suspicious' : 'ok'}`} />
      <div>
        <p>{HOSTS[source]}</p>
        <p className="hint">{checked.toLocaleString()} read in the last check{failed ? `, ${failed.toLocaleString()} did not answer` : ''}</p>
      </div>
      <p className="value">{total.toLocaleString()} boards<br />{with_jobs.toLocaleString()} with data jobs</p>
    </li>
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
