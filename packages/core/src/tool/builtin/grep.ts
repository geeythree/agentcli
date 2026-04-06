import { spawn } from 'node:child_process'
import * as path from 'node:path'
import { defineTool, z } from '@agentcli/sdk'

const MAX_OUTPUT_BYTES = 100 * 1024 // 100KB

async function hasRipgrep(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('rg', ['--version'], { stdio: 'ignore' })
    proc.on('close', (code) => resolve(code === 0))
    proc.on('error', () => resolve(false))
  })
}

export const GrepTool = defineTool({
  name: 'grep',
  displayName: 'Grep',
  description:
    'Search file contents using ripgrep (rg). Supports regex patterns, glob file filters, and context lines.',
  schema: z.object({
    pattern: z.string().describe('Regular expression pattern to search for'),
    path: z
      .string()
      .optional()
      .describe('File or directory to search in, defaults to working directory'),
    glob: z.string().optional().describe('Glob pattern to filter files (e.g. "*.ts", "**/*.tsx")'),
    case_insensitive: z.boolean().optional().default(false).describe('Case-insensitive search'),
    context: z.number().optional().describe('Lines of context to show before and after each match'),
    output_mode: z
      .enum(['content', 'files_with_matches', 'count'])
      .optional()
      .default('content')
      .describe(
        '"content" shows matching lines, "files_with_matches" shows file paths, "count" shows match counts',
      ),
    head_limit: z.number().optional().describe('Limit output to first N lines (default 250)'),
  }),
  annotations: { readOnly: true },

  async execute(params, ctx, signal) {
    const searchPath = params.path
      ? path.isAbsolute(params.path)
        ? params.path
        : path.resolve(ctx.workDir, params.path)
      : ctx.workDir

    const useRipgrep = await hasRipgrep()

    const args: string[] = []

    if (useRipgrep) {
      args.push('--no-heading')

      if (params.case_insensitive) args.push('--ignore-case')
      if (params.glob) args.push('--glob', params.glob)
      if (params.context !== undefined) args.push('--context', String(params.context))

      if (params.output_mode === 'files_with_matches') {
        args.push('--files-with-matches')
      } else if (params.output_mode === 'count') {
        args.push('--count')
      } else {
        args.push('--line-number')
      }

      args.push('--', params.pattern, searchPath)
    } else {
      // Fallback to grep
      args.push('--recursive', '--line-number', '--with-filename')
      if (params.case_insensitive) args.push('--ignore-case')
      if (params.output_mode === 'files_with_matches') {
        args.push('--files-with-matches')
      } else if (params.output_mode === 'count') {
        args.push('--count')
      }
      if (params.context !== undefined) {
        args.push(`--context=${params.context}`)
      }
      args.push('--', params.pattern, searchPath)
    }

    const binary = useRipgrep ? 'rg' : 'grep'

    return new Promise((resolve) => {
      let outputBuffer = ''
      let lineCount = 0
      const headLimit = params.head_limit ?? 250
      let truncated = false

      const proc = spawn(binary, args, {
        cwd: ctx.workDir,
        env: process.env,
      })

      const abortHandler = () => {
        proc.kill('SIGTERM')
      }

      if (signal) signal.addEventListener('abort', abortHandler)

      const handleData = (chunk: Buffer) => {
        if (truncated) return
        const text = chunk.toString('utf-8')

        if (Buffer.byteLength(outputBuffer + text, 'utf-8') > MAX_OUTPUT_BYTES) {
          truncated = true
          return
        }

        // Count lines added and apply head_limit
        const newLines = text.split('\n')
        for (const line of newLines) {
          if (lineCount >= headLimit) {
            truncated = true
            break
          }
          if (outputBuffer && !outputBuffer.endsWith('\n')) {
            outputBuffer += line
          } else {
            outputBuffer += line
          }
          if (line !== newLines[newLines.length - 1]) {
            outputBuffer += '\n'
            lineCount++
          }
        }
      }

      proc.stdout.on('data', handleData)
      proc.stderr.on('data', (_chunk) => {
        // ignore stderr (rg writes nothing useful to stderr for normal cases)
      })

      proc.on('close', (code) => {
        if (signal) signal.removeEventListener('abort', abortHandler)

        // exit code 1 means no matches (not an error), 2+ means error
        if (code === 2) {
          resolve({ content: `grep error (exit code ${code})`, isError: true })
          return
        }

        let content = outputBuffer.trimEnd()

        if (code === 1 && content === '') {
          content = 'No matches found.'
        }

        if (truncated) {
          content += `\n\n[Output truncated at ${headLimit} lines / 100KB]`
        }

        resolve({ content, isError: false })
      })

      proc.on('error', (err) => {
        if (signal) signal.removeEventListener('abort', abortHandler)
        resolve({
          content: `Failed to run ${binary}: ${err.message}`,
          isError: true,
        })
      })
    })
  },
})
