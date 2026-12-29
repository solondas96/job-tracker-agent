import type { CSSProperties } from 'react'

/** Deep pairs, so white text stays readable on every one of them. */
const COLORS = [
  ['#8e3df5', '#5a17c4'], ['#d42a74', '#8c1259'], ['#c8461a', '#8a2410'], ['#1f6fd6', '#123f9c'], ['#0c7d74', '#07504f'],
  ['#5b50dd', '#332a9f'], ['#a83bbd', '#651f83'], ['#2c7d3c', '#164c2a'], ['#a7620b', '#6a3907'], ['#c22f45', '#7d1430'],
]

export function colorsOf(name: string): CSSProperties {
  let hash = 0
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  const [from, to] = COLORS[((hash ^ (hash >>> 9)) >>> 0) % COLORS.length]
  return { '--from': from, '--to': to } as CSSProperties
}

