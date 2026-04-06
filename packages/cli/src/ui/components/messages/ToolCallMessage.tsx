import type { ToolCallSnapshot } from '@agentcli/core'
import { ToolCallStatus } from '@agentcli/core'
import { Box, Text } from 'ink'
import React from 'react'
import { Spinner } from '../Spinner.js'

export function ToolCallMessage({ toolCalls }: { toolCalls: ToolCallSnapshot[] }) {
  if (toolCalls.length === 0) return null

  return (
    <Box flexDirection="column" marginBottom={1}>
      {toolCalls.map((call) => (
        <Box key={call.id} flexDirection="column">
          <Box>
            {call.status === ToolCallStatus.Executing && (
              <Spinner label={call.toolName + (call.description ? `: ${call.description}` : '')} />
            )}
            {call.status === ToolCallStatus.AwaitingApproval && (
              <Text color="yellow">
                {'? '}
                {call.toolName}
                {' (awaiting approval)'}
              </Text>
            )}
            {call.status === ToolCallStatus.Success && (
              <Text color="green">
                {'✓ '}
                {call.toolName}
                {call.durationMs !== undefined ? (
                  <Text color="gray">{` (${call.durationMs}ms)`}</Text>
                ) : null}
              </Text>
            )}
            {call.status === ToolCallStatus.Error && (
              <Text color="red">
                {'✗ '}
                {call.toolName}
                {': '}
                {call.result?.content ?? 'error'}
              </Text>
            )}
            {call.status === ToolCallStatus.Cancelled && (
              <Text color="gray" dimColor>
                {'- '}
                {call.toolName}
                {' (cancelled)'}
              </Text>
            )}
            {(call.status === ToolCallStatus.Validating ||
              call.status === ToolCallStatus.Scheduled) && (
              <Text color="gray" dimColor>
                {'○ '}
                {call.toolName}
              </Text>
            )}
          </Box>
          {call.liveOutput && call.status === ToolCallStatus.Executing && (
            <Box paddingLeft={2}>
              <Text color="gray" wrap="wrap">
                {call.liveOutput.split('\n').slice(-3).join('\n')}
              </Text>
            </Box>
          )}
        </Box>
      ))}
    </Box>
  )
}
