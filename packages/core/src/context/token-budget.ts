export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  limit: number
  percentUsed: number
}

export class TokenBudget {
  private inputTokens = 0
  private outputTokens = 0

  constructor(readonly limit: number = 200_000) {}

  track(inputTokens: number, outputTokens: number): void {
    this.inputTokens += inputTokens
    this.outputTokens += outputTokens
  }

  getUsage(): TokenUsage {
    const totalTokens = this.inputTokens + this.outputTokens
    return {
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      totalTokens,
      limit: this.limit,
      percentUsed: Math.round((totalTokens / this.limit) * 100),
    }
  }

  isNearLimit(threshold = 0.85): boolean {
    return this.getUsage().totalTokens / this.limit >= threshold
  }

  reset(): void {
    this.inputTokens = 0
    this.outputTokens = 0
  }
}
