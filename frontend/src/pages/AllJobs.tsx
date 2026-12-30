import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import { Icon } from '../components/Icon'
import { JobResults } from '../components/JobResults'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import { Sheet } from '../components/Sheet'
import { ViewBar } from '../components/ViewBar'
import { useCountryNames } from '../data/hooks'
import { countJobs, EVERYTHING, type Filters, findJobs, type Label, NO_FILTERS, type SiteData, type Source, type View, type Workplace } from '../data/jobs'
import { preferences, view as stored } from '../data/storage'
import { HOSTS, labelText, LEVELS, ROLES, SOURCES, WORKPLACES } from '../format'

const ALL_SOURCES = Object.keys(SOURCES) as Source[]
const SITES = [
  { name: 'Company sites', values: ALL_SOURCES.filter((s) => HOSTS[s]) },
  ...ALL_SOURCES.filter((s) => !HOSTS[s]).map((s) => ({ name: SOURCES[s] as string, values: [s] })),
]
const CHIPS: [string, (value: string, nameOf: (code: string) => string) => string][] = [
  ['workplace', (v) => WORKPLACES[v as Workplace] ?? v],
  ['country', (v, nameOf) => (v === 'anywhere' ? 'Anywhere' : nameOf(v))],
  ['skill', (v) => v],
  ['company', (v) => v],
]
const IN_SHEET = ['label', 'level', 'future', 'has_salary', 'min_salary', 'max_years', 'visa', 'relocation']
const ROLE_ORDER = Object.keys(ROLES) as (keyof typeof ROLES)[]

/** Filters live in the address, so Back, reload and bookmarks all keep them. */
export function AllJobs({ data }: { data: SiteData }) {
  const where = preferences.use()
  const remembered = stored.use()
  const [params, setParams] = useSearchParams()
  // Coming from a chart, the jobs must be the ones that were counted there.
  const every = params.has('every')
  const view: View = every ? { ...EVERYTHING, workplace: (params.get('workplace') as View['workplace']) ?? 'all' } : remembered
  const { home, future, nameOf } = useCountryNames()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [filtering, setFiltering] = useState(false)
  const box = useRef<HTMLInputElement>(null)

  // Read from the address itself. The router's own copy can be one change behind.
  // While a job is open the address is the job's, so then the copy is right.
  const now = () => new URLSearchParams(window.location.pathname.endsWith('/jobs') ? window.location.search : params)
  const change = (edit: (next: URLSearchParams) => void, replace = false) => {
    const next = now()
    edit(next)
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
      if (typed === (now().get('q') ?? '')) return
      sent.current = typed
      change((n) => (typed ? n.set('q', typed) : n.delete('q')), true)
    }, 200)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed])
  // Back and Forward change the search too. What was just typed here must not be replaced.
  useEffect(() => {
    if (applied !== sent.current) setSearch(applied)
    sent.current = applied
  }, [applied])
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, textarea, select')) return
      e.preventDefault()
      box.current?.focus()
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])

  const checkboxes = (key: string, options: [string, string][]) => {
    const chosen = params.getAll(key)
    return options.map(([value, name]) => (
      <Check key={value} name={name} checked={chosen.includes(value)}
        onChange={(on) => setMany(key, on ? [...chosen, value] : chosen.filter((v) => v !== value))} />
    ))
  }

  const filters: Filters = {
    labels: params.getAll('label') as Label[],
    roles: params.getAll('role'),
    levels: params.getAll('level'),
    sources: params.getAll('source'),
    countries: params.getAll('country'),
    skills: params.getAll('skill'),
    companies: params.getAll('company'),
    search: applied,
    hasSalary: params.has('has_salary'),
    minSalaryUsd: Number(params.get('min_salary')) || 0,
    futureToo: params.has('future'),
    maxYears: Number(params.get('max_years')) || 0,
    visaHelp: params.has('visa'),
    relocationHelp: params.has('relocation'),
    sort: params.get('sort') === 'newest' ? 'newest' : 'best',
  }
  const find = (change: Partial<View> = {}) => findJobs(data.jobs, where, filters, { ...view, ...change })
  const jobs = find()
  const count = jobs.length === 1 ? '1 job' : `${jobs.length.toLocaleString()} jobs`
  const roles = params.getAll('role')
  const everything = findJobs(data.jobs, where, every ? { ...filters, roles: [] } : NO_FILTERS, view)
  const inSheet = IN_SHEET.reduce((n, k) => n + (every && k === 'label' ? 0 : params.getAll(k).length), 0) + (params.has('source') ? 1 : 0)
  const filtered = inSheet > 0 || roles.length > 0 || applied !== '' || CHIPS.some(([key]) => params.has(key))
  const chosenSite = SITES.find((s) => s.values.includes(params.get('source') as Source))?.name ?? ''
  const clear = () => { setSearch(''); setParams({}) }
  const showAll = () => { clear(); stored.write(EVERYTHING) }
  const narrowed = filtered || view.workplace !== 'all' || view.employment !== 'all' || view.level !== 'all'

  return (
    <Screen title="Browse">
      <div className="search-row" role="search">
        <label className="search">
          <Icon name="search" size={20} />
          <input ref={box} type="search" aria-label="Search" value={search} placeholder="Company, tool or title" maxLength={200}
            onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button type="button" className={inSheet ? 'filter-button on' : 'filter-button'} onClick={() => setFiltering(true)}>
          <Icon name="filter" size={20} /><span>Filters</span>{inSheet ? <span className="count">{inSheet}</span> : null}
        </button>
      </div>

      {every ? (
        <div className="chips">
          {CHIPS.flatMap(([key, name]) => params.getAll(key).map((value) => (
            <button key={key + value} type="button" className="chip" aria-label={`Remove ${name(value, nameOf)}`} onClick={() => change((n) => n.delete(key, value))}>{name(value, nameOf)}<Icon name="close" size={14} /></button>
          )))}
          <p className="hint">{params.has('label') ? 'Showing jobs from every country and level, as in Insights.' : 'Showing every level, as in Insights.'} <button type="button" className="text" onClick={clear}>Back to my view</button></p>
        </div>
      ) : <ViewBar silent={(change) => countJobs(data.jobs, where, filters, { ...view, ...change })} />}

      <div className="categories" role="group" aria-label="Role">
        {ROLE_ORDER.map((role) => {
          const on = roles.includes(role)
          return (
            <button key={role} type="button" className={`category ${role}`} aria-pressed={on}
              onClick={() => setMany('role', on ? roles.filter((r) => r !== role) : [...roles, role])}>
              <span>{ROLES[role]}</span><span className="count">{everything.filter((j) => j.role === role).length}</span>
              {on ? <Icon name="check" size={18} /> : null}
            </button>
          )
        })}
      </div>

      <div className="section-head">
        <h2 role="status">{count}</h2>
        {filtered ? <button type="button" className="text" onClick={clear}>Clear all filters</button> : null}
        <Segmented label="Sort by" value={params.get('sort') === 'newest' ? 'newest' : 'best'}
          onChange={(value) => setOne('sort', value === 'best' ? '' : value)}
          options={[{ value: 'best', name: 'Best match' }, { value: 'newest', name: 'Newest' }]} />
      </div>
      <JobResults key={params.toString() + JSON.stringify(view)} jobs={jobs}
        empty={<><h3>No jobs match</h3>{narrowed ? <><p>Try removing a filter.</p><button type="button" className="pill" onClick={showAll}>Show all jobs</button></> : null}</>} />

      {filtering ? (
        <Sheet label="Filters" onClose={() => setFiltering(false)}>
          {(close) => (
            <div className="filters">
              <div className="sheet-title">
                <button type="button" className="text" disabled={!inSheet} onClick={() => change((n) => [...IN_SHEET, 'source'].forEach((k) => n.delete(k)))}>Reset</button>
                <h2>Filters</h2>
                <button type="button" className="text strong" onClick={close}>Done</button>
              </div>
              <Group title="Who can apply">
                {checkboxes('label', (['open', 'worldwide', 'unclear', 'relocate', 'not_open'] as const).map((l) => [l, labelText(l, home)]))}
                {where.future ? <Check name={`Also ${future}`} checked={params.has('future')} onChange={(on) => setOne('future', on ? 'true' : '')} /> : null}
              </Group>
              <Group title="Level">{checkboxes('level', Object.entries(LEVELS))}</Group>
              <Group title="Experience">
                <label className="row">
                  Asks for at most
                  <select value={params.get('max_years') ?? ''} onChange={(e) => setOne('max_years', e.target.value)}>
                    <option value="">Any</option>
                    {[3, 5, 7, 10].map((n) => <option key={n} value={n}>{n} years, or not stated</option>)}
                  </select>
                </label>
              </Group>
              <Group title="Moving">
                <Check name="Offers visa help" checked={params.has('visa')} onChange={(on) => setOne('visa', on ? 'true' : '')} />
                <Check name="Offers relocation help" checked={params.has('relocation')} onChange={(on) => setOne('relocation', on ? 'true' : '')} />
              </Group>
              <Group title="Salary">
                <Check name="Shows a salary" checked={params.has('has_salary')} onChange={(on) => setOne('has_salary', on ? 'true' : '')} />
                <label className="row">
                  At least, a year
                  <select value={params.get('min_salary') ?? ''} onChange={(e) => setOne('min_salary', e.target.value)}>
                    <option value="">Any amount</option>
                    {[30, 50, 75, 100, 150, 200].map((k) => <option key={k} value={k * 1000}>USD {k}k</option>)}
                  </select>
                </label>
              </Group>
              <Group title="Source">
                <label className="row">
                  Found on
                  <select value={chosenSite} onChange={(e) => setMany('source', SITES.find((s) => s.name === e.target.value)?.values ?? [])}>
                    <option value="">Any source</option>
                    {SITES.map((s) => <option key={s.name}>{s.name}</option>)}
                  </select>
                </label>
              </Group>
              <button type="button" className="pill large" onClick={close}>Show {count}</button>
            </div>
          )}
        </Sheet>
      ) : null}
    </Screen>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset><legend>{title}</legend><div className="group">{children}</div></fieldset>
}

function Check({ name, checked, onChange }: { name: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="row check">
      {name}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
