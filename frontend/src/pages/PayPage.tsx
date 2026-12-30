import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { Screen } from '../components/Screen'
import type { SiteData } from '../data/jobs'
import { type Comparison, comparePlaces, type PayPlan, planFor, PRICES, TAX_YEAR } from '../data/pay'
import { payPlan } from '../data/storage'

const rupees = (n: number) => (Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2)} crore` : `₹${(n / 1e5).toLocaleString('en', { maximumFractionDigits: 1 })} lakh`)
const dirhams = (n: number) => `AED ${(Math.round(n / 100) * 100).toLocaleString('en')}`
const RENTS = 'https://dev.to/datadaemon/what-dubai-tenants-actually-pay-95572-ejari-rent-contracts-registered-in-october-2026-by-area-2nkd'

/** What a salary leaves in India and in Dubai, after tax and rent, at the prices of each. */
export function PayPage({ data, jobId }: { data: SiteData; jobId: string | null }) {
  const saved = payPlan.use()
  const navigate = useNavigate()
  const job = data.jobs.find((j) => j.id === jobId)
  // Figures from a job are for looking at. They do not replace what was typed here before.
  const [borrowed, setBorrowed] = useState<PayPlan | null>(() => (job ? planFor(job, data.rates, saved) : null))
  const [error, setError] = useState<Error | null>(null)
  const plan = borrowed ?? saved
  const edit = (change: Partial<PayPlan>) => {
    const next = { ...plan, ...change }
    if (borrowed) return setBorrowed(next)
    try {
      payPlan.write(next)
      setError(null)
    } catch (problem) {
      setError(problem as Error)
    }
  }
  const result = comparePlaces(plan, data.rates)
  return (
    <Screen title="India or Dubai">
      <div className="settings pay-page">
        {job ? <button type="button" className="text back" onClick={() => navigate(-1)}><Icon name="left" size={18} />Back</button> : null}
        <p className="lead">
          {job && borrowed ? <>The pay of <Link to={`/jobs/${job.id}`}>{job.title}, {job.company}</Link>, in both places. It uses the top of the stated range.</>
            : 'What a salary leaves you after tax and rent, and what that buys in each place.'}
        </p>
        <h2>India</h2>
        <div className="group">
          <Amount name="Salary, in ₹ lakh a year" value={plan.india ? plan.india / 1e5 : null} step={.5} empty="0" onChange={(n) => edit({ india: Math.round((n ?? 0) * 1e5) })} />
          <Amount name="Rent, in ₹ a month" value={plan.rentIndia || null} step={1000} empty="None" onChange={(n) => edit({ rentIndia: n ?? 0 })} />
        </div>
        <h2>Dubai</h2>
        <div className="group">
          <Amount name="Salary, in AED a month" value={plan.dubai} step={500} empty="What I need" onChange={(n) => edit({ dubai: n })} />
          <Amount name="Rent, in AED a year" value={plan.rentDubai || null} step={500} empty="None" onChange={(n) => edit({ rentDubai: n ?? 0 })} />
        </div>
        {error ? <Problem error={error} /> : null}
        {result ? <Answer result={result} asked={plan.dubai !== null} /> : <p className="hint">Exchange rates are missing from today's list, so nothing can be compared.</p>}
        <h2>What this counts</h2>
        <ul className="notes">
          <li>Tax in India is the new regime for {TAX_YEAR}, for a resident whose only income is this salary. Provident fund and other deductions are left out.</li>
          <li>The UAE has <a href="https://taxsummaries.pwc.com/united-arab-emirates/individual/taxes-on-personal-income" target="_blank" rel="noreferrer">no income tax on salaries</a>.</li>
          <li>Prices are <a href="https://data.worldbank.org/indicator/PA.NUS.PRVT.PLI" target="_blank" rel="noreferrer">World Bank levels for {PRICES.year}</a>: India {Math.round(PRICES.india)} and the UAE {Math.round(PRICES.dubai)}, where the United States is 100. They are averages for each whole country and include some housing, so with rent entered too, Dubai can look a little dearer than it is.</li>
          <li>The rent starts at AED 57,500, the <a href={RENTS} target="_blank" rel="noreferrer">middle rent of flats of 45 to 75 square metres</a> in contracts registered in Dubai in October 2026.</li>
          <li>Exchange rates are updated every day. What you type stays in this browser.</li>
        </ul>
      </div>
    </Screen>
  )
}

function Amount({ name, value, step, empty, onChange }: { name: string; value: number | null; step: number; empty?: string; onChange: (value: number | null) => void }) {
  return (
    <label className="row">
      {name}
      <input type="number" inputMode="decimal" min={0} step={step} placeholder={empty} value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Math.min(1e9, Math.max(0, Number(e.target.value))))} />
    </label>
  )
}

function Answer({ result, asked }: { result: Comparison; asked: boolean }) {
  const { india, dubai, needed, more, leftInRupees, worthInIndia } = result
  const part = more === null ? 0 : Math.round(Math.abs(more) * 100)
  const need = `about ${dirhams(needed / 12)} a month`
  return (
    <>
      <div role="status">
        <p className="pay-answer">
          {india.left <= 0 ? 'In India, the rent is more than the take-home pay.'
            : dubai.left < 0 ? 'In Dubai, the rent is more than the salary.'
              : !asked ? `To live as well in Dubai, you need ${need}.`
                : part === 0 ? 'Both buy about the same.' : `The Dubai salary buys about ${part}% ${more! > 0 ? 'more' : 'less'}.`}
        </p>
        {asked && india.left > 0 ? <p className="hint">To live as well as in India, you would need {need}.</p> : null}
      </div>
      <h2>A year in each</h2>
      <div className="group">
        <table className="pay-table">
          <thead><tr><td /><th scope="col">India</th><th scope="col">Dubai</th></tr></thead>
          <tbody>
            <tr><th scope="row">Salary</th><td>{rupees(india.salary)}</td><td>{dirhams(dubai.salary)}</td></tr>
            <tr><th scope="row">Income tax</th><td>{india.tax ? rupees(india.tax) : 'None'}</td><td>None</td></tr>
            <tr><th scope="row">Rent</th><td>{india.rent ? rupees(india.rent) : 'None'}</td><td>{dubai.rent ? dirhams(dubai.rent) : 'None'}</td></tr>
            <tr className="total"><th scope="row">Left to spend</th><td>{rupees(india.left)}</td><td>{dirhams(dubai.left)}</td></tr>
            <tr><th scope="row">In rupees</th><td>{rupees(india.left)}</td><td>{rupees(leftInRupees)}</td></tr>
            <tr className="total"><th scope="row">At prices in India</th><td>{rupees(india.left)}</td><td>{rupees(worthInIndia)}</td></tr>
          </tbody>
        </table>
      </div>
    </>
  )
}
