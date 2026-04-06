import type { ToolCallSnapshot } from '@agentcli/core'

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'error'

export interface HistoryItem {
  id: string
  role: MessageRole
  text?: string
  thinking?: string
  toolCalls?: ToolCallSnapshot[]
  error?: string
  isStreaming?: boolean
  timestamp: number
}
