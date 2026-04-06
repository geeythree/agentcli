import type { ToolContext } from '@agentcli/sdk'
import type { MessageBus } from '../bus/message-bus.js'
import { BusMessageType } from '../bus/types.js'
import type { PolicyEngine } from '../permission/policy-engine.js'
import { PolicyDecision } from '../permission/types.js'
import type { ToolRegistry } from '../tool/tool-registry.js'
import { ToolExecutor } from './tool-executor.js'
import {
  type CompletedToolCall,
  type ToolCallRequest,
  type ToolCallResult,
  type ToolCallSnapshot,
  ToolCallStatus,
} from './types.js'

interface SchedulerDeps {
  toolRegistry: ToolRegistry
  bus: MessageBus
  policyEngine: PolicyEngine
  sessionId: string
  workDir: string
}

export class Scheduler {
  private executor = new ToolExecutor()

  constructor(private deps: SchedulerDeps) {}

  async schedule(requests: ToolCallRequest[], signal: AbortSignal): Promise<CompletedToolCall[]> {
    const snapshots = new Map<string, ToolCallSnapshot>()
    const results: CompletedToolCall[] = []

    // Initialize snapshots
    for (const req of requests) {
      snapshots.set(req.id, {
        id: req.id,
        toolName: req.toolName,
        status: ToolCallStatus.Validating,
      })
    }
    this.emitUpdate(snapshots)

    // Process each request (in parallel)
    await Promise.all(requests.map((req) => this.processOne(req, snapshots, results, signal)))

    return results
  }

  private async processOne(
    request: ToolCallRequest,
    snapshots: Map<string, ToolCallSnapshot>,
    results: CompletedToolCall[],
    signal: AbortSignal,
  ): Promise<void> {
    const { toolRegistry, bus, policyEngine, sessionId, workDir } = this.deps

    const update = (patch: Partial<ToolCallSnapshot>) => {
      const current = snapshots.get(request.id)!
      snapshots.set(request.id, { ...current, ...patch })
      this.emitUpdate(snapshots)
    }

    // 1. Look up tool
    const tool = toolRegistry.get(request.toolName)
    if (!tool) {
      const result: ToolCallResult = {
        id: request.id,
        toolName: request.toolName,
        content: `Tool '${request.toolName}' not found`,
        isError: true,
      }
      update({ status: ToolCallStatus.Error, result })
      results.push({ ...snapshots.get(request.id)!, status: ToolCallStatus.Error, result })
      return
    }

    // 2. Create invocation
    const ctx: ToolContext = { sessionId, workDir }
    const invocationOrError = tool.createInvocation(request.args, ctx)
    if ('error' in invocationOrError) {
      const result: ToolCallResult = {
        id: request.id,
        toolName: request.toolName,
        content: invocationOrError.error,
        isError: true,
      }
      update({ status: ToolCallStatus.Error, result })
      results.push({ ...snapshots.get(request.id)!, status: ToolCallStatus.Error, result })
      return
    }

    const invocation = invocationOrError
    update({ status: ToolCallStatus.Scheduled, description: invocation.getDescription() })

    // 3. Policy check
    const decision = policyEngine.check(request.toolName, tool.meta.annotations)

    if (decision === PolicyDecision.DENY) {
      const result: ToolCallResult = {
        id: request.id,
        toolName: request.toolName,
        content: `Tool '${request.toolName}' denied by policy`,
        isError: true,
      }
      update({ status: ToolCallStatus.Cancelled, result })
      results.push({ ...snapshots.get(request.id)!, status: ToolCallStatus.Cancelled, result })
      return
    }

    if (decision === PolicyDecision.ASK_USER) {
      // Get confirmation details from the invocation
      const details = await invocation.shouldConfirmExecute(signal)

      if (details !== false) {
        update({ status: ToolCallStatus.AwaitingApproval })
        try {
          const response = await bus.request({
            type: BusMessageType.TOOL_APPROVAL_REQUEST,
            sessionId,
            toolName: request.toolName,
            details,
          })

          if (response.outcome === 'deny') {
            const result: ToolCallResult = {
              id: request.id,
              toolName: request.toolName,
              content: 'User denied execution',
              isError: true,
            }
            update({ status: ToolCallStatus.Cancelled, result })
            results.push({
              ...snapshots.get(request.id)!,
              status: ToolCallStatus.Cancelled,
              result,
            })
            return
          }
          // proceed_once or proceed_always — continue
        } catch {
          const result: ToolCallResult = {
            id: request.id,
            toolName: request.toolName,
            content: 'Approval timed out',
            isError: true,
          }
          update({ status: ToolCallStatus.Cancelled, result })
          results.push({
            ...snapshots.get(request.id)!,
            status: ToolCallStatus.Cancelled,
            result,
          })
          return
        }
      }
    }

    if (signal.aborted) {
      const result: ToolCallResult = {
        id: request.id,
        toolName: request.toolName,
        content: 'Cancelled',
        isError: true,
      }
      update({ status: ToolCallStatus.Cancelled, result })
      results.push({ ...snapshots.get(request.id)!, status: ToolCallStatus.Cancelled, result })
      return
    }

    // 4. Execute
    const startTime = Date.now()
    update({ status: ToolCallStatus.Executing })

    const toolResult = await this.executor.execute(invocation, signal, (chunk) => {
      const current = snapshots.get(request.id)!
      const existingOutput = current.liveOutput ?? ''
      update({ liveOutput: chunk.append ? existingOutput + chunk.text : chunk.text })
    })

    const durationMs = Date.now() - startTime
    const callResult: ToolCallResult = {
      id: request.id,
      toolName: request.toolName,
      content: toolResult.content,
      isError: toolResult.isError ?? false,
    }

    const finalStatus = toolResult.isError ? ToolCallStatus.Error : ToolCallStatus.Success
    update({ status: finalStatus, result: callResult, durationMs })
    results.push({
      ...snapshots.get(request.id)!,
      status: finalStatus,
      result: callResult,
      durationMs,
    })
  }

  private emitUpdate(snapshots: Map<string, ToolCallSnapshot>): void {
    this.deps.bus.publish({
      type: BusMessageType.TOOL_CALLS_UPDATE,
      sessionId: this.deps.sessionId,
      toolCalls: Array.from(snapshots.values()),
    })
  }
}
