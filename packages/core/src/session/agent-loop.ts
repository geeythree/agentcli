import type { ContentPart, Message, ModelProvider } from '@agentcli/sdk'
import { compressHistory } from '../context/compression.js'
import { TokenBudget } from '../context/token-budget.js'
import type { Scheduler } from '../scheduler/scheduler.js'
import type { ToolCallRequest } from '../scheduler/types.js'
import type { ToolRegistry } from '../tool/tool-registry.js'
import type { ConversationHistory } from './history.js'
import type { SessionEvent } from './types.js'

interface AgentLoopDeps {
  provider: ModelProvider
  model: string
  scheduler: Scheduler
  history: ConversationHistory
  toolRegistry: ToolRegistry
  systemPrompt?: string
  maxTurns?: number
  onEvent: (event: SessionEvent) => void
  sessionId: string
}

export class AgentLoop {
  constructor(private deps: AgentLoopDeps) {}

  async run(userMessage: Message, signal: AbortSignal): Promise<void> {
    const { provider, model, scheduler, history, toolRegistry, systemPrompt, sessionId, onEvent } =
      this.deps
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

      let assistantText = ''
      let assistantThinking = ''
      const toolUses: Array<ContentPart & { type: 'tool_use' }> = []
      let stopReason = 'end_turn'

      try {
        const stream = provider.stream({
          model,
          messages: history.getAll(),
          system: systemPrompt,
          tools: tools.length > 0 ? tools : undefined,
          abortSignal: signal,
        })

        // Map from stream index -> { id, name, argsBuffer }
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
              // Will process after loop
              break
          }
        }

        // Parse accumulated tool inputs into toolUses array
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

        stopReason = toolUses.length > 0 ? 'tool_use' : 'end_turn'
      } catch (err) {
        if (signal.aborted) break
        onEvent({
          type: 'error',
          sessionId,
          payload: { error: `Model error: ${err instanceof Error ? err.message : String(err)}` },
        })
        break
      }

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
      if (stopReason === 'end_turn' || toolUses.length === 0) break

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
}
