import { type ChangeEvent, useState } from 'react'
import { Link } from 'react-router'

import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { Screen } from '../components/Screen'
import { labelFor, canApply, type SiteData } from '../data/jobs'
import { matchOf, type Profile, SKILL_GROUPS, STRONG } from '../data/match'
import { forgetProfile, preferences, profile } from '../data/storage'
import { useToast } from '../data/toast'
import { LEVELS, ROLES } from '../format'

const skillsIn = (n: number) => (n === 1 ? '1 skill' : `${n} skills`)

/** What someone can do and wants, read from a CV or picked by hand. Every change counts at once. */
export function MatchPage({ data }: { data: SiteData }) {
  const mine = profile.use()
  const { home } = preferences.use()
  const toast = useToast()
  const [reading, setReading] = useState(false)
  const [found, setFound] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const edit = (change: Partial<Profile>) => {
    try {
      profile.write({ ...profile.read(), ...change })
      setError(null)
    } catch (problem) {
      setError(problem as Error)
    }
  }
  const toggle = (part: 'skills' | 'roles' | 'levels', value: string) =>
    edit({ [part]: mine[part].includes(value) ? mine[part].filter((v) => v !== value) : [...mine[part], value] })

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setReading(true)
    setError(null)
    setFound('')
    try {
      const { readCv, findInCv } = await import('../data/cv').catch(() => {
        throw new Error('The CV reader could not be loaded. Check your connection, reload the page and try again.')
      })
      const { skills, years, yearsFrom } = findInCv(await readCv(file))
      const before = profile.read()
      profile.write({ ...before, skills: [...new Set([...before.skills, ...skills])], years: years ?? before.years })
      setFound(`Found ${skillsIn(skills.length)}${years ? ` and ${years} years of experience (${yearsFrom})` : ', but no years of experience'}. Check them below.`)
      toast('Your CV was read', () => { profile.write(before); setFound('') })
    } catch (problem) {
      setError(problem as Error)
    }
    setReading(false)
    input.value = ''
  }

  const scores = data.jobs.filter((job) => canApply(labelFor(job, home))).map((job) => matchOf(job, mine)?.score ?? 0)
  const strong = scores.filter((score) => score >= STRONG).length

  return (
    <Screen title="Match to you">
      <div className="settings match-page">
        <p className="lead">Every job gets a score out of 100 for how well it fits your skills, your experience and the work you want.</p>
        <div className="form-actions">
          <label className="pill file" aria-busy={reading}>
            {reading ? 'Reading your CV' : 'Choose your CV'}
            <input type="file" disabled={reading} accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={choose} />
          </label>
          {mine.skills.length ? <Link className="pill quiet" to="/jobs">See your best matches</Link> : null}
        </div>
        <p className="hint">A PDF or Word file. It is read here in your browser. It is not sent anywhere, and only the skills and years below are kept.</p>
        <p role="status" className="found">{found}</p>
        {error ? <Problem error={error} /> : null}
        {mine.skills.length ? <p className="hint">{strong === 1 ? '1 job' : `${strong.toLocaleString()} jobs`} you can apply for score {STRONG} or more.</p> : null}

        <h2>Your experience</h2>
        <div className="group">
          <label className="row">
            Years in data work
            <input type="number" inputMode="numeric" min={0} max={60} placeholder="Not set" value={mine.years ?? ''}
              onChange={(e) => edit({ years: e.target.value === '' ? null : Math.min(60, Math.max(0, Math.round(Number(e.target.value)))) })} />
          </label>
        </div>

        <h2>The work you want</h2>
        <Choices title="Roles" options={Object.entries(ROLES)} chosen={mine.roles} onPick={(v) => toggle('roles', v)} />
        <Choices title="Levels" options={Object.entries(LEVELS).filter(([v]) => v !== 'unstated')} chosen={mine.levels} onPick={(v) => toggle('levels', v)} />

        <div className="section-head">
          <h2>Your skills <span className="count hint">{mine.skills.length}</span></h2>
          {mine.skills.length ? (
            <button type="button" className="text danger" onClick={() => { const before = profile.read(); forgetProfile(); setFound(''); toast('Your skills were removed', () => profile.write(before)) }}>Remove all of this</button>
          ) : null}
        </div>
        <p className="hint">Press a skill to add it or take it away. These are the ones the daily check looks for in job postings.</p>
        {SKILL_GROUPS.map(([title, skills]) => (
          <Choices key={title} title={title} options={skills.map((s) => [s, s])} chosen={mine.skills} onPick={(v) => toggle('skills', v)} />
        ))}
      </div>
    </Screen>
  )
}

function Choices({ title, options, chosen, onPick }: { title: string; options: [string, string][]; chosen: string[]; onPick: (value: string) => void }) {
  return (
    <div className="choices" role="group" aria-label={title}>
      <h3 className="skills-title">{title}</h3>
      {options.map(([value, name]) => {
        const on = chosen.includes(value)
        return <button key={value} type="button" className="choice" aria-pressed={on} onClick={() => onPick(value)}>{on ? <Icon name="check" size={16} /> : null}{name}</button>
      })}
    </div>
  )
}
