import type { Session, SessionManager } from '@agentcli/core'

export interface CommandContext {
  session: Session
  sessionManager: SessionManager
  onOutput: (text: string) => void
  clearHistory: () => void
  onCreateSession?: () => void
  onCloseSession?: () => void
}

export interface SlashCommand {
  name: string
  aliases?: string[]
  description: string
  execute(args: string, ctx: CommandContext): void | Promise<void>
}
