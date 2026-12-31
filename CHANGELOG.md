# Changelog

## 0.2.1

- **Security:** reports could contain credentials that a server printed, or that were passed as arguments or in a URL. They are now masked, with mcp-wtf 0.3.3 as the engine. If you shared a report from an earlier version, check it and rotate any credential in it.
- The README no longer says that a secret is never printed. A server can print one that looks like ordinary text, so read a report before you post it.
- A config that does not parse is reported by line number.

## 0.2.0

- Updated the diagnosis engine to mcp-wtf 0.3.
- Servers configured in Codex CLI (`config.toml`) are now diagnosed.
- The README lists every host the diagnosis covers. Gemini CLI, Cline, Roo Code and Zed were already supported but not mentioned.
- Links point to mcp-wtf, which replaced the archived context-xray and mcp-probe projects.

## 0.1.0

Initial release: config checks as you type, and one command to diagnose every configured server.
