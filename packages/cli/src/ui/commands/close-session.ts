import type { SlashCommand } from './types.js'

export const closeSessionCommand: SlashCommand = {
  name: 'close',
  aliases: ['x'],
  description: 'Close the current session',
  execute(_args, ctx) {
    if (ctx.onCloseSession) {
      ctx.onCloseSession()
    } else {
      ctx.onOutput('Only session — cannot close')
    }
  },
}
