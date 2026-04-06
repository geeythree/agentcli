import { randomUUID } from 'node:crypto'
import type { Session, ToolCallSnapshot } from '@agentcli/core'
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react'
import type { HistoryItem } from '../types.js'

interface SessionContextValue {
  session: Session
  history: HistoryItem[]
  status: string
  toolCalls: ToolCallSnapshot[]
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [status, setStatus] = useState(session.status)
  const [toolCalls, setToolCalls] = useState<ToolCallSnapshot[]>([])
  const [streamingItemId, setStreamingItemId] = useState<string | null>(null)

  useEffect(() => {
    const onUserMessage = (payload: { message: unknown }) => {
      const msg = payload.message as { content: Array<{ type: string; text?: string }> }
      const text = msg.content.find((p) => p.type === 'text')?.text ?? ''
      setHistory((h) => [...h, { id: randomUUID(), role: 'user', text, timestamp: Date.now() }])
      setStatus('streaming')
    }

    const onTextDelta = (payload: { text: string }) => {
      setHistory((h) => {
        const last = h[h.length - 1]
        if (last && last.role === 'assistant' && last.isStreaming) {
          return [...h.slice(0, -1), { ...last, text: (last.text ?? '') + payload.text }]
        }
        const newId = randomUUID()
        setStreamingItemId(newId)
        return [
          ...h,
          {
            id: newId,
            role: 'assistant',
            text: payload.text,
            isStreaming: true,
            timestamp: Date.now(),
          },
        ]
      })
    }

    const onThinkingDelta = (payload: { thinking: string }) => {
      setHistory((h) => {
        const last = h[h.length - 1]
        if (last && last.role === 'assistant' && last.isStreaming) {
          return [
            ...h.slice(0, -1),
            { ...last, thinking: (last.thinking ?? '') + payload.thinking },
          ]
        }
        const newId = randomUUID()
        setStreamingItemId(newId)
        return [
          ...h,
          {
            id: newId,
            role: 'assistant',
            thinking: payload.thinking,
            isStreaming: true,
            timestamp: Date.now(),
          },
        ]
      })
    }

    const onMessageComplete = () => {
      setHistory((h) => {
        const last = h[h.length - 1]
        if (last && last.role === 'assistant' && last.isStreaming) {
          return [...h.slice(0, -1), { ...last, isStreaming: false }]
        }
        return h
      })
      setStreamingItemId(null)
    }

    const onToolCallsUpdate = (payload: { toolCalls: ToolCallSnapshot[] }) => {
      setToolCalls(payload.toolCalls)
      setStatus('executing_tools')
      setHistory((h) => {
        const last = h[h.length - 1]
        if (last && last.role === 'tool') {
          return [...h.slice(0, -1), { ...last, toolCalls: payload.toolCalls }]
        }
        return [
          ...h,
          { id: randomUUID(), role: 'tool', toolCalls: payload.toolCalls, timestamp: Date.now() },
        ]
      })
    }

    const onTurnComplete = () => {
      setStatus('idle')
      setToolCalls([])
    }

    const onError = (payload: { error: string }) => {
      setHistory((h) => [
        ...h,
        { id: randomUUID(), role: 'error', error: payload.error, timestamp: Date.now() },
      ])
      setStatus('error')
    }

    const onHistoryCleared = () => {
      setHistory([])
      setToolCalls([])
      setStatus('idle')
    }

    session.events.on('user_message', onUserMessage)
    session.events.on('assistant_text_delta', onTextDelta)
    session.events.on('assistant_thinking_delta', onThinkingDelta)
    session.events.on('assistant_message_complete', onMessageComplete)
    session.events.on('tool_calls_update', onToolCallsUpdate)
    session.events.on('turn_complete', onTurnComplete)
    session.events.on('error', onError)
    session.events.on('history_cleared', onHistoryCleared)

    return () => {
      session.events.off('user_message', onUserMessage)
      session.events.off('assistant_text_delta', onTextDelta)
      session.events.off('assistant_thinking_delta', onThinkingDelta)
      session.events.off('assistant_message_complete', onMessageComplete)
      session.events.off('tool_calls_update', onToolCallsUpdate)
      session.events.off('turn_complete', onTurnComplete)
      session.events.off('error', onError)
      session.events.off('history_cleared', onHistoryCleared)
    }
  }, [session])

  return (
    <SessionContext.Provider value={{ session, history, status, toolCalls }}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used within SessionProvider')
  return ctx
}
