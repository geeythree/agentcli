# agentcli — Architectural Plan

A clean-room, multi-model coding + general-purpose AI agent CLI.

---

## Goals

- Local CLI with terminal UI (Ink/React)
- Multiple parallel sessions
- All tools: read, write, edit (diff-based), bash, glob, grep, web fetch, web search
- Per-tool approval prompts (configurable policies)
- Multi-model: Claude (Anthropic), Gemini (Google), OpenAI-compatible, Ollama (local)
- MCP (Model Context Protocol) client support
- Mature, extensible architecture

---

## Monorepo Structure

```
agentcli/
├── package.json                          # Bun workspace root
├── bunfig.toml
├── tsconfig.base.json
├── biome.json
│
└── packages/
    ├── core/                             # @agentcli/core — business logic
    │   └── src/
    │       ├── model/                    # Provider abstraction
    │       │   ├── types.ts              # ModelProvider, Message, ContentPart
    │       │   ├── provider-registry.ts  # Registry: id -> ModelProvider
    │       │   ├── anthropic-provider.ts # Claude via @anthropic-ai/sdk
    │       │   ├── google-provider.ts    # Gemini via @google/genai
    │       │   └── openai-compat-provider.ts  # OpenAI + Ollama
    │       ├── tool/                     # Tool system
    │       │   ├── types.ts              # Tool, ToolInvocation, ToolResult
    │       │   ├── tool-registry.ts
    │       │   ├── base-tool.ts
    │       │   └── builtin/              # read-file, write-file, edit-file, bash, glob, grep
    │       ├── session/                  # Session management
    │       │   ├── types.ts
    │       │   ├── session.ts            # Single session (owns loop + scheduler)
    │       │   ├── session-manager.ts    # N parallel sessions
    │       │   ├── agent-loop.ts         # Model call + tool dispatch loop
    │       │   └── history.ts            # Conversation history + compression
    │       ├── scheduler/                # Tool execution orchestration
    │       │   ├── types.ts              # ToolCall state machine types
    │       │   ├── scheduler.ts          # Event-driven parallel orchestrator
    │       │   ├── state-manager.ts      # Immutable state transitions
    │       │   └── tool-executor.ts
    │       ├── permission/               # Policy engine
    │       │   ├── types.ts              # PolicyRule, PolicyDecision, ApprovalMode
    │       │   ├── policy-engine.ts
    │       │   └── policy-defaults.ts
    │       ├── bus/                      # MessageBus (async pub/sub + request/response)
    │       │   ├── types.ts
    │       │   └── message-bus.ts
    │       ├── mcp/                      # MCP client
    │       │   ├── mcp-client.ts
    │       │   ├── mcp-client-manager.ts
    │       │   └── mcp-tool.ts
    │       ├── context/                  # Token budget + history compression
    │       │   ├── compression.ts
    │       │   └── token-budget.ts
    │       └── config/                   # Settings + service locator
    │           ├── types.ts
    │           └── config.ts
    │
    ├── cli/                              # @agentcli/cli — Ink terminal UI
    │   └── src/
    │       ├── index.ts                  # Entry point
    │       ├── ui/
    │       │   ├── App.tsx               # Root component
    │       │   ├── layouts/
    │       │   │   ├── SinglePaneLayout.tsx
    │       │   │   ├── SplitPaneLayout.tsx
    │       │   │   └── TabLayout.tsx
    │       │   ├── contexts/             # React contexts
    │       │   ├── components/           # UI components
    │       │   │   ├── SessionPane.tsx
    │       │   │   ├── Composer.tsx
    │       │   │   ├── ChatList.tsx
    │       │   │   ├── Header.tsx
    │       │   │   ├── Footer.tsx
    │       │   │   ├── ToolConfirmationModal.tsx
    │       │   │   └── messages/
    │       │   ├── hooks/                # React hooks
    │       │   │   ├── useAgentStream.ts
    │       │   │   ├── useToolScheduler.ts
    │       │   │   ├── useSessionManager.ts
    │       │   │   ├── usePermissionQueue.ts
    │       │   │   └── useHistoryManager.ts
    │       │   └── commands/             # Slash commands
    │       └── auth/                     # Provider auth helpers
    │
    └── sdk/                              # @agentcli/sdk — public extension types
        └── src/
            ├── types.ts
            └── tool.ts                   # tool() factory helper
```

---

## Key Interfaces

### ModelProvider (`core/src/model/types.ts`)

```typescript
interface ModelProvider {
  readonly id: string            // 'anthropic' | 'google' | 'openai' | 'ollama'
  readonly displayName: string

  listModels(): Promise<ModelInfo[]>
  generate(request: ModelRequest): Promise<ModelResponse>
  stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent>
  countTokens(messages: Message[], model: string): Promise<number>
}

// Neutral message format (close to Anthropic's, translates cleanly to all providers)
interface Message {
  role: 'user' | 'assistant' | 'tool_result'
  content: ContentPart[]
}

type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
  | { type: 'thinking'; thinking: string; signature?: string }
```

### Tool System (`core/src/tool/types.ts`)

```typescript
interface Tool<TParams = Record<string, unknown>> {
  meta: ToolMeta
  createInvocation(args: Record<string, unknown>, ctx: ToolContext): ToolInvocation | { error: string }
}

interface ToolInvocation<TParams = Record<string, unknown>> {
  params: TParams
  getDescription(): string
  shouldConfirmExecute(signal: AbortSignal): Promise<ConfirmationDetails | false>
  execute(signal: AbortSignal, onLiveOutput?: (chunk: ToolLiveOutput) => void): Promise<ToolResult>
}
```

### Permission System (`core/src/permission/types.ts`)

```typescript
enum PolicyDecision { ALLOW = 'allow', DENY = 'deny', ASK_USER = 'ask_user' }

enum ApprovalMode {
  STRICT    = 'strict',      // Ask for everything
  DEFAULT   = 'default',     // Ask for writes/exec, allow reads
  AUTO_EDIT = 'auto_edit',   // Allow file edits without asking
  YOLO      = 'yolo',        // Allow everything (use with caution)
}
```

---

## Parallel Sessions

Each `Session` is fully isolated — owns its own `AgentLoop`, `Scheduler`, `MessageBus`, `PolicyEngine`, `ToolRegistry`, and conversation history.

```
SessionManager
  ├── Session A  (AgentLoop + Scheduler + MessageBus + PolicyEngine)
  ├── Session B  (AgentLoop + Scheduler + MessageBus + PolicyEngine)
  └── Session C  ...

UI Layout (auto-selected by count):
  1 session  → SinglePaneLayout
  2 sessions → SplitPaneLayout (side-by-side)
  3+ sessions→ TabLayout (Ctrl+Tab to switch)
```

---

## Approval Flow

```
Tool wants to run
   ↓
PolicyEngine checks rules  →  ALLOW (proceed) / DENY (block) / ASK_USER
   ↓ (if ASK_USER)
MessageBus publishes TOOL_APPROVAL_REQUEST
   ↓
usePermissionQueue hook → ToolConfirmationModal in UI
   ↓
User picks: Allow once / Always allow / Deny
   ↓ ("Always allow" → persist rule to policies.toml)
MessageBus publishes TOOL_APPROVAL_RESPONSE
   ↓
Scheduler resumes execution
```

---

## What we take from gemini-cli (Apache 2.0)

| Take as-is (adapt types only) | Reason |
|---|---|
| `scheduler/scheduler.ts` | Excellent parallel tool orchestration |
| `scheduler/state-manager.ts` | Clean immutable state machine |
| `confirmation-bus/message-bus.ts` | Request/response over EventEmitter |
| `policy/policy-engine.ts` | Rule-based tool authorization |
| `tools/diff-utils.ts` | Diff generation/application |
| Ink UI components (Composer, DiffViewer, ToolConfirmation) | Terminal UI patterns |
| `useTerminalSize`, `useKeypress` hooks | No provider deps |

| Build fresh | Reason |
|---|---|
| `ModelProvider` abstraction + 4 providers | gemini-cli is single-provider |
| `SplitPaneLayout` / `TabLayout` | gemini-cli is single-session |
| `AnthropicProvider` | Claude-specific streaming |
| `OpenAICompatProvider` + `OllamaProvider` | New providers |
| `useAgentStream`, `useSessionManager` | Multi-session hooks |

---

## Implementation Phases

### Phase 1 — Working single-session CLI ✅ (current)
- Monorepo scaffold (Bun workspace, tsconfig, biome)
- `packages/sdk`: public types
- `packages/core`: neutral message types, Anthropic + Google providers, ProviderRegistry,
  ToolRegistry, built-in tools (Read/Write/Bash/Glob), MessageBus, PolicyEngine,
  Scheduler, AgentLoop, Session + SessionManager
- `packages/cli`: SinglePaneLayout, ChatList, Composer, Header, Footer,
  ToolConfirmationModal, all hooks, slash commands (/help /clear /model)

### Phase 2 — Full tool suite + MCP
- Built-in: EditFile (diff-based), Grep (ripgrep), WebFetch, WebSearch
- `GoogleProvider`, `OpenAICompatProvider`
- MCP client + manager (stdio + SSE transports)
- Policy persistence (TOML read/write)

### Phase 3 — Parallel sessions + context management
- `SplitPaneLayout` + `TabLayout`
- `useSessionManager` hook, cross-session approval queue
- Context compression (history summarization for token budgets)
- Session persistence + resume

### Phase 4 — Polish + SDK
- `OllamaProvider` (auto-detect localhost:11434)
- `packages/sdk` with `tool()` factory helper
- Non-interactive mode (`--no-tty`)
- Tab completion, input history
- Full test coverage

---

## Dependencies

### packages/core
- `@anthropic-ai/sdk` — Claude provider
- `@google/genai` — Gemini provider
- `openai` — OpenAI-compatible provider
- `@modelcontextprotocol/sdk` — MCP client
- `zod` + `zod-to-json-schema` — schema validation
- `diff` — file diff generation
- `glob` + `fdir` — file search
- `keytar` — OS credential storage (MCP OAuth tokens)

### packages/cli
- `ink` — React for terminal
- `react` — UI framework
- `yargs` — CLI arg parsing
- `chalk` — terminal colors
- `ink-spinner` — loading indicators
- `highlight.js` — syntax highlighting
