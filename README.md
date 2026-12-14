# JakyRouter

**Unified Self-Hosted AI Gateway, Autonomous Agent Playground, and Security Shield.**

JakyRouter routes OpenAI, Anthropic, Gemini, Responses, Web Search, and Media APIs through a single self-hosted endpoint — paired with a modern iOS Frosted Glass dashboard, a built-in Claude/v0-style Chat & Agent Workspace, an IP Security WAF, Smart Combos, Token Saver, and 35-language runtime i18n.

---

## Core Features

### 1. Multi-Provider AI Gateway
- **Universal Endpoints**: `/v1/chat/completions`, `/v1/messages` (Anthropic), `/v1/responses` (OpenAI Responses), `/v1beta/models` (Gemini), `/v1/embeddings`, `/v1/images/generations`, `/v1/audio/*`, `/v1/search`, and `/v1/web/fetch`.
- **Smart Combos & Failover**: Combine multiple providers and models with priority fallback, weighted routing, auto-combo, and smart capacity policies.
- **Format Translation & Reasoning Control**: Automatic protocol translation across OpenAI, Anthropic, Gemini, and Responses APIs, including extended thinking / reasoning effort levels.
- **Provider Support**: API-key providers, OAuth providers, OpenAI/Anthropic-compatible custom endpoints, local Ollama, and optional CLI executors (`ML.ai Code`, `Devin CLI`).

### 2. Dashboard Chat & Autonomous Agent Playground
- **Chat Mode + Agent Mode**: Switch seamlessly between conversational Chat (web search, cited favicon clusters, file analysis, interactive Artifacts, 1-click *Switch to Agent* suggestions) and autonomous Agent Mode.
- **v0-Style Workspace Studio**:
  - **Live Session-Scoped Preview**: Reverse-proxies live web apps (`Next.js`, `Vite`, `Express`, `Fastify`, `Python`) and renders an interactive **Live API Inspector** for JSON REST endpoints — strictly isolated to active listening ports owned by the current session (`/api/dashboard/chat/preview-proxy/[sessionId]/[port]`).
  - **Code Editor**: Built-in Monaco Editor on desktop and PrismJS real-time syntax-highlighted editor on mobile with `Ctrl+S` save and word wrap.
  - **Full File & Folder Manager**: Nested tree, multi-folder creation, drag-and-drop file & folder upload, rename/move, duplicate, select-all bulk actions, `.zip` archiving, and `.zip` / `.tar.gz` extraction.
  - **Console & Background Jobs**: Run shell commands, inspect live background processes and logs, and auto-cleanup all session servers, ports, and workspace files when deleting a session.
- **Claude / Hermes-Inspired Agent Workflow**:
  - **Extended Thinking** selector (`Auto`, `Extended`, `Balanced`, `Fast`, `Direct`).
  - **Interactive `AskUser` & `PlanMode`**: Structured multi-choice clarifying questions and pre-execution plan approval cards with live task progress tracker.
  - **Non-Interruptive `/btw` & `/task`**: Ask side questions without polluting chat history or queue follow-up `/task` runs while the agent is still working.
  - **Autonomous Self-Improving Skills & Memory**: Agents can install, read, and patch `SKILL.md` skills and store persistent cross-session memories automatically.

### 3. IP Security, WAF & Prompt Protection
- **IP Security Blocker**: Real-time request tracking, manual/auto IP bans with expiry, GeoIP country tagging, and separate API vs. Dashboard scopes.
- **Anti-Scan & Anti-Scraping WAF**: Automatically detects vulnerability scanners (`/.env`, `/wp-login.php`, `/xmlrpc.php`, SQLi/XSS query patterns) and auto-bans repeat offenders with optional Telegram alerts.
- **API Key Access Controls**: Per-key model/prefix allowlists, tag-based access control, request/token usage limits, rate limiting, expiry dates, and IP whitelists.
- **Prompt Anti-Leak Shield**: Optional automatic guardrail injection to protect system prompts and internal instructions.

### 4. Operations, Telemetry & Ecosystem
- **Usage Analytics & Request Inspector**: Real-time token/cost tracking, custom pricing overrides, quota monitoring, request detail logs, and live console logs.
- **Token Saver & Proxy Pools**: Context compression tools (`RTK`, `Headroom`, `Ponytail`, `Caveman`) and outbound HTTP/SOCKS/Worker proxy pool rotation.
- **CLI Tools Auto-Configurator**: 1-click setup for Claude Code, OpenAI Codex, Cline, RooCode, OpenCode, Hermes Agent, Cursor, Zed, and more.
- **Runtime i18n (35 Locales)**: Instant live UI language switching across 35 locales including English and Indonesian (`id`), with content-safe `data-i18n-skip` isolation.
- **Telegram Admin Bot**: Optional bot notifications for startup, auto-backups, budget alerts, and security intrusions.

---

## Quick Start

### Prerequisites
- Node.js `>= 20`
- `npm` (or `bun`)

### 1. Clone & Install
```bash
git clone https://github.com/jakisoft/router.git
cd router
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```

Edit `.env` and set at least:
```env
JWT_SECRET=replace-with-a-long-random-secret
INITIAL_PASSWORD=replace-with-a-strong-password
PORT=20127
DATA_DIR=
```

> By default `DATA_DIR` stores SQLite, sessions, skills, memory, and workspaces in `~/.jakyrouter` (or `/var/lib/9router` if already present).

### 3. Build & Run
```bash
npm run build
npm run start
```

Or run under PM2:
```bash
pm2 start npm --name jaky-router -- start
```

Open `http://localhost:20127/dashboard`.

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `20127` | HTTP server port |
| `DATA_DIR` | `~/.jakyrouter` | Storage directory for SQLite DB, sessions, skills, memory, and workspaces |
| `JWT_SECRET` | *(required)* | Secret used to sign dashboard session tokens |
| `INITIAL_PASSWORD` | *(required)* | Initial admin password on first boot |
| `REQUIRE_API_KEY` | `false` | Require API key on `/v1/*` endpoints (set `true` on public servers) |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when serving behind HTTPS |
| `BASE_URL` / `NEXT_PUBLIC_APP_URL` | `http://localhost:20127` | Public base URL of your deployment |
| `AGENT_ALLOW_HOST_CWD` | `false` | Allow Agent Console `cwd` outside session workspace (`false` recommended for public hosts) |
| `CLI_MLAI_MODE` | `ask` | Execution mode for optional `mlai` CLI provider (`ask`, `plan`, `brief`, `guided`, `auto`) |
| `CLI_MLAI_ALLOW_CUSTOM_CWD` | `false` | Allow API callers to specify a custom `cwd` for `mlai` CLI |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Optional Telegram bot token for security/backup notifications |
| `TELEGRAM_OWNER_ID` | *(empty)* | Telegram chat ID for admin notifications |

---

## Security & Hardening Notes

- See [SECURITY.md](./SECURITY.md) for deployment hardening, workspace port isolation, and CLI provider sandboxing details.
- **Third-Party Providers**: OAuth, web-cookie, and CLI provider integrations (such as `ML.ai Code`, `Devin CLI`, `Cursor`, `Kiro`, etc.) are optional and disabled until configured. Users are responsible for complying with each provider's Terms of Service.

---

## License & Credits

Released under the [MIT License](./LICENSE).
Built on top of the open-source [9router](https://github.com/decolua/9router) / CLIProxyAPI foundation (`Copyright (c) 2024-2026 decolua and contributors`), extended and maintained by [JakiSoft](https://github.com/jakisoft/router).
