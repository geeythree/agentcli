import type { Config, SessionManager } from '@agentcli/core'
import React from 'react'
import { AppProvider } from './contexts/AppContext.js'
import { UIStateProvider } from './contexts/UIStateContext.js'
import { useSessionManager } from './hooks/useSessionManager.js'
import { SinglePaneLayout } from './layouts/SinglePaneLayout.js'
import { SplitPaneLayout } from './layouts/SplitPaneLayout.js'
import { TabLayout } from './layouts/TabLayout.js'

interface AppProps {
  config: Config
  sessionManager: SessionManager
}

function MultiLayoutManager() {
  const { sessions, activeSessionId, activeSession, setActiveSessionId, createSession, closeSession } =
    useSessionManager()

  if (!activeSession) return null

  if (sessions.length >= 3) {
    return (
      <TabLayout
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSwitchSession={setActiveSessionId}
        onCreateSession={createSession}
        onCloseSession={closeSession}
      />
    )
  }

  if (sessions.length === 2) {
    return (
      <SplitPaneLayout
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSwitchSession={setActiveSessionId}
        onCreateSession={createSession}
        onCloseSession={closeSession}
      />
    )
  }

  return (
    <SinglePaneLayout
      session={activeSession}
      onCreateSession={createSession}
      onCloseSession={closeSession}
    />
  )
}

export function App({ config, sessionManager }: AppProps) {
  return (
    <AppProvider config={config} sessionManager={sessionManager}>
      <UIStateProvider>
        <MultiLayoutManager />
      </UIStateProvider>
    </AppProvider>
  )
}
