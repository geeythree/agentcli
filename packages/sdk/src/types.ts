export interface Message {
  role: 'user' | 'assistant'
  content: ContentPart[]
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
  | { type: 'thinking'; thinking: string; signature?: string }

export interface ToolSchema {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface ModelInfo {
  id: string
  displayName: string
  contextWindow: number
  supportsToolUse: boolean
  supportsVision: boolean
  supportsThinking: boolean
}

export interface ModelRequest {
  model: string
  messages: Message[]
  system?: string
  tools?: ToolSchema[]
  maxTokens?: number
  temperature?: number
  abortSignal?: AbortSignal
}

export interface ModelResponse {
  id: string
  model: string
  content: ContentPart[]
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence' | string
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens?: number }
}

export interface ModelStreamEvent {
  type:
    | 'text_delta'
    | 'tool_use_start'
    | 'tool_input_delta'
    | 'thinking_delta'
    | 'message_stop'
    | 'usage'
  index?: number
  id?: string
  name?: string
  delta?: string
  usage?: { inputTokens: number; outputTokens: number }
}

export interface ModelProvider {
  readonly id: string
  readonly displayName: string
  listModels(): Promise<ModelInfo[]>
  generate(request: ModelRequest): Promise<ModelResponse>
  stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent>
  countTokens(messages: Message[], model: string): Promise<number>
}

export interface ToolMeta {
  name: string
  displayName: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: {
    readOnly?: boolean
    destructive?: boolean
    requiresNetwork?: boolean
  }
}

export interface ToolResult {
  content: string
  displayContent?: string
  isError?: boolean
  metadata?: Record<string, unknown>
}

export interface ToolLiveOutput {
  text: string
  append: boolean
}

export type ConfirmationDetails =
  | { type: 'exec'; title: string; command: string }
  | { type: 'write'; title: string; filePath: string; content: string }
  | { type: 'edit'; title: string; filePath: string; diff: string; newContent: string }
  | { type: 'generic'; title: string; description: string }

export interface ToolContext {
  sessionId: string
  workDir: string
}

export interface ToolInvocation<TParams = Record<string, unknown>> {
  params: TParams
  getDescription(): string
  getDisplayTitle?(): string
  shouldConfirmExecute(signal: AbortSignal): Promise<ConfirmationDetails | false>
  execute(signal: AbortSignal, onLiveOutput?: (chunk: ToolLiveOutput) => void): Promise<ToolResult>
}

export interface Tool<TParams = Record<string, unknown>> {
  meta: ToolMeta
  createInvocation(
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): ToolInvocation<TParams> | { error: string }
}
