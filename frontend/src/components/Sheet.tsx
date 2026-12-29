import { type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

type Props = { label: string; onClose: () => void; side?: boolean; children: (close: () => void) => ReactNode }

const wide = () => window.matchMedia('(min-width: 1100px)').matches
const LEAVE = 260

/** A sheet that rises from the bottom and can be pulled down. With `side`, wide screens show it as a side panel. */
export function Sheet({ label, onClose, side = false, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const start = useRef<{ y: number; at: number } | null>(null)
  const [leaving, setLeaving] = useState(false)
  const close = useCallback(() => setLeaving(true), [])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onClose, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LEAVE)
    return () => clearTimeout(timer)
    // Only leaving starts the clock. A new onClose must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving])

  useEffect(() => {
    const element = dialog.current!
    const media = window.matchMedia('(min-width: 1100px)')
    const before = document.activeElement as HTMLElement | null
    const open = () => {
      element.close()
      if (side && wide()) element.show()
      else element.showModal()
    }
    open()
    media.addEventListener('change', open)
    return () => {
      media.removeEventListener('change', open)
      element.close()
      before?.focus({ preventScroll: true })
    }
  }, [side])

  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && side && wide()) close() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close, side])

  const pull = (e: PointerEvent<HTMLElement>) => {
    if (wide() && side) return
    start.current = { y: e.clientY, at: e.timeStamp }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const drag = (e: PointerEvent) => {
    if (start.current) dialog.current!.style.translate = `0 ${Math.max(0, e.clientY - start.current.y)}px`
  }
  const release = (e: PointerEvent) => {
    if (!start.current) return
    const distance = e.clientY - start.current.y
    const fast = distance / Math.max(1, e.timeStamp - start.current.at) > 0.6
    start.current = null
    if (distance > 140 || (fast && distance > 30)) close()
    else dialog.current!.style.translate = ''
  }

  return (
    <dialog ref={dialog} aria-label={label} className={`sheet${side ? ' side' : ''}${leaving ? ' leaving' : ''}`}
      onCancel={(e) => { e.preventDefault(); close() }}
      onClick={(e) => { if (e.target === dialog.current && !(side && wide())) close() }}>
      <div className="sheet-body">
        <div className="grabber" onPointerDown={pull} onPointerMove={drag} onPointerUp={release} onPointerCancel={release}><span /></div>
        {children(close)}
      </div>
    </dialog>
  )
}
