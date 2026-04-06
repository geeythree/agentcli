import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { useCallback, useEffect, useRef, useState } from 'react'

const HISTORY_DIR = join(homedir(), '.agentcli')
const HISTORY_FILE = join(HISTORY_DIR, 'history.json')
const MAX_HISTORY = 500

function loadHistory(): string[] {
  try {
    if (!existsSync(HISTORY_FILE)) return []
    const raw = readFileSync(HISTORY_FILE, 'utf-8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as string[]) : []
  } catch {
    return []
  }
}

function saveHistory(history: string[]): void {
  try {
    mkdirSync(HISTORY_DIR, { recursive: true })
    writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, MAX_HISTORY)), 'utf-8')
  } catch {
    // silently ignore write errors
  }
}

export function useComposer() {
  const [value, setValue] = useState('')
  const [inputHistory, setInputHistory] = useState<string[]>(() => loadHistory())
  const historyIndex = useRef(-1)

  // Persist history to disk whenever it changes
  useEffect(() => {
    saveHistory(inputHistory)
  }, [inputHistory])

  const submit = useCallback((): string => {
    const current = value
    if (current.trim()) {
      setInputHistory((h) => {
        const deduped = [current, ...h.filter((e) => e !== current)].slice(0, MAX_HISTORY)
        return deduped
      })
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
