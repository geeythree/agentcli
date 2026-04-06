import type { Tool, ToolContext, ToolInvocation, ToolMeta, ToolResult } from '@agentcli/sdk'
import type { Tool as McpTool } from '@modelcontextprotocol/sdk/types.js'
import type { McpClient } from './mcp-client.js'

/**
 * Wraps an MCP tool as an agentcli Tool, routing calls through an McpClient.
 */
export class McpToolWrapper implements Tool {
  readonly meta: ToolMeta

  constructor(
    private client: McpClient,
    private mcpTool: McpTool,
  ) {
    this.meta = {
      name: `mcp__${client.name}__${mcpTool.name}`,
      displayName: `${mcpTool.name} (${client.name})`,
      description: mcpTool.description ?? `MCP tool: ${mcpTool.name}`,
      inputSchema: (mcpTool.inputSchema as Record<string, unknown>) ?? {
        type: 'object',
        properties: {},
      },
      annotations: {},
    }
  }

  createInvocation(
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): ToolInvocation | { error: string } {
    return new McpToolInvocation(this.client, this.mcpTool.name, args, ctx)
  }
}

class McpToolInvocation implements ToolInvocation {
  readonly params: Record<string, unknown>

  constructor(
    private client: McpClient,
    private toolName: string,
    args: Record<string, unknown>,
    _ctx: ToolContext,
  ) {
    this.params = args
  }

  getDescription(): string {
    return `MCP: ${this.client.name} / ${this.toolName}(${JSON.stringify(this.params)})`
  }

  async shouldConfirmExecute(_signal: AbortSignal): Promise<false> {
    // MCP tools always require confirmation (treated as external/unknown)
    return false
  }

  async execute(_signal: AbortSignal): Promise<ToolResult> {
    if (!this.client.isConnected()) {
      await this.client.connect()
    }
    return this.client.callTool(this.toolName, this.params)
  }
}
