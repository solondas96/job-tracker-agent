import { type ReactNode, useEffect, useRef, useState } from 'react'

import { LookSwitch } from './LookSwitch'

/** A large title that shrinks into a glass bar once it scrolls away. */
export function Screen({ title, eyebrow, children }: { title: string; eyebrow?: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), { rootMargin: '-52px 0px 0px' })
    watcher.observe(heading.current!)
    return () => watcher.disconnect()
  }, [])
  return (
    <div className="screen">
      <div className={away ? 'bar shown' : 'bar'} aria-hidden="true">{title}</div>
      <header className="title">
        <div>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1 ref={heading}>{title}</h1>
        </div>
        <LookSwitch />
      </header>
      {children}
    </div>
  )
}
