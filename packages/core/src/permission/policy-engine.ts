import { ApprovalMode, PolicyDecision, type PolicyRule } from './types.js'

export class PolicyEngine {
  private rules: PolicyRule[] = []

  constructor(
    private mode: ApprovalMode,
    extraRules: PolicyRule[] = [],
  ) {
    this.rules = [...extraRules]
  }

  check(
    toolName: string,
    annotations?: { readOnly?: boolean; destructive?: boolean },
  ): PolicyDecision {
    // Check extra rules first (higher priority wins)
    const matching = this.rules
      .filter((r) => r.toolName === toolName || r.toolName === '*')
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))

    if (matching.length > 0) return matching[0]!.decision

    // Default logic by mode
    if (this.mode === ApprovalMode.YOLO) return PolicyDecision.ALLOW

    if (annotations?.readOnly) {
      // Read-only tools: allow in DEFAULT and AUTO_EDIT
      if (this.mode === ApprovalMode.DEFAULT || this.mode === ApprovalMode.AUTO_EDIT) {
        return PolicyDecision.ALLOW
      }
      return PolicyDecision.ASK_USER // STRICT
    }

    // Tool-specific defaults
    if (toolName === 'read_file' || toolName === 'glob') {
      return this.mode === ApprovalMode.STRICT ? PolicyDecision.ASK_USER : PolicyDecision.ALLOW
    }
    if (toolName === 'bash') {
      return PolicyDecision.ASK_USER
    }
    if (toolName === 'write_file' || toolName === 'edit_file') {
      if (this.mode === ApprovalMode.AUTO_EDIT) return PolicyDecision.ALLOW
      return PolicyDecision.ASK_USER
    }

    // Default: ask for unknown/destructive tools
    return PolicyDecision.ASK_USER
  }

  addRule(rule: PolicyRule): void {
    this.rules.push(rule)
  }

  setMode(mode: ApprovalMode): void {
    this.mode = mode
  }

  getMode(): ApprovalMode {
    return this.mode
  }
}
