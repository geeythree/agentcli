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

const DEFAULT_BASE_URL = 'http://localhost:11434'

interface OllamaModelEntry {
  name: string
  modified_at: string
  size: number
}

export class OllamaProvider implements ModelProvider {
  readonly id = 'ollama'
  readonly displayName = 'Ollama (local)'

  constructor(private readonly baseURL: string = DEFAULT_BASE_URL) {}

  /** Returns true if Ollama is reachable at the configured base URL. */
  static async isAvailable(baseURL = DEFAULT_BASE_URL): Promise<boolean> {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 2000)
      const res = await fetch(`${baseURL}/api/tags`, { signal: controller.signal })
      clearTimeout(timeout)
      return res.ok
    } catch {
      return false
    }
  }

  private getClient(): OpenAI {
    return new OpenAI({
      apiKey: 'ollama', // Ollama doesn't need a real key
      baseURL: `${this.baseURL}/v1`,
    })
  }

  async listModels(): Promise<ModelInfo[]> {
    try {
      const res = await fetch(`${this.baseURL}/api/tags`)
      if (!res.ok) return []
      const data = (await res.json()) as { models?: OllamaModelEntry[] }
      return (data.models ?? []).map((m) => ({
        id: m.name,
        displayName: m.name,
        contextWindow: 128000,
        supportsToolUse: true,
        supportsVision: false,
        supportsThinking: false,
      }))
    } catch {
      return []
    }
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const client = this.getClient()
    const messages = translateMessages(request.messages)
    if (request.system) messages.unshift({ role: 'system', content: request.system })

    const params: OpenAI.ChatCompletionCreateParamsNonStreaming = {
      model: request.model,
      messages,
      stream: false,
    }

    if (request.maxTokens) params.max_tokens = request.maxTokens
    if (request.temperature !== undefined) params.temperature = request.temperature
    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        type: 'function' as const,
        function: { name: t.name, description: t.description, parameters: t.inputSchema },
      }))
    }

    const response = await client.chat.completions.create(params, {
      signal: request.abortSignal,
    })

    return translateResponse(response)
  }

  async *stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent> {
    const client = this.getClient()
    const messages = translateMessages(request.messages)
    if (request.system) messages.unshift({ role: 'system', content: request.system })

    const params: OpenAI.ChatCompletionCreateParamsStreaming = {
      model: request.model,
      messages,
      stream: true,
    }

    if (request.maxTokens) params.max_tokens = request.maxTokens
    if (request.temperature !== undefined) params.temperature = request.temperature
    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => ({
        type: 'function' as const,
        function: { name: t.name, description: t.description, parameters: t.inputSchema },
      }))
    }

    const streamResp = await client.chat.completions.create(params, {
      signal: request.abortSignal,
    })

    const toolCallAccumulators = new Map<number, { id: string; name: string; argsBuffer: string }>()
    const toolCallEmitted = new Set<number>()

    for await (const chunk of streamResp) {
      const choice = chunk.choices[0]

      if (choice?.delta.content) {
        yield { type: 'text_delta', delta: choice.delta.content }
      }

      if (choice?.delta.tool_calls) {
        for (const tc of choice.delta.tool_calls) {
          const idx = tc.index
          if (!toolCallAccumulators.has(idx)) {
            toolCallAccumulators.set(idx, { id: tc.id ?? '', name: tc.function?.name ?? '', argsBuffer: '' })
          }
          const acc = toolCallAccumulators.get(idx)!
          if (tc.id) acc.id = tc.id
          if (tc.function?.name) acc.name += tc.function.name
          if (tc.function?.arguments) acc.argsBuffer += tc.function.arguments

          if (!toolCallEmitted.has(idx) && acc.id && acc.name) {
            toolCallEmitted.add(idx)
            yield { type: 'tool_use_start', index: idx, id: acc.id, name: acc.name }
          }
          if (tc.function?.arguments) {
            yield { type: 'tool_input_delta', index: idx, delta: tc.function.arguments }
          }
        }
      }

      if (choice?.finish_reason) {
        yield { type: 'message_stop' }
      }
    }
  }

  async countTokens(messages: Message[], _model: string): Promise<number> {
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

function translateMessages(messages: Message[]): OpenAI.ChatCompletionMessageParam[] {
  const result: OpenAI.ChatCompletionMessageParam[] = []
  for (const msg of messages) {
    if (msg.role === 'user') {
      const toolResults = msg.content.filter(
        (p): p is ContentPart & { type: 'tool_result' } => p.type === 'tool_result',
      )
      const nonToolResults = msg.content.filter((p) => p.type !== 'tool_result')

      for (const tr of toolResults) {
        result.push({ role: 'tool', tool_call_id: tr.tool_use_id, content: tr.content })
      }
      if (nonToolResults.length > 0) {
        const text = nonToolResults
          .map((p) => (p.type === 'text' ? p.text : JSON.stringify(p)))
          .join('\n')
        result.push({ role: 'user', content: text })
      }
    } else {
      const textParts = msg.content.filter(
        (p): p is ContentPart & { type: 'text' } => p.type === 'text',
      )
      const toolUseParts = msg.content.filter(
        (p): p is ContentPart & { type: 'tool_use' } => p.type === 'tool_use',
      )
      const assistantMsg: OpenAI.ChatCompletionAssistantMessageParam = { role: 'assistant' }
      if (textParts.length > 0) assistantMsg.content = textParts.map((p) => p.text).join('\n')
      if (toolUseParts.length > 0) {
        assistantMsg.tool_calls = toolUseParts.map((p) => ({
          id: p.id,
          type: 'function' as const,
          function: { name: p.name, arguments: JSON.stringify(p.input) },
        }))
      }
      result.push(assistantMsg)
    }
  }
  return result
}

function translateResponse(response: OpenAI.ChatCompletion): ModelResponse {
  const choice = response.choices[0]
  const content: ContentPart[] = []

  if (choice?.message.content) content.push({ type: 'text', text: choice.message.content })
  if (choice?.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      let input: Record<string, unknown> = {}
      try { input = JSON.parse(tc.function.arguments) } catch { /* leave empty */ }
      content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input })
    }
  }

  const finishReason = choice?.finish_reason
  let stopReason = 'end_turn'
  if (finishReason === 'tool_calls') stopReason = 'tool_use'
  else if (finishReason === 'length') stopReason = 'max_tokens'

  return {
    id: response.id,
    model: response.model,
    content,
    stopReason,
    usage: {
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    },
  }
}
