import { spawn } from 'node:child_process'
import { defineTool, z } from '@agentcli/sdk'

const MAX_OUTPUT_BYTES = 50 * 1024 // 50KB

export const BashTool = defineTool({
  name: 'bash',
  displayName: 'Bash',
  description: 'Execute a shell command. Returns stdout and stderr combined.',
  schema: z.object({
    command: z.string().describe('Shell command to execute'),
    timeout: z.number().optional().describe('Timeout in milliseconds, default 30000'),
  }),
  annotations: { destructive: true },

  async shouldConfirm(params, _ctx) {
    return {
      type: 'exec' as const,
      title: 'Execute Shell Command',
      command: params.command,
    }
  },

  async execute(params, ctx, signal, onLiveOutput) {
    return new Promise((resolve) => {
      const timeoutMs = params.timeout ?? 30000
      let outputBuffer = ''
      let truncated = false

      const proc = spawn(params.command, {
        shell: true,
        cwd: ctx.workDir,
        env: process.env,
      })

      const killTimer = setTimeout(() => {
        proc.kill('SIGTERM')
        setTimeout(() => {
          if (!proc.killed) proc.kill('SIGKILL')
        }, 2000)
      }, timeoutMs)

      const abortHandler = () => {
        proc.kill('SIGTERM')
        setTimeout(() => {
          if (!proc.killed) proc.kill('SIGKILL')
        }, 2000)
      }

      if (signal) {
        signal.addEventListener('abort', abortHandler)
      }

      const handleData = (chunk: Buffer) => {
        const text = chunk.toString('utf-8')

        if (!truncated) {
          if (Buffer.byteLength(outputBuffer + text, 'utf-8') > MAX_OUTPUT_BYTES) {
            const remaining = MAX_OUTPUT_BYTES - Buffer.byteLength(outputBuffer, 'utf-8')
            outputBuffer += text.slice(0, Math.max(0, remaining))
            truncated = true
          } else {
            outputBuffer += text
          }
        }

        if (onLiveOutput) {
          onLiveOutput({ text, append: true })
        }
      }

      proc.stdout.on('data', handleData)
      proc.stderr.on('data', handleData)

      proc.on('close', (code, signalName) => {
        clearTimeout(killTimer)
        if (signal) signal.removeEventListener('abort', abortHandler)

        let content = outputBuffer
        if (truncated) {
          content += '\n\n[Output truncated at 50KB]'
        }

        if (signal?.aborted) {
          content = `[Command interrupted]\n${content}`
          resolve({ content, isError: true })
          return
        }

        if (signalName === 'SIGTERM' || signalName === 'SIGKILL') {
          content = `[Command timed out after ${timeoutMs}ms]\n${content}`
          resolve({ content, isError: true })
          return
        }

        const isError = code !== 0
        if (isError) {
          content = `[Exit code: ${code}]\n${content}`
        }

        resolve({ content, isError })
      })

      proc.on('error', (err) => {
        clearTimeout(killTimer)
        if (signal) signal.removeEventListener('abort', abortHandler)
        resolve({
          content: `Failed to spawn process: ${err.message}`,
          isError: true,
        })
      })
    })
  },
})
