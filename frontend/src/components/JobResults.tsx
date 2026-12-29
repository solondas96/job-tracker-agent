import { type ReactNode, useEffect, useRef, useState } from 'react'

import type { Job } from '../data/jobs'
import { JobRow } from './JobRow'

const STEP = 24

/** More rows appear as the end comes near. The button does the same for a keyboard. */
export function JobResults({ jobs, empty }: { jobs: Job[]; empty: ReactNode }) {
  const [shown, setShown] = useState(STEP)
  const end = useRef<HTMLButtonElement>(null)
  const more = shown < jobs.length
  useEffect(() => {
    if (!more) return
    const watcher = new IntersectionObserver(([e]) => { if (e.isIntersecting) setShown((n) => n + STEP) }, { rootMargin: '600px' })
    watcher.observe(end.current!)
    return () => watcher.disconnect()
  }, [more, shown])
  if (!jobs.length) return <div className="empty">{empty}</div>
  const ids = jobs.map((job) => job.id)
  return (
    <>
      <ul className="jobs">{jobs.slice(0, shown).map((job) => <JobRow key={job.id} job={job} ids={ids} />)}</ul>
      {more ? <button type="button" ref={end} className="more" onClick={() => setShown((n) => n + STEP)}>Show more</button> : null}
    </>
  )
}
