import type {
  ContentPart,
  Message,
  ModelInfo,
  ModelProvider,
  ModelRequest,
  ModelResponse,
  ModelStreamEvent,
} from '@agentcli/sdk'
import OpenAI from 'openai'

const DEFAULT_MODELS: ModelInfo[] = [
  {
    id: 'gpt-4o',
    displayName: 'GPT-4o',
    contextWindow: 128000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
  {
    id: 'gpt-4o-mini',
    displayName: 'GPT-4o Mini',
    contextWindow: 128000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
  {
    id: 'gpt-4-turbo',
    displayName: 'GPT-4 Turbo',
    contextWindow: 128000,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
  {
    id: 'o1',
    displayName: 'o1',
    contextWindow: 128000,
    supportsToolUse: true,
    supportsVision: false,
    supportsThinking: true,
  },
  {
    id: 'o1-mini',
    displayName: 'o1 Mini',
    contextWindow: 128000,
    supportsToolUse: false,
    supportsVision: false,
    supportsThinking: true,
  },
]

function translateMessagesToOpenAI(messages: Message[]): OpenAI.ChatCompletionMessageParam[] {
  const result: OpenAI.ChatCompletionMessageParam[] = []

  for (const msg of messages) {
    if (msg.role === 'user') {
      // Check for tool results
      const toolResults = msg.content.filter(
        (p): p is ContentPart & { type: 'tool_result' } => p.type === 'tool_result',
      )
      const nonToolResults = msg.content.filter((p) => p.type !== 'tool_result')

      // Emit tool result messages first
      for (const tr of toolResults) {
        result.push({
          role: 'tool',
          tool_call_id: tr.tool_use_id,
          content: tr.content,
        })
      }

      // Then any remaining user content
      if (nonToolResults.length > 0) {
        const contentParts = nonToolResults.map((p) => {
          if (p.type === 'text') {
            return { type: 'text' as const, text: p.text }
          }
          return { type: 'text' as const, text: JSON.stringify(p) }
        })

        if (contentParts.length === 1 && contentParts[0]!.type === 'text') {
          result.push({ role: 'user', content: contentParts[0]!.text })
        } else {
          result.push({ role: 'user', content: contentParts })
        }
      }
    } else {
      // assistant
      const textParts = msg.content.filter(
        (p): p is ContentPart & { type: 'text' } => p.type === 'text',
      )
      const toolUseParts = msg.content.filter(
        (p): p is ContentPart & { type: 'tool_use' } => p.type === 'tool_use',
      )

      const assistantMsg: OpenAI.ChatCompletionAssistantMessageParam = {
        role: 'assistant',
      }

      if (textParts.length > 0) {
        assistantMsg.content = textParts.map((p) => p.text).join('\n')
      }

      if (toolUseParts.length > 0) {
        assistantMsg.tool_calls = toolUseParts.map((p) => ({
          id: p.id,
          type: 'function' as const,
          function: {
            name: p.name,
            arguments: JSON.stringify(p.input),
          },
        }))
      }

      result.push(assistantMsg)
    }
  }

  return result
}

function translateOpenAIResponse(response: OpenAI.ChatCompletion): {
  content: ContentPart[]
  stopReason: string
  inputTokens: number
  outputTokens: number
} {
  const choice = response.choices[0]
  const content: ContentPart[] = []

  if (choice?.message.content) {
    content.push({ type: 'text', text: choice.message.content })
  }

  if (choice?.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      let input: Record<string, unknown> = {}
      try {
        input = JSON.parse(tc.function.arguments)
      } catch {
        // leave empty
      }
      content.push({
        type: 'tool_use',
        id: tc.id,
        name: tc.function.name,
        input,
      })
    }
  }

  const finishReason = choice?.finish_reason
  let stopReason = 'end_turn'
  if (finishReason === 'tool_calls') stopReason = 'tool_use'
  else if (finishReason === 'length') stopReason = 'max_tokens'
  else if (finishReason === 'stop') stopReason = 'end_turn'

  return {
    content,
    stopReason,
    inputTokens: response.usage?.prompt_tokens ?? 0,
    outputTokens: response.usage?.completion_tokens ?? 0,
  }
}

export class OpenAICompatProvider implements ModelProvider {
  readonly id: string
  readonly displayName: string

  constructor(
    private opts: {
      apiKey?: string
      baseURL?: string
      providerName?: string
      modelIds?: string[]
    },
  ) {
    this.id = 'openai'
    this.displayName = opts.providerName ?? 'OpenAI'
  }

  private getClient(): OpenAI {
    return new OpenAI({
      apiKey: this.opts.apiKey ?? process.env.OPENAI_API_KEY,
      baseURL: this.opts.baseURL,
    })
  }

  async listModels(): Promise<ModelInfo[]> {
    if (this.opts.modelIds && this.opts.modelIds.length > 0) {
      return this.opts.modelIds.map((id) => ({
        id,
        displayName: id,
        contextWindow: 128000,
        supportsToolUse: true,
        supportsVision: false,
        supportsThinking: false,
      }))
    }
    return DEFAULT_MODELS
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const client = this.getClient()
    const messages = translateMessagesToOpenAI(request.messages)

    const params: OpenAI.ChatCompletionCreateParamsNonStreaming = {
      model: request.model,
      messages,
      stream: false,
    }

    if (request.maxTokens) {
      params.max_tokens = request.maxTokens
    }

    if (request.temperature !== undefined) {
      params.temperature = request.temperature
    }

    if (request.system) {
      messages.unshift({ role: 'system', content: request.system })
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      }))
    }

    const response = await client.chat.completions.create(params, {
      signal: request.abortSignal,
    })

    const translated = translateOpenAIResponse(response)

    return {
      id: response.id,
      model: response.model,
      content: translated.content,
      stopReason: translated.stopReason,
      usage: {
        inputTokens: translated.inputTokens,
        outputTokens: translated.outputTokens,
      },
    }
  }

  async *stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent> {
    const client = this.getClient()

    const allMessages = translateMessagesToOpenAI(request.messages)
    if (request.system) {
      allMessages.unshift({ role: 'system', content: request.system })
    }

    const params: OpenAI.ChatCompletionCreateParamsStreaming = {
      model: request.model,
      messages: allMessages,
      stream: true,
      stream_options: { include_usage: true },
    }

    if (request.maxTokens) {
      params.max_tokens = request.maxTokens
    }

    if (request.temperature !== undefined) {
      params.temperature = request.temperature
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      }))
    }

    const stream = await client.chat.completions.create(params, {
      signal: request.abortSignal,
    })

    // Track tool call accumulation
    const toolCallAccumulators = new Map<number, { id: string; name: string; argsBuffer: string }>()
    const toolCallEmitted = new Set<number>()

    for await (const chunk of stream) {
      const choice = chunk.choices[0]

      if (choice?.delta.content) {
        yield { type: 'text_delta', delta: choice.delta.content }
      }

      if (choice?.delta.tool_calls) {
        for (const tc of choice.delta.tool_calls) {
          const idx = tc.index

          if (!toolCallAccumulators.has(idx)) {
            toolCallAccumulators.set(idx, {
              id: tc.id ?? '',
              name: tc.function?.name ?? '',
              argsBuffer: '',
            })
          }

          const acc = toolCallAccumulators.get(idx)!

          if (tc.id) acc.id = tc.id
          if (tc.function?.name) acc.name += tc.function.name
          if (tc.function?.arguments) acc.argsBuffer += tc.function.arguments

          // Emit tool_use_start on first chunk for this index
          if (!toolCallEmitted.has(idx) && acc.id && acc.name) {
            toolCallEmitted.add(idx)
            yield {
              type: 'tool_use_start',
              index: idx,
              id: acc.id,
              name: acc.name,
            }
          }

          if (tc.function?.arguments) {
            yield {
              type: 'tool_input_delta',
              index: idx,
              delta: tc.function.arguments,
            }
          }
        }
      }

      if (chunk.usage) {
        yield {
          type: 'usage',
          usage: {
            inputTokens: chunk.usage.prompt_tokens,
            outputTokens: chunk.usage.completion_tokens,
          },
        }
      }

      if (choice?.finish_reason) {
        yield { type: 'message_stop' }
      }
    }
  }

  async countTokens(messages: Message[], _model: string): Promise<number> {
    // Rough estimate: ~4 chars per token
    const totalChars = messages
      .flatMap((m) => m.content)
      .map((p) => {
        if (p.type === 'text') return p.text.length
        if (p.type === 'tool_use') return JSON.stringify(p.input).length
        if (p.type === 'tool_result') return p.content.length
        if (p.type === 'thinking') return p.thinking.length
        return 0
      })
      .reduce((a, b) => a + b, 0)

    return Math.ceil(totalChars / 4)
  }
}
