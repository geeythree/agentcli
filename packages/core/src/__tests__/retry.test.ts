import { describe, expect, it, vi } from 'vitest'
import {
  getErrorStatus,
  isNonRetryable,
  isRetryable,
  withRetryStream,
} from '../model/retry.js'

function makeError(status: number): Error & { status: number } {
  const err = new Error(`HTTP ${status}`) as Error & { status: number }
  err.status = status
  return err
}

async function* successStream(): AsyncGenerator<never> {
  // yields nothing
}

async function* failStream(err: unknown): AsyncGenerator<never> {
  throw err
  // biome-ignore lint/correctness/useYield: intentional unreachable
  yield undefined as never
}

describe('error classification', () => {
  it('classifies retryable statuses', () => {
    expect(isRetryable(makeError(429))).toBe(true)
    expect(isRetryable(makeError(500))).toBe(true)
    expect(isRetryable(makeError(503))).toBe(true)
  })

  it('classifies non-retryable statuses', () => {
    expect(isNonRetryable(makeError(400))).toBe(true)
    expect(isNonRetryable(makeError(401))).toBe(true)
    expect(isNonRetryable(makeError(403))).toBe(true)
  })

  it('treats network errors (no status) as retryable', () => {
    expect(isRetryable(new Error('ECONNRESET'))).toBe(true)
    expect(isNonRetryable(new Error('ECONNRESET'))).toBe(false)
  })

  it('extracts status from error objects', () => {
    expect(getErrorStatus(makeError(503))).toBe(503)
    expect(getErrorStatus(new Error('no status'))).toBeUndefined()
    expect(getErrorStatus('not an object')).toBeUndefined()
  })
})

describe('withRetryStream', () => {
  it('yields from successful stream without retrying', async () => {
    const onRetry = vi.fn()
    const results: unknown[] = []
    for await (const _ of withRetryStream(() => successStream(), 3, onRetry)) {
      results.push(_)
    }
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('retries on retryable errors and succeeds on second attempt', async () => {
    let attempts = 0
    async function* flakyStream() {
      attempts++
      if (attempts < 2) throw makeError(503)
    }

    const onRetry = vi.fn()
    for await (const _ of withRetryStream(() => flakyStream(), 3, onRetry)) {
      // no events
    }

    expect(attempts).toBe(2)
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('throws after maxAttempts', async () => {
    const err = makeError(503)
    await expect(async () => {
      for await (const _ of withRetryStream(() => failStream(err), 3)) {
        // no events
      }
    }).rejects.toThrow('HTTP 503')
  })

  it('does not retry non-retryable errors', async () => {
    let attempts = 0
    async function* flakyStream() {
      attempts++
      throw makeError(401)
      // biome-ignore lint/correctness/useYield: intentional unreachable
      yield undefined as never
    }

    await expect(async () => {
      for await (const _ of withRetryStream(() => flakyStream(), 3)) {
        // no events
      }
    }).rejects.toThrow('HTTP 401')

    expect(attempts).toBe(1)
  })
})
