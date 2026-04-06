import { defineTool, z } from '@agentcli/sdk'

const DEFAULT_MAX_LENGTH = 50_000 // chars
const DEFAULT_TIMEOUT_MS = 30_000

/**
 * Strips HTML tags and decodes common HTML entities for readable text output.
 * Not a full HTML parser — good enough for extracting article/doc content.
 */
function htmlToText(html: string): string {
  // Remove script and style blocks entirely
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, '')
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '')

  // Replace block-level tags with newlines
  text = text.replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, '\n')
  text = text.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<hr\s*\/?>/gi, '\n---\n')

  // Add spacing around headings
  text = text.replace(/<h[1-6][^>]*>/gi, '\n## ')

  // Strip remaining tags
  text = text.replace(/<[^>]+>/g, '')

  // Decode common HTML entities
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&hellip;/g, '…')

  // Collapse whitespace (preserve single blank lines for readability)
  text = text.replace(/[ \t]+/g, ' ')
  text = text.replace(/\n{3,}/g, '\n\n')

  return text.trim()
}

export const WebFetchTool = defineTool({
  name: 'web_fetch',
  displayName: 'Web Fetch',
  description:
    'Fetch a URL and return its text content. HTML is converted to readable text. Use for reading documentation, articles, or any web page.',
  schema: z.object({
    url: z.string().url().describe('URL to fetch'),
    timeout: z
      .number()
      .optional()
      .describe(`Timeout in milliseconds (default ${DEFAULT_TIMEOUT_MS})`),
    max_length: z
      .number()
      .optional()
      .describe(`Maximum characters to return (default ${DEFAULT_MAX_LENGTH})`),
    raw: z
      .boolean()
      .optional()
      .default(false)
      .describe('Return raw response body without HTML stripping'),
  }),
  annotations: { readOnly: true },

  async execute(params, _ctx, signal) {
    const timeoutMs = params.timeout ?? DEFAULT_TIMEOUT_MS
    const maxLength = params.max_length ?? DEFAULT_MAX_LENGTH

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    // Combine with the session abort signal
    const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal

    let response: Response
    try {
      response = await fetch(params.url, {
        signal: combinedSignal,
        headers: {
          'User-Agent': 'agentcli/0.1 (+https://github.com/agentcli/agentcli)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*',
        },
      })
    } catch (err) {
      clearTimeout(timer)
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Fetch failed: ${message}`, isError: true }
    } finally {
      clearTimeout(timer)
    }

    if (!response.ok) {
      return {
        content: `HTTP ${response.status} ${response.statusText} — ${params.url}`,
        isError: true,
      }
    }

    const contentType = response.headers.get('content-type') ?? ''
    let body: string
    try {
      body = await response.text()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: `Failed to read response body: ${message}`, isError: true }
    }

    const isHtml =
      !params.raw &&
      (contentType.includes('text/html') || contentType.includes('application/xhtml'))

    const content = isHtml ? htmlToText(body) : body
    const trimmed =
      content.length > maxLength ? `${content.slice(0, maxLength)}\n\n[Truncated]` : content

    return {
      content: trimmed,
      metadata: {
        url: params.url,
        statusCode: response.status,
        contentType,
        charCount: content.length,
        truncated: content.length > maxLength,
      },
    }
  },
})
