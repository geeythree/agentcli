import { Box, Text, useInput } from 'ink'
import React, { useRef, useState } from 'react'

interface ComposerProps {
  onSubmit: (text: string) => void
  isDisabled?: boolean
  placeholder?: string
  value: string
  onChange: (value: string) => void
  onHistoryUp: () => void
  onHistoryDown: () => void
  /** Returns a list of completion candidates for the current input. */
  getCompletions?: (input: string) => string[]
}

export function Composer({
  onSubmit,
  isDisabled,
  placeholder,
  value,
  onChange,
  onHistoryUp,
  onHistoryDown,
  getCompletions,
}: ComposerProps) {
  const [completions, setCompletions] = useState<string[]>([])
  const completionIdx = useRef(0)

  useInput((input, key) => {
    if (isDisabled) return

    if (key.tab) {
      if (!getCompletions) return
      const candidates = getCompletions(value)
      if (candidates.length === 0) return

      if (completions.length === 0 || completions.join() !== candidates.join()) {
        // Fresh completion list
        completionIdx.current = 0
        setCompletions(candidates)
        if (candidates.length === 1) {
          onChange(candidates[0]!)
          setCompletions([])
        } else {
          // Apply first candidate and show list
          onChange(candidates[0]!)
        }
      } else {
        // Cycle through existing list
        completionIdx.current = (completionIdx.current + 1) % completions.length
        onChange(completions[completionIdx.current]!)
      }
      return
    }

    // Any non-Tab key dismisses completions
    if (completions.length > 0) setCompletions([])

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
    <Box flexDirection="column">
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
      {completions.length > 1 && (
        <Box paddingX={2}>
          <Text color="gray">{completions.join('  ')}</Text>
        </Box>
      )}
    </Box>
  )
}
