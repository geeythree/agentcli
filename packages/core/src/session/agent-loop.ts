import type { ContentPart, Message, ModelProvider, ModelRequest, ModelStreamEvent } from '@agentcli/sdk'
import { compressHistory } from '../context/compression.js'
import { TokenBudget } from '../context/token-budget.js'
import type { ProviderRegistry } from '../model/provider-registry.js'
import { getErrorStatus, hedgedStream, withRetryStream } from '../model/retry.js'
import type { Scheduler } from '../scheduler/scheduler.js'
import type { ToolCallRequest } from '../scheduler/types.js'
import type { ToolRegistry } from '../tool/tool-registry.js'
import type { ConversationHistory } from './history.js'
import type { SessionEvent } from './types.js'

const HEDGE_AFTER_MS = 3_000

interface AgentLoopDeps {
  provider: ModelProvider
  fallbackProviders?: ModelProvider[]
  providerRegistry?: ProviderRegistry
  model: string
  scheduler: Scheduler
  history: ConversationHistory
  toolRegistry: ToolRegistry
  systemPrompt?: string
  maxTurns?: number
  onEvent: (event: SessionEvent) => void
  sessionId: string
}

interface TurnResult {
  assistantText: string
  assistantThinking: string
  toolUses: Array<ContentPart & { type: 'tool_use' }>
}

export class AgentLoop {
  constructor(private deps: AgentLoopDeps) {}

  async run(userMessage: Message, signal: AbortSignal): Promise<void> {
    const {
      provider,
      fallbackProviders = [],
      providerRegistry,
      model,
      scheduler,
      history,
      toolRegistry,
      systemPrompt,
      sessionId,
      onEvent,
    } = this.deps
    const maxTurns = this.deps.maxTurns ?? 20

    const models = await provider.listModels()
    const modelInfo = models.find((m) => m.id === model)
    const budget = new TokenBudget(modelInfo?.contextWindow ?? 200_000)

    history.add(userMessage)
    onEvent({ type: 'user_message', sessionId, payload: { message: userMessage } })

    for (let turn = 0; turn < maxTurns; turn++) {
      if (signal.aborted) break

      const tools = toolRegistry.getSchemas()
      const messages = history.getAll()

      const usage = budget.getUsage()
      if (usage.percentUsed > 90) {
        history.replace(compressHistory(messages))
        onEvent({ type: 'context_compressed', sessionId, payload: { usage } })
      } else if (usage.percentUsed > 75) {
        onEvent({ type: 'context_pressure', sessionId, payload: { usage } })
      }

      const request: ModelRequest = {
        model,
        messages: history.getAll(),
        system: systemPrompt,
        tools: tools.length > 0 ? tools : undefined,
      }

      // Build ordered provider list, skipping degraded ones (but always keep at least one)
      const allProviders = [provider, ...fallbackProviders]
      const available = allProviders.filter((p) => !providerRegistry?.isDegraded(p.id))
      if (available.length === 0) available.push(provider)

      let turnResult: TurnResult | undefined
      let turnSuccess = false

      for (let pi = 0; pi < available.length; pi++) {
        const currentProvider = available[pi]

        try {
          const stream = this.buildStream(
            currentProvider,
            pi,
            available,
            request,
            signal,
            sessionId,
            onEvent,
          )

          turnResult = await this.consumeStream(stream, signal, budget, sessionId, onEvent)
          providerRegistry?.recordSuccess(currentProvider.id)
          turnSuccess = true
          break
        } catch (err) {
          if (signal.aborted) break

          const status = getErrorStatus(err)
          providerRegistry?.recordFailure(currentProvider.id, status)

          if (pi < available.length - 1) {
            onEvent({
              type: 'provider_fallback',
              sessionId,
              payload: {
                fromProvider: currentProvider.id,
                toProvider: available[pi + 1].id,
                error: err instanceof Error ? err.message : String(err),
              },
            })
          }
        }
      }

      if (signal.aborted) break

      if (!turnSuccess || !turnResult) {
        onEvent({
          type: 'error',
          sessionId,
          payload: { error: 'All providers exhausted' },
        })
        break
      }

      const { assistantText, assistantThinking, toolUses } = turnResult

      // Build and add assistant message
      const assistantContent: ContentPart[] = []
      if (assistantThinking) {
        assistantContent.push({ type: 'thinking', thinking: assistantThinking })
      }
      if (assistantText) {
        assistantContent.push({ type: 'text', text: assistantText })
      }
      for (const tu of toolUses) {
        assistantContent.push(tu)
      }

      const assistantMessage: Message = { role: 'assistant', content: assistantContent }
      history.add(assistantMessage)
      onEvent({
        type: 'assistant_message_complete',
        sessionId,
        payload: { message: assistantMessage },
      })

      // If no tool calls, we're done
      if (toolUses.length === 0) break

      // Execute tool calls
      const requests: ToolCallRequest[] = toolUses.map((p) => ({
        id: p.id,
        toolName: p.name,
        args: p.input as Record<string, unknown>,
      }))

      const completed = await scheduler.schedule(requests, signal)
      onEvent({ type: 'tool_calls_update', sessionId, payload: { toolCalls: completed } })

      if (completed.length > 0) {
        const toolResultMsg = history.buildToolResultMessage(completed)
        history.add(toolResultMsg)
      }
    }

    onEvent({ type: 'turn_complete', sessionId, payload: {} })
  }

  /** Build a stream for the given provider, applying retry and hedge where applicable. */
  private buildStream(
    currentProvider: ModelProvider,
    providerIndex: number,
    available: ModelProvider[],
    request: ModelRequest,
    signal: AbortSignal,
    sessionId: string,
    onEvent: (event: SessionEvent) => void,
  ): AsyncGenerator<ModelStreamEvent> {
    const onRetry = (attempt: number, err: unknown) => {
      onEvent({
        type: 'provider_retry',
        sessionId,
        payload: {
          providerId: currentProvider.id,
          attempt,
          error: err instanceof Error ? err.message : String(err),
        },
      })
    }

    // If this is the primary and there's a next provider, use a latency hedge
    if (providerIndex === 0 && available.length > 1) {
      const nextProvider = available[1]
      return hedgedStream(
        (sig) =>
          withRetryStream(
            () => currentProvider.stream({ ...request, abortSignal: sig }),
            3,
            onRetry,
          ),
        (sig) => nextProvider.stream({ ...request, abortSignal: sig }),
        signal,
        HEDGE_AFTER_MS,
        () => {
          onEvent({
            type: 'provider_fallback',
            sessionId,
            payload: {
              fromProvider: currentProvider.id,
              toProvider: nextProvider.id,
              reason: 'latency_hedge',
            },
          })
        },
      )
    }

    // Non-primary providers: single attempt (no retry, no hedge)
    return currentProvider.stream({ ...request, abortSignal: signal })
  }

  /** Consume a stream, handling all event types and returning accumulated results. */
  private async consumeStream(
    stream: AsyncGenerator<ModelStreamEvent>,
    signal: AbortSignal,
    budget: TokenBudget,
    sessionId: string,
    onEvent: (event: SessionEvent) => void,
  ): Promise<TurnResult> {
    let assistantText = ''
    let assistantThinking = ''
    const toolUses: Array<ContentPart & { type: 'tool_use' }> = []
    const toolInputBuffers = new Map<number, { id: string; name: string; argsBuffer: string }>()

    for await (const event of stream) {
      if (signal.aborted) break

      switch (event.type) {
        case 'text_delta':
          assistantText += event.delta ?? ''
          onEvent({
            type: 'assistant_text_delta',
            sessionId,
            payload: { text: event.delta ?? '' },
          })
          break

        case 'thinking_delta':
          assistantThinking += event.delta ?? ''
          onEvent({
            type: 'assistant_thinking_delta',
            sessionId,
            payload: { thinking: event.delta ?? '' },
          })
          break

        case 'tool_use_start':
          if (event.index !== undefined && event.id && event.name) {
            toolInputBuffers.set(event.index, {
              id: event.id,
              name: event.name,
              argsBuffer: '',
            })
          }
          break

        case 'tool_input_delta':
          if (event.index !== undefined) {
            const acc = toolInputBuffers.get(event.index)
            if (acc) {
              acc.argsBuffer += event.delta ?? ''
            }
          }
          break

        case 'usage':
          if (event.usage) {
            budget.track(event.usage.inputTokens, event.usage.outputTokens)
          }
          break

        case 'message_stop':
          break
      }
    }

    // Parse accumulated tool inputs
    for (const [, acc] of toolInputBuffers) {
      let input: Record<string, unknown> = {}
      try {
        input = JSON.parse(acc.argsBuffer)
      } catch {
        // leave empty
      }
      toolUses.push({
        type: 'tool_use',
        id: acc.id,
        name: acc.name,
        input,
      })
    }

    return { assistantText, assistantThinking, toolUses }
  }
}
