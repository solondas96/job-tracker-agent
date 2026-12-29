import { colorsOf } from '../colors'

/** Stands in for a logo. Loading real ones would tell other sites which jobs are being read. */
export function Artwork({ company }: { company: string }) {
  const words = company.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return <span className="artwork" style={colorsOf(company)} aria-hidden="true">{letters}</span>
}
