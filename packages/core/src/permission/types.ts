export enum PolicyDecision {
  ALLOW = 'allow',
  DENY = 'deny',
  ASK_USER = 'ask_user',
}

export enum ApprovalMode {
  STRICT = 'strict',
  DEFAULT = 'default',
  AUTO_EDIT = 'auto_edit',
  YOLO = 'yolo',
}

export interface PolicyRule {
  toolName: string
  decision: PolicyDecision
  priority?: number
  persist?: boolean
}
