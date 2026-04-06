import { describe, expect, it, vi } from 'vitest'
import { CircuitBreaker } from '../model/circuit-breaker.js'

describe('CircuitBreaker', () => {
  it('is not degraded initially', () => {
    const cb = new CircuitBreaker()
    expect(cb.isDegraded('anthropic')).toBe(false)
  })

  it('degrades provider after 5xx failures exceed threshold', () => {
    const cb = new CircuitBreaker(60_000, 3, 5_000)
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 503)
    cb.recordFailure('anthropic', 500)
    expect(cb.isDegraded('anthropic')).toBe(true)
  })

  it('requires more 429s to degrade (half weight)', () => {
    const cb = new CircuitBreaker(60_000, 3, 5_000)
    // 429 = 0.5 weight each; need 6 to exceed threshold of 3
    cb.recordFailure('anthropic', 429)
    cb.recordFailure('anthropic', 429)
    cb.recordFailure('anthropic', 429)
    expect(cb.isDegraded('anthropic')).toBe(false)
    cb.recordFailure('anthropic', 429)
    cb.recordFailure('anthropic', 429)
    cb.recordFailure('anthropic', 429)
    expect(cb.isDegraded('anthropic')).toBe(true)
  })

  it('clears degradation after cooldown expires', async () => {
    const cb = new CircuitBreaker(60_000, 3, 50) // 50ms cooldown
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    expect(cb.isDegraded('anthropic')).toBe(true)

    await new Promise((r) => setTimeout(r, 60))
    expect(cb.isDegraded('anthropic')).toBe(false)
  })

  it('resets on recordSuccess', () => {
    const cb = new CircuitBreaker()
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    expect(cb.isDegraded('anthropic')).toBe(true)

    cb.recordSuccess('anthropic')
    expect(cb.isDegraded('anthropic')).toBe(false)
  })

  it('does not affect other providers', () => {
    const cb = new CircuitBreaker()
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    cb.recordFailure('anthropic', 500)
    expect(cb.isDegraded('anthropic')).toBe(true)
    expect(cb.isDegraded('google')).toBe(false)
  })
})
