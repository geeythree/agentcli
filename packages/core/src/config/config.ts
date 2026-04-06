import { AnthropicProvider } from '../model/anthropic-provider.js'
import { GoogleProvider } from '../model/google-provider.js'
import { OllamaProvider } from '../model/ollama-provider.js'
import { OpenAICompatProvider } from '../model/openai-compat-provider.js'
import { ProviderRegistry } from '../model/provider-registry.js'
import { PolicyStore } from '../permission/policy-store.js'
import { ApprovalMode } from '../permission/types.js'
import { BashTool } from '../tool/builtin/bash.js'
import { EditFileTool } from '../tool/builtin/edit-file.js'
import { GlobTool } from '../tool/builtin/glob.js'
import { GrepTool } from '../tool/builtin/grep.js'
import { ReadFileTool } from '../tool/builtin/read-file.js'
import { WebFetchTool } from '../tool/builtin/web-fetch.js'
import { WebSearchTool } from '../tool/builtin/web-search.js'
import { WriteFileTool } from '../tool/builtin/write-file.js'
import { ToolRegistry } from '../tool/tool-registry.js'
import type { AgentConfig } from './types.js'

export class Config {
  private providerRegistry: ProviderRegistry
  private toolRegistry: ToolRegistry
  private agentConfig: AgentConfig

  private constructor(
    providerRegistry: ProviderRegistry,
    toolRegistry: ToolRegistry,
    agentConfig: AgentConfig,
  ) {
    this.providerRegistry = providerRegistry
    this.toolRegistry = toolRegistry
    this.agentConfig = agentConfig
  }

  /** Async factory — loads persisted approval mode and rules from ~/.agentcli/policies.toml. */
  static async load(): Promise<Config> {
    const providerRegistry = buildProviderRegistry()
    const toolRegistry = buildToolRegistry()

    const store = new PolicyStore()
    const { mode, rules } = await store.load()

    const agentConfig: AgentConfig = {
      defaultProviderId: 'anthropic',
      defaultModel: 'claude-sonnet-4-6',
      approvalMode: mode,
      maxTurns: 20,
      persistedRules: rules,
    }

    return new Config(providerRegistry, toolRegistry, agentConfig)
  }

  /** Synchronous factory — uses default approval mode, no persisted policies. */
  static loadSync(): Config {
    const agentConfig: AgentConfig = {
      defaultProviderId: 'anthropic',
      defaultModel: 'claude-sonnet-4-6',
      approvalMode: ApprovalMode.DEFAULT,
      maxTurns: 20,
    }

    return new Config(buildProviderRegistry(), buildToolRegistry(), agentConfig)
  }

  getProviderRegistry(): ProviderRegistry {
    return this.providerRegistry
  }

  getToolRegistry(): ToolRegistry {
    return this.toolRegistry
  }

  getAgentConfig(): AgentConfig {
    return this.agentConfig
  }
}

function buildProviderRegistry(): ProviderRegistry {
  const registry = new ProviderRegistry()

  if (process.env.ANTHROPIC_API_KEY) {
    registry.register(new AnthropicProvider(process.env.ANTHROPIC_API_KEY))
  }
  if (process.env.GEMINI_API_KEY) {
    registry.register(new GoogleProvider(process.env.GEMINI_API_KEY))
  }
  if (process.env.OPENAI_API_KEY) {
    registry.register(new OpenAICompatProvider({ apiKey: process.env.OPENAI_API_KEY }))
  }

  // Register Ollama — uses OLLAMA_BASE_URL or defaults to localhost:11434
  const ollamaBaseURL = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434'
  registry.register(new OllamaProvider(ollamaBaseURL))

  // Always ensure Anthropic is registered (will fail at runtime if no key)
  if (!process.env.ANTHROPIC_API_KEY) {
    registry.register(new AnthropicProvider())
  }

  return registry
}

function buildToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry()
  registry.register(ReadFileTool)
  registry.register(WriteFileTool)
  registry.register(EditFileTool)
  registry.register(BashTool)
  registry.register(GlobTool)
  registry.register(GrepTool)
  registry.register(WebFetchTool)
  registry.register(WebSearchTool)
  return registry
}
