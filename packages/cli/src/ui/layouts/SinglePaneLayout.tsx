import type { Session } from '@agentcli/core'
import { Box, useApp } from 'ink'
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

interface SinglePaneLayoutProps {
  session: Session
  onCreateSession: () => void
  onCloseSession: (id: string) => void
}

export function SinglePaneLayout({ session, onCreateSession, onCloseSession }: SinglePaneLayoutProps) {
  useApp() // keep Ink happy — gives access to exit()
  const { sessionManager } = useAgentApp()
  const { value, setValue, submit, navigateHistory } = useComposer()
  const [systemMessages, setSystemMessages] = useState<string[]>([])
  const [agentStatus, setAgentStatus] = useState(session.status)

  // Track active session status for composer disable
  useEffect(() => {
    const update = () => setAgentStatus(session.status)
    session.events.on('user_message', update)
    session.events.on('assistant_text_delta', update)
    session.events.on('tool_calls_update', update)
    session.events.on('turn_complete', update)
    session.events.on('error', update)
    session.events.on('history_cleared', update)
    return () => {
      session.events.off('user_message', update)
      session.events.off('assistant_text_delta', update)
      session.events.off('tool_calls_update', update)
      session.events.off('turn_complete', update)
      session.events.off('error', update)
      session.events.off('history_cleared', update)
    }
  }, [session])

  const isDisabled = agentStatus !== 'idle' && agentStatus !== 'error'

  const handleSubmit = useCallback(
    (text: string) => {
      const parsed = cmdRegistry.parse(text)
      if (parsed) {
        parsed.command.execute(parsed.args, {
          session,
          sessionManager,
          onOutput: (msg) => setSystemMessages((s) => [...s, msg]),
          clearHistory: () => session.clearHistory(),
          onCreateSession,
          onCloseSession: () => onCloseSession(session.id),
        })
        return
      }
      session.send(text).catch((err) => console.error('Send error:', err))
    },
    [session, sessionManager, onCreateSession, onCloseSession],
  )

  const handleComposerSubmit = useCallback(() => {
    const text = submit()
    if (text.trim()) handleSubmit(text)
  }, [submit, handleSubmit])

  const getCompletions = useCallback(
    (input: string): string[] => {
      if (!input.startsWith('/')) return []
      const prefix = input.slice(1).toLowerCase()
      return cmdRegistry
        .getAll()
        .map((cmd) => `/${cmd.name}`)
        .filter((name) => name.slice(1).startsWith(prefix))
        .sort()
    },
    [],
  )

  return (
    <Box flexDirection="column" height="100%">
      <Header
        model={session.config.model}
        providerId={session.config.providerId}
        status={agentStatus}
        approvalMode={session.config.approvalMode}
      />

      <SessionPane session={session} isActive={true} />

      <Composer
        value={value}
        onChange={setValue}
        onSubmit={handleComposerSubmit}
        onHistoryUp={() => navigateHistory('up')}
        onHistoryDown={() => navigateHistory('down')}
        isDisabled={isDisabled}
        placeholder="Ask anything... (/help for commands, /new for new session)"
        getCompletions={getCompletions}
      />

      <Footer sessionCount={1} />
    </Box>
  )
}
