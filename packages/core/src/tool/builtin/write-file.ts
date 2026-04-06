import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { defineTool, z } from '@agentcli/sdk'

export const WriteFileTool = defineTool({
  name: 'write_file',
  displayName: 'Write File',
  description:
    'Write content to a file. Creates parent directories if needed. Overwrites existing files.',
  schema: z.object({
    file_path: z.string().describe('Absolute or relative path to the file to write'),
    content: z.string().describe('Full content to write to the file'),
  }),
  annotations: { destructive: true },

  async shouldConfirm(params, ctx) {
    const filePath = path.isAbsolute(params.file_path)
      ? params.file_path
      : path.resolve(ctx.workDir, params.file_path)

    return {
      type: 'write' as const,
      title: `Write File: ${path.basename(filePath)}`,
      filePath,
      content: params.content.slice(0, 200) + (params.content.length > 200 ? '...' : ''),
    }
  },

  async execute(params, ctx, _signal) {
    const filePath = path.isAbsolute(params.file_path)
      ? params.file_path
      : path.resolve(ctx.workDir, params.file_path)

    try {
      await fs.mkdir(path.dirname(filePath), { recursive: true })
      await fs.writeFile(filePath, params.content, 'utf-8')

      const lineCount = params.content.split('\n').length
      return {
        content: `Successfully wrote ${lineCount} line(s) to ${filePath}`,
        metadata: { filePath, byteCount: Buffer.byteLength(params.content, 'utf-8') },
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Error writing file: ${message}`, isError: true }
    }
  },
})
