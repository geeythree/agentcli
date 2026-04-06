import type { SlashCommand } from './types.js'

export const newSessionCommand: SlashCommand = {
  name: 'new',
  aliases: ['n'],
  description: 'Open a new parallel session',
  execute(_args, ctx) {
    if (ctx.onCreateSession) {
      ctx.onCreateSession()
    } else {
      ctx.onOutput('Multi-session not available in current layout')
    }
  },
}
