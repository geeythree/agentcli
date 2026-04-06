import { Box, Text } from 'ink'
import React from 'react'

interface FooterProps {
  sessionCount?: number
}

export function Footer({ sessionCount = 1 }: FooterProps) {
  const baseHints = 'Ctrl+C exit  /help commands  /model switch  /clear reset  /new new session  /close close'
  const multiHints =
    sessionCount === 2
      ? '  Ctrl+← / Ctrl+→ switch pane'
      : sessionCount >= 3
        ? '  Ctrl+Tab switch tab  Alt+1-9 jump'
        : ''

  return (
    <Box paddingX={1}>
      <Text color="gray" dimColor>
        {baseHints}
        {multiHints}
      </Text>
    </Box>
  )
}
