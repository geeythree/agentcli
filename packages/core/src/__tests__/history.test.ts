import { describe, expect, it } from 'vitest'
import { ConversationHistory } from '../session/history.js'
import type { CompletedToolCall } from '../scheduler/types.js'
import { ToolCallStatus } from '../scheduler/types.js'

describe('ConversationHistory', () => {
  it('starts empty', () => {
    const h = new ConversationHistory()
    expect(h.getAll()).toEqual([])
  })

  it('adds and retrieves messages', () => {
    const h = new ConversationHistory()
    h.add({ role: 'user', content: [{ type: 'text', text: 'Hello' }] })
    h.add({ role: 'assistant', content: [{ type: 'text', text: 'Hi' }] })
    expect(h.getAll()).toHaveLength(2)
  })

  it('returns a copy so external mutations do not affect internal state', () => {
    const h = new ConversationHistory()
    h.add({ role: 'user', content: [{ type: 'text', text: 'Hello' }] })
    const all = h.getAll()
    all.push({ role: 'assistant', content: [{ type: 'text', text: 'Extra' }] })
    expect(h.getAll()).toHaveLength(1)
  })

  it('getLast returns the last n messages', () => {
    const h = new ConversationHistory()
    for (let i = 0; i < 5; i++) {
      h.add({ role: 'user', content: [{ type: 'text', text: `msg ${i}` }] })
    }
    expect(h.getLast(3)).toHaveLength(3)
    expect(h.getLast(3)[0]).toMatchObject({ role: 'user', content: [{ text: 'msg 2' }] })
  })

  it('clear removes all messages', () => {
    const h = new ConversationHistory()
    h.add({ role: 'user', content: [{ type: 'text', text: 'Hello' }] })
    h.clear()
    expect(h.getAll()).toEqual([])
  })

  it('buildToolResultMessage creates a user message with tool_result parts', () => {
    const h = new ConversationHistory()
    const completed: CompletedToolCall[] = [
      {
        id: 'tool-1',
        toolName: 'read_file',
        status: ToolCallStatus.Success,
        result: { id: 'tool-1', toolName: 'read_file', content: 'file contents', isError: false },
      },
      {
        id: 'tool-2',
        toolName: 'bash',
        status: ToolCallStatus.Error,
        result: { id: 'tool-2', toolName: 'bash', content: 'error output', isError: true },
      },
    ]

    const msg = h.buildToolResultMessage(completed)
    expect(msg.role).toBe('user')
    expect(msg.content).toHaveLength(2)
    expect(msg.content[0]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'tool-1',
      content: 'file contents',
      is_error: false,
    })
    expect(msg.content[1]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'tool-2',
      content: 'error output',
      is_error: true,
    })
  })
})
