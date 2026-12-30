import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { type Bar, Bars, Card, type MixRow, Ranges, TipArea, Trend, Workplaces, WorldMap } from '../components/charts'
import { Icon } from '../components/Icon'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import { useCountryNames } from '../data/hooks'
import {
  ANYWHERE, type Focus, inFocus, LEVEL_ORDER, mixOf, openTo, type Part, PARTS, payOf, placesOf, ROLE_ORDER, tally, thisWeek, WORKPLACE_ORDER, workplaceOf,
} from '../data/insights'
import type { Job, SiteData } from '../data/jobs'
import { learnNext, STRONG } from '../data/match'
import { preferences, profile, useTracker } from '../data/storage'
import { LEVELS, plainDate, ROLES, WORKPLACES } from '../format'

const percent = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '0%')
const jobsIn = (n: number) => (n === 1 ? '1 job' : `${n.toLocaleString()} jobs`)

/** What the market wants, where, and at what pay. Every chart narrows all the others. */
export default function Insights({ data }: { data: SiteData }) {
  const where = preferences.use()
  const { home, nameOf } = useCountryNames()
  const [params, setParams] = useSearchParams()
  const [rowsBy, setRowsBy] = useState<'level' | 'country'>('level')
  const [payBy, setPayBy] = useState<'level' | 'role'>('level')
  const [hiring, setHiring] = useState<'open' | 'week'>('open')

  const mine = params.has('mine')
  const one = (part: Exclude<Part, 'skills'>) => params.get(part) ?? ''
  const focus: Focus = {
    workplace: one('workplace'), country: one('country'), role: one('role'), level: one('level'), company: one('company'), skills: params.getAll('skills'),
  }
  const pick = (part: Part, value: string) => {
    const next = new URLSearchParams(params)
    if (next.getAll(part).includes(value)) next.delete(part, value)
    else if (part === 'skills') next.append(part, value)
    else next.set(part, value)
    setParams(next, { replace: true })
  }
  const setMine = (on: boolean) => {
    const next = new URLSearchParams(params)
    if (on) next.set('mine', '1')
    else next.delete('mine')
    setParams(next, { replace: true })
  }

  const base = useMemo(() => (mine ? openTo(data.jobs, where) : data.jobs), [data, mine, where])
  const jobs = inFocus(base, focus)
  // The chart where something was picked keeps showing the alternatives.
  const without = (part: Part) => inFocus(base, focus, part)

  const place = (code: string) => (code === ANYWHERE ? 'Anywhere' : nameOf(code))
  const nameFor: Record<Part, (value: string) => string> = {
    workplace: (v) => WORKPLACES[v as keyof typeof WORKPLACES] ?? v,
    country: place,
    role: (v) => ROLES[v as keyof typeof ROLES] ?? v,
    level: (v) => LEVELS[v as keyof typeof LEVELS] ?? v,
    company: (v) => v,
    skills: (v) => v,
  }
  const picked = PARTS.flatMap((part) => [focus[part]].flat().filter(Boolean).map((value) => ({ part, value })))

  const countries = tally(without('country'), placesOf)
  const byCountry = new Map(countries)
  const byRole = tally(without('role'), (j) => [j.role])
  const skillsFrom = jobs.filter((j) => j.skills.length)
  const skills = tally(skillsFrom, (j) => j.skills)
  const companyJobs = hiring === 'week' ? thisWeek(data, without('company')) : without('company')
  const companies = tally(companyJobs, (j) => [j.company])
  const groups = (part: 'level' | 'country' | 'role', from: Job[]): [string, Job[]][] =>
    part === 'country' ? tally(from, placesOf).slice(0, 8).map(([code]) => [code, from.filter((j) => placesOf(j).includes(code))])
    : (part === 'level' ? LEVEL_ORDER : ROLE_ORDER).map((value) => [value, from.filter((j) => j[part] === value)])
  const mixFrom = without('workplace')
  const mixes: MixRow[] = groups(rowsBy, mixFrom).map(([key, list]) => ({ key, name: nameFor[rowsBy](key), mix: mixOf(list) }))
  const pays = groups(payBy, without(payBy)).flatMap(([key, list]) => {
    const pay = payOf(list)
    return pay ? [{ key, name: nameFor[payBy](key), ...pay }] : []
  })
  const pay = payOf(jobs)
  const paid = jobs.filter((j) => j.salary_usd_year).length
  const remote = jobs.filter((j) => workplaceOf(j) === 'remote').length
  const stated = jobs.filter((j) => workplaceOf(j) !== 'unstated').length
  const bar = (name: (key: string) => string) => ([key, value]: [string, number]): Bar => ({ key, name: name(key), value })
  const unplaced = without('country').filter((j) => !placesOf(j).length).length

  const browse = new URLSearchParams({ every: '1' })
  if (!mine) for (const label of ['open', 'worldwide', 'unclear', 'relocate', 'not_open']) browse.append('label', label)
  for (const { part, value } of picked) browse.append(part === 'skills' ? 'skill' : part, value)

  return (
    <Screen title="Insights" eyebrow="The data engineering job market">
      <TipArea>
        <div className="insight-bar">
          <Segmented label="Which jobs" value={mine ? 'mine' : 'all'} onChange={(v) => setMine(v === 'mine')}
            options={[{ value: 'all', name: 'Every job' }, { value: 'mine', name: `Open to ${home}` }]} />
          {picked.map(({ part, value }) => (
            <button key={part + value} type="button" className="chip" aria-label={`Remove ${nameFor[part](value)}`} onClick={() => pick(part, value)}>
              {nameFor[part](value)}<Icon name="close" size={14} />
            </button>
          ))}
          {picked.length > 1 ? <button type="button" className="text" onClick={() => setParams(mine ? { mine: '1' } : {}, { replace: true })}>Clear</button> : null}
          <Link className="pill" to={`/jobs?${browse}`}>Show {jobsIn(jobs.length)}</Link>
        </div>
        <p className="hint">Press a bar, a country or a colour to look only at those jobs. The other charts follow.</p>

        <dl className="tiles">
          <Tile name="Open jobs" value={jobs.length.toLocaleString()} />
          <Tile name="Posted this week" value={thisWeek(data, jobs).length.toLocaleString()} />
          <Tile name="Remote" value={percent(remote, stated)} hint="of jobs that say" />
          <Tile name="Typical salary" value={pay ? `$${Math.round(pay.middle / 1000)}k` : 'Unknown'} hint={pay ? `a year, from ${jobsIn(pay.count)}` : 'too few state it'} />
        </dl>

        <div className="charts">
          <Card wide title="Where the jobs are" table={{ head: ['Country', 'Jobs'], rows: countries.map(([c, n]) => [place(c), n]) }}
            note={<>A job open to several countries counts once in each. {unplaced ? `${jobsIn(unplaced)} ${unplaced === 1 ? 'does' : 'do'} not name a country.` : ''}</>}>
            <div className="where">
              <WorldMap counts={byCountry} chosen={focus.country} marked={[where.home, where.future].filter(Boolean)} nameOf={nameOf} onPick={(c) => pick('country', c)} />
              <Bars rows={top(countries, focus.country ? [focus.country] : [], 10).map(bar(place))} chosen={focus.country ? [focus.country] : []} onPick={(c) => pick('country', c)} />
            </div>
          </Card>

          <Card title="Remote, hybrid or on-site"
            table={{ head: [rowsBy === 'level' ? 'Level' : 'Country', ...WORKPLACE_ORDER.map((w) => WORKPLACES[w])], rows: [{ name: 'All', mix: mixOf(mixFrom) }, ...mixes].map((r) => [r.name, ...WORKPLACE_ORDER.map((w) => r.mix[w])]) }}
            control={<Segmented label="Split by" value={rowsBy} onChange={setRowsBy} options={[{ value: 'level', name: 'By level' }, { value: 'country', name: 'By country' }]} />}>
            <Workplaces whole={mixOf(mixFrom)} rows={mixes} chosen={focus.workplace} onPick={(w) => pick('workplace', w)} onRow={(key) => pick(rowsBy, key)} />
          </Card>

          <Card title="Skills in demand" table={{ head: ['Skill', 'Jobs', 'Share'], rows: skills.map(([s, n]) => [s, n, percent(n, skillsFrom.length)]) }}
            note={`Share of the ${jobsIn(skillsFrom.length)} that name a tool.${focus.skills.length ? ` These are the tools asked for together with ${focus.skills.join(' and ')}.` : ' Pick one to see what is asked for with it.'}`}>
            <Bars rows={top(skills, focus.skills, 14).map(([s, n]) => ({ key: s, name: s, value: n, text: percent(n, skillsFrom.length), hint: `${jobsIn(n)}, ${percent(n, skillsFrom.length)}` }))}
              chosen={focus.skills} onPick={(s) => pick('skills', s)} />
          </Card>

          <Card title="What they pay" table={{ head: [payBy === 'level' ? 'Level' : 'Role', 'Jobs', 'Lower', 'Middle', 'Upper'], rows: pays.map((r) => [r.name, r.count, ...[r.low, r.middle, r.high].map((v) => `$${Math.round(v / 1000)}k`)]) }}
            note={`US dollars a year. Bars hold the middle half of salaries, and the mark is the one in the middle. ${paid.toLocaleString()} of ${jobsIn(jobs.length)} state pay.`}
            control={<Segmented label="Pay by" value={payBy} onChange={setPayBy} options={[{ value: 'level', name: 'By level' }, { value: 'role', name: 'By role' }]} />}>
            <Ranges rows={pays} chosen={focus[payBy]} onPick={(key) => pick(payBy, key)} />
          </Card>

          <Card title="Companies hiring most" table={{ head: ['Company', 'Jobs'], rows: companies.slice(0, 100) }}
            control={<Segmented label="Which openings" value={hiring} onChange={setHiring} options={[{ value: 'open', name: 'All open' }, { value: 'week', name: 'Posted this week' }]} />}>
            <Bars rows={top(companies, focus.company ? [focus.company] : [], 10).map(bar((c) => c))} chosen={focus.company ? [focus.company] : []} onPick={(c) => pick('company', c)} />
          </Card>

          <Card title="Kinds of role" table={{ head: ['Role', 'Jobs'], rows: byRole.map(([r, n]) => [ROLES[r], n]) }}>
            <Bars rows={byRole.map(bar(nameFor.role))} chosen={focus.role ? [focus.role] : []} onPick={(r) => pick('role', r)} />
          </Card>

          <LearnNext jobs={jobs} chosen={focus.skills} onPick={(s) => pick('skills', s)} />

          <MyApplications />

          <Card wide title="Jobs over time" note="Every job in the tracker. What you pick above does not change this chart."
            table={(data.history ?? []).length > 1 ? { head: ['Day', 'Open', 'New', 'Closed'], rows: [...data.history].reverse().map((d) => [plainDate(d.date), d.open, d.new, d.closed]) } : undefined}>
            <Trend history={data.history ?? []} />
          </Card>
        </div>
      </TipArea>
    </Screen>
  )
}

/** The first rows, always including what was picked. */
function top(rows: [string, number][], chosen: string[], count: number): [string, number][] {
  const first = rows.slice(0, count)
  return [...first, ...rows.slice(count).filter(([key]) => chosen.includes(key))]
}

function Tile({ name, value, hint }: { name: string; value: string; hint?: string }) {
  return <div className="tile"><dt>{name}</dt><dd>{value}{hint ? <span className="hint">{hint}</span> : null}</dd></div>
}

/** Which skill would open the most doors, for this reader. */
function LearnNext({ jobs, chosen, onPick }: { jobs: Job[]; chosen: string[]; onPick: (skill: string) => void }) {
  const mine = profile.use()
  const rows = learnNext(jobs, mine)
  return (
    <Card title="Skills to learn next" table={rows.length ? { head: ['Skill', 'More strong matches'], rows } : undefined}
      note={rows.length ? `How many more of these jobs would score ${STRONG} or more for you if you knew one more skill.` : undefined}>
      {rows.length ? <Bars rows={rows.slice(0, 10).map(([s, n]) => ({ key: s, name: s, value: n, text: `+${n.toLocaleString()}`, hint: `${jobsIn(n)} would become a strong match` }))} chosen={chosen} onPick={onPick} />
        : mine.skills.length ? <p className="nothing">No single skill would turn more of these jobs into a strong match.</p>
        : <p className="nothing">Add your CV or pick your skills to see which one more would open the most jobs. <Link to="/match">Start</Link></p>}
    </Card>
  )
}

function MyApplications() {
  const navigate = useNavigate()
  const entries = Object.values(useTracker())
  const reached = (...statuses: string[]) => entries.filter((e) => statuses.includes(e.status) || (statuses.includes('applied') && e.applied_on)).length
  const rows: Bar[] = [
    { key: 'saved', name: 'Followed', value: entries.length },
    { key: 'applied', name: 'Applied', value: reached('applied', 'interviewing', 'offer', 'rejected') },
    { key: 'interviewing', name: 'Interviewing', value: reached('interviewing', 'offer') },
    { key: 'offer', name: 'Offer', value: reached('offer') },
  ]
  return (
    <Card title="My applications" table={entries.length ? { head: ['Step', 'Jobs'], rows: rows.map((r) => [r.name, r.value]) } : undefined}
      note={entries.length ? 'Jobs that reached each step. This stays in your browser.' : undefined}>
      {entries.length ? <Bars rows={rows} onPick={() => navigate('/tracker')} />
        : <p className="nothing">Save a job or mark it as applied, and your progress appears here. <Link to="/jobs">Browse jobs</Link></p>}
    </Card>
  )
}
