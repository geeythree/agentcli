import type { Session } from '@agentcli/core'
import { Box, Text, useInput } from 'ink'
import React, { useCallback, useEffect, useState } from 'react'
import { closeSessionCommand } from '../commands/close-session.js'
import { clearCommand } from '../commands/clear.js'
import { helpCommand, setRegistry } from '../commands/help.js'
import { modelCommand } from '../commands/model.js'
import { newSessionCommand } from '../commands/new-session.js'
import { CommandRegistry } from '../commands/registry.js'
import { SessionPane } from '../components/SessionPane.js'
import { Composer } from '../components/Composer.js'
import { Footer } from '../components/Footer.js'
import { Header } from '../components/Header.js'
import { useApp as useAgentApp } from '../contexts/AppContext.js'
import { useComposer } from '../hooks/useComposer.js'

const cmdRegistry = new CommandRegistry()
cmdRegistry.register(helpCommand)
cmdRegistry.register(clearCommand)
cmdRegistry.register(modelCommand)
cmdRegistry.register(newSessionCommand)
cmdRegistry.register(closeSessionCommand)
setRegistry(cmdRegistry)

interface TabLayoutProps {
  sessions: Session[]
  activeSessionId: string
  onSwitchSession: (id: string) => void
  onCreateSession: () => void
  onCloseSession: (id: string) => void
}

function TabBar({
  sessions,
  activeSessionId,
}: {
  sessions: Session[]
  activeSessionId: string
}) {
  return (
    <Box paddingX={1} gap={1}>
      {sessions.map((s, i) => {
        const isActive = s.id === activeSessionId
        const label = s.config.title ?? `Session ${i + 1}`
        return (
          <Box key={s.id} paddingX={1} borderStyle={isActive ? 'single' : undefined} borderColor="cyan">
            <Text bold={isActive} color={isActive ? 'cyan' : 'gray'}>
              {i + 1}. {label}
            </Text>
          </Box>
        )
      })}
      <Text color="gray" dimColor>
        {' '}Ctrl+Tab / Ctrl+Shift+Tab
      </Text>
    </Box>
  )
}

export function TabLayout({
  sessions,
  activeSessionId,
  onSwitchSession,
  onCreateSession,
  onCloseSession,
}: TabLayoutProps) {
  const { sessionManager } = useAgentApp()
  const { value, setValue, submit, navigateHistory } = useComposer()
  const [systemMessages, setSystemMessages] = useState<string[]>([])

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0]
  const [agentStatus, setAgentStatus] = useState(activeSession.status)

  useEffect(() => {
    const update = () => setAgentStatus(activeSession.status)
    activeSession.events.on('user_message', update)
    activeSession.events.on('assistant_text_delta', update)
    activeSession.events.on('tool_calls_update', update)
    activeSession.events.on('turn_complete', update)
    activeSession.events.on('error', update)
    activeSession.events.on('history_cleared', update)
    setAgentStatus(activeSession.status)
    return () => {
      activeSession.events.off('user_message', update)
      activeSession.events.off('assistant_text_delta', update)
      activeSession.events.off('tool_calls_update', update)
      activeSession.events.off('turn_complete', update)
      activeSession.events.off('error', update)
      activeSession.events.off('history_cleared', update)
    }
  }, [activeSession])

  // Ctrl+Tab → next session; also handle numeric shortcuts (Alt+1, Alt+2, …)
  useInput((input, key) => {
    if (key.tab && key.ctrl) {
      const idx = sessions.findIndex((s) => s.id === activeSessionId)
      const next = sessions[(idx + 1) % sessions.length]
      if (next) onSwitchSession(next.id)
      return
    }
    // Alt+1..9 — jump to session by index
    if (key.meta && /^[1-9]$/.test(input)) {
      const target = sessions[Number.parseInt(input, 10) - 1]
      if (target) onSwitchSession(target.id)
    }
  })

  const isDisabled = agentStatus !== 'idle' && agentStatus !== 'error'

  const handleSubmit = useCallback(
    (text: string) => {
      const parsed = cmdRegistry.parse(text)
      if (parsed) {
        parsed.command.execute(parsed.args, {
          session: activeSession,
          sessionManager,
          onOutput: (msg) => setSystemMessages((s) => [...s, msg]),
          clearHistory: () => activeSession.clearHistory(),
          onCreateSession,
          onCloseSession: () => onCloseSession(activeSession.id),
        })
        return
      }
      activeSession.send(text).catch((err) => console.error('Send error:', err))
    },
    [activeSession, sessionManager, onCreateSession, onCloseSession],
  )

  const handleComposerSubmit = useCallback(() => {
    const text = submit()
    if (text.trim()) handleSubmit(text)
  }, [submit, handleSubmit])

  return (
    <Box flexDirection="column" height="100%">
      <Header
        model={activeSession.config.model}
        providerId={activeSession.config.providerId}
        status={agentStatus}
        approvalMode={activeSession.config.approvalMode}
      />

      <TabBar sessions={sessions} activeSessionId={activeSessionId} />

      {/* Only render the active pane to avoid multiple useInput conflicts from modals */}
      {activeSession && (
        <SessionPane key={activeSession.id} session={activeSession} isActive={true} />
      )}

      <Composer
        value={value}
        onChange={setValue}
        onSubmit={handleComposerSubmit}
        onHistoryUp={() => navigateHistory('up')}
        onHistoryDown={() => navigateHistory('down')}
        isDisabled={isDisabled}
        placeholder={`[${activeSession.config.title ?? activeSession.id.slice(0, 8)}] Ask anything... (Ctrl+Tab to switch)`}
      />

      <Footer sessionCount={sessions.length} />
    </Box>
  )
}
