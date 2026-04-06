import type { Tool } from '@agentcli/sdk'

export class ToolRegistry {
  private tools = new Map<string, Tool>()

  register(tool: Tool): void {
    this.tools.set(tool.meta.name, tool)
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name)
  }

  list(): Tool[] {
    return Array.from(this.tools.values())
  }

  getAllNames(): string[] {
    return Array.from(this.tools.keys())
  }

  getSchemas() {
    return this.list().map((t) => ({
      name: t.meta.name,
      description: t.meta.description,
      inputSchema: t.meta.inputSchema,
    }))
  }
}
