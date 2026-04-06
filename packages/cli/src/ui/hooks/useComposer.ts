import { useCallback, useRef, useState } from 'react'

export function useComposer() {
  const [value, setValue] = useState('')
  const [inputHistory, setInputHistory] = useState<string[]>([])
  const historyIndex = useRef(-1)

  const submit = useCallback((): string => {
    const current = value
    if (current.trim()) {
      setInputHistory((h) => [current, ...h].slice(0, 100))
    }
    historyIndex.current = -1
    setValue('')
    return current
  }, [value])

  const navigateHistory = useCallback((dir: 'up' | 'down') => {
    setInputHistory((h) => {
      if (h.length === 0) return h
      if (dir === 'up') {
        historyIndex.current = Math.min(historyIndex.current + 1, h.length - 1)
      } else {
        historyIndex.current = Math.max(historyIndex.current - 1, -1)
      }
      if (historyIndex.current === -1) {
        setValue('')
      } else {
        setValue(h[historyIndex.current] ?? '')
      }
      return h
    })
  }, [])

  return { value, setValue, submit, inputHistory, navigateHistory }
}
