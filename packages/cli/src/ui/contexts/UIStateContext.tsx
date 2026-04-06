import { useStdout } from 'ink'
import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

interface UIState {
  columns: number
  rows: number
}
const UIStateContext = createContext<UIState>({ columns: 80, rows: 24 })

export function UIStateProvider({ children }: { children: ReactNode }) {
  const { stdout } = useStdout()
  const [size, setSize] = useState<UIState>({
    columns: stdout?.columns ?? 80,
    rows: stdout?.rows ?? 24,
  })

  useEffect(() => {
    if (!stdout) return
    const handler = () => setSize({ columns: stdout.columns ?? 80, rows: stdout.rows ?? 24 })
    stdout.on('resize', handler)
    return () => {
      stdout.off('resize', handler)
    }
  }, [stdout])

  return <UIStateContext.Provider value={size}>{children}</UIStateContext.Provider>
}

export function useUIState() {
  return useContext(UIStateContext)
}
