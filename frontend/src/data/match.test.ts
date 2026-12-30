import { expect, test } from 'vitest'

import { findJobs, type Job, NO_FILTERS } from './jobs'
import { learnNext, matchOf, type Profile, SKILL_GROUPS, similarTo } from './match'
import SKILLS from './skills.json'

const me: Profile = { skills: ['Python', 'SQL', 'BigQuery', 'Airflow'], years: 8, roles: ['data_engineer'], levels: ['senior', 'lead'] }
const make = (fields: Partial<Job> = {}) => ({
  id: 'a', title: 'Data Engineer', company: 'Acme', location_text: '', role: 'data_engineer', level: 'senior', scope: 'worldwide', allowed_countries: [], excluded_countries: [],
  skills: ['Python', 'SQL', 'Snowflake', 'Airflow'], must_skills: ['Python', 'SQL', 'Snowflake', 'Airflow'], nice_skills: [], years: null,
  first_seen_at: '2026-12-30T00:00:00Z', posted_at: null, score: 0, postings: [], ...fields,
}) as unknown as Job
const score = (fields: Partial<Job>, who = me) => matchOf(make(fields), who)!.score

test('points add up as promised, and what is left out is not counted', () => {
  // 3 of 4 skills and the role and level: (37.5 + 20) of 70.
  expect(score({})).toBe(82)
  // Every part: 37.5 + 16 + 10 + 5 of 100.
  const full = matchOf(make({ years: 10, level: 'staff', nice_skills: ['BigQuery', 'Kafka'] }), me)!
  expect(full.score).toBe(69)
  expect(full.earned).toEqual({ skills: 37.5, years: 16, wish: 10, nice: 5 })
  expect(full.missing).toEqual(['Snowflake'])
  expect(full.niceMissing).toEqual(['Kafka'])
  expect(score({ must_skills: ['Python', 'SQL', 'Airflow'], years: 5 })).toBe(100)
  expect(matchOf(make({ level: 'unstated' }), me)!.earned.wish).toBe(20)
  expect(matchOf(make({ years: 5 }), { ...me, years: null })!.earned.years).toBeNull()
})

test('a posting that names too little gets no score, and no skills means no match', () => {
  expect(score({ skills: ['Python', 'SQL'], must_skills: ['Python', 'SQL'] })).toBeNull()
  expect(matchOf(make(), { ...me, skills: [] })).toBeNull()
})

test('a short or missing list of must-haves is filled up with the other tools named', () => {
  expect(matchOf(make({ must_skills: ['Python'], nice_skills: ['Airflow'] }), me)!.asked).toEqual(['Python', 'SQL', 'Snowflake'])
  const old = make()
  delete (old as Partial<Job>).must_skills
  delete (old as Partial<Job>).nice_skills
  expect(matchOf(old, me)!.score).toBe(82)
})

test('best first follows the match, with unclear jobs in the middle', () => {
  const jobs = [
    make({ id: 'poor', must_skills: ['Java', 'Scala', 'Kafka'], role: 'ai_data', score: 90 }), make({ id: 'thin', skills: [], must_skills: [], score: 95 }), make({ id: 'good', score: 10 }),
  ]
  const order = (profile?: Profile) => findJobs(jobs, { home: 'IN', future: '' }, NO_FILTERS, undefined, profile).map((j) => j.id)
  expect(order(me)).toEqual(['good', 'thin', 'poor'])
  expect(order({ ...me, skills: [] })).toEqual(['thin', 'poor', 'good'])
  expect(order()).toEqual(['thin', 'poor', 'good'])
})

test('the next skill to learn is the one that lifts the most jobs to a strong match', () => {
  const far = make({ must_skills: ['Java', 'Scala', 'Kafka', 'Flink', 'Hive'], role: 'ai_data' })
  const near = (id: string, lacks: string) => make({ id, must_skills: ['Python', 'SQL', lacks, 'Java'] })
  expect(learnNext([far, near('1', 'Snowflake'), near('2', 'Snowflake'), near('3', 'Kafka')], me)).toEqual([['Java', 3], ['Snowflake', 2], ['Kafka', 1]])
  expect(learnNext([far], { ...me, skills: [] })).toEqual([])
})

test('similar tools are named only when known', () => {
  expect(similarTo('Snowflake', me)).toEqual(['BigQuery'])
  expect(similarTo('Kafka', me)).toEqual([])
})

test('every skill the daily check looks for can be picked, once', () => {
  expect(SKILL_GROUPS.flatMap(([, skills]) => skills).sort()).toEqual(Object.keys(SKILLS).sort())
})
