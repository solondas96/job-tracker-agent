import { createContext, type CSSProperties, type ReactNode, useContext, useEffect, useRef, useState } from 'react'

import { type Mix, ticks, WORKPLACE_ORDER } from '../data/insights'
import type { SiteData, Workplace } from '../data/jobs'
import world from '../data/world.json'
import { plainDate, WORKPLACES } from '../format'
import { Segmented } from './Segmented'

const css = (values: Record<string, string | number>) => values as CSSProperties
const n = (value: number) => value.toLocaleString()
const share = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0)

/* One tooltip for the whole screen. It repeats what the table shows, so nothing depends on hovering. */
type Tip = { x: number; y: number; title: string; lines: string[] } | null
const ShowTip = createContext<(tip: Tip) => void>(() => {})

export function TipArea({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip>(null)
  useEffect(() => {
    if (!tip) return
    const hide = () => setTip(null)
    window.addEventListener('scroll', hide, { passive: true, once: true })
    return () => window.removeEventListener('scroll', hide)
  }, [tip])
  return (
    <ShowTip.Provider value={setTip}>
      {children}
      {tip ? (
        <div className="tip" aria-hidden="true" style={{ left: Math.min(Math.max(tip.x, 110), window.innerWidth - 110), top: tip.y }}>
          <strong>{tip.title}</strong>{tip.lines.map((line) => <span key={line}>{line}</span>)}
        </div>
      ) : null}
    </ShowTip.Provider>
  )
}

function useTip() {
  const show = useContext(ShowTip)
  return (title: string, lines: string[]) => ({
    onPointerMove: (e: React.PointerEvent) => show({ x: e.clientX, y: e.clientY, title, lines }),
    onPointerLeave: () => show(null),
    onFocus: (e: React.FocusEvent) => {
      if (!e.target.matches(':focus-visible')) return
      const box = e.target.getBoundingClientRect()
      show({ x: box.left + box.width / 2, y: box.top, title, lines })
    },
    onBlur: () => show(null),
  })
}

export type Table = { head: string[]; rows: (string | number)[][] }
type CardProps = { title: string; note?: ReactNode; table?: Table; control?: ReactNode; wide?: boolean; children: ReactNode }

/** One chart with its title. The same numbers can always be read as a table. */
export function Card({ title, note, table, control, wide, children }: CardProps) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={wide ? 'chart wide' : 'chart'} aria-label={title}>
      <header>
        <h2>{title}</h2>
        {table ? <button type="button" className="text" aria-pressed={asTable} aria-label={`${title} as a table`} onClick={() => setAsTable(!asTable)}>{asTable ? 'Chart' : 'Table'}</button> : null}
      </header>
      {control}
      {asTable && table ? (
        <div className="table-box" tabIndex={0} role="group" aria-label={`${title}, table`}>
          <table>
            <thead><tr>{table.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{table.rows.map(([name, ...cells]) => (
              <tr key={name}><th scope="row">{name}</th>{cells.map((c, i) => <td key={i}>{typeof c === 'number' ? n(c) : c}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : children}
      {note ? <p className="hint">{note}</p> : null}
    </section>
  )
}

export type Bar = { key: string; name: string; value: number; text?: string; hint?: string }

/** Bars that can be pressed to look only at those jobs. */
export function Bars({ rows, chosen = [], onPick }: { rows: Bar[]; chosen?: string[]; onPick: (key: string) => void }) {
  const tip = useTip()
  const most = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <Nothing />
  return (
    <ul className={chosen.length ? 'bars picked' : 'bars'}>
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" aria-pressed={chosen.includes(r.key)} onClick={() => onPick(r.key)} {...tip(r.name, [r.hint ?? `${n(r.value)} jobs`])}>
            <span className="name">{r.name}</span>
            <span className="track"><span className="bar-fill" style={css({ '--w': r.value / most })} /></span>
            <span className="amount">{r.text ?? n(r.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export type MixRow = { key: string; name: string; mix: Mix }
const sum = (mix: Mix) => WORKPLACE_ORDER.reduce((all, w) => all + mix[w], 0)

/** Shares of remote, hybrid and on-site: the whole on top, then one row for each level or country. */
export function Workplaces({ whole, rows, chosen, onPick, onRow }: {
  whole: Mix; rows: MixRow[]; chosen: string; onPick: (w: Workplace) => void; onRow: (key: string) => void
}) {
  const tip = useTip()
  const all = sum(whole)
  if (!all) return <Nothing />
  const parts = (mix: Mix) => WORKPLACE_ORDER.filter((w) => mix[w] > 0)
  const say = (mix: Mix, w: Workplace) => `${n(mix[w])} jobs, ${share(mix[w], sum(mix))}%`
  return (
    <div className={chosen ? 'mix picked' : 'mix'}>
      <div className="mix-bar tall">
        {parts(whole).map((w) => (
          <button key={w} type="button" className={`part ${w}`} style={{ flexGrow: whole[w] }} aria-pressed={chosen === w}
            aria-label={`${WORKPLACES[w]}: ${say(whole, w)}`} onClick={() => onPick(w)} {...tip(WORKPLACES[w], [say(whole, w)])}>
            {share(whole[w], all) >= 9 ? `${share(whole[w], all)}%` : ''}
          </button>
        ))}
      </div>
      <ul className="legend">
        {WORKPLACE_ORDER.map((w) => <li key={w}><i className={`part ${w}`} />{WORKPLACES[w]}</li>)}
      </ul>
      <ul className="mix-rows">
        {rows.filter((r) => sum(r.mix)).map((r) => (
          <li key={r.key}>
            <button type="button" className="name" onClick={() => onRow(r.key)}
              aria-label={`${r.name}: ${parts(r.mix).map((w) => `${WORKPLACES[w]} ${share(r.mix[w], sum(r.mix))}%`).join(', ')}`}>{r.name}</button>
            <div className="mix-bar">
              {parts(r.mix).map((w) => (
                <span key={w} className={`part ${w}`} data-on={chosen === w} style={{ flexGrow: r.mix[w] }} onClick={() => onPick(w)}
                  {...tip(`${r.name}, ${WORKPLACES[w].toLowerCase()}`, [say(r.mix, w)])} />
              ))}
            </div>
            <span className="amount">{n(sum(r.mix))}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Shape = { shape?: string; at: number[] }
const COUNTRIES = Object.entries(world.countries as Record<string, Shape>)
const STEPS = 5

export function WorldMap({ counts, chosen, marked, nameOf, onPick }: {
  counts: Map<string, number>; chosen: string; marked: string[]; nameOf: (code: string) => string; onPick: (code: string) => void
}) {
  const tip = useTip()
  const most = Math.max(1, ...COUNTRIES.map(([code]) => counts.get(code) ?? 0))
  // Each step holds several times more jobs than the one before, or one large country would leave the rest pale.
  const base = Math.max(1.2, most ** (1 / STEPS))
  const stepOf = (count: number) => (count ? Math.min(STEPS, Math.floor(Math.log(count) / Math.log(base)) + 1) : 0)
  const from = (step: number) => Math.ceil(base ** (step - 1) - 1e-9)
  const steps = Array.from({ length: STEPS }, (_, i) => i + 1).filter((s) => from(s) <= most && (s === STEPS || from(s) < from(s + 1)))
  return (
    <div className="map">
      <svg viewBox={`0 0 ${world.width} ${world.height}`} role="img" aria-label="World map of open jobs. The list beside it has the same numbers.">
        {COUNTRIES.map(([code, { shape, at }]) => {
          const count = counts.get(code) ?? 0
          if (!shape && !count) return null
          const props = {
            className: `land s${stepOf(count)}${chosen === code ? ' on' : ''}`,
            ...(count ? { onClick: () => onPick(code), ...tip(nameOf(code), [`${n(count)} ${count === 1 ? 'job' : 'jobs'}`]) } : {}),
          }
          return shape ? <path key={code} d={shape} {...props} /> : <circle key={code} cx={at[0]} cy={at[1]} r="5" {...props} />
        })}
        {marked.map((code) => {
          const place = (world.countries as Record<string, Shape>)[code]
          return place ? <circle key={code} className="marker" cx={place.at[0]} cy={place.at[1]} r="9" /> : null
        })}
      </svg>
      <ul className="legend">
        {steps.map((s, i) => {
          const last = i === steps.length - 1 ? most : from(steps[i + 1]) - 1
          return <li key={s}><i className={`land-key s${s}`} />{last > from(s) ? `${n(from(s))} to ${n(last)}` : n(from(s))}</li>
        })}
        {marked.length ? <li><i className="marker-key" />{marked.map((code) => `${nameOf(code)} ${n(counts.get(code) ?? 0)}`).join(', ')}</li> : null}
      </ul>
    </div>
  )
}

export type Range = { key: string; name: string; low: number; middle: number; high: number; count: number }
const money = (value: number) => `$${Math.round(value / 1000)}k`

/** The middle half of the salaries as a bar, with a mark at the one in the middle. */
export function Ranges({ rows, chosen, onPick }: { rows: Range[]; chosen: string; onPick: (key: string) => void }) {
  const tip = useTip()
  if (!rows.length) return <Nothing>Too few of these jobs state their pay.</Nothing>
  const marks = ticks(Math.min(...rows.map((r) => r.low)), Math.max(...rows.map((r) => r.high)), 4)
  const [low, high] = [marks[0], marks[marks.length - 1]]
  const at = (value: number) => ((value - low) / (high - low || 1)) * 100
  return (
    <div className="ranges">
      <ul className={chosen ? 'bars picked' : 'bars'}>
        {rows.map((r) => (
          <li key={r.key}>
            <button type="button" aria-pressed={chosen === r.key} onClick={() => onPick(r.key)}
              {...tip(r.name, [`Half earn ${money(r.low)} to ${money(r.high)}`, `Middle ${money(r.middle)}`, `${n(r.count)} jobs state pay`])}>
              <span className="name">{r.name}</span>
              <span className="lane">
                {marks.map((m) => <i key={m} className="grid-line" style={{ left: `${at(m)}%` }} />)}
                <span className="range" style={{ left: `${at(r.low)}%`, width: `${at(r.high) - at(r.low)}%` }} />
                <span className="middle" style={{ left: `${at(r.middle)}%` }} />
              </span>
              <span className="amount">{money(r.middle)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="axis" aria-hidden="true"><span /><span className="lane">{marks.map((m) => <span key={m} style={{ left: `${at(m)}%` }}>{money(m)}</span>)}</span><span /></div>
    </div>
  )
}

const HEIGHT = 210
const PAD = { top: 14, right: 16, bottom: 26, left: 46 }

/** Jobs over time. The arrow keys move along the days. */
export function Trend({ history }: { history: SiteData['history'] }) {
  const [what, setWhat] = useState<'open' | 'new'>('open')
  const [at, setAt] = useState<number | null>(null)
  const [width, setWidth] = useState(600)
  const box = useRef<HTMLDivElement>(null)
  const enough = history.length > 1
  useEffect(() => {
    if (!box.current) return
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)))
    watcher.observe(box.current)
    return () => watcher.disconnect()
  }, [enough])
  if (!enough) return <Nothing>The history starts {history.length ? `on ${plainDate(history[0].date)}` : 'with the next check'}. A line appears here once there are two days to compare.</Nothing>

  // The first day has no earlier day to be new against.
  const days = what === 'open' ? history : history.slice(1)
  const values = days.map((d) => d[what])
  const marks = ticks(what === 'open' ? Math.min(...values) * 0.98 : 0, Math.max(1, ...values), 3)
  const [low, high] = [marks[0], marks[marks.length - 1]]
  const inner = width - PAD.left - PAD.right
  const slot = inner / days.length
  const x = (i: number) => (what === 'new' ? PAD.left + slot * (i + 0.5) : PAD.left + (inner * i) / Math.max(1, days.length - 1))
  const y = (v: number) => PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - (v - low) / (high - low || 1))
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const i = at === null ? null : Math.min(at, days.length - 1)
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const where = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left
    setAt(Math.min(days.length - 1, Math.max(0, what === 'new' ? Math.floor(where / slot) : Math.round((where / inner) * (days.length - 1)))))
  }
  const step = (e: React.KeyboardEvent) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!way) return
    e.preventDefault()
    setAt(Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + way)))
  }
  const shown = i ?? days.length - 1
  return (
    <>
      <Segmented label="What to count" value={what} onChange={setWhat} options={[{ value: 'open', name: 'Open jobs' }, { value: 'new', name: 'New each day' }]} />
      <div className="trend" ref={box}>
        <p className="readout" role="status"><strong>{n(values[shown])}</strong> {what === 'open' ? 'open' : 'new'} on {plainDate(days[shown].date)}</p>
        <svg width={width} height={HEIGHT} tabIndex={0} role="img" aria-label={`${what === 'open' ? 'Open jobs' : 'New jobs each day'}, ${plainDate(days[0].date)} to ${plainDate(days[days.length - 1].date)}. Use the left and right arrow keys to read each day.`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={step} onBlur={() => setAt(null)}>
          {marks.map((m) => <g key={m}><line className="grid-line" x1={PAD.left} x2={width - PAD.right} y1={y(m)} y2={y(m)} /><text x={PAD.left - 8} y={y(m) + 4} textAnchor="end">{n(m)}</text></g>)}
          <text x={PAD.left} y={HEIGHT - 6}>{plainDate(days[0].date)}</text>
          {days.length > 1 ? <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end">{plainDate(days[days.length - 1].date)}</text> : null}
          {what === 'open' ? (
            <>
              <path className="line" d={line} />
              {i !== null ? <line className="cross" x1={x(i)} x2={x(i)} y1={PAD.top} y2={HEIGHT - PAD.bottom} /> : null}
              <circle className="end" cx={x(shown)} cy={y(values[shown])} r="5" />
            </>
          ) : values.map((v, k) => {
            const w = Math.min(24, Math.max(1, slot - 2))
            const top = Math.min(y(v), y(0))
            const r = Math.min(4, w / 2, y(0) - top)
            return <path key={days[k].date} className={i !== null && i !== k ? 'column dim' : 'column'} d={`M${x(k) - w / 2},${y(0)}V${top + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y(0)}Z`} />
          })}
        </svg>
      </div>
    </>
  )
}

function Nothing({ children = 'No jobs match what you picked.' }: { children?: ReactNode }) {
  return <p className="nothing">{children}</p>
}
