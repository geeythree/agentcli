import { randomUUID } from 'node:crypto'
import type { Session } from '@agentcli/core'
import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../contexts/AppContext.js'

export interface SessionManagerState {
  sessions: Session[]
  activeSessionId: string
  activeSession: Session | undefined
  setActiveSessionId: (id: string) => void
  createSession: () => Session
  closeSession: (id: string) => void
}

export function useSessionManager(): SessionManagerState {
  const { sessionManager, config } = useApp()

  const [sessions, setSessions] = useState<Session[]>(() => sessionManager.list())
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => sessionManager.list()[0]?.id ?? '',
  )

  useEffect(() => {
    const onCreated = () => {
      setSessions(sessionManager.list())
    }
    const onClosed = ({ sessionId }: { sessionId: string }) => {
      const remaining = sessionManager.list()
      setSessions(remaining)
      setActiveSessionId((prev) => {
        if (prev !== sessionId) return prev
        return remaining[0]?.id ?? ''
      })
    }

    sessionManager.events.on('session_created', onCreated)
    sessionManager.events.on('session_closed', onClosed)
    return () => {
      sessionManager.events.off('session_created', onCreated)
      sessionManager.events.off('session_closed', onClosed)
    }
  }, [sessionManager])

  const createSession = useCallback((): Session => {
    const existing = sessionManager.list()
    const agentConfig = config.getAgentConfig()
    const idx = existing.length + 1
    const session = sessionManager.create({
      id: randomUUID(),
      title: `Session ${idx}`,
      workDir: existing[0]?.config.workDir ?? process.cwd(),
      model: existing[0]?.config.model ?? agentConfig.defaultModel,
      providerId: existing[0]?.config.providerId ?? agentConfig.defaultProviderId,
      approvalMode: existing[0]?.config.approvalMode ?? agentConfig.approvalMode,
      maxTurns: agentConfig.maxTurns,
      initialRules: agentConfig.persistedRules,
    })
    setActiveSessionId(session.id)
    return session
  }, [sessionManager, config])

  const closeSession = useCallback(
    (id: string) => {
      sessionManager.close(id)
    },
    [sessionManager],
  )

  return {
    sessions,
    activeSessionId,
    activeSession: sessions.find((s) => s.id === activeSessionId),
    setActiveSessionId,
    createSession,
    closeSession,
  }
}
