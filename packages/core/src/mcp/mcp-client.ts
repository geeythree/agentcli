import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Tool as McpTool } from '@modelcontextprotocol/sdk/types.js'

export interface StdioServerConfig {
  type: 'stdio'
  command: string
  args?: string[]
  env?: Record<string, string>
  cwd?: string
}

export interface HttpServerConfig {
  type: 'http'
  url: string
  /** Use legacy SSE transport instead of StreamableHTTP */
  legacySse?: boolean
  headers?: Record<string, string>
}

export type McpServerConfig = StdioServerConfig | HttpServerConfig

export interface McpClientOptions {
  name: string
  config: McpServerConfig
}

export class McpClient {
  readonly name: string
  private client: Client
  private connected = false

  constructor(private opts: McpClientOptions) {
    this.name = opts.name
    this.client = new Client({
      name: 'agentcli',
      version: '0.1.0',
    })
  }

  async connect(): Promise<void> {
    if (this.connected) return

    const { config } = this.opts

    let transport: StdioClientTransport | SSEClientTransport | StreamableHTTPClientTransport

    if (config.type === 'stdio') {
      transport = new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: config.env,
        cwd: config.cwd,
        stderr: 'pipe',
      })
    } else if (config.legacySse) {
      transport = new SSEClientTransport(new URL(config.url), {
        requestInit: config.headers ? { headers: config.headers } : undefined,
      })
    } else {
      transport = new StreamableHTTPClientTransport(new URL(config.url), {
        requestInit: config.headers ? { headers: config.headers } : undefined,
      })
    }

    await this.client.connect(transport)
    this.connected = true
  }

  async listTools(): Promise<McpTool[]> {
    const result = await this.client.listTools()
    return result.tools
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ content: string; isError: boolean }> {
    const result = await this.client.callTool({ name, arguments: args })

    // Extract text content from the result
    const contentParts = result.content as Array<{ type: string; text?: string }>
    const text = contentParts
      .filter((c) => c.type === 'text' && c.text)
      .map((c) => c.text as string)
      .join('\n')

    return {
      content: text || JSON.stringify(result.content),
      isError: result.isError === true,
    }
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return
    await this.client.close()
    this.connected = false
  }

  isConnected(): boolean {
    return this.connected
  }
}
