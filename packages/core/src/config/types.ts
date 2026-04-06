import type { ApprovalMode, PolicyRule } from '../permission/types.js'

export interface AgentConfig {
  defaultProviderId: string
  defaultModel: string
  approvalMode: ApprovalMode
  systemPrompt?: string
  maxTurns: number
  persistedRules?: PolicyRule[]
}
