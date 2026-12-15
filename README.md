<div align="center">
  <img src="./public/og-image.png" alt="JakyRouter Dashboard" width="800"/>

  # JakyRouter — Unified AI Gateway, Agent Playground & Token Saver

  **Never stop coding. Save 20–40% tokens with RTK + auto-fallback across 40+ AI Providers & 100+ Models, paired with a Claude-class Agent Workspace & Security WAF.**

  **Connect All AI Code Tools (Claude Code, Codex, Cursor, Antigravity, Copilot, Gemini, OpenCode, Cline, RooCode, Hermes...) through one self-hosted endpoint.**

  [![npm](https://img.shields.io/npm/v/@jakisoft/router.svg)](https://www.npmjs.com/package/@jakisoft/router)
  [![Downloads](https://img.shields.io/npm/dm/@jakisoft/router.svg)](https://www.npmjs.com/package/@jakisoft/router)
  [![GitHub Release](https://img.shields.io/github/v/release/jakisoft/router?logo=github)](https://github.com/jakisoft/router/releases)
  [![License](https://img.shields.io/github/license/jakisoft/router.svg)](https://github.com/jakisoft/router/blob/main/LICENSE)

[🚀 Quick Start](#-quick-start) • [💡 Key Features](#-key-features) • [🤖 Agent Playground](#-dashboard-chat--agent-playground) • [📖 Setup Guide](#-setup-guide) • [📦 Releases](https://github.com/jakisoft/router/releases)

</div>

---

## 🤔 Why JakyRouter?

**Stop wasting money, tokens, and hitting rate limits:**

- ❌ Subscription quotas expire unused every month
- ❌ Rate limits (`429`) stop you mid-coding
- ❌ Tool outputs (`git diff`, `grep`, `ls`...) burn context tokens fast
- ❌ Managing dozens of provider keys, formats, and system prompts manually
- ❌ Exposing self-hosted gateways without WAF, IP controls, or anti-leak protection

**JakyRouter solves this:**

- ✅ **Universal Multi-Provider Gateway** — Route OpenAI, Anthropic, Gemini, Responses, Embeddings, Media, and Web Search through one endpoint
- ✅ **RTK / Headroom / Ponytail / Caveman Token Saver** — Compress verbose tool outputs and context to save 20–40% tokens
- ✅ **Smart Combos & 3-Tier Auto Fallback** — Subscription → Cheap → Free with zero downtime and multi-account rotation
- ✅ **Unlimited Multi-Rule Prompt Injection Engine** — Stack global and multi-tag custom rules (by Prefix, Model/Combo, API Key, with Exclusions & Live Stack Tester)
- ✅ **Claude-Class Dashboard Chat & Agent Playground** — Live editable plans, parallel read-only tools, inline media & document Artifacts, and isolated live web/API preview
- ✅ **IP Security WAF & Prompt Anti-Leak Shield** — Auto-ban vulnerability scanners, enforce per-key limits/tags, and scrub leaked prompts

---

## 🔄 How It Works

```
┌───────────────────────────┐
│   Your CLI / IDE / SDK    │  (Claude Code, Codex, Cursor, Cline, RooCode, Hermes...)
└─────────────┬─────────────┘
              │ http://localhost:20127/v1  (or /v1/messages, /v1beta)
              ↓
┌───────────────────────────────────────────────────────────┐
│              JakyRouter (@jakisoft/router)                │
│  • Multi-Rule Prompt Injection & Anti-Leak Shield         │
│  • Token Saver (RTK / Headroom / Ponytail / Caveman)      │
│  • Protocol Translation (OpenAI ↔ Claude ↔ Gemini)        │
│  • Real-Time Quota, Usage Analytics & IP WAF              │
│  • Built-in Claude-Style Agent Workspace & Live Preview   │
└─────────────┬─────────────────────────────────────────────┘
              │
              ├─→ [Tier 1: SUBSCRIPTION] Claude, Codex, Antigravity, Copilot, Cursor
              │   ↓ quota exhausted / 429 cooldown
              ├─→ [Tier 2: CHEAP / CUSTOM] GLM, MiniMax, DeepSeek, Kimi, Custom OpenAI/Anthropic Nodes
              │   ↓ budget limit
              └─→ [Tier 3: FREE / LOCAL] Kiro, OpenCode Free, Gemini CLI, Ollama

Result: Never stop coding — resilient failover, lower token cost, full observability.
```

---

## ⚡ Quick Start

### Option 1: Install Globally via npm (Recommended)

```bash
npm install -g @jakisoft/router
jakyrouter
```

Or run directly without global install:

```bash
npx @jakisoft/router
```

🎉 Dashboard opens at `http://localhost:20127/dashboard`

**Connect CLI tools to a remote JakyRouter server in one command:**

```bash
npx @jakisoft/router connect http://<server-host>:20127
```

**Update to the latest version anytime:**

```bash
npm install -g @jakisoft/router@latest --prefer-online
```

### Option 2: Run from Source (VPS / PM2)

```bash
git clone https://github.com/jakisoft/router.git
cd router
cp .env.example .env
npm install
npm run build
npm run start
```

Or run persistently with **PM2**:

```bash
pm2 start npm --name jaky-router -- start
pm2 save
```

### Option 3: Docker

```bash
docker build -t jakyrouter .
docker run -d \
  --name jaky-router \
  -p 20127:20127 \
  -v jakyrouter-data:/data \
  -e DATA_DIR=/data \
  -e JWT_SECRET=replace-with-random-secret \
  -e INITIAL_PASSWORD=replace-with-strong-password \
  jakyrouter
```

---

## 🛠️ Supported CLI Tools

1-click setup inside **Dashboard → CLI Tools**:

| Tool | Endpoint Format | Auto-Config |
| :--- | :--- | :---: |
| **Claude Code** | Anthropic `/v1/messages` | ✅ |
| **OpenAI Codex CLI** | OpenAI `/v1/responses` | ✅ |
| **Cline / RooCode** | OpenAI `/v1/chat/completions` | ✅ |
| **Cursor / Continue / Zed** | OpenAI `/v1/chat/completions` | ✅ |
| **OpenCode / Hermes / OpenClaw** | OpenAI & Anthropic | ✅ |
| **Gemini CLI / Antigravity** | Gemini `/v1beta` | ✅ |

---

## 🌐 Supported Providers

### 🔐 OAuth & Subscription Providers
Claude Code, OpenAI Codex, Antigravity, Gemini CLI, GitHub Copilot, Cursor, Kiro, Windsurf, Qoder, Trae, Zed, Kimi Coding, MiniMax, GLM, iFlow, GitLab, and more.

### 🆓 Free & Local Providers
OpenCode Free, Kiro Free Tier, Gemini CLI Free, Ollama (local), LM Studio / vLLM / any OpenAI-compatible or Anthropic-compatible self-hosted endpoint.

### 🔑 API Key Providers (40+)
OpenAI, Anthropic, Google Gemini, Vertex AI, AWS Bedrock, Azure OpenAI, OpenRouter, DeepSeek, Groq, xAI Grok, Mistral, Cerebras, Together, Fireworks, Perplexity, SiliconFlow, NVIDIA NIM, SambaNova, HuggingFace, BytePlus, Alibaba DashScope, and custom provider nodes.

---

## 💡 Key Features

### 🧠 Multi-Rule Prompt Injection & Anti-Leak Engine
- **Unlimited Ordered Rules**: Create as many Global and Custom rules as needed, executed top-to-bottom by priority.
- **Multi-Tag Scope Selectors**: Target multiple **Providers/Prefixes**, **Models & Combos** (including wildcards like `ag/*`, `claude-*`), and **API Keys**, plus **Exclusions** (`!model`, `!key`).
- **System & Multi-Turn Injection**: Prepend, append, replace system instructions, or inject pre-chat few-shot turns; upload `.txt`/`.md` prompt files directly.
- **Custom Model Variants**: Expose virtual model slugs with dedicated system prompts and sampling overrides (`temperature`, `top_p`, `max_tokens`).
- **Live Stack Tester & Security Shield**: Simulate any model/key to inspect the exact merged system prompt, plus built-in prompt-attack detection and output leak scrubbing.

### 🤖 Dashboard Chat & Agent Playground
- **Chat Mode + Autonomous Agent Mode**: Seamlessly switch between fast Chat (live web search, favicon citation clusters, file analysis, interactive Artifacts, 1-click *Switch to Agent*) and full Agent Mode.
- **Claude-Class Task & Plan Engine**:
  - Editable **Plan Mode** approval cards (edit, add, remove, or reorder steps before execution).
  - Live **Plan State Anchor** & **Completion Gate** so the agent stays disciplined across multi-step builds and never stops prematurely with unfinished steps.
  - **Parallel Read-Only Tool Execution** for rapid exploration (`read_file`, `list_files`, `grep_search`, `web_search`, `git_tool`).
  - **Interactive `ask_user` Cards** with recommended defaults, custom answers, and inline option editing.
  - **Inline Chronological Media & Document Artifacts**: Photos, videos, audio, PDFs, DOCX, XLSX, ZIP, SVG, and live web previews render inline right where the agent delivers them, alongside inline code diffs for `patch_file`.
- **v0-Style Workspace Studio**: Session-scoped Live Preview reverse proxy (`/api/dashboard/chat/preview-proxy/[sessionId]/[port]`), Live JSON API Inspector, Monaco/Prism Code Editor, full folder & archive manager, and background Console process tracking.

### 🚀 Token Saver & Smart Combos
- **RTK, Headroom, Ponytail, Caveman & PxPipe**: Compress tool results, long transcripts, and images to slash token spend.
- **Smart Combos**: Priority fallback, weighted round-robin, sticky session routing, fusion judge mode, and automatic capacity adapters.

### 📊 Modern Usage Analytics & Telemetry
- **Full-Precision Usage Dashboard**: Full formatted token/request numbers with `tabular-nums`, stacked Input/Cached/Output proportions, Cache Efficiency tracking, real-time Traffic Trend chart, Recent Requests feed, ranked Provider & Top Model breakdowns, collapsible Live Topology canvas, and full Request Inspector.

### 🛡️ IP Security WAF, API Keys & Ecosystem
- **IP Security Blocker**: Real-time request audit, GeoIP tagging, scanner/WAF auto-bans, and Telegram security alerts + hourly auto-backups.
- **Per-Key Access Controls**: Tag-based model/prefix allowlists, token/cost/rate limits, expiry dates, and IP whitelists.
- **35-Language Runtime i18n**: Live UI switching across 35 languages including English and Indonesian.

---

## 📖 Setup Guide

### Environment Variables

Create `.env` from `.env.example`:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `20127` | HTTP server port |
| `DATA_DIR` | `~/.jakyrouter` | Storage directory for SQLite DB, sessions, skills, memory, and workspaces *(auto-detects `/var/lib/9router` if present)* |
| `JWT_SECRET` | *(required)* | Secret used to sign dashboard session tokens |
| `INITIAL_PASSWORD` | *(required)* | Initial admin password on first boot |
| `REQUIRE_API_KEY` | `false` | Require API key on `/v1/*` endpoints *(set `true` on public servers)* |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when serving behind HTTPS |
| `BASE_URL` / `NEXT_PUBLIC_APP_URL` | `http://localhost:20127` | Public base URL of your deployment |
| `AGENT_ALLOW_HOST_CWD` | `false` | Allow Agent Console `cwd` outside session workspace |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Optional Telegram bot token for alerts & backups |
| `TELEGRAM_OWNER_ID` | *(empty)* | Telegram chat ID for admin notifications |

---

## 📝 API Reference

### Chat Completions (OpenAI-Compatible)

```bash
curl http://localhost:20127/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{
    "model": "ag/claude-opus-4-6",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'
```

### Anthropic Messages & Gemini Native

- **Anthropic SDK / Claude Code:** `http://localhost:20127` (`/v1/messages`)
- **OpenAI Responses API:** `http://localhost:20127/v1/responses`
- **Google Gemini Native:** `http://localhost:20127/v1beta/models`
- **List Available Models:** `GET http://localhost:20127/v1/models`

---

## 🔐 Security

See [SECURITY.md](./SECURITY.md) for deployment hardening, workspace port isolation, and CLI provider sandboxing details.

---

## 📄 License & Credits

Released under the [MIT License](./LICENSE).

Built on top of the open-source [9router](https://github.com/decolua/9router) / CLIProxyAPI foundation (`Copyright (c) 2024-2026 decolua and contributors`), extended and maintained by **[JakiSoft](https://github.com/jakisoft/router)**.
