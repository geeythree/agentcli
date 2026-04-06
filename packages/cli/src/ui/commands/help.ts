import type { CommandContext, SlashCommand } from './types.js'

// This will be set by the registry when building commands
let registry: { getAll: () => SlashCommand[] } | null = null
export function setRegistry(r: typeof registry) {
  registry = r
}

export const helpCommand: SlashCommand = {
  name: 'help',
  aliases: ['h', '?'],
  description: 'Show available commands',
  execute(_args, ctx) {
    const cmds = registry?.getAll() ?? []
    const lines = ['Available commands:', ...cmds.map((c) => `  /${c.name} — ${c.description}`)]
    ctx.onOutput(lines.join('\n'))
  },
}
