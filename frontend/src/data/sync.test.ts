import { beforeEach, expect, test, vi } from 'vitest'

import type { Job } from './jobs'
import { merge, preferences, profile, putBack, readEverything, safe, track, untrack } from './storage'

const job = (id: string) => ({
  id, title: 'Data Architect', company: 'Acmé 株', apply_url: 'https://x/1', postings: [{ url: 'https://x/1' }],
  skills: [], allowed_countries: [], excluded_countries: [],
}) as unknown as Job
const saved = { status: 'saved', notes: '', applied_on: null, follow_up_on: null } as const
const KEY = 'github_pat_abc123'

/** One private repository, as GitHub answers for it. */
const github = { private: true, status: 200, file: '', version: 0, puts: 0, before: undefined as (() => void) | undefined }
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
const unb64 = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)))
const inGitHub = () => JSON.parse(github.file)

let sync: typeof import('./sync')
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2027-01-01T10:00:00Z') })
  localStorage.clear()
  Object.assign(github, { private: true, status: 200, file: '', version: 0, puts: 0, before: undefined })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${KEY}`)
    if (github.status !== 200) return answer({}, github.status)
    if (!url.includes('/contents/')) return answer({ private: github.private })
    if (init.method !== 'PUT') return github.file ? answer({ sha: `v${github.version}`, content: b64(github.file), encoding: 'base64' }) : answer({}, 404)
    github.before?.()
    const { sha, content } = JSON.parse(String(init.body))
    if (sha !== (github.file ? `v${github.version}` : undefined)) return answer({}, 409)
    github.file = unb64(content)
    github.version++
    github.puts++
    return answer({})
  })
  vi.resetModules()
  sync = await import('./sync')
})
const connect = () => sync.connect('https://github.com/solon/upstream-notes', KEY)

test('notes reach the repository and come back in an empty browser', async () => {
  track(job('a'), { ...saved, notes: 'Ring Zoë ☎' })
  profile.write({ ...profile.read(), skills: ['dbt'], years: 9 })
  await connect()
  expect(inGitHub().tracker.a.notes).toBe('Ring Zoë ☎')
  expect(github.file).not.toContain(KEY)
  localStorage.clear()
  await connect()
  expect(readEverything().tracker.a.job.company).toBe('Acmé 株')
  expect(profile.read()).toMatchObject({ skills: ['dbt'], years: 9 })
  expect(github.puts).toBe(1)
})

test('the later change wins for each job, and a removed job stays removed', () => {
  track(job('a'), { ...saved, notes: 'first' })
  track(job('b'), saved)
  const phone = structuredClone(readEverything())
  vi.advanceTimersByTime(1000)
  track(job('a'), { ...saved, notes: 'second' })
  untrack('b')
  const computer = readEverything()
  for (const both of [merge(phone, computer), merge(computer, phone)]) {
    expect(both.tracker.a.notes).toBe('second')
    expect(both.tracker.b).toBeUndefined()
  }
})

test('undo counts as the latest change, although the note looks as it did before', () => {
  track(job('a'), { ...saved, notes: 'before' })
  const entry = readEverything().tracker.a
  vi.advanceTimersByTime(1000)
  track(job('a'), { ...saved, notes: 'mistake' })
  const there = structuredClone(readEverything())
  vi.advanceTimersByTime(1000)
  putBack('a', entry)
  expect(merge(readEverything(), there).tracker.a).toEqual(entry)
})

test('starting settings never replace chosen ones', async () => {
  preferences.write({ home: 'AE', future: '' })
  await connect()
  localStorage.clear()
  await connect()
  expect(preferences.read().home).toBe('AE')
})

test('another device saving in between loses nothing', async () => {
  track(job('a'), saved)
  await connect()
  const other = inGitHub()
  other.tracker.b = { ...other.tracker.a, job: { ...other.tracker.a.job, id: 'b' } }
  other.changed['job:b'] = other.changed['job:a']
  github.before = () => { github.before = undefined; github.file = JSON.stringify(other); github.version++ }
  vi.advanceTimersByTime(1000)
  track(job('c'), saved)
  await sync.sync()
  expect(Object.keys(inGitHub().tracker).sort()).toEqual(['a', 'b', 'c'])
  expect(Object.keys(readEverything().tracker).sort()).toEqual(['a', 'b', 'c'])
})

test('a public repository, a wide key and a refused key are turned away, and nothing is sent', async () => {
  track(job('a'), saved)
  github.private = false
  await expect(connect()).rejects.toThrow(/public/)
  await expect(sync.connect('solon/notes', 'ghp_abc')).rejects.toThrow(/fine-grained/)
  await expect(sync.connect('notes', KEY)).rejects.toThrow(/slash/)
  github.status = 401
  await expect(connect()).rejects.toThrow(/no longer accepts/)
  expect(github.file).toBe('')
  expect(safe.read()).toBeNull()
})

test('a damaged file is left alone', async () => {
  github.file = '{"app":"something else"}'
  track(job('a'), saved)
  await expect(connect()).rejects.toThrow(/damaged/)
  expect(github.puts).toBe(0)
  expect(readEverything().tracker.a).toBeDefined()
})

test('changes made while GitHub is away are saved later by themselves', async () => {
  await connect()
  github.status = 503
  track(job('a'), saved)
  await sync.sync()
  expect(inGitHub().tracker).toEqual({})
  github.status = 200
  await vi.advanceTimersByTimeAsync(61_000)
  expect(inGitHub().tracker.a).toBeDefined()
})
