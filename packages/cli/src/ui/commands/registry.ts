import type { SlashCommand } from './types.js'

export class CommandRegistry {
  private commands = new Map<string, SlashCommand>()

  register(cmd: SlashCommand): void {
    this.commands.set(cmd.name, cmd)
    for (const alias of cmd.aliases ?? []) {
      this.commands.set(alias, cmd)
    }
  }

  get(name: string): SlashCommand | undefined {
    return this.commands.get(name)
  }

  getAll(): SlashCommand[] {
    const seen = new Set<SlashCommand>()
    for (const cmd of this.commands.values()) seen.add(cmd)
    return Array.from(seen)
  }

  parse(input: string): { command: SlashCommand; args: string } | null {
    if (!input.startsWith('/')) return null
    const [cmdName, ...rest] = input.slice(1).split(' ')
    if (!cmdName) return null
    const command = this.commands.get(cmdName)
    if (!command) return null
    return { command, args: rest.join(' ') }
  }
}
