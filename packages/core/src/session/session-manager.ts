import { EventEmitter } from 'node:events'
import type { ProviderRegistry } from '../model/provider-registry.js'
import type { ToolRegistry } from '../tool/tool-registry.js'
import { Session } from './session.js'
import type { SessionConfig } from './types.js'

export class SessionManager {
  readonly events = new EventEmitter()
  private sessions = new Map<string, Session>()

  constructor(
    private providerRegistry: ProviderRegistry,
    private toolRegistry: ToolRegistry,
  ) {}

  create(config: SessionConfig): Session {
    const session = new Session(config, {
      providerRegistry: this.providerRegistry,
      toolRegistry: this.toolRegistry,
    })
    this.sessions.set(session.id, session)
    this.events.emit('session_created', { session })
    return session
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id)
  }

  list(): Session[] {
    return Array.from(this.sessions.values())
  }

  close(id: string): void {
    const session = this.sessions.get(id)
    if (session) {
      session.dispose()
      this.sessions.delete(id)
      this.events.emit('session_closed', { sessionId: id })
    }
  }

  closeAll(): void {
    for (const session of this.sessions.values()) {
      session.dispose()
    }
    this.sessions.clear()
  }
}
