import { Box, Text, useInput } from 'ink'
import React, { useState } from 'react'

interface AssistantMessageProps {
  text?: string
  thinking?: string
  isStreaming?: boolean
}

export function AssistantMessage({ text, thinking, isStreaming }: AssistantMessageProps) {
  const [showThinking, setShowThinking] = useState(false)

  // Toggle thinking with 't' key when thinking is present
  useInput((input) => {
    if (thinking && input === 't') setShowThinking((v) => !v)
  })

  return (
    <Box flexDirection="column" marginBottom={1}>
      {thinking && (
        <Box flexDirection="column">
          <Text color="gray" dimColor>
            {'◈ Thinking '}
            {showThinking ? '▾ (t to collapse)' : '▸ (t to expand)'}
          </Text>
          {showThinking && (
            <Box paddingLeft={2} borderStyle="single" borderColor="gray">
              <Text color="gray" italic wrap="wrap">
                {thinking}
              </Text>
            </Box>
          )}
        </Box>
      )}
      {text && (
        <Box>
          <Text color="cyan">{'◆ '}</Text>
          <Text wrap="wrap">
            {text}
            {isStreaming && <Text color="gray">{'▌'}</Text>}
          </Text>
        </Box>
      )}
      {!text && !thinking && isStreaming && (
        <Box>
          <Text color="cyan">{'◆ '}</Text>
          <Text color="gray">{'▌'}</Text>
        </Box>
      )}
    </Box>
  )
}
