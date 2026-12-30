import { type ChangeEvent, type FormEvent, useState } from 'react'

import { Link } from 'react-router'

import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { Screen } from '../components/Screen'
import { Segmented } from '../components/Segmented'
import type { Preferences, SiteData } from '../data/jobs'
import { appearance, makeBackup, noteBackup, preferences, profile, restoreBackup, safe, useLastBackup, useTracker } from '../data/storage'
import { connect, disconnect, sync, useSync } from '../data/sync'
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
        <Safekeeping />
        <Backup />
      </div>
    </Screen>
  )
}

const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : ''
const NEW_KEY = 'https://github.com/settings/personal-access-tokens/new?name=Upstream+notes&description=Lets+Upstream+save+notes+in+one+private+repository&expires_in=366&contents=write'

/** Notes in the person's own private repository, the same on every device. */
function Safekeeping() {
  const to = safe.use()
  const { state, at, problem } = useSync()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError(null)
    try {
      await connect(String(form.get('repository')), String(form.get('key')))
    } catch (problem) {
      setError(problem as Error)
    }
    setBusy(false)
  }

  if (to) {
    return (
      <section className="backup" aria-label="Your notes on every device">
        <h2>Your notes</h2>
        <div className="group">
          <div className="row">
            <span className={`dot ${state === 'unsaved' ? 'failed' : state === 'saving' ? 'waiting' : 'ok'}`} />
            <div role="status">
              <p>{state === 'unsaved' ? 'Not saved yet' : state === 'saving' ? 'Saving' : 'Saved on GitHub'}</p>
              <p className="hint">{at ? `Last saved ${dateTime(at)}` : 'Tracker, skills and settings'}</p>
            </div>
            <a className="value" href={`https://github.com/${to.repository}`}>{to.repository}</a>
          </div>
        </div>
        {problem ? <Problem error={new Error(problem)} /> : null}
        <p>Your tracker, skills, countries and pay figures are the same in every browser connected to this private repository. GitHub keeps every earlier version.</p>
        <div className="form-actions">
          <button type="button" className="pill" disabled={state === 'saving'} onClick={() => void sync()}>Save now</button>
          <button type="button" className="pill quiet" onClick={disconnect}>Disconnect this browser</button>
        </div>
      </section>
    )
  }
  return (
    <section className="backup" aria-label="Your notes on every device">
      <h2>Your notes</h2>
      <p>
        Your tracker and your skills are kept only in this browser. Clearing the browser&rsquo;s data deletes them, and Safari does that by itself
        after 7 days without a visit. Connect a private GitHub repository to keep them safe and see them on every device.
      </p>
      <ol className="steps">
        <li>The first time, <a href="https://github.com/new?name=upstream-notes&visibility=private" target="_blank" rel="noreferrer">make a private repository</a> called upstream-notes.</li>
        <li><a href={NEW_KEY} target="_blank" rel="noreferrer">Make a key on GitHub</a>. Under Repository access, choose Only select repositories and pick your notes repository. Leave the rest and press Generate token.</li>
        <li>Paste the key here. Do this once in each browser. A password manager can keep it for you.</li>
      </ol>
      <form onSubmit={submit}>
        <div className="group">
          <label className="row">Repository<input name="repository" autoComplete="username" autoCapitalize="none" spellCheck={false} required defaultValue={owner ? `${owner}/upstream-notes` : ''} placeholder="name/upstream-notes" /></label>
          <label className="row">Key<input name="key" type="password" autoComplete="current-password" required placeholder="github_pat_" /></label>
        </div>
        <div className="form-actions"><button className="pill" disabled={busy}>{busy ? 'Connecting' : 'Connect'}</button></div>
      </form>
      {error ? <Problem error={error} /> : null}
      <p className="hint">The key is kept in this browser and sent only to GitHub. It can change only the repository you picked.</p>
    </section>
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
      <h2>Backup file</h2>
      <p>A file with your tracker and skills, to keep or to move to another device.</p>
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
