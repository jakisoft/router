<div align="center">

# @jakisoft/router (JakyRouter CLI)

**Unified Self-Hosted AI Gateway, Agent Playground, Token Saver & Security Shield.**

[![npm](https://img.shields.io/npm/v/@jakisoft/router.svg)](https://www.npmjs.com/package/@jakisoft/router)
[![GitHub Release](https://img.shields.io/github/v/release/jakisoft/router?logo=github)](https://github.com/jakisoft/router/releases)
[![License](https://img.shields.io/github/license/jakisoft/router.svg)](https://github.com/jakisoft/router/blob/main/LICENSE)

[📖 Full Docs](https://github.com/jakisoft/router#readme) • [📦 Releases](https://github.com/jakisoft/router/releases) • [🐛 Issues](https://github.com/jakisoft/router/issues)

</div>

---

## Quick Start

```bash
npm install -g @jakisoft/router
jakyrouter
```

Or run directly with `npx`:

```bash
npx @jakisoft/router
```

Dashboard opens at `http://localhost:20127/dashboard`.

## Connect Local CLI Tools to a Remote Server

```bash
npx @jakisoft/router connect http://<server-host>:20127
npx @jakisoft/router connect http://<server-host>:20127 --tools claude,codex
npx @jakisoft/router show
```

## Update to Latest

```bash
npm install -g @jakisoft/router@latest --prefer-online
```

## CLI Options

```
Usage: jakyrouter [options]

Options:
  -p, --port <port>   Port to run the server (default: 20127)
  -H, --host <host>   Host to bind (default: 0.0.0.0)
  -n, --no-browser    Don't open browser automatically
  -l, --log           Show server logs
  -t, --tray          Run in system tray mode
  --skip-update       Skip auto-update check
  -h, --help          Show help
  -v, --version       Show version
```

## Links

- **GitHub**: https://github.com/jakisoft/router
- **Releases**: https://github.com/jakisoft/router/releases
- **License**: MIT
