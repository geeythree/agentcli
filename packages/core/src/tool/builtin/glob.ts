import * as path from 'node:path'
import { defineTool, z } from '@agentcli/sdk'
import { glob } from 'glob'

export const GlobTool = defineTool({
  name: 'glob',
  displayName: 'Glob',
  description: 'Find files matching a glob pattern. Returns a sorted list of matching file paths.',
  schema: z.object({
    pattern: z.string().describe('Glob pattern like **/*.ts'),
    path: z
      .string()
      .optional()
      .describe('Base directory to search in, defaults to working directory'),
  }),
  annotations: { readOnly: true },

  async execute(params, ctx, _signal) {
    const basePath = params.path
      ? path.isAbsolute(params.path)
        ? params.path
        : path.resolve(ctx.workDir, params.path)
      : ctx.workDir

    let matches: string[]
    try {
      matches = await glob(params.pattern, {
        cwd: basePath,
        nodir: false,
        dot: false,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Error running glob: ${message}`, isError: true }
    }

    matches.sort()

    if (matches.length === 0) {
      return {
        content: `No files matched pattern: ${params.pattern}`,
        metadata: { count: 0, pattern: params.pattern, basePath },
      }
    }

    const listing = matches.join('\n')
    const content = `Found ${matches.length} file(s) matching "${params.pattern}":\n${listing}`

    return {
      content,
      metadata: { count: matches.length, pattern: params.pattern, basePath },
    }
  },
})
