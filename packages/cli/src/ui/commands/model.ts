import type { SlashCommand } from './types.js'

export const modelCommand: SlashCommand = {
  name: 'model',
  aliases: ['m'],
  description: 'Show or switch model. Usage: /model [provider/modelId]',
  execute(args, ctx) {
    if (!args.trim()) {
      const { config } = ctx.session
      ctx.onOutput(`Current model: ${config.providerId}/${config.model}`)
      return
    }
    const parts = args.trim().split('/')
    let providerId: string
    let modelId: string
    if (parts.length === 2) {
      providerId = parts[0] as string
      modelId = parts[1] as string
    } else {
      providerId = ctx.session.config.providerId
      modelId = parts[0] as string
    }
    ctx.session.updateModel(providerId, modelId)
    ctx.onOutput(`Switched to ${providerId}/${modelId}`)
  },
}
