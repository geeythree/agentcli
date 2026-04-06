import { z } from 'zod'
import { zodToJsonSchema } from 'zod-to-json-schema'
import type {
  ConfirmationDetails,
  Tool,
  ToolContext,
  ToolInvocation,
  ToolLiveOutput,
  ToolMeta,
  ToolResult,
} from './types.js'

export { z }

export function defineTool<TSchema extends z.ZodObject<z.ZodRawShape>>(config: {
  name: string
  displayName: string
  description: string
  schema: TSchema
  annotations?: ToolMeta['annotations']
  execute: (
    params: z.infer<TSchema>,
    ctx: ToolContext,
    signal: AbortSignal,
    onLiveOutput?: (chunk: ToolLiveOutput) => void,
  ) => Promise<ToolResult>
  shouldConfirm?: (
    params: z.infer<TSchema>,
    ctx: ToolContext,
  ) => Promise<ConfirmationDetails | false>
}): Tool<z.infer<TSchema>> {
  const rawSchema = zodToJsonSchema(config.schema, { $refStrategy: 'none' })
  // Strip the $schema key if present and extract just the object definition
  const { $schema: _$schema, ...inputSchema } = rawSchema as Record<string, unknown>

  const meta: ToolMeta = {
    name: config.name,
    displayName: config.displayName,
    description: config.description,
    inputSchema,
    annotations: config.annotations,
  }

  return {
    meta,
    createInvocation(
      args: Record<string, unknown>,
      ctx: ToolContext,
    ): ToolInvocation<z.infer<TSchema>> | { error: string } {
      const parseResult = config.schema.safeParse(args)
      if (!parseResult.success) {
        const messages = parseResult.error.errors
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join('; ')
        return { error: `Invalid arguments: ${messages}` }
      }

      const params = parseResult.data as z.infer<TSchema>

      const invocation: ToolInvocation<z.infer<TSchema>> = {
        params,

        getDescription(): string {
          return `${config.displayName}: ${JSON.stringify(params)}`
        },

        getDisplayTitle(): string {
          return config.displayName
        },

        async shouldConfirmExecute(signal: AbortSignal): Promise<ConfirmationDetails | false> {
          if (config.shouldConfirm) {
            return config.shouldConfirm(params, ctx)
          }
          return false
        },

        async execute(
          signal: AbortSignal,
          onLiveOutput?: (chunk: ToolLiveOutput) => void,
        ): Promise<ToolResult> {
          return config.execute(params, ctx, signal, onLiveOutput)
        },
      }

      return invocation
    },
  }
}
