import type {
  ContentPart,
  Message,
  ModelInfo,
  ModelProvider,
  ModelRequest,
  ModelResponse,
  ModelStreamEvent,
} from '@agentcli/sdk'
import { GoogleGenAI } from '@google/genai'

const MODELS: ModelInfo[] = [
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    contextWindow: 1048576,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: true,
  },
  {
    id: 'gemini-2.0-flash',
    displayName: 'Gemini 2.0 Flash',
    contextWindow: 1048576,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
  {
    id: 'gemini-1.5-pro',
    displayName: 'Gemini 1.5 Pro',
    contextWindow: 2097152,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
  {
    id: 'gemini-1.5-flash',
    displayName: 'Gemini 1.5 Flash',
    contextWindow: 1048576,
    supportsToolUse: true,
    supportsVision: true,
    supportsThinking: false,
  },
]

type GeminiPart = {
  text?: string
  functionCall?: { name: string; args: Record<string, unknown> }
  functionResponse?: { name: string; response: Record<string, unknown> }
  thought?: boolean
}

type GeminiContent = {
  role: string
  parts: GeminiPart[]
}

function translateMessagesToGemini(messages: Message[]): GeminiContent[] {
  const result: GeminiContent[] = []

  for (const msg of messages) {
    const role = msg.role === 'user' ? 'user' : 'model'
    const parts: GeminiPart[] = []

    for (const part of msg.content) {
      switch (part.type) {
        case 'text':
          parts.push({ text: part.text })
          break
        case 'tool_use':
          parts.push({
            functionCall: {
              name: part.name,
              args: part.input as Record<string, unknown>,
            },
          })
          break
        case 'tool_result':
          // Tool results become a user message with functionResponse
          result.push({
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name: part.tool_use_id,
                  response: { output: part.content },
                },
              },
            ],
          })
          continue
        case 'thinking':
          parts.push({ thought: true, text: part.thinking })
          break
      }
    }

    if (parts.length > 0) {
      result.push({ role, parts })
    }
  }

  return result
}

function translateGeminiResponse(response: {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] }
    finishReason?: string
  }>
  usageMetadata?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
  }
}): { content: ContentPart[]; stopReason: string; inputTokens: number; outputTokens: number } {
  const content: ContentPart[] = []
  const candidate = response.candidates?.[0]

  if (candidate?.content?.parts) {
    for (const part of candidate.content.parts) {
      if (part.functionCall) {
        content.push({
          type: 'tool_use',
          id: `${part.functionCall.name}_${Date.now()}`,
          name: part.functionCall.name,
          input: part.functionCall.args,
        })
      } else if (part.thought && part.text) {
        content.push({ type: 'thinking', thinking: part.text })
      } else if (part.text) {
        content.push({ type: 'text', text: part.text })
      }
    }
  }

  const finishReason = candidate?.finishReason ?? 'STOP'
  let stopReason = 'end_turn'
  if (finishReason === 'STOP') stopReason = 'end_turn'
  else if (finishReason === 'MAX_TOKENS') stopReason = 'max_tokens'
  else if (finishReason === 'TOOL_USE' || content.some((p) => p.type === 'tool_use'))
    stopReason = 'tool_use'

  return {
    content,
    stopReason,
    inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
  }
}

export class GoogleProvider implements ModelProvider {
  readonly id = 'google'
  readonly displayName = 'Google'

  constructor(private readonly apiKey?: string) {}

  private getClient(): GoogleGenAI {
    return new GoogleGenAI({ apiKey: this.apiKey ?? process.env.GEMINI_API_KEY })
  }

  async listModels(): Promise<ModelInfo[]> {
    return MODELS
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const client = this.getClient()
    const contents = translateMessagesToGemini(request.messages)

    const generateConfig: Record<string, unknown> = {
      model: request.model,
      contents,
    }

    if (request.system) {
      generateConfig.systemInstruction = request.system
    }

    if (request.tools && request.tools.length > 0) {
      generateConfig.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          })),
        },
      ]
    }

    if (request.maxTokens) {
      generateConfig.generationConfig = { maxOutputTokens: request.maxTokens }
    }

    const response = await client.models.generateContent(
      generateConfig as unknown as Parameters<typeof client.models.generateContent>[0],
    )

    const translated = translateGeminiResponse(
      response as Parameters<typeof translateGeminiResponse>[0],
    )

    return {
      id: `gemini-${Date.now()}`,
      model: request.model,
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
    const contents = translateMessagesToGemini(request.messages)

    const generateConfig: Record<string, unknown> = {
      model: request.model,
      contents,
    }

    if (request.system) {
      generateConfig.systemInstruction = request.system
    }

    if (request.tools && request.tools.length > 0) {
      generateConfig.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          })),
        },
      ]
    }

    if (request.maxTokens) {
      generateConfig.generationConfig = { maxOutputTokens: request.maxTokens }
    }

    const streamResponse = await client.models.generateContentStream(
      generateConfig as unknown as Parameters<typeof client.models.generateContentStream>[0],
    )

    let toolIndex = 0

    for await (const chunk of streamResponse) {
      const candidate = (chunk as { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> })
        .candidates?.[0]
      if (!candidate?.content?.parts) continue

      for (const part of candidate.content.parts) {
        if (part.functionCall) {
          yield {
            type: 'tool_use_start',
            index: toolIndex,
            id: `${part.functionCall.name}_${Date.now()}`,
            name: part.functionCall.name,
          }
          yield {
            type: 'tool_input_delta',
            index: toolIndex,
            delta: JSON.stringify(part.functionCall.args),
          }
          toolIndex++
        } else if (part.thought && part.text) {
          yield { type: 'thinking_delta', delta: part.text }
        } else if (part.text) {
          yield { type: 'text_delta', delta: part.text }
        }
      }

      const usageMeta = (
        chunk as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }
      ).usageMetadata
      if (usageMeta) {
        yield {
          type: 'usage',
          usage: {
            inputTokens: usageMeta.promptTokenCount ?? 0,
            outputTokens: usageMeta.candidatesTokenCount ?? 0,
          },
        }
      }
    }

    yield { type: 'message_stop' }
  }

  async countTokens(messages: Message[], model: string): Promise<number> {
    const client = this.getClient()
    const contents = translateMessagesToGemini(messages)

    const response = await client.models.countTokens({ model, contents })

    return (response as { totalTokens?: number }).totalTokens ?? 0
  }
}
