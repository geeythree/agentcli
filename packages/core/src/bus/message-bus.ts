import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import {
  type BusMessage,
  BusMessageType,
  type ToolApprovalRequest,
  type ToolApprovalResponse,
} from './types.js'

export class MessageBus extends EventEmitter {
  publish(message: BusMessage): void {
    this.emit(message.type, message)
  }

  subscribe<T extends BusMessage>(type: T['type'], listener: (msg: T) => void): () => void {
    this.on(type, listener as (msg: BusMessage) => void)
    return () => this.off(type, listener as (msg: BusMessage) => void)
  }

  async request(
    req: Omit<ToolApprovalRequest, 'correlationId'>,
    timeoutMs = 120_000,
  ): Promise<ToolApprovalResponse> {
    const correlationId = randomUUID()

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(BusMessageType.TOOL_APPROVAL_RESPONSE, handler)
        reject(new Error('Approval request timed out'))
      }, timeoutMs)

      const handler = (response: ToolApprovalResponse) => {
        if (response.correlationId === correlationId) {
          clearTimeout(timer)
          this.off(BusMessageType.TOOL_APPROVAL_RESPONSE, handler)
          resolve(response)
        }
      }

      this.on(BusMessageType.TOOL_APPROVAL_RESPONSE, handler)
      this.publish({
        ...req,
        correlationId,
        type: BusMessageType.TOOL_APPROVAL_REQUEST,
      })
    })
  }
}
