import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml'
import { ApprovalMode, PolicyDecision, type PolicyRule } from './types.js'

const CONFIG_DIR = path.join(os.homedir(), '.agentcli')
const POLICY_FILE = path.join(CONFIG_DIR, 'policies.toml')

interface PolicyFileSchema {
  mode?: string
  rules?: Array<{
    toolName: string
    decision: string
    priority?: number
  }>
}

/**
 * Persists and loads approval policies to/from ~/.agentcli/policies.toml.
 */
export class PolicyStore {
  constructor(private filePath = POLICY_FILE) {}

  async load(): Promise<{ mode: ApprovalMode; rules: PolicyRule[] }> {
    let raw: string
    try {
      raw = await fs.readFile(this.filePath, 'utf-8')
    } catch {
      // File doesn't exist yet — return defaults
      return { mode: ApprovalMode.DEFAULT, rules: [] }
    }

    let data: PolicyFileSchema
    try {
      data = parseToml(raw) as PolicyFileSchema
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[PolicyStore] Failed to parse ${this.filePath}: ${message}`)
      return { mode: ApprovalMode.DEFAULT, rules: [] }
    }

    const mode = isApprovalMode(data.mode) ? data.mode : ApprovalMode.DEFAULT

    const rules: PolicyRule[] = (data.rules ?? [])
      .filter((r) => r.toolName && isPolicyDecision(r.decision))
      .map((r) => ({
        toolName: r.toolName,
        decision: r.decision as PolicyDecision,
        priority: r.priority ?? 100,
        persist: true,
      }))

    return { mode, rules }
  }

  async save(mode: ApprovalMode, rules: PolicyRule[]): Promise<void> {
    await fs.mkdir(CONFIG_DIR, { recursive: true })

    const persistedRules = rules.filter((r) => r.persist)

    const data: PolicyFileSchema = {
      mode,
      rules: persistedRules.map((r) => ({
        toolName: r.toolName,
        decision: r.decision,
        ...(r.priority !== undefined ? { priority: r.priority } : {}),
      })),
    }

    const toml = stringifyToml(data as Parameters<typeof stringifyToml>[0])
    await fs.writeFile(this.filePath, toml, 'utf-8')
  }

  /**
   * Append a single persisted rule. Loads current state, merges, and saves.
   * Deduplicated by toolName (last write wins).
   */
  async persistRule(rule: PolicyRule): Promise<void> {
    const { mode, rules } = await this.load()
    const filtered = rules.filter((r) => r.toolName !== rule.toolName)
    filtered.push({ ...rule, persist: true })
    await this.save(mode, filtered)
  }
}

function isApprovalMode(value: unknown): value is ApprovalMode {
  return Object.values(ApprovalMode).includes(value as ApprovalMode)
}

function isPolicyDecision(value: unknown): value is PolicyDecision {
  return Object.values(PolicyDecision).includes(value as PolicyDecision)
}
