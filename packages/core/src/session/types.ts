import type { ApprovalMode, PolicyRule } from '../permission/types.js'

export type SessionStatus = 'idle' | 'streaming' | 'awaiting_approval' | 'executing_tools' | 'error'

export interface SessionConfig {
  id: string
  title?: string
  workDir: string
  model: string
  providerId: string
  /** Ordered list of provider IDs to try if the primary provider fails. */
  fallbackProviderIds?: string[]
  systemPrompt?: string
  approvalMode: ApprovalMode
  maxTurns?: number
  /** Pre-loaded rules from the policy store (persisted "always allow/deny" decisions). */
  initialRules?: PolicyRule[]
}

export interface SessionEvent {
  type:
    | 'user_message'
    | 'assistant_text_delta'
    | 'assistant_thinking_delta'
    | 'tool_calls_update'
    | 'assistant_message_complete'
    | 'error'
    | 'turn_complete'
    | 'history_cleared'
    | 'context_pressure'
    | 'context_compressed'
    | 'provider_retry'
    | 'provider_fallback'
  sessionId: string
  payload: unknown
}
