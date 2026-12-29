import { type ReactNode, useCallback, useEffect, useState } from 'react'

import { ToastContext } from '../data/toast'

type Message = { text: string; undo?: () => void; key: number }

export function ToastArea({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null)
  const show = useCallback((text: string, undo?: () => void) => setMessage({ text, undo, key: Date.now() }), [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [message])
  return (
    <ToastContext value={show}>
      {children}
      <div className="toast-area" role="status">
        {message ? (
          <div className="toast glass" key={message.key}>
            {message.text}
            {message.undo ? (
              <button type="button" onClick={() => { message.undo?.(); setMessage(null) }}>Undo</button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext>
  )
}
