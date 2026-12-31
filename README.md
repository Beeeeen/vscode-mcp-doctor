# MCP Doctor

**Find out why your MCP servers won't connect — without leaving VS Code.**

The host says *"MCP server failed to connect"* and throws away the one thing that would explain it. There are 17,000 GitHub issues with that complaint. MCP Doctor puts the answer in your editor instead.

## Squiggles on your config, as you type

Open any MCP config — `.vscode/mcp.json`, `.mcp.json`, `.cursor/mcp.json`, `claude_desktop_config.json` — and the classic mistakes are underlined in the Problems panel before you ever launch a host:

- `env.GITHUB_TOKEN` is still the placeholder `"YOUR_TOKEN_HERE"`
- Command not found: `"uvx"` — this produces the classic `spawn uvx ENOENT`
- The command is `"npx -y some-server"` — arguments are baked into the command string, with the exact split to paste
- A `cwd` that doesn't exist, an empty `*_TOKEN`, a file that isn't valid JSON (every server in it is invisible until fixed)

Static checks only — typing in an editor never launches a server process.

## One command to diagnose everything

**`MCP Doctor: Diagnose MCP Servers`** (or click the `MCP` status-bar item) finds every server configured across **Claude Desktop, Claude Code, Codex CLI, Cursor, Windsurf, VS Code, Gemini CLI, Cline, Roo Code, Zed and this workspace**, launches each one exactly the way its host would — or opens a real connection to remote servers — and reports what is wrong with the fix:

```
  DEAD  crashy  Claude Code
        x The server crashed because a module is missing: left-pad.
          fix: Its dependencies are not installed. If this is your own
               server, run npm install in its directory.

  WARN  noisy  Claude Desktop, 1 tool, 1ms
        ! The handshake succeeded, but the server wrote 2 non-JSON lines to
          stdout. Some hosts survive this; others disconnect at random.

   OK   filesystem  Claude Desktop, 14 tools, 240ms
```

Missing modules, packages that don't exist on npm or PyPI, ports held by zombie sessions, rejected API keys, stdout pollution (the answer to "works sometimes, disconnects randomly"), OAuth-protected remotes, expired certificates — each mapped to plain language with the raw evidence quoted underneath.

## Safety

- **Never invokes a tool.** Diagnosis connects, performs the MCP handshake, lists tools, disconnects.
- **Credentials are masked.** Findings name the offending *key*, not the value, and anything in the report that comes from your configs or looks like a credential is masked. A server can still print a secret that looks like ordinary text, so read a report before you post it.
- Nothing leaves your machine. No telemetry, no accounts.

## Under the hood

The engine is [mcp-wtf](https://github.com/Beeeeen/mcp-wtf) (`npx mcp-wtf` for the terminal version). The same package also measures what your servers cost per request (`npx mcp-wtf cost`) and runs conformance tests for server authors (`npx mcp-wtf test`).

## Newsletter

**[Agent Receipts](https://receipts.yangjiawei.com)** — weekly, first-hand numbers from building and shipping tools like this one: what I measured, what broke, and what I got wrong. [Subscribe](https://receipts.yangjiawei.com/subscribe).

## License

MIT
