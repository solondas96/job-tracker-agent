import { expect, test } from 'vitest'

import { dailyChecks } from './checks'

const run = (start: string, end: string, status: 'ok' | 'failed' = 'ok') =>
  ({ started_at: start, finished_at: end, status, new_jobs: 0, closed_jobs: 0 })
const at = (time: string) => Date.parse(time)

test('each morning is on time, late, missed or still to come', () => {
  const runs = [
    run('2027-01-05T01:40:00Z', '2027-01-05T01:52:00Z'),
    run('2027-01-04T17:15:00Z', '2027-01-04T17:25:00Z'),
    run('2027-01-04T08:37:00Z', '2027-01-04T08:40:00Z'),
    run('2027-01-02T01:41:00Z', '2027-01-02T01:50:00Z'),
    run('2027-01-01T01:41:00Z', '2027-01-01T01:50:00Z'),
  ]
  expect(dailyChecks(runs, at('2027-01-06T01:30:00Z')).map((d) => [d.date, d.state])).toEqual([
    ['2027-01-06', 'waiting'], ['2027-01-05', 'on_time'], ['2027-01-04', 'late'], ['2027-01-03', 'missed'], ['2027-01-02', 'on_time'],
  ])
  expect(dailyChecks(runs, at('2027-01-06T02:31:00Z'))[0].state).toBe('missed')
  expect(dailyChecks(runs, at('2027-01-06T02:31:00Z'))[2].ready).toBe('2027-01-04T08:40:00.000Z')
})

test('a check at night belongs to the morning before, and a failed one does not count', () => {
  const runs = [run('2027-01-03T00:30:00Z', '2027-01-03T00:45:00Z'), run('2027-01-02T01:40:00Z', '2027-01-02T01:50:00Z', 'failed'), run('2027-01-01T01:40:00Z', '2027-01-01T01:50:00Z')]
  expect(dailyChecks(runs, at('2027-01-03T00:50:00Z')).map((d) => [d.date, d.state])).toEqual([['2027-01-02', 'late']])
})

test('nothing is judged on the first day, and two weeks are enough', () => {
  expect(dailyChecks([run('2027-01-01T05:00:00Z', '2027-01-01T05:10:00Z')], at('2027-01-01T06:00:00Z'))).toEqual([])
  expect(dailyChecks([], at('2027-01-01T06:00:00Z'))).toEqual([])
  expect(dailyChecks([run('2026-11-01T05:00:00Z', '2026-11-01T05:10:00Z')], at('2027-01-01T06:00:00Z'))).toHaveLength(14)
})
