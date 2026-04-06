import { randomUUID } from 'node:crypto'
import { ApprovalMode, Config, SessionManager } from '@agentcli/core'
import { render } from 'ink'
import React from 'react'
import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'
import { App } from './ui/App.js'

async function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    process.stdin.setEncoding('utf-8')
    process.stdin.on('data', (chunk) => {
      data += chunk
    })
    process.stdin.on('end', () => resolve(data.trim()))
    // Already ended (e.g. piped empty) — resume to trigger 'end'
    process.stdin.resume()
  })
}

async function runNonInteractive(opts: {
  prompt: string
  sessionManager: SessionManager
  sessionId: string
}): Promise<void> {
  const { prompt, sessionManager, sessionId } = opts
  const session = sessionManager.get(sessionId)
  if (!session) throw new Error('Session not found')

  return new Promise((resolve, reject) => {
    session.events.on('assistant_text_delta', (payload: { text: string }) => {
      process.stdout.write(payload.text)
    })

    session.events.on('turn_complete', () => {
      process.stdout.write('\n')
      resolve()
    })

    session.events.on('error', (payload: { error: string }) => {
      process.stderr.write(`Error: ${payload.error}\n`)
      reject(new Error(payload.error))
    })

    session.send(prompt).catch(reject)
  })
}

async function main() {
  const argv = await yargs(hideBin(process.argv))
    .option('provider', {
      alias: 'p',
      type: 'string',
      default: 'anthropic',
      description: 'Model provider',
    })
    .option('model', {
      alias: 'm',
      type: 'string',
      default: 'claude-sonnet-4-6',
      description: 'Model ID',
    })
    .option('dir', {
      alias: 'd',
      type: 'string',
      default: process.cwd(),
      description: 'Working directory',
    })
    .option('mode', {
      type: 'string',
      default: 'default',
      description: 'Approval mode: strict|default|auto_edit|yolo',
    })
    .option('yolo', {
      type: 'boolean',
      default: false,
      description: 'Skip all approvals (mode=yolo)',
    })
    .option('system', { type: 'string', description: 'System prompt' })
    .option('print', {
      type: 'boolean',
      default: false,
      description: 'Non-interactive mode: print response and exit',
    })
    .option('prompt', {
      type: 'string',
      description: 'Prompt for non-interactive mode (reads stdin if omitted)',
    })
    .help().argv

  const config = await Config.load()
  const agentConfig = config.getAgentConfig()

  let approvalMode: ApprovalMode = agentConfig.approvalMode
  if (argv.yolo) approvalMode = ApprovalMode.YOLO
  else {
    const modeMap: Record<string, ApprovalMode> = {
      strict: ApprovalMode.STRICT,
      default: ApprovalMode.DEFAULT,
      auto_edit: ApprovalMode.AUTO_EDIT,
      yolo: ApprovalMode.YOLO,
    }
    if (argv.mode in modeMap) approvalMode = modeMap[argv.mode]!
  }

  // Detect non-interactive mode: explicit --print flag OR stdin not a TTY
  const isNonInteractive = argv.print || !process.stdin.isTTY

  const sessionManager = new SessionManager(config.getProviderRegistry(), config.getToolRegistry())
  const sessionId = randomUUID()

  sessionManager.create({
    id: sessionId,
    title: 'Session 1',
    workDir: (argv.dir as string) ?? process.cwd(),
    model: (argv.model as string) ?? 'claude-sonnet-4-6',
    providerId: (argv.provider as string) ?? 'anthropic',
    approvalMode: isNonInteractive ? ApprovalMode.YOLO : approvalMode,
    systemPrompt: argv.system as string | undefined,
    maxTurns: agentConfig.maxTurns,
    initialRules: agentConfig.persistedRules,
  })

  if (isNonInteractive) {
    const prompt = argv.prompt ?? (await readStdin())
    if (!prompt) {
      process.stderr.write('Error: no prompt provided (use --prompt or pipe via stdin)\n')
      process.exit(1)
    }
    await runNonInteractive({ prompt, sessionManager, sessionId })
    sessionManager.closeAll()
    return
  }

  const { waitUntilExit } = render(
    React.createElement(App, { config, sessionManager }),
    { exitOnCtrlC: true },
  )

  await waitUntilExit()
  sessionManager.closeAll()
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
