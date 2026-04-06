import { Box, Text } from 'ink'
import React from 'react'

export function ErrorMessage({ error }: { error: string }) {
  return (
    <Box marginBottom={1}>
      <Text color="red" bold>
        {'✗ Error: '}
      </Text>
      <Text color="red" wrap="wrap">
        {error}
      </Text>
    </Box>
  )
}
