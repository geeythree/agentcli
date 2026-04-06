import { defineTool, z } from '@agentcli/sdk'

const BRAVE_API_BASE = 'https://api.search.brave.com/res/v1/web/search'
const DEFAULT_NUM_RESULTS = 10

interface BraveWebResult {
  title: string
  url: string
  description?: string
}

interface BraveSearchResponse {
  web?: {
    results?: BraveWebResult[]
  }
  query?: {
    original?: string
  }
}

export const WebSearchTool = defineTool({
  name: 'web_search',
  displayName: 'Web Search',
  description:
    'Search the web using Brave Search. Requires BRAVE_SEARCH_API_KEY environment variable. Returns titles, URLs, and descriptions.',
  schema: z.object({
    query: z.string().describe('Search query'),
    num_results: z
      .number()
      .optional()
      .default(DEFAULT_NUM_RESULTS)
      .describe(`Number of results to return (default ${DEFAULT_NUM_RESULTS}, max 20)`),
    country: z.string().optional().describe('Country code for localized results (e.g. "US", "GB")'),
  }),
  annotations: { readOnly: true },

  async execute(params, _ctx, signal) {
    const apiKey = process.env.BRAVE_SEARCH_API_KEY
    if (!apiKey) {
      return {
        content:
          'web_search requires BRAVE_SEARCH_API_KEY environment variable.\n' +
          'Get a free API key at https://brave.com/search/api/',
        isError: true,
      }
    }

    const numResults = Math.min(params.num_results ?? DEFAULT_NUM_RESULTS, 20)

    const url = new URL(BRAVE_API_BASE)
    url.searchParams.set('q', params.query)
    url.searchParams.set('count', String(numResults))
    if (params.country) {
      url.searchParams.set('country', params.country)
    }

    let response: Response
    try {
      response = await fetch(url.toString(), {
        signal: signal ?? undefined,
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip',
          'X-Subscription-Token': apiKey,
        },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Search request failed: ${message}`, isError: true }
    }

    if (!response.ok) {
      return {
        content: `Brave Search API error: HTTP ${response.status} ${response.statusText}`,
        isError: true,
      }
    }

    let data: BraveSearchResponse
    try {
      data = (await response.json()) as BraveSearchResponse
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Failed to parse search response: ${message}`, isError: true }
    }

    const results = data.web?.results ?? []
    if (results.length === 0) {
      return {
        content: `No results found for: ${params.query}`,
        metadata: { query: params.query, count: 0 },
      }
    }

    const lines = results.map((r, i) => {
      const desc = r.description ? `\n   ${r.description}` : ''
      return `${i + 1}. ${r.title}\n   ${r.url}${desc}`
    })

    const content = `Search results for "${params.query}":\n\n${lines.join('\n\n')}`

    return {
      content,
      metadata: { query: params.query, count: results.length },
    }
  },
})
