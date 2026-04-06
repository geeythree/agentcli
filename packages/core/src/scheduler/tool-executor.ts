import type { ToolInvocation, ToolLiveOutput, ToolResult } from '@agentcli/sdk'

export class ToolExecutor {
  async execute(
    invocation: ToolInvocation,
    signal: AbortSignal,
    onLiveOutput?: (chunk: ToolLiveOutput) => void,
  ): Promise<ToolResult> {
    try {
      return await invocation.execute(signal, onLiveOutput)
    } catch (err) {
      return {
        content: `Error: ${err instanceof Error ? err.message : String(err)}`,
        isError: true,
      }
    }
  }
}
