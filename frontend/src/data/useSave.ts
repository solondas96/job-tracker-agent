import { useToast } from './toast'
import type { Job } from './jobs'
import { putBack, track, type TrackerInput, untrack, useTracker } from './storage'

export const EMPTY: TrackerInput = { status: 'saved', notes: '', applied_on: null, follow_up_on: null }

/** Changes to the tracker from a list, each with Undo. */
export function useSave(job: Job) {
  const entry = useTracker()[job.id]
  const toast = useToast()
  const attempt = (action: () => void, text: string) => {
    try {
      action()
      toast(text, () => putBack(job.id, entry))
    } catch (problem) {
      toast((problem as Error).message)
    }
  }
  return {
    entry,
    toggle: () => (entry ? attempt(() => untrack(job.id), 'Removed from your tracker') : attempt(() => track(job, EMPTY), 'Saved to your tracker')),
  }
}
