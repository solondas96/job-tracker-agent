import { factsOf, otherSkills } from './facts'
import type { Job } from './jobs'

/** What someone can do and wants. It is all that is kept from a CV, and it stays in this browser. */
export type Profile = { skills: string[]; years: number | null; roles: string[]; levels: string[] }

/** Points a job can earn. What a posting leaves out is not counted, and the rest is scaled to 100. */
export const WORTH = { skills: 50, years: 20, wish: 20, nice: 10 } as const
export type PartName = keyof typeof WORTH
/** Fewer tools than this say too little to judge a job by. */
const ENOUGH_SKILLS = 3
/** From here on a job counts as a strong match. */
export const STRONG = 70

export type Match = {
  /** Out of 100, or null when the posting names too few tools. */
  score: number | null
  /** Points earned for each part, or null when that part is not counted. */
  earned: Record<PartName, number | null>
  asked: string[]
  missing: string[]
  nice: string[]
  niceMissing: string[]
}

const share = (part: number, whole: number, worth: number) => (whole ? (worth * part) / whole : null)

function work(job: Job, profile: Profile): Match {
  const { must_skills: must, nice_skills: nice, years } = factsOf(job)
  // A short list of must-haves says little, so then every tool that is named counts, apart from the optional ones.
  const asked = must.length >= ENOUGH_SKILLS ? must : [...must, ...otherSkills(job)]
  const lacks = (skills: string[]) => skills.filter((s) => !profile.skills.includes(s))
  const missing = lacks(asked)
  const niceMissing = lacks(nice)
  const wishes = [
    ...(profile.roles.length ? [profile.roles.includes(job.role)] : []),
    ...(profile.levels.length && job.level !== 'unstated' ? [profile.levels.includes(job.level)] : []),
  ]
  const earned = {
    skills: share(asked.length - missing.length, asked.length, WORTH.skills),
    years: years && profile.years !== null ? share(Math.min(profile.years, years), years, WORTH.years) : null,
    wish: share(wishes.filter(Boolean).length, wishes.length, WORTH.wish),
    nice: share(nice.length - niceMissing.length, nice.length, WORTH.nice),
  }
  const counted = (Object.keys(WORTH) as PartName[]).filter((part) => earned[part] !== null)
  const sum = (points: (part: PartName) => number) => counted.reduce((all, part) => all + points(part), 0)
  const enough = job.skills.length >= ENOUGH_SKILLS && asked.length > 0
  return {
    score: enough ? Math.round((100 * sum((part) => earned[part]!)) / sum((part) => WORTH[part])) : null,
    earned, asked, missing, nice, niceMissing,
  }
}

const known = new WeakMap<Profile, WeakMap<Job, Match>>()
/** Null until there are skills to compare with. Kept, because every list asks for the same thousands of jobs. */
export function matchOf(job: Job, profile: Profile): Match | null {
  if (!profile.skills.length) return null
  let mine = known.get(profile)
  if (!mine) known.set(profile, (mine = new WeakMap()))
  let match = mine.get(job)
  if (!match) mine.set(job, (match = work(job, profile)))
  return match
}

/** For sorting. A job that says too little goes in the middle, neither recommended nor buried. */
export const rankOf = (job: Job, profile: Profile) => matchOf(job, profile)?.score ?? 50

/** Tools that do the same work, so knowing one makes another quick to learn. */
const SIMILAR = [
  ['Snowflake', 'BigQuery', 'Redshift', 'Synapse', 'Databricks', 'Microsoft Fabric'],
  ['Trino', 'Athena', 'Hive'],
  ['Airflow', 'Dagster', 'Prefect'],
  ['Fivetran', 'Informatica', 'AWS Glue', 'Azure Data Factory'],
  ['Kafka', 'Kinesis', 'Pub/Sub'],
  ['Spark', 'Flink', 'Dataflow'],
  ['Iceberg', 'Delta Lake'],
  ['AWS', 'Azure', 'Google Cloud'],
  ['PostgreSQL', 'MySQL', 'SQL Server', 'Oracle'],
  ['MongoDB', 'NoSQL'],
  ['Power BI', 'Looker', 'Tableau'],
  ['Java', 'Scala'],
]
export const similarTo = (skill: string, profile: Profile) =>
  (SIMILAR.find((group) => group.includes(skill)) ?? []).filter((s) => s !== skill && profile.skills.includes(s))

/** Missing skills, by how many jobs would become a strong match with that one more. */
export function learnNext(jobs: Job[], profile: Profile): [string, number][] {
  const gains = new Map<string, number>()
  for (const job of jobs) {
    const match = matchOf(job, profile)
    if (!match || match.score === null || match.score >= STRONG) continue
    for (const skill of [...match.missing, ...match.niceMissing]) {
      const then = work(job, { ...profile, skills: [...profile.skills, skill] })
      if (then.score! >= STRONG) gains.set(skill, (gains.get(skill) ?? 0) + 1)
    }
  }
  return [...gains].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** Every skill the daily check looks for, as laid out in the list to pick from. */
export const SKILL_GROUPS: [string, string[]][] = [
  ['Languages', ['Python', 'SQL', 'Scala', 'Java']],
  ['Warehouses and lakes', ['Snowflake', 'Databricks', 'BigQuery', 'Redshift', 'Synapse', 'Microsoft Fabric', 'Athena', 'Trino', 'Hive', 'ClickHouse', 'Iceberg', 'Delta Lake', 'Hadoop']],
  ['Pipelines', ['Spark', 'dbt', 'Airflow', 'Dagster', 'Prefect', 'Fivetran', 'Informatica', 'AWS Glue', 'Azure Data Factory', 'Dataflow', 'EMR', 'ETL']],
  ['Streaming', ['Kafka', 'Flink', 'Kinesis', 'Pub/Sub', 'Streaming']],
  ['Cloud and tools', ['AWS', 'Azure', 'Google Cloud', 'Terraform', 'Kubernetes', 'Docker', 'CI/CD', 'Git', 'Linux']],
  ['Databases', ['PostgreSQL', 'MySQL', 'SQL Server', 'Oracle', 'MongoDB', 'NoSQL']],
  ['Reports', ['Power BI', 'Looker', 'Tableau']],
  ['AI', ['LLMs', 'RAG', 'Vector databases', 'AI agents', 'MLOps', 'MLflow']],
  ['Ways of working', ['Data modelling', 'Data quality', 'Data governance', 'Lakehouse', 'Data vault', 'Data mesh']],
]
