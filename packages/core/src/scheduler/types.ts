export enum ToolCallStatus {
  Validating = 'validating',
  Scheduled = 'scheduled',
  AwaitingApproval = 'awaiting_approval',
  Executing = 'executing',
  Success = 'success',
  Error = 'error',
  Cancelled = 'cancelled',
}

export interface ToolCallRequest {
  id: string
  toolName: string
  args: Record<string, unknown>
}

export interface ToolCallResult {
  id: string
  toolName: string
  content: string
  isError: boolean
}

export interface ToolCallSnapshot {
  id: string
  toolName: string
  status: ToolCallStatus
  description?: string
  liveOutput?: string
  result?: ToolCallResult
  durationMs?: number
}

export type CompletedToolCall = ToolCallSnapshot & {
  status: ToolCallStatus.Success | ToolCallStatus.Error | ToolCallStatus.Cancelled
  result: ToolCallResult
}
