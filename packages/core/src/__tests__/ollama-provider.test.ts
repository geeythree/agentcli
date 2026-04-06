import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { OllamaProvider } from '../model/ollama-provider.js'

describe('OllamaProvider', () => {
  it('has correct id and displayName', () => {
    const provider = new OllamaProvider()
    expect(provider.id).toBe('ollama')
    expect(provider.displayName).toBe('Ollama (local)')
  })

  describe('isAvailable', () => {
    it('returns true when Ollama responds ok', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true })
      vi.stubGlobal('fetch', mockFetch)

      const available = await OllamaProvider.isAvailable('http://localhost:11434')
      expect(available).toBe(true)
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:11434/api/tags',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      )

      vi.unstubAllGlobals()
    })

    it('returns false when fetch throws (Ollama not running)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
      const available = await OllamaProvider.isAvailable('http://localhost:11434')
      expect(available).toBe(false)
      vi.unstubAllGlobals()
    })

    it('returns false when response is not ok', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
      const available = await OllamaProvider.isAvailable()
      expect(available).toBe(false)
      vi.unstubAllGlobals()
    })
  })

  describe('listModels', () => {
    it('returns models from Ollama tags endpoint', async () => {
      const mockModels = {
        models: [
          { name: 'llama3:latest', modified_at: '2024-01-01', size: 1000 },
          { name: 'mistral:7b', modified_at: '2024-01-02', size: 2000 },
        ],
      }
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: true, json: async () => mockModels }),
      )

      const provider = new OllamaProvider()
      const models = await provider.listModels()

      expect(models).toHaveLength(2)
      expect(models[0]).toMatchObject({
        id: 'llama3:latest',
        displayName: 'llama3:latest',
        supportsToolUse: true,
      })
      expect(models[1]).toMatchObject({ id: 'mistral:7b' })

      vi.unstubAllGlobals()
    })

    it('returns empty array when Ollama is unreachable', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
      const provider = new OllamaProvider()
      const models = await provider.listModels()
      expect(models).toEqual([])
      vi.unstubAllGlobals()
    })

    it('returns empty array when response is not ok', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
      const provider = new OllamaProvider()
      const models = await provider.listModels()
      expect(models).toEqual([])
      vi.unstubAllGlobals()
    })
  })

  describe('countTokens', () => {
    it('estimates token count from message content', async () => {
      const provider = new OllamaProvider()
      const messages = [
        { role: 'user' as const, content: [{ type: 'text' as const, text: 'Hello world!' }] },
      ]
      const count = await provider.countTokens(messages, 'llama3')
      // "Hello world!" = 12 chars → ceil(12/4) = 3
      expect(count).toBe(3)
    })

    it('handles empty messages', async () => {
      const provider = new OllamaProvider()
      const count = await provider.countTokens([], 'llama3')
      expect(count).toBe(0)
    })
  })
})
