import type { SessionStatus } from '@agentcli/core'
import { ApprovalMode } from '@agentcli/core'
import { Box, Text } from 'ink'
import React from 'react'

interface HeaderProps {
  model: string
  providerId: string
  status: SessionStatus
  approvalMode: ApprovalMode
  tokenCount?: number
}

const STATUS_COLORS: Record<string, string> = {
  idle: 'green',
  streaming: 'yellow',
  awaiting_approval: 'magenta',
  executing_tools: 'cyan',
  error: 'red',
}

const MODE_LABELS: Record<string, string> = {
  [ApprovalMode.STRICT]: 'strict',
  [ApprovalMode.DEFAULT]: 'default',
  [ApprovalMode.AUTO_EDIT]: 'auto-edit',
  [ApprovalMode.YOLO]: 'yolo ⚡',
}

export function Header({ model, providerId, status, approvalMode, tokenCount }: HeaderProps) {
  return (
    <Box borderStyle="single" borderColor="gray" paddingX={1} justifyContent="space-between">
      <Text bold color="white">
        {providerId}/{model}
      </Text>
      <Box gap={2}>
        {tokenCount !== undefined && <Text color="gray">{tokenCount} tokens</Text>}
        <Text color="gray">
          mode: <Text color="cyan">{MODE_LABELS[approvalMode] ?? approvalMode}</Text>
        </Text>
        <Text color={STATUS_COLORS[status] ?? 'white'}>● {status}</Text>
      </Box>
    </Box>
  )
}
