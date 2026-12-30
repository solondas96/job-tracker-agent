import { useSyncExternalStore } from 'react'

import { appearance } from '../data/storage'
import { useToast } from '../data/toast'
import { Icon } from './Icon'

const device = window.matchMedia('(prefers-color-scheme: dark)')
const watch = (listener: () => void) => {
  device.addEventListener('change', listener)
  return () => device.removeEventListener('change', listener)
}

/** Light or dark, on every screen. Settings also offers to follow the device. */
export function LookSwitch() {
  const look = appearance.use()
  const deviceIsDark = useSyncExternalStore(watch, () => device.matches)
  const dark = look === 'system' ? deviceIsDark : look === 'dark'
  const toast = useToast()
  const change = () => {
    try {
      // Back to what the device shows means following the device again.
      appearance.write(!dark === deviceIsDark ? 'system' : dark ? 'light' : 'dark')
    } catch (problem) {
      toast((problem as Error).message)
    }
  }
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? 'Switch to light' : 'Switch to dark'} className="look" onClick={change}>
      <span><Icon name={dark ? 'moon' : 'today'} size={18} /></span>
    </button>
  )
}
