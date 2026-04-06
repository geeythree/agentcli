import type { Tool } from '@agentcli/sdk'
import { McpClient, type McpServerConfig } from './mcp-client.js'
import { McpToolWrapper } from './mcp-tool.js'

export interface McpServerEntry {
  name: string
  config: McpServerConfig
}

/**
 * Manages connections to multiple MCP servers and exposes their tools.
 * Lazily connects to servers on first use.
 */
export class McpManager {
  private clients = new Map<string, McpClient>()

  constructor(servers: McpServerEntry[] = []) {
    for (const entry of servers) {
      this.addServer(entry)
    }
  }

  addServer(entry: McpServerEntry): void {
    if (this.clients.has(entry.name)) {
      throw new Error(`MCP server '${entry.name}' is already registered`)
    }
    this.clients.set(entry.name, new McpClient({ name: entry.name, config: entry.config }))
  }

  removeServer(name: string): void {
    const client = this.clients.get(name)
    if (client) {
      client.disconnect().catch(() => undefined)
      this.clients.delete(name)
    }
  }

  /**
   * Connect to a specific server (or all servers if name is omitted).
   */
  async connect(name?: string): Promise<void> {
    const targets = name ? [this.clients.get(name)] : Array.from(this.clients.values())
    await Promise.all(targets.filter(Boolean).map((c) => (c as McpClient).connect()))
  }

  /**
   * Discover and return all tools from all connected servers.
   * Connects to any unconnected server first.
   */
  async getTools(): Promise<Tool[]> {
    const tools: Tool[] = []

    for (const client of this.clients.values()) {
      try {
        if (!client.isConnected()) {
          await client.connect()
        }
        const mcpTools = await client.listTools()
        for (const mcpTool of mcpTools) {
          tools.push(new McpToolWrapper(client, mcpTool))
        }
      } catch (err) {
        // Log but don't fail — one broken server shouldn't block others
        console.error(
          `[McpManager] Failed to get tools from server '${client.name}':`,
          err instanceof Error ? err.message : err,
        )
      }
    }

    return tools
  }

  /**
   * Disconnect from all servers.
   */
  async disconnectAll(): Promise<void> {
    await Promise.all(Array.from(this.clients.values()).map((c) => c.disconnect()))
  }

  getServerNames(): string[] {
    return Array.from(this.clients.keys())
  }
}
