import type { ModelProvider } from '@agentcli/sdk'
import { CircuitBreaker } from './circuit-breaker.js'

export class ProviderRegistry {
  private providers = new Map<string, ModelProvider>()
  private defaultId: string | undefined
  private circuitBreaker = new CircuitBreaker()

  register(provider: ModelProvider): void {
    this.providers.set(provider.id, provider)
    if (!this.defaultId) this.defaultId = provider.id
  }

  get(id: string): ModelProvider | undefined {
    return this.providers.get(id)
  }

  list(): ModelProvider[] {
    return Array.from(this.providers.values())
  }

  getDefault(): ModelProvider | undefined {
    return this.defaultId ? this.providers.get(this.defaultId) : undefined
  }

  setDefault(id: string): void {
    if (!this.providers.has(id)) throw new Error(`Provider '${id}' not registered`)
    this.defaultId = id
  }

  recordFailure(providerId: string, status?: number): void {
    this.circuitBreaker.recordFailure(providerId, status)
  }

  recordSuccess(providerId: string): void {
    this.circuitBreaker.recordSuccess(providerId)
  }

  isDegraded(providerId: string): boolean {
    return this.circuitBreaker.isDegraded(providerId)
  }
}
