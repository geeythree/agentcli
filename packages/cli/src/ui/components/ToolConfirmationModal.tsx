import type { ConfirmationOutcome, ToolApprovalRequest } from '@agentcli/core'
import { Box, Text, useInput } from 'ink'
import React from 'react'

interface ToolConfirmationModalProps {
  request: ToolApprovalRequest
  onRespond: (outcome: ConfirmationOutcome) => void
}

export function ToolConfirmationModal({ request, onRespond }: ToolConfirmationModalProps) {
  useInput((input, key) => {
    if (input === 'y' || input === 'Y') onRespond('proceed_once')
    else if (input === 'a' || input === 'A') onRespond('proceed_always')
    else if (input === 'n' || input === 'N' || key.escape) onRespond('deny')
  })

  const { details } = request

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="yellow"
      paddingX={2}
      paddingY={1}
      marginY={1}
    >
      <Text bold color="yellow">
        ⚡ Tool Permission Required
      </Text>
      <Box marginTop={1} flexDirection="column">
        <Text>
          Tool:{' '}
          <Text bold color="cyan">
            {request.toolName}
          </Text>
        </Text>
        {details.type === 'exec' && (
          <Text>
            Command: <Text color="white">{details.command}</Text>
          </Text>
        )}
        {details.type === 'write' && (
          <Text>
            Write to: <Text color="white">{details.filePath}</Text>
          </Text>
        )}
        {details.type === 'edit' && (
          <Text>
            Edit: <Text color="white">{details.filePath}</Text>
          </Text>
        )}
        {details.type === 'generic' && <Text>{details.description}</Text>}
      </Box>
      <Box marginTop={1}>
        <Text color="gray">
          {'['}
          <Text color="green" bold>
            y
          </Text>
          {'] Allow once  ['}
          <Text color="cyan" bold>
            a
          </Text>
          {'] Always allow  ['}
          <Text color="red" bold>
            n
          </Text>
          {'] Deny'}
        </Text>
      </Box>
    </Box>
  )
}
