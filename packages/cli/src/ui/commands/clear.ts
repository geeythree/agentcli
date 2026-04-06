import type { SlashCommand } from './types.js'

export const clearCommand: SlashCommand = {
  name: 'clear',
  aliases: ['cls'],
  description: 'Clear conversation history display',
  execute(_args, ctx) {
    ctx.session.clearHistory()
  },
}
