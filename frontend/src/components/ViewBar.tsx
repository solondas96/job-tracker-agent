import type { Employment, View, Workplace } from '../data/jobs'
import { view as stored } from '../data/storage'
import { EMPLOYMENTS, WORKPLACES } from '../format'
import { Segmented } from './Segmented'

const PLACES = (['remote', 'hybrid', 'onsite'] as const).map((value) => ({ value, name: WORKPLACES[value] }))

type Props = {
  /** How many more jobs would match, but do not state what was asked for. */
  silent: (change: Partial<View>) => number
}

/** The choices that matter most, kept from one visit to the next. */
export function ViewBar({ silent }: Props) {
  const view = stored.use()
  const set = (change: Partial<View>) => stored.write({ ...view, ...change })
  const noPlace = PLACES.some((p) => p.value === view.workplace) ? silent({ workplace: 'unstated' }) : 0
  const noKind = view.employment !== 'all' && view.employment !== 'unstated' ? silent({ employment: 'unstated' }) : 0
  return (
    <div className="view-bar">
      <Segmented<Workplace | 'all'> label="Workplace" value={view.workplace} onChange={(workplace) => set({ workplace })}
        options={[{ value: 'all', name: 'All' }, ...PLACES]} />
      <select aria-label="Job type" className={view.employment === 'all' ? '' : 'on'} value={view.employment}
        onChange={(e) => set({ employment: e.target.value as Employment | 'all' })}>
        <option value="all">Any job type</option>
        {Object.entries(EMPLOYMENTS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <select aria-label="Level" value={view.level} onChange={(e) => set({ level: e.target.value as View['level'] })}>
        <option value="senior">Senior and up</option>
        <option value="all">Every level</option>
      </select>
      {view.workplace === 'unstated' ? <p className="hint">Showing jobs that do not say where the work is done.</p> : null}
      {noPlace ? (
        <p className="hint">{more(noPlace)} not say where the work is done. <button type="button" className="text" onClick={() => set({ workplace: 'unstated' })}>Show them</button></p>
      ) : null}
      {noKind ? (
        <p className="hint">{more(noKind)} not state a job type. <button type="button" className="text" onClick={() => set({ employment: 'unstated' })}>Show them</button></p>
      ) : null}
    </div>
  )
}

const more = (n: number) => (n === 1 ? '1 more job does' : `${n.toLocaleString()} more jobs do`)
