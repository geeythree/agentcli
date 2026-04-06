import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { defineTool, z } from '@agentcli/sdk'

export const ReadFileTool = defineTool({
  name: 'read_file',
  displayName: 'Read File',
  description:
    'Read the contents of a file. Supports optional offset and limit for reading specific line ranges.',
  schema: z.object({
    file_path: z.string().describe('Absolute or relative path to the file to read'),
    offset: z.number().optional().describe('Line number to start reading from (1-based)'),
    limit: z.number().optional().describe('Number of lines to read'),
  }),
  annotations: { readOnly: true },

  async execute(params, ctx, _signal) {
    const filePath = path.isAbsolute(params.file_path)
      ? params.file_path
      : path.resolve(ctx.workDir, params.file_path)

    let rawContent: string
    try {
      rawContent = await fs.readFile(filePath, 'utf-8')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Error reading file: ${message}`, isError: true }
    }

    const lines = rawContent.split('\n')

    // Apply offset and limit (offset is 1-based)
    const startIdx = params.offset !== undefined ? Math.max(0, params.offset - 1) : 0
    const endIdx =
      params.limit !== undefined ? Math.min(lines.length, startIdx + params.limit) : lines.length

    const selectedLines = lines.slice(startIdx, endIdx)

    // Format with line numbers (cat -n style)
    const formatted = selectedLines
      .map((line, i) => {
        const lineNum = startIdx + i + 1
        return `${String(lineNum).padStart(6)}\t${line}`
      })
      .join('\n')

    return {
      content: formatted,
      metadata: {
        filePath,
        totalLines: lines.length,
        shownFrom: startIdx + 1,
        shownTo: endIdx,
      },
    }
  },
})
