import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import { JobResults } from '../components/JobResults'
import { useCountryNames } from '../data/hooks'
import { findJobs, type Label, type SiteData } from '../data/jobs'
import { preferences } from '../data/storage'
import { labelText, LEVELS, ROLES } from '../format'

const SITES = [
  { name: 'Company sites', values: ['greenhouse', 'lever', 'ashby'] },
  { name: 'Himalayas', values: ['himalayas'] },
  { name: 'Jobicy', values: ['jobicy'] },
]

/** Filters live in the address, so Back, reload and bookmarks all keep them. */
export function AllJobs({ data }: { data: SiteData }) {
  const where = preferences.use()
  const [params, setParams] = useSearchParams()
  const { home, future } = useCountryNames()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [search, setSearch] = useState(params.get('q') ?? '')

  // Read from the address itself. The router's own copy can be one change behind.
  const change = (edit: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(window.location.search)
    edit(next)
    next.delete('page')
    setParams(next, { replace })
  }
  const setOne = (key: string, value: string) => change((n) => (value ? n.set(key, value) : n.delete(key)))
  const setMany = (key: string, values: string[]) =>
    change((n) => { n.delete(key); values.forEach((v) => n.append(key, v)) })

  const typed = search.trim()
  const applied = params.get('q') ?? ''
  const sent = useRef(applied)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed === (new URLSearchParams(window.location.search).get('q') ?? '')) return
      sent.current = typed
      change((n) => (typed ? n.set('q', typed) : n.delete('q')), true)
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed])
  // Back and Forward change the search too. What was just typed here must not be replaced.
  useEffect(() => {
    if (applied !== sent.current) setSearch(applied)
    sent.current = applied
  }, [applied])

  const checkboxes = (key: string, options: [string, string][]) => {
    const chosen = params.getAll(key)
    return options.map(([value, name]) => (
      <label key={value} className="check">
        <input
          type="checkbox"
          checked={chosen.includes(value)}
          onChange={(e) => setMany(key, e.target.checked ? [...chosen, value] : chosen.filter((v) => v !== value))}
        />
        {name}
      </label>
    ))
  }

  const jobs = findJobs(data.jobs, where, {
    labels: params.getAll('label') as Label[],
    roles: params.getAll('role'),
    levels: params.getAll('level'),
    sources: params.getAll('source'),
    search: params.get('q') ?? '',
    hasSalary: params.has('has_salary'),
    minSalaryUsd: Number(params.get('min_salary')) || 0,
    futureToo: params.has('future'),
    sort: params.get('sort') === 'newest' ? 'newest' : 'best',
  })
  const filtered = [...params.keys()].some((k) => k !== 'sort' && k !== 'page')
  const chosenSite = SITES.find((s) => s.values.includes(params.get('source') ?? ''))?.name ?? ''

  return (
    <>
      <h1>All jobs</h1>
      <div className="browse">
        <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="field">
            Search
            <input type="search" value={search} placeholder="Company, tool or title" maxLength={200}
              onChange={(e) => setSearch(e.target.value)} />
          </label>
          <details open={window.innerWidth >= 900}>
            <summary>Filters</summary>
            <fieldset>
              <legend>Who can apply</legend>
              {checkboxes('label', (['open', 'worldwide', 'unclear', 'not_open'] as const).map((l) => [l, labelText(l, home)]))}
              {where.future ? (
                <label className="check">
                  <input type="checkbox" checked={params.has('future')}
                    onChange={(e) => setOne('future', e.target.checked ? 'true' : '')} />
                  Also {future}
                </label>
              ) : null}
            </fieldset>
            <fieldset><legend>Role</legend>{checkboxes('role', Object.entries(ROLES))}</fieldset>
            <fieldset><legend>Level</legend>{checkboxes('level', Object.entries(LEVELS))}</fieldset>
            <fieldset>
              <legend>Salary</legend>
              <label className="check">
                <input type="checkbox" checked={params.has('has_salary')}
                  onChange={(e) => setOne('has_salary', e.target.checked ? 'true' : '')} />
                Shows a salary
              </label>
              <label className="field">
                At least, a year
                <select value={params.get('min_salary') ?? ''} onChange={(e) => setOne('min_salary', e.target.value)}>
                  <option value="">Any amount</option>
                  {[30, 50, 75, 100, 150, 200].map((k) => <option key={k} value={k * 1000}>USD {k}k</option>)}
                </select>
              </label>
            </fieldset>
            <label className="field">
              Found on
              <select value={chosenSite}
                onChange={(e) => setMany('source', SITES.find((s) => s.name === e.target.value)?.values ?? [])}>
                <option value="">Any source</option>
                {SITES.map((s) => <option key={s.name}>{s.name}</option>)}
              </select>
            </label>
          </details>
          {filtered ? (
            <button type="button" className="plain" onClick={() => { setSearch(''); setParams({}) }}>Clear all filters</button>
          ) : null}
        </form>
        <section aria-label="Results">
          <label className="field sort">
            Sort by
            <select value={params.get('sort') ?? 'best'} onChange={(e) => setOne('sort', e.target.value === 'best' ? '' : e.target.value)}>
              <option value="best">Best match</option>
              <option value="newest">Newest</option>
            </select>
          </label>
          <JobResults
            jobs={jobs}
            page={page}
            onPage={(next) => {
              const query = new URLSearchParams(window.location.search)
              query.set('page', String(next))
              setParams(query)
              window.scrollTo(0, 0)
            }}
            empty={<p>No jobs match.{filtered ? ' Try removing a filter.' : ''}</p>}
          />
        </section>
      </div>
    </>
  )
}
