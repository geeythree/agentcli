interface FailureEntry {
  timestamp: number
  weight: number // 5xx = 1.0, 429 = 0.5
}

export class CircuitBreaker {
  private readonly failures = new Map<string, FailureEntry[]>()
  private readonly degradedUntil = new Map<string, number>()

  constructor(
    private readonly windowMs = 60_000,
    private readonly threshold = 3,
    private readonly cooldownMs = 5_000,
  ) {}

  recordFailure(providerId: string, status?: number): void {
    const now = Date.now()
    // 5xx = full weight, 429 (rate limit) = half weight
    const weight = status !== undefined && status >= 500 ? 1.0 : 0.5
    const entries = this.failures.get(providerId) ?? []
    const fresh = entries.filter((e) => e.timestamp >= now - this.windowMs)
    fresh.push({ timestamp: now, weight })
    this.failures.set(providerId, fresh)

    const total = fresh.reduce((sum, e) => sum + e.weight, 0)
    if (total >= this.threshold) {
      this.degradedUntil.set(providerId, now + this.cooldownMs)
    }
  }

  recordSuccess(providerId: string): void {
    this.failures.delete(providerId)
    this.degradedUntil.delete(providerId)
  }

  isDegraded(providerId: string): boolean {
    const until = this.degradedUntil.get(providerId)
    if (until === undefined) return false
    if (Date.now() >= until) {
      this.degradedUntil.delete(providerId)
      return false
    }
    return true
  }

  getFailureWeight(providerId: string): number {
    const now = Date.now()
    const entries = this.failures.get(providerId) ?? []
    return entries
      .filter((e) => e.timestamp >= now - this.windowMs)
      .reduce((sum, e) => sum + e.weight, 0)
  }
}
