import type { ModelStreamEvent } from '@agentcli/sdk'

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403])

export function getErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'status' in err) {
    const s = (err as Record<string, unknown>).status
    if (typeof s === 'number') return s
  }
  return undefined
}

export function isRetryable(err: unknown): boolean {
  const status = getErrorStatus(err)
  if (status !== undefined) return RETRYABLE_STATUSES.has(status)
  return true // network errors with no status are retryable
}

export function isNonRetryable(err: unknown): boolean {
  const status = getErrorStatus(err)
  if (status !== undefined) return NON_RETRYABLE_STATUSES.has(status)
  return false
}

function jitter(): number {
  return Math.random() * 200
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Wraps an async generator factory with exponential-backoff retry.
 * Retryable errors (429, 5xx, network) are retried up to maxAttempts.
 * Non-retryable errors (400, 401, 403) are rethrown immediately.
 */
export async function* withRetryStream(
  fn: () => AsyncGenerator<ModelStreamEvent>,
  maxAttempts = 3,
  onRetry?: (attempt: number, err: unknown) => void,
): AsyncGenerator<ModelStreamEvent> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      yield* fn()
      return
    } catch (err) {
      if (isNonRetryable(err) || attempt === maxAttempts - 1) throw err
      onRetry?.(attempt + 1, err)
      const delay = Math.min(1000 * 2 ** attempt + jitter(), 30_000)
      await sleep(delay)
    }
  }
}

/**
 * Latency hedge: starts the primary stream, and if no event arrives within
 * hedgeAfterMs, fires the fallback in parallel. Yields from whichever
 * produces the first event, cancelling the other via AbortSignal.
 *
 * onFallbackWon is called (with the winning provider's context) when the
 * fallback wins the race — use it to emit telemetry.
 */
export async function* hedgedStream(
  primaryFn: (signal: AbortSignal) => AsyncGenerator<ModelStreamEvent>,
  fallbackFn: (signal: AbortSignal) => AsyncGenerator<ModelStreamEvent>,
  outerSignal: AbortSignal,
  hedgeAfterMs = 3_000,
  onFallbackWon?: () => void,
): AsyncGenerator<ModelStreamEvent> {
  const primaryAC = new AbortController()
  const fallbackAC = new AbortController()

  const cancelBoth = () => {
    primaryAC.abort()
    fallbackAC.abort()
  }
  outerSignal.addEventListener('abort', cancelBoth, { once: true })

  try {
    const primary = primaryFn(primaryAC.signal)
    const primaryFirst = primary.next()

    const hedged = await Promise.race([
      primaryFirst.then((r) => ({ type: 'primary' as const, r })),
      new Promise<{ type: 'hedge' }>((resolve) =>
        setTimeout(() => resolve({ type: 'hedge' }), hedgeAfterMs),
      ),
    ])

    if (hedged.type === 'primary') {
      // Primary responded in time — use it, no hedge needed
      fallbackAC.abort()
      if (!hedged.r.done) {
        yield hedged.r.value
        yield* primary
      }
      return
    }

    // Primary is slow — fire fallback and race them
    const fallback = fallbackFn(fallbackAC.signal)
    const fallbackFirst = fallback.next()

    const winner = await Promise.race([
      primaryFirst.then((r) => ({ who: 'primary' as const, r })),
      fallbackFirst.then((r) => ({ who: 'fallback' as const, r })),
    ])

    if (winner.who === 'primary') {
      fallbackAC.abort()
      if (!winner.r.done) {
        yield winner.r.value
        yield* primary
      }
    } else {
      primaryAC.abort()
      onFallbackWon?.()
      if (!winner.r.done) {
        yield winner.r.value
        yield* fallback
      }
    }
  } finally {
    outerSignal.removeEventListener('abort', cancelBoth)
  }
}
