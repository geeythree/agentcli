import { EventEmitter } from 'node:events'
import type { Message, ModelProvider } from '@agentcli/sdk'
import { MessageBus } from '../bus/message-bus.js'
import type { ProviderRegistry } from '../model/provider-registry.js'
import { PolicyEngine } from '../permission/policy-engine.js'
import type { PolicyRule } from '../permission/types.js'
import { Scheduler } from '../scheduler/scheduler.js'
import type { ToolRegistry } from '../tool/tool-registry.js'
import { AgentLoop } from './agent-loop.js'
import { ConversationHistory } from './history.js'
import type { SessionConfig, SessionEvent, SessionStatus } from './types.js'

export class Session {
  readonly id: string
  readonly events = new EventEmitter()

  private history: ConversationHistory
  private bus: MessageBus
  private policyEngine: PolicyEngine
  private scheduler: Scheduler
  private loop: AgentLoop
  private currentAbortController: AbortController | null = null
  private _status: SessionStatus = 'idle'

  constructor(
    readonly config: SessionConfig,
    deps: { providerRegistry: ProviderRegistry; toolRegistry: ToolRegistry },
  ) {
    this.id = config.id

    const provider = deps.providerRegistry.get(config.providerId)
    if (!provider) throw new Error(`Provider '${config.providerId}' not registered`)

    const fallbackProviders = (config.fallbackProviderIds ?? [])
      .map((id) => deps.providerRegistry.get(id))
      .filter((p): p is ModelProvider => p !== undefined)

    this.history = new ConversationHistory()
    this.bus = new MessageBus()
    this.policyEngine = new PolicyEngine(config.approvalMode, config.initialRules ?? [])

    this.scheduler = new Scheduler({
      toolRegistry: deps.toolRegistry,
      bus: this.bus,
      policyEngine: this.policyEngine,
      sessionId: config.id,
      workDir: config.workDir,
    })

    this.loop = new AgentLoop({
      provider,
      fallbackProviders,
      providerRegistry: deps.providerRegistry,
      model: config.model,
      scheduler: this.scheduler,
      history: this.history,
      toolRegistry: deps.toolRegistry,
      systemPrompt: config.systemPrompt,
      maxTurns: config.maxTurns,
      sessionId: config.id,
      onEvent: (event) => this.handleEvent(event),
    })
  }

  get status(): SessionStatus {
    return this._status
  }

  private handleEvent(event: SessionEvent): void {
    switch (event.type) {
      case 'user_message':
        this._status = 'streaming'
        break
      case 'assistant_text_delta':
        this._status = 'streaming'
        break
      case 'tool_calls_update':
        this._status = 'executing_tools'
        break
      case 'turn_complete':
        this._status = 'idle'
        break
      case 'error':
        this._status = 'error'
        break
    }
    this.events.emit(event.type, event.payload)
    this.events.emit('*', event)
  }

  async send(text: string, signal?: AbortSignal): Promise<void> {
    this.currentAbortController = new AbortController()
    const combinedSignal = signal
      ? AbortSignal.any([signal, this.currentAbortController.signal])
      : this.currentAbortController.signal

    const userMessage: Message = { role: 'user', content: [{ type: 'text', text }] }
    await this.loop.run(userMessage, combinedSignal)
    this.currentAbortController = null
  }

  interrupt(): void {
    this.currentAbortController?.abort()
  }

  getHistory(): Message[] {
    return this.history.getAll()
  }

  updateModel(providerId: string, modelId: string): void {
    ;(this.config as { providerId: string }).providerId = providerId
    ;(this.config as { model: string }).model = modelId
  }

  addRule(rule: PolicyRule): void {
    this.policyEngine.addRule(rule)
  }

  getBus(): MessageBus {
    return this.bus
  }

  clearHistory(): void {
    this.history.clear()
    this.handleEvent({ type: 'history_cleared', sessionId: this.id, payload: {} })
  }

  dispose(): void {
    this.interrupt()
    this.events.removeAllListeners()
  }
}
