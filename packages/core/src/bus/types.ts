import type { ConfirmationDetails } from '@agentcli/sdk'

export enum BusMessageType {
  TOOL_APPROVAL_REQUEST = 'tool:approval:request',
  TOOL_APPROVAL_RESPONSE = 'tool:approval:response',
  TOOL_CALLS_UPDATE = 'tool:calls:update',
}

export type ConfirmationOutcome = 'proceed_once' | 'proceed_always' | 'deny'

export interface ToolCallSnapshot {
  id: string
  toolName: string
  status: string
  description?: string
  liveOutput?: string
  result?: { id: string; toolName: string; content: string; isError: boolean }
  durationMs?: number
}

export interface ToolApprovalRequest {
  type: BusMessageType.TOOL_APPROVAL_REQUEST
  correlationId: string
  sessionId: string
  toolName: string
  details: ConfirmationDetails
}

export interface ToolApprovalResponse {
  type: BusMessageType.TOOL_APPROVAL_RESPONSE
  correlationId: string
  outcome: ConfirmationOutcome
}

export interface ToolCallsUpdate {
  type: BusMessageType.TOOL_CALLS_UPDATE
  sessionId: string
  toolCalls: ToolCallSnapshot[]
}

export type BusMessage = ToolApprovalRequest | ToolApprovalResponse | ToolCallsUpdate
