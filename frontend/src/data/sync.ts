import { useSyncExternalStore } from 'react'

import { type Everything, isEverything, merge, onChange, readEverything, safe, type Safe, writeEverything } from './storage'

/**
 * Keeps notes, skills and settings in one file of the person's own private repository, and in every browser that has the key.
 * Reads the file, puts both sides together, and saves only when something changed. GitHub keeps every earlier version.
 */

const API = 'https://api.github.com'
export const FILE = 'upstream.json'
/** Changes made right after each other are saved together. */
const PAUSE = 1500
const TRIES = 4

export type SyncState = { state: 'off' | 'saving' | 'saved' | 'unsaved'; at?: string; problem?: string }

let current: SyncState = { state: 'off' }
const listeners = new Set<() => void>()
const tell = (next: SyncState) => { current = next; listeners.forEach((f) => f()) }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useSync = () => useSyncExternalStore(subscribe, () => current)

/** A problem that trying again does not fix. */
class Stop extends Error {}

async function ask({ repository, key }: Safe, path: string, init: RequestInit = {}, accept = 'application/vnd.github+json') {
  const response = await fetch(`${API}/repos/${repository}${path}`, {
    ...init, cache: 'no-store', headers: { Authorization: `Bearer ${key}`, Accept: accept },
  }).catch(() => { throw new Error('GitHub could not be reached. Your changes are kept in this browser and saved when you are back online.') })
  if (response.status === 401) throw new Stop('GitHub no longer accepts this key. It may have expired. Make a new one and connect again.')
  if (response.status === 403 && response.headers.get('x-ratelimit-remaining') !== '0') {
    throw new Stop('This key may not change the repository. It needs the permission Contents, set to Read and write.')
  }
  if (response.status >= 500 || response.status === 403 || response.status === 429) throw new Error(`GitHub is busy (${response.status}). Your changes are kept in this browser and saved later.`)
  return response
}

/** Notes must never land where others can read them. */
async function checkPrivate(to: Safe) {
  const response = await ask(to, '')
  if (response.status === 404) throw new Stop('This repository was not found. Check its name, and that the key was made for it.')
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
  if ((await response.json()).private !== true) throw new Stop('This repository is public, so nothing was saved there. Make it private first.')
}

const decode = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
function encode(text: string) {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function load(to: Safe): Promise<{ sha?: string; saved?: Everything }> {
  const response = await ask(to, `/contents/${FILE}`)
  if (response.status === 404) return {}
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
  const { sha, content, encoding } = await response.json()
  // Files over 1 MB come without their content.
  const text = encoding === 'base64' && content ? decode(content) : await (await ask(to, `/contents/${FILE}`, {}, 'application/vnd.github.raw+json')).text()
  let saved: unknown
  try { saved = JSON.parse(text) } catch { /* said below */ }
  if (!isEverything(saved)) throw new Stop(`The file ${FILE} in your repository is damaged, so it was left alone. Bring back an earlier version on GitHub.`)
  return { sha, saved }
}

/** The same text for the same content, whatever the order it was put together in. */
export const textOf = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v), 1)

async function exchange(to: Safe) {
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const { sha, saved } = await load(to)
    if (safe.read()?.key !== to.key) return // disconnected meanwhile
    // Read again only now, so that nothing typed while waiting is lost.
    const here = readEverything()
    const all = saved ? merge(here, saved) : here
    if (textOf(all) !== textOf(here)) writeEverything(all)
    const text = textOf(all)
    if (saved && text === textOf(saved)) return
    const response = await ask(to, `/contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: 'Save from Upstream', content: encode(text), sha }) })
    if (response.ok) return
    if (response.status === 404) throw new Stop('This key may not change the repository. It needs the permission Contents, set to Read and write.')
    // Another device saved in between: read its version and put both together again.
    if (response.status !== 409 && response.status !== 422) throw new Error(`GitHub answered ${response.status}.`)
  }
  throw new Error('Another device is saving at the same time. This is tried again shortly.')
}

let checked = ''
let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

/** Never throws: the outcome is in `useSync`. */
export function sync(): Promise<void> {
  const to = safe.read()
  if (!to) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  clearTimeout(timer)
  running = (async () => {
    tell({ ...current, state: 'saving', problem: undefined })
    try {
      do {
        again = false
        if (checked !== textOf(to)) {
          await checkPrivate(to)
          checked = textOf(to)
        }
        await exchange(to)
      } while (again)
      tell(safe.read() ? { state: 'saved', at: new Date().toISOString() } : { state: 'off' })
    } catch (problem) {
      again = false
      tell(safe.read() ? { ...current, state: 'unsaved', problem: (problem as Error).message } : { state: 'off' })
      if (!(problem instanceof Stop)) timer = setTimeout(() => void sync(), 60_000)
    } finally {
      running = null
    }
  })()
  return running
}

function soon() {
  if (!safe.read()) return
  tell({ ...current, state: 'saving', problem: undefined })
  if (running) again = true
  clearTimeout(timer)
  timer = setTimeout(() => void sync(), PAUSE)
}

export async function connect(repository: string, key: string) {
  const to = { repository: repository.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, ''), key: key.trim() }
  if (!/^[\w.-]+\/[\w.-]+$/.test(to.repository)) throw new Error('Write the repository as your GitHub name, a slash and its name, such as solon/upstream-notes.')
  // Other kinds of keys open every repository, which is far more than this needs.
  if (!/^github_pat_\w+$/.test(to.key)) throw new Error('This is not a fine-grained key. It should start with github_pat_.')
  await checkPrivate(to)
  checked = textOf(to)
  safe.write(to)
  await sync()
  if (current.state === 'unsaved') {
    const { problem } = current
    disconnect()
    throw new Error(problem)
  }
}

/** The notes stay in this browser and in the repository. Only the key is forgotten. */
export function disconnect() {
  clearTimeout(timer)
  safe.write(null)
  tell({ state: 'off' })
}

/** Started once with the app. Reads again whenever someone comes back to it. */
export function startSync() {
  onChange(soon)
  const back = () => { if (document.visibilityState === 'visible') void sync() }
  document.addEventListener('visibilitychange', back)
  window.addEventListener('online', back)
  void sync()
}
