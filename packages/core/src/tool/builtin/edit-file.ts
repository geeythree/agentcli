import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { defineTool, z } from '@agentcli/sdk'
import { createPatch } from 'diff'

export const EditFileTool = defineTool({
  name: 'edit_file',
  displayName: 'Edit File',
  description:
    'Edit a file by replacing a specific string with a new string. The old_string must exist exactly in the file.',
  schema: z.object({
    file_path: z.string().describe('Absolute or relative path to the file to edit'),
    old_string: z.string().describe('Exact string to find and replace'),
    new_string: z.string().describe('String to replace it with'),
    replace_all: z
      .boolean()
      .optional()
      .default(false)
      .describe('Replace all occurrences instead of just the first'),
  }),
  annotations: { destructive: true },

  async shouldConfirm(params, ctx) {
    const filePath = path.isAbsolute(params.file_path)
      ? params.file_path
      : path.resolve(ctx.workDir, params.file_path)

    let currentContent = ''
    try {
      currentContent = await fs.readFile(filePath, 'utf-8')
    } catch {
      // File may not exist yet or read fails
    }

    const newContent = params.replace_all
      ? currentContent.split(params.old_string).join(params.new_string)
      : currentContent.replace(params.old_string, params.new_string)

    const diff = createPatch(
      path.basename(filePath),
      currentContent,
      newContent,
      'original',
      'modified',
    )

    return {
      type: 'edit' as const,
      title: `Edit File: ${path.basename(filePath)}`,
      filePath,
      diff,
      newContent,
    }
  },

  async execute(params, ctx, _signal) {
    const filePath = path.isAbsolute(params.file_path)
      ? params.file_path
      : path.resolve(ctx.workDir, params.file_path)

    let currentContent: string
    try {
      currentContent = await fs.readFile(filePath, 'utf-8')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Error reading file: ${message}`, isError: true }
    }

    if (!currentContent.includes(params.old_string)) {
      return {
        content: `Error: old_string not found in file.\nSearched in: ${filePath}\nLooking for:\n${params.old_string}`,
        isError: true,
      }
    }

    const newContent = params.replace_all
      ? currentContent.split(params.old_string).join(params.new_string)
      : currentContent.replace(params.old_string, params.new_string)

    const diff = createPatch(
      path.basename(filePath),
      currentContent,
      newContent,
      'original',
      'modified',
    )

    // Count added/removed lines from diff
    const diffLines = diff.split('\n')
    const addedLines = diffLines.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length
    const removedLines = diffLines.filter((l) => l.startsWith('-') && !l.startsWith('---')).length

    try {
      await fs.writeFile(filePath, newContent, 'utf-8')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Error writing file: ${message}`, isError: true }
    }

    return {
      content: `Successfully edited ${filePath}\n+${addedLines} lines, -${removedLines} lines\n\n${diff}`,
      metadata: { filePath, addedLines, removedLines },
    }
  },
})
