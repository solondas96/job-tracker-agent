import { type ChangeEvent, useState } from 'react'

import { Problem } from '../components/Problem'
import type { Preferences, SiteData } from '../data/jobs'
import { makeBackup, noteBackup, preferences, restoreBackup, useLastBackup, useTracker } from '../data/storage'
import { dateTime } from '../format'

export function Settings({ data }: { data: SiteData }) {
  const value = preferences.use()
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
    <>
      <h1>Settings</h1>
      <div className="settings">
        <label className="field">
          The country you work from
          <select value={value.home} onChange={(e) => edit({ home: e.target.value })}>{options}</select>
          <small>Jobs open to this country, or to anyone, come first. After you move, change it here.</small>
        </label>
        <label className="field">
          A country you plan to move to
          <select value={value.future} onChange={(e) => edit({ future: e.target.value })}>
            <option value="">None</option>{options}
          </select>
          <small>Jobs you could keep after moving get an extra mark.</small>
        </label>
        {error ? <Problem error={error} /> : null}
        <Backup />
      </div>
    </>
  )
}

function Backup() {
  const count = Object.keys(useTracker()).length
  const last = useLastBackup()
  const [result, setResult] = useState<string | Error>('')

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([makeBackup()], { type: 'application/json' }))
    link.download = `job-tracker-${new Date().toISOString().slice(0, 10)}.json`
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
      setResult(taken ? `Restored ${taken === 1 ? '1 job' : `${taken} jobs`}` : 'Everything in this backup is already here')
    } catch (problem) {
      setResult(problem as Error)
    }
    input.value = ''
  }

  return (
    <section className="backup">
      <h2>Your notes</h2>
      <p>
        Your tracker is kept only in this browser. Clearing the browser&rsquo;s data deletes it, and Safari does that by itself
        after 7 days without a visit. Download a backup to keep it safe, or to move it to another device.
      </p>
      <p>{last ? `Last backup: ${dateTime(last)}` : 'No backup yet'}</p>
      <div className="form-actions">
        <button type="button" className="primary" onClick={download} disabled={!count}>Download a backup</button>
        <label className="button file">
          Restore a backup
          <input type="file" accept="application/json,.json" onChange={restore} />
        </label>
      </div>
      <p role="status">{typeof result === 'string' ? result : ''}</p>
      {result instanceof Error ? <Problem error={result} /> : null}
    </section>
  )
}
