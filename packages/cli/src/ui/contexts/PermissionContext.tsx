import {
  BusMessageType,
  type ConfirmationOutcome,
  PolicyDecision,
  PolicyStore,
  type Session,
  type ToolApprovalRequest,
} from '@agentcli/core'
import type { MessageBus } from '@agentcli/core'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

interface PermissionContextValue {
  pendingApprovals: ToolApprovalRequest[]
  respond: (correlationId: string, toolName: string, outcome: ConfirmationOutcome) => void
}

const PermissionContext = createContext<PermissionContextValue>({
  pendingApprovals: [],
  respond: () => {},
})

const policyStore = new PolicyStore()

export function PermissionProvider({
  bus,
  session,
  children,
}: {
  bus: MessageBus
  session: Session
  children: ReactNode
}) {
  const [pendingApprovals, setPendingApprovals] = useState<ToolApprovalRequest[]>([])

  useEffect(() => {
    const unsub = bus.subscribe<ToolApprovalRequest>(
      BusMessageType.TOOL_APPROVAL_REQUEST,
      (req) => {
        setPendingApprovals((prev) => [...prev, req])
      },
    )
    return unsub
  }, [bus])

  const respond = useCallback(
    (correlationId: string, toolName: string, outcome: ConfirmationOutcome) => {
      setPendingApprovals((prev) => prev.filter((r) => r.correlationId !== correlationId))

      if (outcome === 'proceed_always') {
        const rule = { toolName, decision: PolicyDecision.ALLOW, priority: 100, persist: true }
        session.addRule(rule)
        // Fire-and-forget: persist the rule asynchronously
        policyStore.persistRule(rule).catch(() => undefined)
      }

      bus.publish({
        type: BusMessageType.TOOL_APPROVAL_RESPONSE,
        correlationId,
        outcome,
      })
    },
    [bus, session],
  )

  return (
    <PermissionContext.Provider value={{ pendingApprovals, respond }}>
      {children}
    </PermissionContext.Provider>
  )
}

export function usePermission() {
  return useContext(PermissionContext)
}
