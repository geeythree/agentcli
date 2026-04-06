import type { ConfirmationOutcome, Session } from '@agentcli/core'
import { Box, Text } from 'ink'
import React, { useCallback } from 'react'
import { PermissionProvider } from '../contexts/PermissionContext.js'
import { SessionProvider } from '../contexts/SessionContext.js'
import { usePermission } from '../contexts/PermissionContext.js'
import { useSession } from '../contexts/SessionContext.js'
import { ChatList } from './ChatList.js'
import { ToolConfirmationModal } from './ToolConfirmationModal.js'

const STATUS_COLORS: Record<string, string> = {
  idle: 'green',
  streaming: 'yellow',
  awaiting_approval: 'magenta',
  executing_tools: 'cyan',
  error: 'red',
}

interface SessionPaneInnerProps {
  isActive: boolean
}

function SessionPaneInner({ isActive }: SessionPaneInnerProps) {
  const { session, history, status } = useSession()
  const { pendingApprovals, respond } = usePermission()

  const firstPending = pendingApprovals[0]

  const handleApproval = useCallback(
    (outcome: ConfirmationOutcome) => {
      if (!firstPending) return
      respond(firstPending.correlationId, firstPending.toolName, outcome)
    },
    [firstPending, respond],
  )

  const title = session.config.title ?? session.id.slice(0, 8)
  const borderColor = isActive ? 'cyan' : 'gray'

  return (
    <Box
      flexDirection="column"
      flexGrow={1}
      borderStyle="single"
      borderColor={borderColor}
    >
      <Box paddingX={1} justifyContent="space-between">
        <Text bold color={isActive ? 'cyan' : 'gray'}>
          {title}
        </Text>
        <Text color={STATUS_COLORS[status] ?? 'white'} dimColor={!isActive}>
          ● {status}
        </Text>
      </Box>

      <ChatList items={history} />

      {isActive && firstPending && (
        <ToolConfirmationModal request={firstPending} onRespond={handleApproval} />
      )}
    </Box>
  )
}

export interface SessionPaneProps {
  session: Session
  isActive: boolean
}

export function SessionPane({ session, isActive }: SessionPaneProps) {
  return (
    <SessionProvider session={session}>
      <PermissionProvider bus={session.getBus()} session={session}>
        <SessionPaneInner isActive={isActive} />
      </PermissionProvider>
    </SessionProvider>
  )
}
