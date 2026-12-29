import { useState } from 'react'

import type { Preferences } from '../api/client'
import { useCountries, usePreferences, useSavePreferences } from '../api/hooks'
import { Problem } from '../components/Problem'

const ZONES = Intl.supportedValuesOf('timeZone')

export function Settings() {
  const preferences = usePreferences()
  return (
    <>
      <h1>Settings</h1>
      {preferences.isPending ? <p className="loading">Loading…</p> : null}
      {preferences.isError ? <Problem error={preferences.error} retry={preferences.refetch} /> : null}
      {preferences.data ? <SettingsForm saved={preferences.data} /> : null}
    </>
  )
}

function SettingsForm({ saved }: { saved: Preferences }) {
  const [value, setValue] = useState(saved)
  const { data: countries = [] } = useCountries()
  const save = useSavePreferences()
  const zones = ZONES.includes(value.timezone) ? ZONES : [value.timezone, ...ZONES]
  const edit = (change: Partial<Preferences>) => {
    save.reset()
    setValue({ ...value, ...change })
  }
  const options = countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)
  return (
    <form className="settings" onSubmit={(e) => { e.preventDefault(); save.mutate(value) }}>
      <label className="field">
        The country you work from
        <select value={value.home_country} onChange={(e) => edit({ home_country: e.target.value })}>{options}</select>
        <small>Jobs open to this country, or to anyone, come first. After you move, change it here.</small>
      </label>
      <label className="field">
        A country you plan to move to
        <select value={value.future_country ?? ''} onChange={(e) => edit({ future_country: e.target.value || null })}>
          <option value="">None</option>{options}
        </select>
        <small>Jobs you could keep after moving get an extra mark.</small>
      </label>
      <label className="field">
        Time zone
        <select value={value.timezone} onChange={(e) => edit({ timezone: e.target.value })}>
          {zones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
        </select>
        <small>Decides when “today” starts.</small>
      </label>
      <button type="submit" className="primary" disabled={save.isPending}>Save settings</button>
      <p role="status">{save.isSuccess ? 'Saved' : ''}</p>
      {save.isError ? <Problem error={save.error} /> : null}
    </form>
  )
}
