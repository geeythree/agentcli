import type { Message } from '@agentcli/sdk'

export interface CompressionOptions {
  /** Keep this many recent messages verbatim after compression */
  keepRecent?: number
  /** Truncate tool result content longer than this many characters */
  maxToolOutputChars?: number
}

const DEFAULTS: Required<CompressionOptions> = {
  keepRecent: 6,
  maxToolOutputChars: 2_000,
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  const half = Math.floor(maxChars / 2)
  const dropped = text.length - maxChars
  return `${text.slice(0, half)}\n…[${dropped} chars omitted]…\n${text.slice(-half)}`
}

/**
 * Compress conversation history to reduce token usage.
 *
 * Two passes:
 * 1. Truncate oversized tool outputs throughout the history.
 * 2. Collapse the middle of the history into a single placeholder message,
 *    keeping the first message and the last `keepRecent` messages verbatim.
 */
export function compressHistory(messages: Message[], opts: CompressionOptions = {}): Message[] {
  const { keepRecent, maxToolOutputChars } = { ...DEFAULTS, ...opts }

  // Pass 1 — truncate large tool outputs
  const truncated = messages.map((msg) => ({
    ...msg,
    content: msg.content.map((part) => {
      if (part.type === 'tool_result' && typeof part.content === 'string') {
        return { ...part, content: truncate(part.content, maxToolOutputChars) }
      }
      return part
    }),
  }))

  // Pass 2 — collapse middle messages
  if (truncated.length <= keepRecent + 1) return truncated

  const head = truncated.slice(0, 1)
  const tail = truncated.slice(-keepRecent)
  const droppedCount = truncated.length - 1 - keepRecent

  const placeholder: Message = {
    role: 'user',
    content: [
      {
        type: 'text',
        text: `[${droppedCount} earlier message${droppedCount === 1 ? '' : 's'} omitted to stay within context limit]`,
      },
    ],
  }

  return [...head, placeholder, ...tail]
}
