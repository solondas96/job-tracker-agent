import { type ReactNode, useEffect, useRef, useState } from 'react'

import { Icon } from './Icon'

/** A row that scrolls sideways and snaps, with arrows for a mouse. */
export function Shelf({ title, children }: { title: string; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null)
  const [ends, setEnds] = useState({ left: false, right: false })
  useEffect(() => {
    const list = row.current!
    const look = () => setEnds({ left: list.scrollLeft > 8, right: list.scrollLeft + list.clientWidth < list.scrollWidth - 8 })
    look()
    const size = new ResizeObserver(look)
    size.observe(list)
    list.addEventListener('scroll', look, { passive: true })
    return () => { size.disconnect(); list.removeEventListener('scroll', look) }
    // Other cards change how far the row scrolls without changing its size, so look again.
  }, [children])
  const page = (way: number) => row.current!.scrollBy({ left: way * row.current!.clientWidth * 0.8, behavior: 'smooth' })
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        <div className="arrows">
          <button type="button" className="round" aria-label={`Back in ${title}`} disabled={!ends.left} onClick={() => page(-1)}><Icon name="left" size={18} /></button>
          <button type="button" className="round" aria-label={`Forward in ${title}`} disabled={!ends.right} onClick={() => page(1)}><Icon name="right" size={18} /></button>
        </div>
      </div>
      <ul className="shelf-row" ref={row}>{children}</ul>
    </section>
  )
}
