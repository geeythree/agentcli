import type {
  ContentPart,
  Message,
  ModelInfo,
  ModelProvider,
  ModelRequest,
  ModelResponse,
  ModelStreamEvent,
} from '@agentcli/sdk'
import Anthropic from '@anthropic-ai/sdk'

const MODELS: ModelInfo[] = [
  {
    id: 'claude-opus-4-6',
    displayName: 'Claude Opus 4.6',
    contextWindow: 200000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: true,
  },
  {
    id: 'claude-sonnet-4-6',
    displayName: 'Claude Sonnet 4.6',
    contextWindow: 200000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: true,
  },
  {
    id: 'claude-haiku-4-5',
    displayName: 'Claude Haiku 4.5',
    contextWindow: 200000,
    supportsToolUse: true,
    supportsVision: false,
    supportsThinking: false,
  },
  {
    id: 'claude-opus-4-5',
    displayName: 'Claude Opus 4.5',
    contextWindow: 200000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: true,
  },
  {
    id: 'claude-sonnet-4-5',
    displayName: 'Claude Sonnet 4.5',
    contextWindow: 200000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
]

type AnthropicContentBlock =
  | Anthropic.TextBlockParam
  | Anthropic.ToolUseBlockParam
  | Anthropic.ToolResultBlockParam
  | Anthropic.ThinkingBlockParam

function translateMessagesToAnthropic(messages: Message[]): Anthropic.MessageParam[] {
  const result: Anthropic.MessageParam[] = []

  for (const msg of messages) {
    if (msg.role === 'user') {
      // Check if this user message contains only tool_result parts — if so, it's already a tool result message
      const toolResults = msg.content.filter((p) => p.type === 'tool_result')
      const nonToolResults = msg.content.filter((p) => p.type !== 'tool_result')

      if (toolResults.length > 0 && nonToolResults.length === 0) {
        // Pure tool result message
        const content: Anthropic.ToolResultBlockParam[] = toolResults
          .filter((p): p is ContentPart & { type: 'tool_result' } => p.type === 'tool_result')
          .map((p) => ({
            type: 'tool_result' as const,
            tool_use_id: p.tool_use_id,
            content: p.content,
            is_error: p.is_error,
          }))
        result.push({ role: 'user', content })
      } else if (toolResults.length > 0 && nonToolResults.length > 0) {
        // Mixed: split into separate messages
        if (nonToolResults.length > 0) {
          const userContent = nonToolResults.map((p) => translateContentPartToAnthropic(p))
          result.push({ role: 'user', content: userContent })
        }
        const toolContent: Anthropic.ToolResultBlockParam[] = toolResults
          .filter((p): p is ContentPart & { type: 'tool_result' } => p.type === 'tool_result')
          .map((p) => ({
            type: 'tool_result' as const,
            tool_use_id: p.tool_use_id,
            content: p.content,
            is_error: p.is_error,
          }))
        result.push({ role: 'user', content: toolContent })
      } else {
        const content = msg.content.map((p) => translateContentPartToAnthropic(p))
        result.push({ role: 'user', content })
      }
    } else {
      // assistant
      const content = msg.content.map((p) => translateContentPartToAnthropic(p))
      result.push({ role: 'assistant', content })
    }
  }

  return result
}

function translateContentPartToAnthropic(part: ContentPart): AnthropicContentBlock {
  switch (part.type) {
    case 'text':
      return { type: 'text', text: part.text }
    case 'tool_use':
      return {
        type: 'tool_use',
        id: part.id,
        name: part.name,
        input: part.input,
      }
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: part.tool_use_id,
        content: part.content,
        is_error: part.is_error,
      }
    case 'thinking':
      return {
        type: 'thinking',
        thinking: part.thinking,
        signature: part.signature ?? '',
      }
  }
}

function translateResponseContent(blocks: Anthropic.ContentBlock[]): ContentPart[] {
  return blocks.map((block) => {
    if (block.type === 'text') {
      return { type: 'text' as const, text: block.text }
    }
    if (block.type === 'tool_use') {
      return {
        type: 'tool_use' as const,
        id: block.id,
        name: block.name,
        input: block.input as Record<string, unknown>,
      }
    }
    if (block.type === 'thinking') {
      return {
        type: 'thinking' as const,
        thinking: block.thinking,
        signature: block.signature,
      }
    }
    // Fallback
    return { type: 'text' as const, text: JSON.stringify(block) }
  })
}

export class AnthropicProvider implements ModelProvider {
  readonly id = 'anthropic'
  readonly displayName = 'Anthropic'

  constructor(private readonly apiKey?: string) {}

  private getClient(): Anthropic {
    return new Anthropic({
      apiKey: this.apiKey ?? process.env.ANTHROPIC_API_KEY,
    })
  }

  async listModels(): Promise<ModelInfo[]> {
    return MODELS
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const client = this.getClient()
    const messages = translateMessagesToAnthropic(request.messages)

    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: request.model,
      max_tokens: request.maxTokens ?? 8192,
      messages,
    }

    if (request.system) {
      params.system = request.system
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool['input_schema'],
      }))
    }

    if (request.temperature !== undefined) {
      params.temperature = request.temperature
    }

    const response = await client.messages.create(params, {
      signal: request.abortSignal,
    })

    return {
      id: response.id,
      model: response.model,
      content: translateResponseContent(response.content),
      stopReason: response.stop_reason ?? 'end_turn',
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        cacheReadTokens: (response.usage as { cache_read_input_tokens?: number })
          .cache_read_input_tokens,
      },
    }
  }

  async *stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent> {
    const client = this.getClient()
    const messages = translateMessagesToAnthropic(request.messages)

    const params: Anthropic.MessageStreamParams = {
      model: request.model,
      max_tokens: request.maxTokens ?? 8192,
      messages,
    }

    if (request.system) {
      params.system = request.system
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool['input_schema'],
      }))
    }

    if (request.temperature !== undefined) {
      params.temperature = request.temperature
    }

    const stream = client.messages.stream(params, {
      signal: request.abortSignal,
    })

    // Track content block indices for tool_use
    const contentBlockMeta = new Map<number, { id: string; name: string }>()

    for await (const event of stream) {
      if (event.type === 'message_start') {
        if (event.message.usage) {
          yield {
            type: 'usage',
            usage: {
              inputTokens: event.message.usage.input_tokens,
              outputTokens: event.message.usage.output_tokens,
            },
          }
        }
      } else if (event.type === 'content_block_start') {
        if (event.content_block.type === 'tool_use') {
          contentBlockMeta.set(event.index, {
            id: event.content_block.id,
            name: event.content_block.name,
          })
          yield {
            type: 'tool_use_start',
            index: event.index,
            id: event.content_block.id,
            name: event.content_block.name,
          }
        } else if (event.content_block.type === 'thinking') {
          // thinking block start — no special event needed, deltas will come
        }
      } else if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield {
            type: 'text_delta',
            index: event.index,
            delta: event.delta.text,
          }
        } else if (event.delta.type === 'input_json_delta') {
          yield {
            type: 'tool_input_delta',
            index: event.index,
            delta: event.delta.partial_json,
          }
        } else if (event.delta.type === 'thinking_delta') {
          yield {
            type: 'thinking_delta',
            index: event.index,
            delta: event.delta.thinking,
          }
        }
      } else if (event.type === 'message_delta') {
        if (event.usage) {
          yield {
            type: 'usage',
            usage: {
              inputTokens: 0,
              outputTokens: event.usage.output_tokens,
            },
          }
        }
      } else if (event.type === 'message_stop') {
        yield { type: 'message_stop' }
      }
    }
  }

  async countTokens(messages: Message[], model: string): Promise<number> {
    const client = this.getClient()
    const translated = translateMessagesToAnthropic(messages)

    const response = await client.messages.countTokens({
      model,
      messages: translated,
    })

    return response.input_tokens
  }
}
