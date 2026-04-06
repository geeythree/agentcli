import { describe, expect, it, vi } from 'vitest'
import { defineTool, z } from '../tool.js'

describe('defineTool', () => {
  const echoTool = defineTool({
    name: 'echo',
    displayName: 'Echo',
    description: 'Echoes back the input',
    schema: z.object({ message: z.string() }),
    async execute(params) {
      return { content: params.message, isError: false }
    },
  })

  it('sets meta correctly', () => {
    expect(echoTool.meta.name).toBe('echo')
    expect(echoTool.meta.displayName).toBe('Echo')
    expect(echoTool.meta.description).toBe('Echoes back the input')
    expect(echoTool.meta.inputSchema).toBeDefined()
  })

  it('creates a valid invocation for correct args', () => {
    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const result = echoTool.createInvocation({ message: 'hello' }, ctx)
    expect('error' in result).toBe(false)
  })

  it('returns error for invalid args', () => {
    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const result = echoTool.createInvocation({ message: 42 }, ctx)
    expect('error' in result).toBe(true)
    if ('error' in result) {
      expect(result.error).toContain('Invalid arguments')
    }
  })

  it('executes and returns result', async () => {
    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const invocation = echoTool.createInvocation({ message: 'world' }, ctx)
    if ('error' in invocation) throw new Error('Expected invocation, got error')

    const result = await invocation.execute(new AbortController().signal)
    expect(result.content).toBe('world')
    expect(result.isError).toBe(false)
  })

  it('shouldConfirmExecute returns false by default', async () => {
    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const invocation = echoTool.createInvocation({ message: 'test' }, ctx)
    if ('error' in invocation) throw new Error('Expected invocation, got error')

    const confirmation = await invocation.shouldConfirmExecute(new AbortController().signal)
    expect(confirmation).toBe(false)
  })

  it('uses custom shouldConfirm when provided', async () => {
    const tool = defineTool({
      name: 'dangerous',
      displayName: 'Dangerous',
      description: 'Needs confirmation',
      schema: z.object({ target: z.string() }),
      async execute() {
        return { content: 'done', isError: false }
      },
      async shouldConfirm(params) {
        return { type: 'generic' as const, title: 'Confirm', description: `About to target: ${params.target}` }
      },
    })

    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const invocation = tool.createInvocation({ target: 'production' }, ctx)
    if ('error' in invocation) throw new Error('Expected invocation, got error')

    const confirmation = await invocation.shouldConfirmExecute(new AbortController().signal)
    expect(confirmation).toBeTruthy()
    if (confirmation && confirmation.type === 'generic') {
      expect(confirmation.description).toContain('production')
    }
  })

  it('passes live output callback to execute', async () => {
    const liveOutputTool = defineTool({
      name: 'live',
      displayName: 'Live',
      description: 'Emits live output',
      schema: z.object({ count: z.number() }),
      async execute(params, _ctx, _signal, onLiveOutput) {
        for (let i = 0; i < params.count; i++) {
          onLiveOutput?.({ text: `chunk ${i}`, append: true })
        }
        return { content: 'done', isError: false }
      },
    })

    const ctx = { workDir: '/tmp', sessionId: 'test' }
    const invocation = liveOutputTool.createInvocation({ count: 3 }, ctx)
    if ('error' in invocation) throw new Error('Expected invocation, got error')

    const chunks: string[] = []
    const onLiveOutput = vi.fn((chunk: { text: string; append: boolean }) => chunks.push(chunk.text))

    await invocation.execute(new AbortController().signal, onLiveOutput)
    expect(chunks).toEqual(['chunk 0', 'chunk 1', 'chunk 2'])
    expect(onLiveOutput).toHaveBeenCalledTimes(3)
  })

  it('includes annotations in meta', () => {
    const readTool = defineTool({
      name: 'read',
      displayName: 'Read',
      description: 'Read only',
      schema: z.object({ path: z.string() }),
      annotations: { readOnly: true, destructive: false },
      async execute() {
        return { content: '', isError: false }
      },
    })
    expect(readTool.meta.annotations?.readOnly).toBe(true)
    expect(readTool.meta.annotations?.destructive).toBe(false)
  })
})
