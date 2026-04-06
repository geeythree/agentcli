import type { ContentPart, Message } from '@agentcli/sdk'
import type { CompletedToolCall } from '../scheduler/types.js'

export class ConversationHistory {
  private messages: Message[] = []

  add(message: Message): void {
    this.messages.push(message)
  }

  getAll(): Message[] {
    return [...this.messages]
  }

  getLast(n: number): Message[] {
    return this.messages.slice(-n)
  }

  replace(messages: Message[]): void {
    this.messages = [...messages]
  }

  clear(): void {
    this.messages = []
  }

  buildToolResultMessage(results: CompletedToolCall[]): Message {
    const parts: ContentPart[] = results.map((r) => ({
      type: 'tool_result' as const,
      tool_use_id: r.id,
      content: r.result.content,
      is_error: r.result.isError,
    }))
    return { role: 'user', content: parts }
  }
}
