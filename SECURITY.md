# Security Policy

## Deployment Guidelines

JakyRouter is a self-hosted AI Gateway and autonomous Agent Workspace. Because it manages provider credentials, API keys, and an interactive Workspace Console, follow these rules whenever deploying beyond `localhost`:

1. **Always keep Dashboard Login enabled (`requireLogin = true`)** when exposed to a public domain or reverse proxy. Never disable authentication on internet-facing instances.
2. **Use strong secrets**: set a high-entropy random `JWT_SECRET` and change `INITIAL_PASSWORD` immediately.
3. **Require API Keys (`REQUIRE_API_KEY=true`)** on public endpoints so `/v1/*` and `/v1beta/*` cannot be consumed anonymously.
4. **Workspace Isolation (Default Enabled)**:
   - Console and Agent `run_terminal` are sandboxed to the active session's workspace directory by default (`AGENT_ALLOW_HOST_CWD=false`). Only set `AGENT_ALLOW_HOST_CWD=true` on trusted single-admin hosts where you explicitly want full host access.
   - Live Preview Proxy (`/api/dashboard/chat/preview-proxy/[sessionId]/[port]`) strictly verifies that `port` is actively listening and owned by a running process in that exact session. Arbitrary host ports (databases, admin UIs, other apps) are blocked (`403`).
   - Deleting a chat session automatically terminates all background processes and listening ports spawned by that session and wipes its workspace directory.
5. **CLI-Based Providers (`mlai`, `devin-cli`)**:
   - External CLI executors (`ML.ai Code`, `Devin CLI`) spawn local binaries with a sanitized environment allowlist (server secrets such as `JWT_SECRET`, `INITIAL_PASSWORD`, and `TELEGRAM_BOT_TOKEN` are never passed to child processes).
   - `CLI_MLAI_MODE` defaults to `ask` (non-destructive) and `CLI_MLAI_ALLOW_CUSTOM_CWD` defaults to `false` (isolated workspace directory).
6. **IP Security & WAF**:
   - Enable IP Security Blocker, Anti-Scan WAF, and Prompt Anti-Leak Shield in the Dashboard when running on a public VPS.

## Reporting a Vulnerability

If you discover a security vulnerability, please report it privately via GitHub Security Advisories on `https://github.com/jakisoft/router` instead of opening a public issue.
