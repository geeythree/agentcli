// Model layer
export { ProviderRegistry } from './model/provider-registry.js'
export { CircuitBreaker } from './model/circuit-breaker.js'
export { withRetryStream, hedgedStream, isRetryable, isNonRetryable, getErrorStatus } from './model/retry.js'
export { AnthropicProvider } from './model/anthropic-provider.js'
export { GoogleProvider } from './model/google-provider.js'
export { OpenAICompatProvider } from './model/openai-compat-provider.js'
export { OllamaProvider } from './model/ollama-provider.js'

// Tool layer
export { ToolRegistry } from './tool/tool-registry.js'
export { ReadFileTool } from './tool/builtin/read-file.js'
export { WriteFileTool } from './tool/builtin/write-file.js'
export { EditFileTool } from './tool/builtin/edit-file.js'
export { BashTool } from './tool/builtin/bash.js'
export { GlobTool } from './tool/builtin/glob.js'
export { GrepTool } from './tool/builtin/grep.js'
export { WebFetchTool } from './tool/builtin/web-fetch.js'
export { WebSearchTool } from './tool/builtin/web-search.js'

// Bus layer
export { MessageBus } from './bus/message-bus.js'
export {
  BusMessageType,
  type BusMessage,
  type ToolApprovalRequest,
  type ToolApprovalResponse,
  type ToolCallsUpdate,
  type ToolCallSnapshot,
  type ConfirmationOutcome,
} from './bus/types.js'

// Permission layer
export { PolicyEngine } from './permission/policy-engine.js'
export { PolicyStore } from './permission/policy-store.js'
export { PolicyDecision, ApprovalMode, type PolicyRule } from './permission/types.js'

// MCP layer
export {
  McpClient,
  type McpServerConfig,
  type StdioServerConfig,
  type HttpServerConfig,
} from './mcp/mcp-client.js'
export { McpManager, type McpServerEntry } from './mcp/mcp-manager.js'
export { McpToolWrapper } from './mcp/mcp-tool.js'

// Scheduler layer
export { Scheduler } from './scheduler/scheduler.js'
export { ToolExecutor } from './scheduler/tool-executor.js'
export {
  ToolCallStatus,
  type ToolCallRequest,
  type ToolCallResult,
  type ToolCallSnapshot as SchedulerToolCallSnapshot,
  type CompletedToolCall,
} from './scheduler/types.js'

// Session layer
export { AgentLoop } from './session/agent-loop.js'
export { ConversationHistory } from './session/history.js'
export { Session } from './session/session.js'
export { SessionManager } from './session/session-manager.js'
export type {
  SessionConfig,
  SessionStatus,
  SessionEvent,
} from './session/types.js'

// Config layer
export { Config } from './config/config.js'
export type { AgentConfig } from './config/types.js'

// Context layer
export { TokenBudget } from './context/token-budget.js'
export type { TokenUsage } from './context/token-budget.js'
export { compressHistory } from './context/compression.js'
export type { CompressionOptions } from './context/compression.js'
