import { Box, Text, useInput } from 'ink'
import React from 'react'

interface ComposerProps {
  onSubmit: (text: string) => void
  isDisabled?: boolean
  placeholder?: string
  value: string
  onChange: (value: string) => void
  onHistoryUp: () => void
  onHistoryDown: () => void
}

export function Composer({
  onSubmit,
  isDisabled,
  placeholder,
  value,
  onChange,
  onHistoryUp,
  onHistoryDown,
}: ComposerProps) {
  useInput((input, key) => {
    if (isDisabled) return

    if (key.return) {
      if (value.trim()) onSubmit(value)
      return
    }

    if (key.escape) {
      onChange('')
      return
    }

    if (key.upArrow) {
      onHistoryUp()
      return
    }

    if (key.downArrow) {
      onHistoryDown()
      return
    }

    if (key.backspace || key.delete) {
      onChange(value.slice(0, -1))
      return
    }

    if (key.ctrl && input === 'c') return // handled by Ink

    if (!key.ctrl && !key.meta && input) {
      onChange(value + input)
    }
  })

  if (isDisabled) {
    return (
      <Box borderStyle="single" borderColor="gray" paddingX={1}>
        <Text color="gray" dimColor>
          Agent is thinking...
        </Text>
      </Box>
    )
  }

  return (
    <Box borderStyle="single" borderColor="cyan" paddingX={1}>
      <Text color="cyan" bold>
        {'> '}
      </Text>
      <Text>{value}</Text>
      <Text color="cyan">{'▌'}</Text>
      {!value && placeholder && (
        <Text color="gray" dimColor>
          {placeholder}
        </Text>
      )}
    </Box>
  )
}
