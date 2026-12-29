import { createContext, useContext } from 'react'

export const ToastContext = createContext<(text: string, undo?: () => void) => void>(() => {})

/** Say what just happened, with a way back. */
export const useToast = () => useContext(ToastContext)
