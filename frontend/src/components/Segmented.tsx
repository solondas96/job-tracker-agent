import type { CSSProperties, ReactNode } from 'react'

type Props<T extends string> = {
  label: string
  options: { value: T; name: ReactNode }[]
  value: T
  onChange: (value: T) => void
}

/** Apple's segmented control: one choice, with a thumb that slides to it. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  const index = options.findIndex((o) => o.value === value)
  return (
    <div className="segmented" role="group" aria-label={label} style={{ '--n': options.length, '--i': index } as CSSProperties}>
      <span className="thumb" />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.name}</button>
      ))}
    </div>
  )
}
