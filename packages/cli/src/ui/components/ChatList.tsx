import { Box } from 'ink'
import React from 'react'
import { useUIState } from '../contexts/UIStateContext.js'
import type { HistoryItem } from '../types.js'
import { AssistantMessage } from './messages/AssistantMessage.js'
import { ErrorMessage } from './messages/ErrorMessage.js'
import { ToolCallMessage } from './messages/ToolCallMessage.js'
import { UserMessage } from './messages/UserMessage.js'

interface ChatListProps {
  items: HistoryItem[]
}

export function ChatList({ items }: ChatListProps) {
  const { rows } = useUIState()
  // Show last N items that fit roughly (reserve 6 rows for header/footer/input)
  const maxItems = Math.max(1, Math.floor((rows - 6) / 3))
  const visible = items.slice(-maxItems)

  return (
    <Box flexDirection="column" flexGrow={1} paddingX={1}>
      {visible.map((item) => {
        switch (item.role) {
          case 'user':
            return <UserMessage key={item.id} text={item.text ?? ''} />
          case 'assistant':
            return (
              <AssistantMessage
                key={item.id}
                text={item.text}
                thinking={item.thinking}
                isStreaming={item.isStreaming}
              />
            )
          case 'tool':
            return <ToolCallMessage key={item.id} toolCalls={item.toolCalls ?? []} />
          case 'error':
            return <ErrorMessage key={item.id} error={item.error ?? 'Unknown error'} />
          default:
            return null
        }
      })}
    </Box>
  )
}
