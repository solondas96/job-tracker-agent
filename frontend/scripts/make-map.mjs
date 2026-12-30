// Makes src/data/world.json, the country outlines on the Insights map, from the public domain Natural Earth data.
//   npm i --no-save world-atlas@2 topojson-client@3 d3-geo@3 i18n-iso-countries@7 && node scripts/make-map.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import { geoEqualEarth, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'

const require = createRequire(import.meta.url)
const codes = require('i18n-iso-countries')
const read = (scale) => {
  const atlas = JSON.parse(readFileSync(require.resolve(`world-atlas/countries-${scale}.json`)))
  return feature(atlas, atlas.objects.countries).features.filter((f) => f.id !== '010') // without Antarctica
}
const [WIDTH, HEIGHT] = [960, 440]
const coarse = read('110m')
const project = geoEqualEarth().fitSize([WIDTH, HEIGHT], { type: 'FeatureCollection', features: coarse })
const draw = geoPath(project).digits(1)
const countries = {}
for (const f of coarse) countries[codes.numericToAlpha2(f.id) ?? f.properties.name] = { shape: draw(f), at: middle(f) }
// Places too small to have a shape get a dot.
for (const f of read('50m')) {
  const code = f.id && codes.numericToAlpha2(f.id)
  if (code && !countries[code]) countries[code] = { at: middle(f) }
}
// The middle of the largest part, so that France is not placed near its overseas regions.
function middle(f) {
  const parts = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]
  const shapes = parts.map((coordinates) => ({ type: 'Polygon', coordinates }))
  return draw.centroid(shapes.sort((a, b) => draw.area(b) - draw.area(a))[0]).map((n) => Math.round(n * 10) / 10)
}
writeFileSync(new URL('../src/data/world.json', import.meta.url), JSON.stringify({ width: WIDTH, height: HEIGHT, countries }))
