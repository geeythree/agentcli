import { randomUUID } from 'node:crypto'
import { ApprovalMode, Config, SessionManager } from '@agentcli/core'
import { render } from 'ink'
import React from 'react'
import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'
import { App } from './ui/App.js'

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

  const sessionManager = new SessionManager(config.getProviderRegistry(), config.getToolRegistry())

  sessionManager.create({
    id: randomUUID(),
    title: 'Session 1',
    workDir: (argv.dir as string) ?? process.cwd(),
    model: (argv.model as string) ?? 'claude-sonnet-4-6',
    providerId: (argv.provider as string) ?? 'anthropic',
    approvalMode,
    systemPrompt: argv.system as string | undefined,
    maxTurns: agentConfig.maxTurns,
    initialRules: agentConfig.persistedRules,
  })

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
