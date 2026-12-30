import { type ChangeEvent, useState } from 'react'

import { Link } from 'react-router'

import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import type { Preferences, SiteData } from '../data/jobs'
import { appearance, makeBackup, noteBackup, preferences, profile, restoreBackup, useLastBackup, useTracker } from '../data/storage'
import { dateTime } from '../format'

export function Settings({ data }: { data: SiteData }) {
  const value = preferences.use()
  const look = appearance.use()
  const skills = profile.use().skills.length
  const [error, setError] = useState<Error | null>(null)
  const edit = (change: Partial<Preferences>) => {
    try {
      preferences.write({ ...value, ...change })
      setError(null)
    } catch (problem) {
      setError(problem as Error)
    }
  }
  const options = data.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)
  return (
    <Screen title="Settings">
      <div className="settings">
        <h2>Where you work</h2>
        <div className="group">
          <label className="row">
            The country you work from
            <select value={value.home} onChange={(e) => edit({ home: e.target.value })}>{options}</select>
          </label>
          <label className="row">
            A country you plan to move to
            <select value={value.future} onChange={(e) => edit({ future: e.target.value })}>
              <option value="">None</option>{options}
            </select>
          </label>
        </div>
        <p className="hint">Jobs open to the first country, or to anyone, come first. Jobs you could keep after moving get an extra mark.</p>
        {error ? <Problem error={error} /> : null}
        <h2>Match to you</h2>
        <div className="group"><Link className="row link" to="/match"><div>Your CV, skills and the work you want</div><span className="hint">{skills ? `${skills} ${skills === 1 ? 'skill' : 'skills'}` : 'Not set'}</span><Icon name="right" size={18} /></Link></div>
        <h2>Pay</h2>
        <div className="group"><Link className="row link" to="/pay"><div>Compare pay in India and Dubai</div><Icon name="right" size={18} /></Link></div>
        <h2>Appearance</h2>
        <Segmented label="Appearance" value={look} onChange={(next) => { try { appearance.write(next) } catch (problem) { setError(problem as Error) } }}
          options={[{ value: 'system', name: 'Automatic' }, { value: 'light', name: 'Light' }, { value: 'dark', name: 'Dark' }]} />
        <h2>The job list</h2>
        <div className="group"><Link className="row link" to="/sources"><div>Sources and daily checks</div><Icon name="right" size={18} /></Link></div>
        <Backup />
      </div>
    </Screen>
  )
}

function Backup() {
  const count = Object.keys(useTracker()).length + profile.use().skills.length
  const last = useLastBackup()
  const [result, setResult] = useState<string | Error>('')

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([makeBackup()], { type: 'application/json' }))
    link.download = `upstream-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
    noteBackup()
  }
  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    try {
      const taken = restoreBackup(await file.text())
      const parts = [taken.jobs ? (taken.jobs === 1 ? '1 job' : `${taken.jobs} jobs`) : '', taken.skills ? 'your skills' : ''].filter(Boolean)
      setResult(parts.length ? `Restored ${parts.join(' and ')}` : 'Everything in this backup is already here')
    } catch (problem) {
      setResult(problem as Error)
    }
    input.value = ''
  }

  return (
    <section className="backup">
      <h2>Your notes</h2>
      <p>
        Your tracker and your skills are kept only in this browser. Clearing the browser&rsquo;s data deletes them, and Safari does that by itself
        after 7 days without a visit. Download a backup to keep them safe, or to move them to another device.
      </p>
      <p className="hint">{last ? `Last backup: ${dateTime(last)}` : 'No backup yet'}</p>
      <div className="form-actions">
        <button type="button" className="pill" onClick={download} disabled={!count}>Download a backup</button>
        <label className="pill quiet file">
          Restore a backup
          <input type="file" accept="application/json,.json" onChange={restore} />
        </label>
      </div>
      <p role="status">{typeof result === 'string' ? result : ''}</p>
      {result instanceof Error ? <Problem error={result} /> : null}
    </section>
  )
}
