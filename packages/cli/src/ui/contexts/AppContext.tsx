import type { Config, SessionManager } from '@agentcli/core'
import React, { createContext, useContext, type ReactNode } from 'react'

interface AppContextValue {
  config: Config
  sessionManager: SessionManager
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({
  config,
  sessionManager,
  children,
}: AppContextValue & { children: ReactNode }) {
  return <AppContext.Provider value={{ config, sessionManager }}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
