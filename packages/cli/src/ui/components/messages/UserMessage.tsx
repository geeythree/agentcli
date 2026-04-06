import { Box, Text } from 'ink'
import React from 'react'

export function UserMessage({ text }: { text: string }) {
  return (
    <Box marginBottom={1}>
      <Text color="green" bold>
        {'> '}
      </Text>
      <Text wrap="wrap">{text}</Text>
    </Box>
  )
}
